# voice-lib Change Request — Hard Conversations RQ-14
**Date:** 2026-06-12
**From:** Hard Conversations (hardconversations.speakerhero.app) / itsocialist
**Severity:** P3 — enhancement (no consumer breakage)
**Status:** OPEN

---

## RQ-14 — Fish Audio as a ConvAI duplex backend

### Context
Hard Conversations runs full-duplex voice bouts via `createConvAI` with the
ElevenLabs backend (primary) and, as of HC-16, the `hume()` backend as an
env-selected alternate. The consumer now holds a Fish Audio API key
(`FISHAUDIO_API_KEY`) and wants it evaluated as a third character-voice
option — for redundancy, cost comparison, and OpenAudio voice quality.

### What exists today
- `FishAudioProvider` ships in 0.4.6 as a **TTS provider** (synthesizeSpeech
  path) — usable for one-shot speech, not for the ConvAI duplex loop.
- `ConvAIProviderId` is `'elevenlabs' | 'hume' | 'cartesia-line' | 'openai-realtime'` —
  no fish entry.

### Ask
Evaluate and (if viable) implement `fishaudio()` as a `ConvAIBackend`:
1. **Viability check first**: does Fish Audio expose a realtime
   conversational/duplex API (WebSocket streaming TTS + STT or an
   agent product), or only chunked TTS? If duplex isn't a native
   capability, document that in the backend matrix and close as
   "TTS-only by design" — the consumer will use `FishAudioProvider`
   for any future non-duplex speech (e.g. debrief narration) instead.
2. If viable: `fishaudio({ apiKey })` returning a `ConvAIBackend` with
   `startSession` → `SessionHandle` (wss URL or token per Fish's contract),
   voice selection via Fish voice ids, and the same persona config mapping
   (`systemPrompt`/`firstMessage`/`voiceId`) the other backends use.
3. React layer: a `fishaudio-session.ts` mirroring elevenlabs/hume sessions
   IF duplex is viable.

### Consumer wiring ready
hard-conversations' `/api/voice/agent` already has `resolveVoiceBackend()`
(HC-16) — adding `'fishaudio'` to the preference chain is a 5-line change
once the lib ships it.

### Associated GitHub issue
- itsocialist/voice — "Fish Audio ConvAI backend (or document TTS-only)" (file on pickup)
