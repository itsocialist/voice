'use client';

/**
 * Hume EVI 3 React session adapter (v0.4.3.1).
 *
 * Lazy-loaded by `dispatch.ts` when the agent route returns
 * `backend: 'hume'`. Requires the consumer to have the `hume` npm package
 * installed (declared as an optional peer dependency in package.json).
 *
 * **v0.4.3.1 — Full audio I/O:**
 * - Mic capture via AudioWorklet (20ms frames) → sendAudioInput
 * - audio_output → PCM decode → AudioContext gapless playback
 * - AnalyserNode on both paths for frequency data / volume viz
 * - Graceful fallback to ScriptProcessorNode on older browsers
 *
 * **Remaining v0.4.3 gaps (unchanged):**
 * - Mid-session device switching: changeInputDevice / changeOutputDevice
 *   throw NOT_SUPPORTED. Hume's SDK doesn't expose track replacement;
 *   we'd need to rebuild the audio pipeline mid-session.
 *
 * Sources for the protocol shape:
 *   - https://dev.hume.ai/reference/speech-to-speech-evi/chat
 *   - https://github.com/HumeAI/hume-typescript-sdk
 */

import { ConvAIError } from '../../src/convai/client';
import { createHumeAudioIO, type HumeAudioIOHandles } from './hume-audio-io';
import type {
  ConversationSession,
  ConvAIRouteResponse,
  OpenSessionOptions,
} from './types';

// Loose types for the Hume SDK objects we use. We don't pull from
// `import type { ... } from 'hume'` because that would create a type-level
// hard dependency on the optional peer dep.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
interface HumeChatSocketLike {
  on(event: string, handler: (...args: any[]) => void): void;
  close(): void;
  sendAudioInput(message: { data: string }): void;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  sendSessionSettings?(settings: Record<string, unknown>): void;
  /** Resolves when the underlying WebSocket transitions to OPEN state. */
  waitForOpen?(): Promise<unknown>;
}

interface HumeClientCtor {
  new (config: { apiKey?: string; accessToken?: string }): {
    empathicVoice: {
      chat: {
        connect(options: { configId?: string; resumedChatGroupId?: string }): Promise<HumeChatSocketLike>;
      };
    };
  };
}

async function loadHumeSDK(): Promise<{ HumeClient: HumeClientCtor }> {
  try {
    // Dynamic specifier defeats TS's static resolution — we don't want
    // tsc to error when 'hume' isn't installed in CI.
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const mod = await import(/* @vite-ignore */ 'hume' as any);
    return mod as { HumeClient: HumeClientCtor };
  } catch (err) {
    throw new ConvAIError({
      code: 'HUME_SDK_NOT_INSTALLED',
      type: 'config_invalid',
      provider: 'hume',
      message:
        'The Hume React adapter requires the optional `hume` peer dependency. ' +
        'Run `npm install hume` (or your package manager equivalent) to enable Hume backend support.',
      retryable: false,
      cause: err,
    });
  }
}

/**
 * Parse the `config_id` and `access_token` query params out of the wss URL.
 */
function parseHumeUrl(wssUrl: string): { configId: string; accessToken: string | null; resumedChatGroupId: string | null } {
  let url: URL;
  try {
    url = new URL(wssUrl);
  } catch {
    throw new ConvAIError({
      code: 'HUME_INVALID_WSS_URL',
      type: 'upstream_invalid',
      provider: 'hume',
      message: `Could not parse Hume wss URL: ${wssUrl}`,
      retryable: false,
    });
  }
  const configId = url.searchParams.get('config_id');
  if (!configId) {
    throw new ConvAIError({
      code: 'HUME_MISSING_CONFIG_ID',
      type: 'upstream_invalid',
      provider: 'hume',
      message: 'Hume wss URL is missing config_id query param.',
      retryable: false,
    });
  }
  return {
    configId,
    accessToken: url.searchParams.get('access_token'),
    resumedChatGroupId: url.searchParams.get('resumed_chat_group_id'),
  };
}

export async function openHumeSession(
  data: ConvAIRouteResponse,
  opts: OpenSessionOptions,
): Promise<ConversationSession> {
  if (!data.signed_url) {
    throw new ConvAIError({
      code: 'HUME_NO_WSS_URL',
      type: 'upstream_invalid',
      provider: 'hume',
      message:
        'Hume agent route must return signed_url containing the wss://api.hume.ai/v0/evi URL ' +
        'with config_id and access_token query params.',
      retryable: false,
    });
  }

  const { configId, accessToken, resumedChatGroupId } = parseHumeUrl(data.signed_url);

  const { HumeClient } = await loadHumeSDK();
  const client = new HumeClient({
    ...(accessToken ? { accessToken } : {}),
  });

  let socket: HumeChatSocketLike;
  try {
    socket = await client.empathicVoice.chat.connect({
      configId,
      ...(resumedChatGroupId ? { resumedChatGroupId } : {}),
    });
  } catch (err) {
    throw new ConvAIError({
      code: 'HUME_CONNECT_FAILED',
      type: 'upstream_unavailable',
      provider: 'hume',
      message: `Hume chat.connect() failed: ${err instanceof Error ? err.message : String(err)}`,
      retryable: true,
      cause: err,
    });
  }

  // ── Send session_settings to declare raw PCM format ───────────────────
  // EVI defaults to containerized audio (WebM/WAV). When we stream raw PCM
  // Linear 16 via sendAudioInput(), EVI closes with Code 1000 unless we
  // explicitly declare the format via a session_settings frame sent before
  // (or immediately after) the first audio_input message.
  //
  // We fire-and-forget a .then() on waitForOpen so the audio I/O setup
  // below can proceed in parallel — the settings arrive before any mic
  // frames because getUserMedia + AudioWorklet startup takes >50ms.
  if (socket.waitForOpen && socket.sendSessionSettings) {
    socket.waitForOpen().then(() => {
      console.log('[voice-lib/hume] Socket open — sending session_settings (linear16, 48kHz, mono)');
      try {
        socket.sendSessionSettings!({
          audio: {
            encoding: 'linear16',
            sampleRate: 48000,
            channels: 1,
          },
        });
      } catch (e) {
        console.warn('[voice-lib/hume] sendSessionSettings failed:', e);
      }
    }).catch((e) => {
      console.warn('[voice-lib/hume] waitForOpen rejected before session_settings send:', e);
    });
  } else {
    console.warn('[voice-lib/hume] SDK does not expose waitForOpen/sendSessionSettings — session_settings skipped. Upgrade hume SDK ≥0.9.');
  }

  // ── Initialize audio I/O ───────────────────────────────────────────────
  // This sets up:
  //   - Mic capture → 20ms frames → base64 PCM16 → socket.sendAudioInput()
  //   - audio_output → decode → AudioContext playback queue
  //   - AnalyserNode on both paths for frequency/volume data
  let audioIO: HumeAudioIOHandles;
  try {
    audioIO = await createHumeAudioIO({
      socket,
      inputDeviceId: opts.inputDeviceId,
      outputDeviceId: opts.outputDeviceId,
    });
    console.log('[voice-lib/hume] Audio I/O initialized (AudioWorklet mic capture, Web Audio playback)');
  } catch (err) {
    // If audio init fails, close the socket and bail
    try { socket.close(); } catch { /* ignore */ }
    throw new ConvAIError({
      code: 'HUME_AUDIO_INIT_FAILED',
      type: 'config_invalid',
      provider: 'hume',
      message: `Failed to initialize Hume audio I/O: ${err instanceof Error ? err.message : String(err)}`,
      retryable: false,
      cause: err,
    });
  }

  // Emit 'connected' after audio is ready
  opts.onStatusChange('connected');

  // ── Wire socket events to callbacks + audio playback ───────────────────
  socket.on('message', (msg: unknown) => {
    const m = msg as Record<string, unknown>;
    const type = m.type as string | undefined;
    switch (type) {
      case 'user_message':
      case 'assistant_message': {
        const text = (m.message as Record<string, unknown> | undefined)?.content as string | undefined;
        if (text) {
          opts.onMessage(type === 'assistant_message' ? 'agent' : 'user', text);
        }
        opts.onStatusChange(type === 'assistant_message' ? 'agent-speaking' : 'user-speaking');
        break;
      }
      case 'user_interruption': {
        const eventId = Number((m as Record<string, unknown>).id ?? Date.now());
        opts.onInterruption({ eventId });
        break;
      }
      case 'audio_output': {
        // *** THE FIX: actually play the audio instead of dropping it ***
        const audioData = (m as Record<string, unknown>).data as string | undefined;
        if (audioData) {
          audioIO.feedAudioOutput(audioData);
        }
        opts.onStatusChange('agent-speaking');
        break;
      }
      case 'chat_metadata':
        // First message after connect; we don't capture chat_group_id
        // back into the session handle yet. Skip for now.
        break;
    }
  });

  socket.on('error', (err: unknown) => {
    console.error('[voice-lib/hume] WebSocket error:', err);
    opts.onError(err instanceof Error ? err.message : 'Hume session error');
  });

  socket.on('close', (event?: any) => {
    console.warn(`[voice-lib/hume] WebSocket closed. Code: ${event?.code}, Reason: ${event?.reason}`);
    audioIO.destroy();
    opts.onStatusChange('idle');
  });

  return {
    end: async () => {
      audioIO.destroy();
      try {
        socket.close();
      } catch {
        // ignore
      }
    },
    changeInputDevice: async () => {
      throw new ConvAIError({
        code: 'NOT_SUPPORTED',
        type: 'config_invalid',
        provider: 'hume',
        message: 'changeInputDevice is not yet supported on the Hume backend. Requires audio pipeline rebuild.',
        retryable: false,
      });
    },
    changeOutputDevice: async () => {
      throw new ConvAIError({
        code: 'NOT_SUPPORTED',
        type: 'config_invalid',
        provider: 'hume',
        message: 'changeOutputDevice is not yet supported on the Hume backend. Requires audio pipeline rebuild.',
        retryable: false,
      });
    },
    getInputByteFrequencyData: () => audioIO.getInputByteFrequencyData(),
    getOutputByteFrequencyData: () => audioIO.getOutputByteFrequencyData(),
    getOutputVolume: () => audioIO.getOutputVolume(),
  };
}
