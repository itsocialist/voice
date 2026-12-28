# Changelog

## Unreleased

### Changed
- **New ElevenLabs agents require authentication.** `createConvAIAgent()` and
  `resolveUniversalAgent()` now set `platform_settings.auth.enable_auth`. Sessions must start with
  the returned `signedUrl` or `conversationToken`, which the hook and route handlers already use.
  Code that connects with a bare agent ID must switch to `getSignedUrl(agentId)`.

## 0.4.8 — 2026-06-13

### Added
- **`sendUserMessage(text)` on `useVoiceDuplex` / `useConversation`** (RQ-16). Surfaces
  the ElevenLabs SDK's `sendUserMessage` so an app can drive the agent on its OWN clock —
  inject a message that triggers an agent turn. Built for an "interrupter" training drill:
  neither backend exposes native talk-over-the-user, so the consumer runs a timer that pokes
  a droning opponent persona to keep talking / cut back in. Added to the `SessionAdapter`
  interface (optional) and the ElevenLabs session adapter; Hume omits it (no-op) since EVI
  has no equivalent trigger. Forwarded through `useConversation`'s result. Additive, no
  behavior change to existing sessions.


## 0.4.7 — 2026-06-12

### Fixed
- **Hume EVI session: full audio I/O** (RQ-15). The 0.4.6 adapter was the
  v0.4.3 structural scaffold: it connected and wired callbacks but never
  captured mic audio (no `sendAudioInput`) and dropped `audio_output`
  frames unplayed — sessions opened a chat and starved to
  INACTIVITY_TIMEOUT. The session now uses `hume-audio-io` (shipped dormant
  in 0.4.6): AudioWorklet 20ms mic frames → base64 PCM16 →
  `sendAudioInput`, `audio_output` → gapless Web Audio playback, analyser
  nodes on both paths, ScriptProcessor fallback. `session_settings`
  (linear16/48kHz/mono) is sent on socket open — EVI closes Code 1000 for
  raw PCM without it. `hume` added to tsup externals.
  Verified: hard-conversations fake-mic E2E + console markers on BOTH dev
  and production Next.js builds.



## v0.4.6 — 2026-06-11

**Fixed (RQ-12, fixes #1):** `getSignedUrlWithOverrides` now works against the current
ElevenLabs API. It was POSTing an override payload to `get_signed_url` (405 Method Not
Allowed); the live endpoint is `GET get-signed-url?agent_id=…` with no body. Per-session
overrides now return SDK-shaped on the result (`overrides: ConvAIClientOverrides`) for
routes to forward; `openElevenLabsSession` applies `data.overrides` at `startSession`
(transmitted as `conversation_initiation_client_data`).

**Added (RQ-12):** `ConvAIAgentConfig.enableOverrides` — `createConvAIAgent` /
`resolveUniversalAgent` create agents with `platform_settings.overrides` permissions
(prompt, first_message, tts.voice_id) so per-session overrides are honored.

**Behavioral note:** llm model/temperature/maxTokens and VAD are NOT per-session
overridable by ElevenLabs — configure them on the base agent. The old surface silently
implied otherwise.

**Fixed (RQ-13, fixes #2):** published dist no longer carries `/* webpackIgnore: true */`
on the optional `import('hume')` — Next.js/Turbopack consumers build clean without
patch-package workarounds. (`@vite-ignore` retained.)

Versions 0.4.4/0.4.5 were burned by unpublished local tarballs and are skipped.

All notable changes to `@itsocialist/voice` are documented here.

Format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).
Versioning follows [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

---

## [Unreleased]

---

## [0.4.3] — 2026-05-13

### Summary

Provider-aware `useConversation` — Hume EVI 3 is now reachable from React
in addition to the server side. Same hook, same `UseConversationResult`
interface; the agent route's `backend` field decides which session adapter
runs. Implements the Option-2 dispatch the SDK design review recommended
and the v0.3.3 server-side abstraction telegraphed.

**Implementation route taken**: dropped the `@elevenlabs/react`
`useConversation()` sub-hook coupling that v0.4.2 had, switched to
`@elevenlabs/client`'s imperative `Conversation.startSession()` API
(already a transitive dep). React's rules-of-hooks block conditional
sub-hooks; imperative SDK calls inside `useEffect`/`useCallback` are
free to dispatch. Hume's `hume` SDK is added as an optional peer dep,
lazy-imported only when `backend: 'hume'` is in play.

See `development/rfc-v0.4.3-provider-aware-useConversation.md` for the
full design context and the 10-step implementation plan this followed.

### Added

- **`react/sessions/` module** — backend-agnostic adapter layer:
  - `types.ts` — `ConversationSession` interface, `OpenSessionOptions`,
    `OpenSessionCallbacks`, `ConvAIRouteResponse` (the agent route
    response shape, now with an optional `backend` field).
  - `elevenlabs-session.ts` — `openElevenLabsSession()` adapter. Calls
    `Conversation.startSession()` from `@elevenlabs/client` directly.
    Preserves the v0.2.1 WebRTC initial-mic-track audio-constraints fix
    (COE-S11-001 follow-up) verbatim.
  - `hume-session.ts` — `openHumeSession()` adapter. Lazy-loads the
    `hume` SDK, parses `config_id` + `access_token` from the wss URL the
    server-side Hume backend produced, calls
    `client.empathicVoice.chat.connect()`. Throws `ConvAIError` with
    `code: 'HUME_SDK_NOT_INSTALLED'` when the optional peer dep is missing.
  - `dispatch.ts` — `openSession()` switches on `data.backend` and
    instantiates the right adapter (lazy `import('./hume-session')`
    keeps the Hume SDK out of bundles for ElevenLabs-only consumers).

- **`backend` field on the Next ConvAI route response** — the default
  bundled handler returns `'elevenlabs'` (hard-wired today; a backend-aware
  `createConvAIHandler({ backend })` factory lands in v0.4.4). Consumers
  writing custom Hume routes return `{ backend: 'hume', agent_id, signed_url }`
  and the React hook automatically dispatches to the Hume adapter.

- **`hume` as optional peer dependency** (`peerDependencies` entry plus
  `peerDependenciesMeta.hume.optional = true`). Consumers using only
  ElevenLabs ConvAI don't need to install it; consumers using Hume from
  React install it via `npm install hume` and the lazy import succeeds.

### Changed

- **`useConversation` / `useVoiceDuplex` internals refactored** — no longer
  call `@elevenlabs/react`'s `useConversation()` sub-hook. The public
  `UseConversationResult` interface is **unchanged byte-for-byte from
  v0.4.2**: every field (`status`, `isSpeaking`, `agentVolume`, `error`,
  `micPermission`, `lastInterruptionAt`, `start`, `stop`, `changeInputDevice`,
  `changeOutputDevice`, `getInputByteFrequencyData`,
  `getOutputByteFrequencyData`) keeps the same signature and semantics.

- **`VoiceDuplexProvider`** is now a pass-through component
  (`<>{children}</>`). It no longer wraps `@elevenlabs/react`'s
  `ConversationProvider` — that React context is no longer needed once
  the sub-hook is gone. The component remains exported for back-compat;
  marked `@deprecated since v0.4.3 — no longer functionally required.
  Retained for back-compat; will be removed in v1.0.0.`

### Known limitations (Hume React adapter, v0.4.3)

These two will close in v0.4.3.1 once we have live Hume creds to verify
against. Neither blocks the empathic-axis use case SpeakerHero is wiring up.

- **Frequency-data plumbing**: `getInputByteFrequencyData` /
  `getOutputByteFrequencyData` return empty arrays during Hume sessions.
  This means `<VoiceWaveform>`, `<VoiceMeter>`, `useInputBands`,
  `useOutputBands`, `useInputLevel`, `useOutputLevel` show flat/zero
  output for Hume but work correctly for ElevenLabs sessions. Requires
  wiring our own Web Audio AnalyserNode against Hume's MediaStreams.

- **Mid-session device switching**: `conv.changeInputDevice(...)` /
  `changeOutputDevice(...)` throw `ConvAIError { code: 'NOT_SUPPORTED' }`
  on the Hume backend. The Hume SDK doesn't expose track replacement
  through a public API; closing the session and reconnecting is the
  current workaround.

### SpeakerHero migration

**Zero code changes required.** The ElevenLabs path is byte-for-byte
the same — same hook, same return shape, same WebRTC mic-constraints fix.
The verification gate at the bottom of the RFC manually checked the
ElevenLabs flow against a /tmp consumer build before tagging.

To opt into Hume from React: install `hume` (`npm install hume`), wire
a custom POST route that uses `createConvAI({ backend: hume({...}) })`
server-side and returns `{ backend: 'hume', agent_id, signed_url }`.
The same `useVoiceDuplex({ ... })` call in your component will dispatch
to the Hume adapter automatically.

---

## [0.4.2] — 2026-05-13

### Summary

FFT visualization helpers + components. Filed in response to SpeakerHero's
2026-05-13 ask (`development/requests/speakerhero-2026-05-13-fft-viz.md`).
The raw `getInputByteFrequencyData` / `getOutputByteFrequencyData` primitives
exposed since v0.1.0 were too low-level for app authors to wire into a
waveform UI without painful manual rAF + canvas plumbing. This release adds
both layers the request proposed: normalized helper hooks and drop-in
components.

Fully additive — no breaking changes. SpeakerHero on `^0.4.0` auto-picks
this up.

### Added

**FFT visualization hooks** in `@itsocialist/voice/react`:

- **`useInputLevel(conv, { smoothing? })`** — 0–1 RMS volume scalar of the
  microphone input. Replaces the binary 0/1 `agentVolume` quirk for "is
  the user speaking" UI. Exponentially smoothed across rAF frames
  (default smoothing 0.7).

- **`useOutputLevel(conv, { smoothing? })`** — same for the agent's audio
  output. Useful for "agent is currently speaking" indicators.

- **`useInputBands(conv, count, { smoothing? })`** — Float32Array of N
  log-spaced frequency band magnitudes (0–1 normalized) across the
  100Hz–8kHz human-voice range. For bar-chart / equalizer-style UIs.

- **`useOutputBands(conv, count, { smoothing? })`** — same for the agent's
  audio output.

Each hook drives its own `requestAnimationFrame` loop only while mounted.
Buffers are pre-allocated and reused; only the band snapshot allocates a
fresh Float32Array per frame (so React sees a new identity for re-render).

**Drop-in components** in `@itsocialist/voice/react`:

- **`<VoiceWaveform conv source bands={24} barColor gapPx minHeightPx />`** —
  log-spaced bar visualizer. Renders plain `<div>` bars with CSS height
  transforms (no canvas; simpler API, good enough for ~24 bands at 60fps).
  Drop in next to any `useConversation` / `useVoiceDuplex` result.

- **`<VoiceMeter conv source variant fillColor trackColor />`** —
  single-value volume meter. Default horizontal; pass `variant="vertical"`
  for vertical. Accessible: `role="meter"` with `aria-valuenow` reflecting
  the current level.

### Usage

```tsx
import { useConversation, VoiceWaveform, VoiceMeter, useInputLevel } from '@itsocialist/voice/react';

function CoachUI() {
  const conv = useConversation({ buildConfig: ... });
  const userLevel = useInputLevel(conv); // 0–1, smoothed

  return (
    <>
      <button onClick={conv.start}>Start</button>

      {/* Agent audio bars */}
      <VoiceWaveform conv={conv} source="output" bands={24} barColor="#0af" />

      {/* User mic level meter */}
      <VoiceMeter conv={conv} source="input" />

      {/* Or use the helper hook directly */}
      <p>Talking: {userLevel > 0.05 ? 'yes' : 'no'}</p>
    </>
  );
}
```

### Internal notes

The log-spaced band aggregation uses an exponential bin distribution
(`exp(logMin + (i/N) * (logMax - logMin))`) — adjacent bands have similar
perceptual loudness contrast, which is what human ears actually resolve.
A linear-frequency variant could be added later via an option, but log is
the default people want for voice visualization.

Components intentionally render plain `<div>` rather than canvas. For
higher-performance use (hundreds of bands, smooth 60fps animation), drop
to `useInputBands` directly and render to your own canvas.

---

## [0.4.1] — 2026-05-13

### Summary

Test-hygiene patch. Fixes 3 vitest failures that have been silently passing
through CI since the v0.3.2 router refactor (CI was using
`continue-on-error: true` on the vitest step). No runtime behavior change.

### Fixed

- **3 failing `next-handlers.test.ts` tests** now pass. Root cause: the v0.3.2
  Next TTS handler added `?stream=1` query-param parsing via `new URL(request.url)`,
  but the test fixture's `makeRequest()` helper didn't set `url`, causing
  `new URL(undefined)` to throw "Invalid URL". The handler caught that as a 500.
  Fixture now supplies a default URL.

- **Test fixture cleanup** — `makeRequest()` returns `Request`-shaped objects
  instead of casting to `import('next/server').NextRequest` (which had been
  failing the standalone `tsc --noEmit` check since the package layout change).

### Changed

- **CI vitest step now blocks the build** (`continue-on-error: false`). Failures
  are real failures again. Coverage is still thin (3 test files, 27 tests);
  v0.4.3 adds ConvAI client + hook + Hume backend tests.

- **CI smoke tests extended to the v0.4.0 surface**. The pre-existing
  ESM/CJS/deep-imports smoke pattern now also exercises `createConvAI`,
  `elevenlabs()` factory, `hume()` factory, `startConvAISession` /
  `endConvAISession` standalone verbs, `getProviderStatus()` non-throw,
  and `ConvAIError` shape. A regression in any v0.3.x or v0.4.0 export now
  fails the build.

---

## [0.4.0] — 2026-05-13

### Summary

Major-cycle release. Two coordinated landings: **Hume EVI 3 as the second
ConvAI backend** (the strategic anchor — the empathy axis for sales-sim use
cases) and **hard removals of the three deprecations that lived through
v0.3.x with one-cycle back-compat**. The Hume implementation satisfies one
v1.0 gate (every public abstraction now has at least one second impl).

### Added

- **`hume({ apiKey?, secretKey?, useAccessToken?, apiBaseUrl? })` backend** —
  implementing the `ConvAIBackend` interface shipped in v0.3.3.

  Wire it via either pattern:

  ```ts
  import { createConvAI, hume } from '@itsocialist/voice';

  const convai = createConvAI({
    backend: hume({
      apiKey: process.env.HUME_API_KEY,
      secretKey: process.env.HUME_SECRET_KEY,
    }),
  });

  const handle = await convai.startSession({
    config: {
      agent: { systemPrompt, firstMessage, voiceId: 'ITO', agentName: 'Coach' },
      llm: { model: 'claude-sonnet-4', temperature: 0.7 },
    },
  });

  // handle.signedUrl is the wss:// URL to connect with.
  ```

  Implementation calls Hume's REST API directly (`POST /v0/evi/configs`,
  `POST /oauth2-cc/token`). No `hume` npm SDK dependency added — voice-lib
  keeps its "no runtime deps beyond @elevenlabs/*" posture.

  **Mapping notes** (Hume's API differs from ElevenLabs ConvAI in several
  load-bearing ways):

  - `agentId` ↔ Hume `config_id` (versioned — exposed via `_ctx.configVersion`)
  - No signed-URL handshake step. The `wss://api.hume.ai/v0/evi?access_token=...&config_id=...`
    URL with the OAuth access token *is* the credential.
  - No `first_message` field on Hume — maps to `event_messages.on_new_chat.text`
  - No per-session emotion-direction knob — `tts.suggestedAudioTags` is
    silently ignored on Hume (different emotion model: bake into voice's
    `description` or system prompt).
  - LLM provider auto-inferred from model name prefix (`gpt-*` → OPEN_AI,
    `claude-*` → ANTHROPIC, `gemini-*` → GOOGLE, `grok-*` → X_AI, etc).
    Models not matching a prefix fall back to `CUSTOM_LANGUAGE_MODEL`.
  - **Session resume is real** (Hume supports it via `chat_group_id`).
    Capture `chat_group_id` from the server's first `chat_metadata` WS
    message and stuff it into `handle._ctx.chatGroupId` before calling
    `convai.resumeSession(handle)` to reconnect with conversational state.
  - **Concurrent connection caps are low** on Hume's paid plans
    (1 free / 5 starter / 10 pro / 20 scale). Hitting it returns
    `ConvAIError { type: 'rate_limit', retryable: true, code: 'HUME_CONCURRENT_LIMIT' }`.

- **Hume types exported**: `HumeBackendOptions`.

- **`ConvAIProviderId` already supported `'hume'`** since v0.3.4 (type slot
  reserved); it now has a real implementation behind it.

### Removed (one-cycle deprecations from v0.3.x expire)

- **Flat `ConvAIAgentConfig` / `ConvAISessionOverrides` shape removed**.
  v0.2.x → v0.3.0 introduced the nested shape with one-cycle back-compat;
  v0.4.0 cuts it. Calls like `createConvAIAgent({ systemPrompt, firstMessage,
  voiceId, agentName, modelId, ... })` are now compile-time errors. Use the
  nested shape:
  ```ts
  createConvAIAgent({
    agent: { systemPrompt, firstMessage, voiceId, agentName },
    llm: { model: 'gpt-4o-mini' },
    tts: { modelId: 'eleven_flash_v2_5' },
    vad: { type: 'server_vad', silenceDurationMs: 400 },
    session: { maxDurationSeconds: 1200 },
  });
  ```
  Type aliases `ConvAIAgentConfigNested` and `ConvAISessionOverridesNested`
  retained for v0.3.x import compat; they now point at the canonical shapes.

- **`ConvAITurnDetection.silence_duration_ms` removed** (snake_case wire-leak
  fix from v0.3.1). Use `silenceDurationMs`.

- **`TTSStreamResponse.stream` removed** (deprecated v0.3.2 alongside the
  introduction of `chunks: AsyncIterable<Uint8Array>` + `toReadableStream()`).
  Use either of those instead.

### Behavior changes

- **Next.js ConvAI route handler now rejects flat-shape POST bodies**. The
  `body.agent.{systemPrompt,firstMessage,voiceId}` nested fields are required;
  flat top-level fields produce `400 agent.systemPrompt is required` errors.

See [BREAKING.md](./BREAKING.md) for the full migration walk-through.

### Internal

- All deprecation-warning runtime infrastructure removed (`warnOnce` helper,
  `normalizeConfig`, `normalizeOverrides`, `readSilenceDurationMs`). The
  client codebase is materially smaller and there are no console.warn flags
  firing for valid usage.

---

## [0.3.4] — 2026-05-13

### Summary

Tiny prep release ahead of v0.4. Telegraphs the planned multi-backend
ConvAI direction in the type system and README before the actual
implementations land. Zero runtime change — every existing call site
continues to behave identically.

### Changed

- **`ConvAIProviderId` widened** from `'elevenlabs'` to
  `'elevenlabs' | 'hume' | 'cartesia-line' | 'openai-realtime'`. The
  three new values are forward-looking — they reserve type-system slots
  for the planned v0.4+ ConvAI backend implementations. Calling
  `createConvAI({ backend: hume({...}) })` won't work yet (`hume()`
  factory doesn't exist), but the `ConvAISessionHandle.backend` field
  type now documents the trajectory and IDE autocomplete shows the
  planned targets.

  This is type-widening only — every existing v0.3.x usage stays valid.
  Consumers narrowing on `handle.backend === 'elevenlabs'` continue to
  work; the type just gives them more options to switch on later.

### Added

- **README provider table now lists Hume EVI 3** alongside Cartesia Line
  and OpenAI Realtime in a "Planned multi-backend ConvAI (v0.4+)"
  section. Documents which backend is the v0.4.0 anchor (Hume — strongest
  fit for the stated human-likeness > latency > cost goal hierarchy) and
  which are queued for v0.5+.

### Notes

  The Hume anchor for v0.4.0 is reversible — if SpeakerHero's needs shift
  the priority axis (e.g., latency becomes #1, which would favor Cartesia
  Line at ~40-90ms TTFA), the type slot is already in place to swap which
  backend ships first. The decision is recorded in
  `development/ship-plan-v0.3.0.core.md` (now at v3 in context-mesh) and
  not locked into code anywhere yet.

---

## [0.3.3] — 2026-05-13

### Summary

Three landings: README rewrite (Workstream A leftover from v0.3.0), barge-in
API on `useConversation` (consumer-flagged table-stakes), and the ConvAI
backend abstraction skeleton (Workstream C — locks provider-neutral naming
before Hume EVI 3 lands in v0.4). All three are additive — no breaking
changes in this release.

### Added

- **Full README rewrite** — reflects the v0.3.x public surface. Documents
  the nested config shape, `ELEVENLABS_MODELS` presets, `AsyncIterable`
  streaming, `getProviderStatus()` non-throw semantics, ConvAI lifecycle
  patterns (ephemeral vs universal+overrides), barge-in API, and the new
  backend abstraction. Removes stale v0.1.0/v0.2.0 caveats. Banner now
  lists all six TTS providers including Cartesia and Deepgram.

- **Barge-in API on `useConversation` / `useVoiceDuplex`:**
  - `onInterruption?: (event: { eventId: number }) => void` option —
    fires when ElevenLabs' server-side VAD detects the user has spoken
    while the agent is mid-response. Passthrough from the SDK's
    `onInterruption` callback.
  - `lastInterruptionAt: number | null` on the result — timestamp (ms
    since epoch) of the most recent interruption event, or `null` if
    none this session. Resets on `start()`. Useful for UI flashes
    without needing a separate state variable.

- **ConvAI backend abstraction (Workstream C skeleton):**
  - `ConvAIBackend` interface — `{ id, startSession, resumeSession?, endSession }`
  - `ConvAISessionHandle` — opaque session token returned by `startSession`
  - `ConvAISessionStartOpts` — `{ config? | agentId? + overrides? }` modes
  - `ConvAIClient` — aggregate API returned by `createConvAI()`
  - `createConvAI({ backend })` factory — Vercel AI SDK-style provider pattern
  - `elevenlabs({ apiKey? })` — the only backend implementation in v0.3.3.
    Delegates to existing v0.2.x `createConvAIAgent` / `resolveUniversalAgent` /
    `getSignedUrlWithOverrides` / `deleteConvAIAgent` / `getSignedUrl`
    under the hood. No runtime behavior change.
  - Provider-neutral standalone verbs: `startConvAISession`,
    `resumeConvAISession`, `endConvAISession` — operate against a default
    backend (ElevenLabs by default; override with `setDefaultConvAIBackend`).

  Existing v0.2.x function exports remain primary — nothing is deprecated
  yet. The new abstraction is additive; consumers can adopt at their pace.
  When Hume EVI 3 lands as the second backend in v0.4, this skeleton is
  what makes it a one-import swap (`backend: hume({...})`).

### Architecture notes

  The expert review explicitly recommended this provider-object pattern
  over a string-discriminator `backend: 'elevenlabs' | 'hume'` field —
  string discriminators break when auth shapes diverge across providers
  (Hume session-resume tokens, OpenAI Realtime ephemeral keys). The
  `ConvAIBackend` interface composes; a string field forces switch
  statements at every call site.

  `resumeSession` semantics differ per backend: ElevenLabs treats it as
  "re-fetch a signed URL for the same agent" (signed URLs expire ~15
  minutes). Hume EVI 3 will use it for true session resume with carried
  conversational state. OpenAI Realtime may not support it at all (returns
  the handle unchanged via the default `createConvAI` shim).

---

## [0.3.2] — 2026-05-12

### Summary

Workstream B slice 2 — finishes the surface-cleanup work started in v0.3.1.
Five changes bundled, all with one-cycle backward compat or non-breaking
widening. Closes the consultant-flagged "fake streaming" critique (the
router and Cartesia/Deepgram providers no longer pretend to stream when
they don't) and unlocks fully-configured profiles that target only a
subset of providers.

The remaining consultant-flagged Workstream B item — barge-in /
interruption API on `useConversation` — defers to v0.3.3, which will
also begin Workstream C (multi-backend ConvAI abstraction skeleton).

### Added

- **`supportsStreaming?: boolean` on `TTSProvider`** — truth-flag the
  router honors. ElevenLabs is the only provider with real incremental
  streaming today (`supportsStreaming: true`). Cartesia, Deepgram, Fish,
  OpenAI are `false` until their WebSocket/SSE endpoints get wired up.

- **`TTSStreamResponse.chunks: AsyncIterable<Uint8Array>`** — canonical
  streaming shape from v0.3.2+. Compose with `for await (const chunk of
  result.chunks)`. Modern runtimes implement AsyncIterable on
  ReadableStream, so this is the same underlying object — just typed
  for composability across SDKs (Anthropic / OpenAI / Vercel AI all use
  AsyncIterable as canonical).

- **`TTSStreamResponse.toReadableStream()`** — adapter when you need a
  Web ReadableStream (e.g. for `new Response(stream)`).

- **`/api/tts?stream=1`** — Next handler now reachable for streaming.
  Returns the audio stream directly as the response body with
  `Transfer-Encoding: chunked`. Headers expose `X-TTS-Provider` and
  `X-Voice-Name`. Without `stream=1`, the buffered path is unchanged.

### Changed

- **`getProviderStatus()` no longer throws** when no providers are
  configured. Returns `{ primary: null, available: [], fallbacks: [] }`.
  Safe to call from health-check routes. The Next `GET /api/tts`
  handler always returns HTTP 200 with the status JSON.

- **`VoiceProfile` provider fields widened to optional**: `elevenlabsVoiceId`,
  `fishModelId`, `openaiVoice`, `elevenlabsSettings`, `fishSettings`,
  `gender`, `ageRange`. You can now register a profile that only targets
  one provider (e.g. Cartesia-only) without filling in placeholder data
  for the rest. If you route a request to a provider whose required ID
  is missing on the profile, the provider throws a clear error message
  pointing at the missing field. Defaults applied where reasonable
  (e.g. OpenAI falls back to `'nova'` voice when `openaiVoice` is unset).

- **`TTSProviderStatus.primary` is now `TTSProviderName | null`** — was
  required `TTSProviderName` in v0.2.x/v0.3.0. Updates any code reading
  `status.primary` and assuming non-null.

### Removed

- **`synthesizeStream` removed from Cartesia and Deepgram providers**.
  The previous implementations hit the same buffered endpoints as
  `synthesize()` (`/tts/bytes`, `/v1/speak`) and returned the response
  body — which gave the appearance of streaming without incremental
  delivery. Real Cartesia + Deepgram streaming requires their WebSocket
  endpoints, deferred to a future release. When `synthesizeSpeechStream`
  is called and the chosen provider doesn't support real streaming, the
  router falls back to wrapping `synthesize()` output in a one-chunk
  ReadableStream and emits a loud warning so consumers know they're not
  getting sub-second TTFA.

### Deprecated (one-cycle back-compat, removed in v0.4.0)

- **`TTSStreamResponse.stream`** — use `chunks` (AsyncIterable) or
  `toReadableStream()` instead. Still populated in v0.3.x.

---

## [0.3.1] — 2026-05-12

### Summary

Workstream B surface-cleanup, slice 1: config shape subdivision,
camelCase wire-leak fix on `turnDetection`, and the `ConvAIError`
taxonomy refactor recommended by the API/SDK design review. All three
are technically breaking but bundled into a single release with one-cycle
backward compatibility (deprecation warnings, not hard errors) so
consumers can migrate at their own pace before v0.4.0.

The v0.3.x cycle continues — Workstream B slice 2 (VoiceProfile
symmetry, `getProviderStatus` non-throw, real streaming, barge-in API)
ships in v0.3.2.

### Added

- **Nested `ConvAIAgentConfig` shape** — canonical from v0.3.1+:
  ```ts
  {
    agent: { systemPrompt, firstMessage, voiceId, agentName },
    llm?: { model, temperature, maxTokens },
    tts?: { modelId, stability, similarityBoost, expressiveMode, suggestedAudioTags },
    vad?: { type, silenceDurationMs, threshold },
    session?: { maxDurationSeconds, timeoutMs },
  }
  ```
  Subdivided into five concern groups (agent / llm / tts / vad / session)
  to keep the config from becoming a kitchen-sink. v0.2.x flat shape
  still accepted on input with a one-time deprecation warning per
  process. Public type is a union: `ConvAIAgentConfigNested | ConvAIAgentConfigFlat`.

- **`ConvAITurnDetection.silenceDurationMs`** — camelCase alternative
  to the snake-case `silence_duration_ms` wire field (which leaked
  through from the ElevenLabs API shape). Both accepted; snake-case
  emits a deprecation warning. Snake-case removed in v0.4.0.

- **`ConvAIError` carries `type`, `retryable`, `retryAfterMs`, `cause`** —
  richer taxonomy for retry-routing and provider-neutral error handling.
  `type` is the canonical category axis (`'auth' | 'rate_limit' |
  'upstream_unavailable' | 'upstream_invalid' | 'config_invalid' |
  'session_expired' | 'timeout'`). When upstream returns `Retry-After`,
  the header is parsed into `retryAfterMs`. `cause` is populated when
  the error wraps an underlying exception.

  Legacy `code` field preserved unchanged — existing
  `err.code === 'ELEVENLABS_UNAVAILABLE'` catch blocks still work. Both
  the v0.2.x positional constructor (`new ConvAIError(code, message, status?)`)
  and the new options-object constructor are supported.

- **Public exports** — `ConvAIAgentConfigNested`, `ConvAIAgentConfigFlat`,
  `ConvAIAgentIdentity`, `ConvAITTSConfigGroup`, `ConvAISessionPolicy`,
  `ConvAISessionOverridesNested`, `ConvAISessionOverridesFlat`,
  `ConvAIErrorType`, `ConvAIProviderId`, `ConvAILegacyCode`,
  `ConvAIErrorDetails`.

### Changed

- **`ConvAIAgentRouteBody`** is now a type alias for `ConvAIAgentConfig`
  (the union of nested and flat). The Next ConvAI route handler passes
  the body straight through to `createConvAIAgent` after light required-field
  validation; both shapes work in the route body.

- **Next ConvAI handler HTTP status mapping** now reads `error.type`
  (the canonical retry-routing axis):
  - `type: 'auth'` → 500
  - `type: 'upstream_unavailable'` → 503
  - `type: 'rate_limit'` → 429
  - `type: 'config_invalid'` → 400
  - default → `error.status ?? 500`

  Response body includes `code`, `type`, and `retryable` so consumers
  can act on the new fields without parsing strings.

- **`tsconfig.json`** target/lib bumped to ES2022 (was ES2020) to
  enable `Error(message, { cause })` constructor support. Built output
  remains broadly compatible — esbuild downlevels where needed.

### Deprecated (one-cycle back-compat, removed in v0.4.0)

- **Flat-shape config input** on `createConvAIAgent`, `resolveUniversalAgent`,
  `getSignedUrlWithOverrides`. Emits one warning per process keyed
  per call-site. Migrate to nested shape.

- **`ConvAITurnDetection.silence_duration_ms`** — rename to
  `silenceDurationMs`.

### Migration notes

For consumers staying on v0.2.x flat shape:
```ts
// v0.2.x — still works in v0.3.1, deprecation warning at runtime:
await createConvAIAgent({
  systemPrompt, firstMessage, voiceId, agentName,
  modelId: 'eleven_flash_v2_5',
  llm: { model: 'gpt-4o-mini' },
  turnDetection: { type: 'server_vad', silence_duration_ms: 400 },
});
```

For consumers adopting the nested shape:
```ts
// v0.3.1+ canonical:
await createConvAIAgent({
  agent: { systemPrompt, firstMessage, voiceId, agentName },
  llm: { model: 'gpt-4o-mini' },
  tts: { modelId: ELEVENLABS_MODELS.FLASH_V2_5 },
  vad: { type: 'server_vad', silenceDurationMs: 400 },
  session: { maxDurationSeconds: 1200 },
});
```

See [BREAKING.md](./BREAKING.md) for the full migration path.

---

## [0.3.0] — 2026-05-12

### Summary

Foundational release — moves the package from shipping raw TypeScript source
(`main: ./src/index.ts`) to a pre-built dual ESM + CJS `dist/` with
`.d.ts` / `.d.cts` types and a conditional `exports` map. v0.2.x worked in
Next.js only (which compiles dependencies); v0.3.0 works in any modern
JavaScript runtime — Node ESM/CJS, Vite SSR, Bun, Cloudflare Workers, Deno
(via npm:), Remix, Astro, plain bundlers.

**Public API is unchanged** — every exported function, type, component, and
hook from v0.2.4 still exports from v0.3.0 with the same signature. Only the
resolution mechanism changed.

This is the foundation slice of the v0.3.x cycle. Subsequent v0.3.x releases
will add the surface-cleanup workstream (config subdivision, error taxonomy
refactor, camelCase normalization, real streaming, barge-in API) and the
multi-backend ConvAI abstraction skeleton.

See [BREAKING.md](./BREAKING.md) for migration notes.

### Changed

- **Build pipeline**: `tsup` replaces `tsc` for the distribution build. Emits
  `dist/index.{js,cjs,d.ts,d.cts}` plus `dist/next/*` and `dist/react/index.*`
  in both ESM and CJS formats. Source maps are intentionally disabled — they
  would reference `../src/*.ts` paths that aren't shipped.

- **`package.json`** now declares `"type": "module"` with explicit `main`,
  `module`, `types`, and a full conditional `exports` map. Deep imports
  documented in the README (`./next/tts-handler`, `./next/stt-handler`,
  `./next/convai-handler`, `./next`, `./react`) all resolve as expected
  from both ESM and CJS consumers.

- **`files` whitelist** simplified to `dist/`, the three docs (`README.md`,
  `CHANGELOG.md`, `BREAKING.md`), and `agent.md`. Previous versions shipped
  raw `src/`, `next/`, `react/` source — those are no longer in the tarball.

- **React peer dependency** capped at `>=18 <20`. v0.2.x's `>=18.0.0` would
  silently accept React 20+ without us having tested against it.

- **CI workflow** added at `.github/workflows/ci.yml`. Runs on push/PR to
  `main` across Node 20.x and 22.x. Steps: typecheck, build, verify all
  expected `dist/` files emitted, verify server entry has no React in its
  module graph, ESM + CJS + deep-import smoke tests, vitest.

### Fixed

- Server entry (`dist/index.{js,cjs}`) is now verified clean of React imports
  by a CI check. Earlier versions had no enforcement preventing accidental
  React leakage into the server module graph.

---

## [0.2.4] — 2026-05-12

### Summary

Ships SpeakerHero RQ-12 — exposing the ConvAI LLM model so consumers can pick
something faster than ElevenLabs' default. Lands in the **nested config shape**
(`llm: { model, temperature, maxTokens }`) rather than flat top-level fields, on
the recommendation of the API/SDK design review. This sets v0.2.x on the path to
the v0.3.0 fully-subdivided config layout (`agent / llm / tts / vad / session`)
and means consumers won't have to migrate `llmModel` → `llm.model` three weeks
from now.

Verified against the live ElevenLabs API on 2026-05-12: `llm`, `temperature`,
and `max_tokens` fields are all accepted by `POST /v1/convai/agents/create` and
echoed back correctly on subsequent GET. The most useful starting point for
sub-second per-turn latency is `'gpt-4o-mini'`.

### Added

- `ConvAILLMConfig` interface — `{ model?, temperature?, maxTokens? }`. Exported
  from `@itsocialist/voice`.

- `ConvAIAgentConfig.llm?: ConvAILLMConfig` — agent-level LLM selection. Maps to
  `conversation_config.agent.prompt.{llm, temperature, max_tokens}`. When omitted,
  ElevenLabs picks its account default (typically `gpt-4o-mini`).

- `ConvAISessionOverrides.llm?: ConvAILLMConfig` — per-session LLM override on
  the universal-agent path (`getSignedUrlWithOverrides`). Override is only
  honored if the agent's `overrides.conversation_config_override.agent.prompt`
  permissions allow it; otherwise ElevenLabs falls back to the agent's
  base config. Configure the permissions in the ElevenLabs dashboard.

- `ConvAIAgentRouteBody.llm` — Next handler forwards the field unchanged.

### Changed

- `createConvAIAgent` and `resolveUniversalAgent` now both share an internal
  `buildPromptPayload` helper, mirroring the pattern established by
  `buildTtsPayload` in v0.2.2. Keeps the API request shape consistent across
  all three call sites (`createConvAIAgent`, `resolveUniversalAgent`,
  `getSignedUrlWithOverrides`).

### Usage

```ts
import { createConvAIAgent, ELEVENLABS_MODELS } from '@itsocialist/voice';

await createConvAIAgent({
  systemPrompt,
  firstMessage,
  voiceId,
  agentName: 'Sales Coach',
  // RQ-12 — pick the LLM:
  llm: {
    model: 'gpt-4o-mini',    // or 'gpt-4o', 'claude-sonnet-4', 'gemini-2.0-flash'
    temperature: 0.7,
    maxTokens: 800,
  },
  // RQ-11 still available:
  expressiveMode: true,
  suggestedAudioTags: ['curious', 'skeptical'],
  // Existing TTS knob unchanged:
  modelId: ELEVENLABS_MODELS.V3_CONVERSATIONAL,
});
```

---

## [0.2.3] — 2026-05-12

### Summary

Adds typed `ELEVENLABS_MODELS` preset constants so consumers can pick the ConvAI
TTS model from a discoverable, autocomplete-friendly enum instead of memorising
magic strings. Also fixes a long-standing scope-name inconsistency where several
internal files referenced `@briandawson/voice` (the previous scope) instead of
`@itsocialist/voice`.

### Added

- `ELEVENLABS_MODELS` constants and `ElevenLabsModelId` type, exported from
  `@itsocialist/voice`. Maps to the current ElevenLabs ConvAI model family with
  inline latency/expressiveness tradeoffs documented at [src/convai/models.ts](src/convai/models.ts):

  ```ts
  import { createConvAIAgent, ELEVENLABS_MODELS } from '@itsocialist/voice';

  await createConvAIAgent({
    modelId: ELEVENLABS_MODELS.FLASH_V2_5,  // realtime, ~75ms TTFA
    // …
  });
  ```

  `modelId` on `ConvAIAgentConfig` stays `string` — the constants narrow IDE
  autocomplete without locking the type. Pass any other identifier ElevenLabs
  supports.

### Fixed

- Internal references to `@briandawson/voice` updated to `@itsocialist/voice`
  across [tsconfig.json](tsconfig.json), [next/tts-handler.ts](next/tts-handler.ts),
  [next/index.ts](next/index.ts), [react/index.ts](react/index.ts),
  [src/index.ts](src/index.ts), [src/types.ts](src/types.ts), and
  [src/profiles/registry.ts](src/profiles/registry.ts). Surface-level only — no
  runtime behaviour change. Flagged by independent consumer-developer and
  API/SDK-design review.

---

## [0.2.2] — 2026-05-12

### Summary

Addresses SpeakerHero RQ-11. The ConvAI client now forwards
`expressive_mode` and `suggested_audio_tags` to the ElevenLabs API. Together
these eliminate the failure mode where v3 models invent emotional tags like
`[interested]` / `[analytical]` and the bracketed strings get spoken aloud
instead of being interpreted as performance cues. SpeakerHero can now retire
its prompt-level "don't invent tags" instruction and the transcript regex scrub.

### Added

**ConvAI — server/Node**

- `ConvAIAgentConfig.expressiveMode?: boolean` — enables ElevenLabs' expressive
  audio-tag prompt augmentation. Defaults to `true` when `modelId` is a v3
  family model (`eleven_v3*`), `false` otherwise. ElevenLabs silently no-ops
  this field on non-v3 models, so passing it is always safe.

- `ConvAIAgentConfig.suggestedAudioTags?: ConvAISuggestedAudioTag[]` —
  constrains the LLM to a preferred set of audio tags (max 20). Each entry is
  either a plain string (`"thoughtful"`) or an object with a usage hint
  (`{ tag: "thoughtful", description: "When considering a tradeoff" }`).

- Both fields also accepted as per-session overrides on
  `ConvAISessionOverrides` (passed to `getSignedUrlWithOverrides`), and
  forwarded through `ConvAIAgentRouteBody` so they propagate from the Next.js
  route handler down to the API call.

- `ConvAISuggestedAudioTag` type — `string | { tag: string; description?: string }`.

### Changed

- `createConvAIAgent` and `resolveUniversalAgent` now both share an internal
  `buildTtsPayload` helper so the TTS request shape stays in sync across
  call sites.

---

## [0.2.1] — 2026-05-12

### Summary

Addresses SpeakerHero's round-2 briefing (RQ-08 partial, RQ-09 full). Two SDK quirks
discovered during the feasibility pass and worked around inside the library so
consumers no longer need to reach into `@elevenlabs/react` internals.

### Added

**React hooks (`@itsocialist/voice/react`)**

- `useConversation` / `useVoiceDuplex` return `changeInputDevice(deviceId)` and
  `changeOutputDevice(deviceId)` — direct forwards to the underlying SDK methods.
  Lets consumers switch audio hardware mid-session without depending on
  `@elevenlabs/react`'s `useConversationControls` (RQ-09).

- Agent route may now return `conversation_token` (WebRTC transport) in addition
  to `signed_url` (WebSocket transport). The hook selects the transport
  automatically. `signed_url` still takes precedence if both are returned —
  backward compatible with v0.2.0 consumers.

### Fixed

- **WebRTC initial mic track now gets correct audio constraints** (RQ-08, partial).
  The `@elevenlabs/client` WebRTC path constructs the LiveKit `Room` with no
  `audioCaptureDefaults`, so the first mic track inherits browser defaults —
  producing sub-STT-threshold audio on built-in MacBook microphones. The SDK's
  own `changeInputDevice` *does* apply correct constraints (echoCancellation,
  noiseSuppression, autoGainControl, channelCount: 1), so `useConversation` now
  auto-invokes it immediately after `onConnect` when both the transport is WebRTC
  and `inputDeviceId` is set. WebSocket sessions are unaffected — the WebSocket
  path already applies these constraints internally.

  Full custom-constraints support requires an upstream SDK change to accept
  `audioCaptureDefaults` on the `Room` constructor; an issue will be filed
  against `@elevenlabs/client`.

---

## [0.2.0] — 2026-05-09

### Summary

This release addresses all six requests filed by SpeakerHero (2026-05-09) and adds audio hardware device selection. The headline change is a new **universal agent + signed-URL override** pattern that reduces per-session ConvAI startup from ~700ms to ~200ms and eliminates the need for direct ElevenLabs API calls in consuming apps. Typed error classes, configurable timeouts, VAD turn detection, and live mic permission monitoring round out the P0–P2 items.

### Added

**ConvAI — server/Node (`@itsocialist/voice`)**

- `resolveUniversalAgent(name, baseConfig, apiKey?)` — creates a long-lived universal agent once at server boot; returns `agentId` for the caller to cache. Designed for module-scope lazy initialization (`agentIdPromise ??= resolveUniversalAgent(...)`).

- `getSignedUrlWithOverrides(agentId, overrides, apiKey?)` — fetches a signed URL for an existing universal agent with per-session `ConvAISessionOverrides` (1 ElevenLabs API call, ~200ms). Replaces the 3-call `createConvAIAgent` pattern in high-concurrency routes.

- `ConvAISessionOverrides` interface — `{ systemPrompt?, firstMessage?, voiceId?, turnDetection? }` passed to `getSignedUrlWithOverrides`.

- `ConvAIError` class — typed error with `code: 'API_KEY_MISSING' | 'AGENT_CREATION_FAILED' | 'SIGNED_URL_FAILED' | 'ELEVENLABS_UNAVAILABLE' | 'OVERRIDE_FAILED'` and optional upstream `status: number`. All ConvAI functions now throw `ConvAIError` instead of plain `Error`, enabling clean HTTP status mapping in route handlers.

- `ConvAITurnDetection` interface — `{ type: 'server_vad', silence_duration_ms?, threshold? }`. Reduces perceived turn-handoff latency by ~300ms when `silence_duration_ms: 400`.

- `ConvAIAgentConfig.turnDetection` — VAD config applied at agent creation.

- `ConvAIAgentConfig.timeoutMs` — `AbortSignal.timeout()` applied to every internal `fetch()` call. Default `15000`. Prevents indefinite Vercel function hangs when ElevenLabs is slow.

- `deleteConvAIAgent` `options.onError` — optional `(err: Error) => void` callback instead of silent swallow. Callers that want best-effort behavior pass nothing; callers that want cleanup visibility pass a logger.

- `ConvAISessionOverrides`, `ConvAITurnDetection` exported from `@itsocialist/voice`.

- `ConvAIError` exported from `@itsocialist/voice`.

**React hooks (`@itsocialist/voice/react`)**

- `useConversation` / `useVoiceDuplex` return `micPermission: 'granted' | 'denied' | 'prompt' | 'unknown'` — subscribes to `navigator.permissions.query({ name: 'microphone' }).onchange` on mount; detects OS-level mic revocation during active sessions. No-ops safely on Safari iOS.

- `useConversation` / `useVoiceDuplex` options accept `inputDeviceId?: string` and `outputDeviceId?: string` — audio hardware device selection. `inputDeviceId` is passed to `getUserMedia` and forwarded to ElevenLabs SDK `startSession`. Enumerate devices with `navigator.mediaDevices.enumerateDevices()` after `micPermission === 'granted'`.

- `MicPermissionState` type exported from `@itsocialist/voice/react` (also as `VoiceDuplexMicPermission` from the `useVoiceDuplex` re-export).

**Next.js handler (`@itsocialist/voice/next`)**

- `ConvAIAgentRouteBody` extended with all optional `ConvAIAgentConfig` fields: `maxDurationSeconds`, `modelId`, `stability`, `similarityBoost`, `turnDetection`, `timeoutMs`. All are forwarded to `createConvAIAgent`.

- ConvAI handler now catches `ConvAIError` and maps `code` → HTTP status (`ELEVENLABS_UNAVAILABLE` → 503, `API_KEY_MISSING` → 500, others → upstream status or 500). Error response includes `code` field.

- ConvAI DELETE handler now passes `onError` to `deleteConvAIAgent` and logs cleanup failures via `console.warn`.

**Documentation**

- `agent.md` — machine-readable LLM reference covering all exported symbols, types, defaults, constraints, both agent lifecycle patterns, and known limitations. Intended to be committed and updated alongside code.

### Fixed

- `voice-demo` `app/layout.tsx` missing `VoiceDuplexProvider` wrapper — caused 500 on all ConvAI page loads.

---

## [0.1.0] — 2026-04-xx

Initial public release.

### Added

- **TTS** — multi-provider synthesis: ElevenLabs, Fish Audio, OpenAI TTS, Cartesia, Deepgram, Browser Web Speech
- **TTS streaming** — `synthesizeSpeechStream()` / `synthesizeStream()` on providers that support it (Cartesia REST stream, ElevenLabs)
- **STT** — Deepgram server-side and Browser Web Speech API
- **ConvAI** — ElevenLabs ConvAI full-duplex real-time conversation via WebSocket / WebRTC
  - `createConvAIAgent()` — ephemeral agent per session
  - `deleteConvAIAgent()` — best-effort cleanup
  - `getSignedUrl()` — signed URL for existing agent
  - Parallel token + signed URL fetch to minimize setup latency
  - TTS model: `eleven_v3_conversational` (Scribe v2 Realtime with emotional cues, upgraded May 2026)
- **VoiceRegistry** — maps named voice identities across all TTS providers with fuzzy matching; global singleton + custom instance
- **`DEFAULT_VOICE_PROFILE`** — fallback profile when registry key is not found
- **Next.js App Router handlers** — drop-in `route.ts` exports for TTS (`POST`, `GET`), STT (`POST`, `GET`), ConvAI (`POST`, `DELETE`)
- **`createTTSHandler({ registry })`** — factory for custom registry injection
- **React hooks** — `useVoice`, `useSTT`, `useConversation`, `useVoiceDuplex`
- **React components** — `<AudioPlayer />`, `<VoiceInput />`, `<VoiceDuplexProvider />`
- **`useVoiceDuplex`** — provider-agnostic abstraction over `useConversation`; `provider` param reserved for future Cartesia / Deepgram swap
- **macOS dual-stream fix** — `getUserMedia` permission check stream stopped before ElevenLabs SDK stream opens (COE-S11-001)
- **ElevenLabs React SDK v1.x integration** — `ConversationProvider` context via `VoiceDuplexProvider`
- TypeScript types throughout; no runtime dependencies beyond `@elevenlabs/react` and `@elevenlabs/client`

[Unreleased]: https://github.com/itsocialist/voice/compare/v0.4.3...HEAD
[0.4.3]: https://github.com/itsocialist/voice/compare/v0.4.2...v0.4.3
[0.4.2]: https://github.com/itsocialist/voice/compare/v0.4.1...v0.4.2
[0.4.1]: https://github.com/itsocialist/voice/compare/v0.4.0...v0.4.1
[0.4.0]: https://github.com/itsocialist/voice/compare/v0.3.4...v0.4.0
[0.3.4]: https://github.com/itsocialist/voice/compare/v0.3.3...v0.3.4
[0.3.3]: https://github.com/itsocialist/voice/compare/v0.3.2...v0.3.3
[0.3.2]: https://github.com/itsocialist/voice/compare/v0.3.1...v0.3.2
[0.3.1]: https://github.com/itsocialist/voice/compare/v0.3.0...v0.3.1
[0.3.0]: https://github.com/itsocialist/voice/compare/v0.2.4...v0.3.0
[0.2.4]: https://github.com/itsocialist/voice/compare/v0.2.3...v0.2.4
[0.2.3]: https://github.com/itsocialist/voice/compare/v0.2.2...v0.2.3
[0.2.2]: https://github.com/itsocialist/voice/compare/v0.2.1...v0.2.2
[0.2.1]: https://github.com/itsocialist/voice/compare/v0.2.0...v0.2.1
[0.2.0]: https://github.com/itsocialist/voice/compare/v0.1.0...v0.2.0
[0.1.0]: https://github.com/itsocialist/voice/releases/tag/v0.1.0
