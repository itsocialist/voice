'use client';

/**
 * Hume EVI Audio I/O — v0.4.3.1
 *
 * Mic capture → sendAudioInput and audio_output → playback pipelines
 * for Hume EVI WebSocket sessions.
 *
 * Architecture:
 * - Mic: getUserMedia → AudioWorkletNode (960-sample frames ≈ 20ms @ 48kHz)
 *        → resample → PCM16 → base64 → socket.sendAudioInput()
 * - Playback: audio_output base64 WAV → decode PCM → AudioBuffer queue
 *             → GainNode → AnalyserNode → speakers
 * - AnalyserNode on both paths for visualization.
 *
 * Latency budget:
 * - Mic buffer: ~20ms (960 samples @ 48kHz, per Hume recommendation)
 * - Encode/resample: <1ms (sub-frame CPU work)
 * - Playback scheduling: near-zero (AudioContext time-based queue)
 * - Total added latency: ~20-25ms (comparable to ElevenLabs SDK)
 *
 * The base64 encoding is Hume's wire protocol — not optional.
 * EVI expects { type: "audio_input", data: base64PCM } and sends
 * { type: "audio_output", data: base64WAV } back.
 */

const HUME_SAMPLE_RATE = 48000;

// ── AudioWorklet processor source (inlined as data URL) ─────────────────────
// Runs on the audio rendering thread — captures 960-sample frames (~20ms)
// and posts them to the main thread. This avoids the ScriptProcessorNode's
// 4096-sample minimum buffer (85ms) and runs off the main thread.
const WORKLET_PROCESSOR_CODE = `
class HumeMicProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this._buffer = new Float32Array(960); // 20ms @ 48kHz
    this._offset = 0;
  }
  process(inputs) {
    const input = inputs[0]?.[0];
    if (!input) return true;
    let i = 0;
    while (i < input.length) {
      const remaining = this._buffer.length - this._offset;
      const toCopy = Math.min(remaining, input.length - i);
      this._buffer.set(input.subarray(i, i + toCopy), this._offset);
      this._offset += toCopy;
      i += toCopy;
      if (this._offset >= this._buffer.length) {
        this.port.postMessage({ pcm: this._buffer.slice() });
        this._offset = 0;
      }
    }
    return true;
  }
}
registerProcessor('hume-mic-processor', HumeMicProcessor);
`;

// ─── Interfaces ──────────────────────────────────────────────────────────────

interface HumeChatSocketAudio {
  sendAudioInput(message: { data: string }): void;
}

export interface HumeAudioIOHandles {
  feedAudioOutput(base64Data: string): void;
  destroy(): void;
  getInputByteFrequencyData(): Uint8Array;
  getOutputByteFrequencyData(): Uint8Array;
  getOutputVolume(): number;
}

export interface HumeAudioIOOptions {
  socket: HumeChatSocketAudio;
  inputDeviceId?: string;
  outputDeviceId?: string;
}

// ─── Helpers ─────────────────────────────────────────────────────────────────

function float32ToBase64PCM16(floatData: Float32Array): string {
  const pcm16 = new Int16Array(floatData.length);
  for (let i = 0; i < floatData.length; i++) {
    const s = Math.max(-1, Math.min(1, floatData[i]));
    pcm16[i] = s < 0 ? s * 0x8000 : s * 0x7FFF;
  }
  const bytes = new Uint8Array(pcm16.buffer);
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function base64ToArrayBuffer(base64: string): ArrayBuffer {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes.buffer;
}

/**
 * Extract raw PCM from a WAV buffer. Hume sends 48kHz mono PCM16 WAV.
 * Scans for the 'data' chunk to handle variable header sizes.
 */
function wavToFloat32(wavBuffer: ArrayBuffer): Float32Array {
  const view = new DataView(wavBuffer);
  if (wavBuffer.byteLength < 44) return new Float32Array(0);

  // Scan for 'data' chunk
  let dataOffset = 12;
  while (dataOffset < view.byteLength - 8) {
    const chunkId = String.fromCharCode(
      view.getUint8(dataOffset),
      view.getUint8(dataOffset + 1),
      view.getUint8(dataOffset + 2),
      view.getUint8(dataOffset + 3),
    );
    const chunkSize = view.getUint32(dataOffset + 4, true);
    if (chunkId === 'data') {
      dataOffset += 8;
      const sampleCount = Math.min(chunkSize / 2, (wavBuffer.byteLength - dataOffset) / 2);
      const float32 = new Float32Array(sampleCount);
      for (let i = 0; i < sampleCount; i++) {
        float32[i] = view.getInt16(dataOffset + i * 2, true) / 32768;
      }
      return float32;
    }
    dataOffset += 8 + chunkSize;
  }

  // Fallback: assume standard 44-byte header
  const sampleCount = (wavBuffer.byteLength - 44) / 2;
  if (sampleCount <= 0) return new Float32Array(0);
  const float32 = new Float32Array(sampleCount);
  for (let i = 0; i < sampleCount; i++) {
    float32[i] = view.getInt16(44 + i * 2, true) / 32768;
  }
  return float32;
}

/** Linear-interpolation resampler (mic rate → 48kHz). */
function resample(input: Float32Array, fromRate: number, toRate: number): Float32Array {
  if (fromRate === toRate) return input;
  const ratio = fromRate / toRate;
  const outLen = Math.ceil(input.length / ratio);
  const output = new Float32Array(outLen);
  for (let i = 0; i < outLen; i++) {
    const srcIdx = i * ratio;
    const lo = Math.floor(srcIdx);
    const hi = Math.min(lo + 1, input.length - 1);
    const frac = srcIdx - lo;
    output[i] = input[lo] * (1 - frac) + input[hi] * frac;
  }
  return output;
}

// ─── Main Factory ────────────────────────────────────────────────────────────

export async function createHumeAudioIO(
  options: HumeAudioIOOptions,
): Promise<HumeAudioIOHandles> {
  const { socket, inputDeviceId } = options;
  let destroyed = false;

  // ── Audio contexts ─────────────────────────────────────────────────────
  const inputCtx = new AudioContext({ sampleRate: HUME_SAMPLE_RATE });
  const outputCtx = new AudioContext({ sampleRate: HUME_SAMPLE_RATE });

  if (inputCtx.state === 'suspended') await inputCtx.resume();
  if (outputCtx.state === 'suspended') await outputCtx.resume();

  // ── Input analyser ─────────────────────────────────────────────────────
  const inputAnalyser = inputCtx.createAnalyser();
  inputAnalyser.fftSize = 256;
  const inputFreqData = new Uint8Array(inputAnalyser.frequencyBinCount);

  // ── Output chain: GainNode → AnalyserNode → destination ────────────────
  const outputAnalyser = outputCtx.createAnalyser();
  outputAnalyser.fftSize = 256;
  const outputFreqData = new Uint8Array(outputAnalyser.frequencyBinCount);

  const outputGain = outputCtx.createGain();
  outputGain.gain.value = 1.0;
  outputGain.connect(outputAnalyser);
  outputAnalyser.connect(outputCtx.destination);

  // Set output device if supported
  if (options.outputDeviceId && 'setSinkId' in outputCtx) {
    try {
      await (outputCtx as unknown as { setSinkId: (id: string) => Promise<void> })
        .setSinkId(options.outputDeviceId);
    } catch (e) {
      console.warn('[hume-audio-io] setSinkId failed:', e);
    }
  }

  // ── Mic capture via AudioWorklet ───────────────────────────────────────
  const constraints: MediaStreamConstraints = {
    audio: {
      echoCancellation: true,
      noiseSuppression: true,
      autoGainControl: true,
      channelCount: 1,
      ...(inputDeviceId ? { deviceId: { exact: inputDeviceId } } : {}),
    },
  };

  const micStream = await navigator.mediaDevices.getUserMedia(constraints);
  const micSource = inputCtx.createMediaStreamSource(micStream);
  micSource.connect(inputAnalyser);

  // Register worklet from inline source (data URL avoids external file dep)
  const blob = new Blob([WORKLET_PROCESSOR_CODE], { type: 'application/javascript' });
  const workletUrl = URL.createObjectURL(blob);
  let workletNode: AudioWorkletNode | null = null;
  let scriptNode: ScriptProcessorNode | null = null;

  try {
    await inputCtx.audioWorklet.addModule(workletUrl);
    workletNode = new AudioWorkletNode(inputCtx, 'hume-mic-processor');

    workletNode.port.onmessage = (event: MessageEvent<{ pcm: Float32Array }>) => {
      if (destroyed) return;
      const resampled = resample(event.data.pcm, inputCtx.sampleRate, HUME_SAMPLE_RATE);
      const base64 = float32ToBase64PCM16(resampled);
      try {
        socket.sendAudioInput({ data: base64 });
      } catch { /* socket closed */ }
    };

    // Connect: mic → analyser → worklet (worklet output is silence)
    inputAnalyser.connect(workletNode);
    // Worklet needs a destination connection to stay alive
    const silenceGain = inputCtx.createGain();
    silenceGain.gain.value = 0;
    workletNode.connect(silenceGain);
    silenceGain.connect(inputCtx.destination);
  } catch {
    // AudioWorklet not supported (older browsers) — fall back to ScriptProcessor
    console.warn('[hume-audio-io] AudioWorklet unavailable, falling back to ScriptProcessor (~85ms buffer)');
    scriptNode = inputCtx.createScriptProcessor(4096, 1, 1);
    scriptNode.onaudioprocess = (event) => {
      if (destroyed) return;
      const inputData = event.inputBuffer.getChannelData(0);
      const resampled = resample(inputData, inputCtx.sampleRate, HUME_SAMPLE_RATE);
      const base64 = float32ToBase64PCM16(resampled);
      try {
        socket.sendAudioInput({ data: base64 });
      } catch { /* socket closed */ }
    };
    inputAnalyser.connect(scriptNode);
    const muteGain = inputCtx.createGain();
    muteGain.gain.value = 0;
    scriptNode.connect(muteGain);
    muteGain.connect(inputCtx.destination);
  } finally {
    URL.revokeObjectURL(workletUrl);
  }

  // ── Playback queue ─────────────────────────────────────────────────────
  let nextPlayTime = 0;

  function feedAudioOutput(base64Data: string): void {
    if (destroyed) return;

    const wavBuffer = base64ToArrayBuffer(base64Data);
    const float32 = wavToFloat32(wavBuffer);
    if (float32.length === 0) return;

    const audioBuffer = outputCtx.createBuffer(1, float32.length, HUME_SAMPLE_RATE);
    audioBuffer.getChannelData(0).set(float32);

    const source = outputCtx.createBufferSource();
    source.buffer = audioBuffer;
    source.connect(outputGain);

    const now = outputCtx.currentTime;
    const startTime = Math.max(now, nextPlayTime);
    source.start(startTime);
    nextPlayTime = startTime + audioBuffer.duration;
  }

  // ── Destroy ────────────────────────────────────────────────────────────
  function destroy(): void {
    if (destroyed) return;
    destroyed = true;

    micStream.getTracks().forEach(t => t.stop());

    try { workletNode?.disconnect(); } catch { /* */ }
    try { scriptNode?.disconnect(); } catch { /* */ }
    try { micSource.disconnect(); } catch { /* */ }
    try { inputAnalyser.disconnect(); } catch { /* */ }
    try { outputGain.disconnect(); } catch { /* */ }
    try { outputAnalyser.disconnect(); } catch { /* */ }

    inputCtx.close().catch(() => { /* */ });
    outputCtx.close().catch(() => { /* */ });
  }

  return {
    feedAudioOutput,
    destroy,
    getInputByteFrequencyData(): Uint8Array {
      inputAnalyser.getByteFrequencyData(inputFreqData);
      return inputFreqData;
    },
    getOutputByteFrequencyData(): Uint8Array {
      outputAnalyser.getByteFrequencyData(outputFreqData);
      return outputFreqData;
    },
    getOutputVolume(): number {
      outputAnalyser.getByteFrequencyData(outputFreqData);
      if (outputFreqData.length === 0) return 0;
      let sum = 0;
      for (let i = 0; i < outputFreqData.length; i++) sum += outputFreqData[i];
      return (sum / outputFreqData.length) / 255;
    },
  };
}
