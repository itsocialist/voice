# voice-lib Team Briefing — SpeakerHero (Round 2)
**Date:** 2026-05-12
**From:** SpeakerHero / itsocialist
**Severity:** Mixed — status update (✅) + design feedback (🔴) + new requests (🟡, non-blocking)

---

## ✅ Status on v0.2.0

All RQ-01 through RQ-07 are confirmed shipped and unblocked. We've switched from `github:itsocialist/voice` to `@itsocialist/voice^0.2.0` (npm).

The HANDOFF confirms our side has restored the stripped v0.2.0 fields (`turnDetection`, `inputDeviceId`/`outputDeviceId`). No blockers on our side from v0.2.0.

---

## 🔴 Root Cause Finding — Affects voice-lib design

The team should know we found and fixed the double-session bug (COE-S11-001). Root cause: React StrictMode double-mount was causing two concurrent LiveKit WebRTC sessions. One session captured real mic audio, the other got silence — and ElevenLabs `onConnect` fired for the silent one.

Our workarounds:

- `hasStarted.current` ref is NOT reset in cleanup (StrictMode fake unmount preserves the same ref; real unmount GCs it)
- `hasConnectedVoice` ref in `VoiceDuplexOverlay` to ignore pre-connection status noise
- `voiceStartedRef` belt-and-suspenders to ensure `startConversation()` fires at most once per lifecycle

**Ask for the team:** Could `useVoiceDuplex` itself guard against double-invocation in StrictMode? An internal `startedRef` at the hook level would remove the need for consumers to manage this.

---

## 🟡 Round 2 Requests (RQ-08, 09, 10) — Ready to file formally

| #     | Request | Why it matters |
|-------|---------|----------------|
| RQ-08 | `audioConstraints` on `useVoiceDuplex` — apply `echoCancellation`, `noiseSuppression`, `autoGainControl`, `channelCount: 1` to LiveKit's initial mic track | LiveKit's `setMicrophoneEnabled(true)` uses browser defaults → sub-STT-threshold audio on built-in MacBook mics. We work around this with a post-connect `changeInputDevice` call. |
| RQ-09 | Expose `changeInputDevice` through `useVoiceDuplex` return value | We're currently reaching into `@elevenlabs/react`'s `useConversationControls` directly — breaks the provider-agnostic abstraction. |
| RQ-10 | Auto-reconnect on transient WebRTC drops (`reconnect: { maxAttempts, backoff }`) | Users lose 20-minute sessions to 2-second blips. High impact for voice-first usage. |

These aren't blocking production, but RQ-08 + RQ-09 together would remove a hacky workaround we'd like to retire.
