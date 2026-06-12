# voice-lib Change Request — Hard Conversations RQ-15
**Date:** 2026-06-12
**From:** Hard Conversations (hardconversations.speakerhero.app) / itsocialist
**Severity:** P2 — Hume backend unusable in production builds (works in dev)
**Status:** ✅ CLOSED — fixed in v0.4.7

---

## RQ-15 — Hume EVI session: no audio in production bundles (dev builds work)

### Symptom
With `hume()` as the ConvAI backend on @itsocialist/voice 0.4.6:
- **Next.js dev build (Turbopack dev):** full duplex works — fake-mic Chromium
  E2E passes end-to-end (connect, opening line, teardown).
- **Production build (next build / Vercel):** the route mints the access token
  and config fine (`signed_url: true`), browser logs
  `Mic permission granted (stream released) — opening session...` and then
  nothing: no `connected` status, no agent audio, no transcripts, no error
  surfaced via onError.

### Evidence
Hume's chat ledger shows the production attempts DO register chats which then
die of `INACTIVITY_TIMEOUT` (e.g. chat b8b43a1c…, 2026-06-12 21:39 UTC) — the
websocket/chat opens server-side but no audio ever flows from the client.

### Root cause (confirmed — supersedes the hypotheses below)
The 0.4.6 react adapter was the v0.4.3 scaffold: connect + callbacks only. It
never sent mic audio (`sendAudioInput` unwired) and dropped `audio_output`
unplayed, so chats opened and starved to INACTIVITY_TIMEOUT on every build
type. ("Worked in dev" was an artifact of weak E2E assertions — transcript
events arrive without audio.) Fixed in 0.4.7 by wiring `hume-audio-io`
(already shipped dormant in 0.4.6) + session_settings (linear16/48k/mono).

### Original hypotheses (for the record)
1. Production bundling of the dynamic `hume` SDK import (`/* @vite-ignore */`
   path in react/sessions/hume-session.ts) — the module may load but its
   AudioWorklet / worker assets may not resolve under hashed prod asset paths.
2. Hume SDK mic pipeline (e.g. `MicrophoneAudioInput`/worklet) requiring asset
   URLs or MIME types that Turbopack prod output doesn't serve.
3. Silent promise rejection inside the session open path that never reaches
   the consumer's onError (dev overlay may have masked it).

### Repro
hard-conversations @ main: `npm run build && npm start`, set
`VOICE_BACKEND=hume` + HUME keys, run `node scripts/voice-e2e.mjs
http://localhost:3000` (passes against `npm run dev`, fails against prod
serve — that asymmetry is the bug).

### Consumer state
ElevenLabs remains the production backend. The admin runtime toggle's Hume
option is functionally dead until this is fixed. Hume plan concurrency (1
concurrent chat on the current tier) is a separate, known constraint — not
the cause here (chats register; audio never flows).

### Associated GitHub issue
- itsocialist/voice — "Hume session: no audio in production bundles" (file on pickup)
