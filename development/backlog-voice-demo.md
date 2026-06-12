# Backlog — `voice-demo` as reference app + v1.0 second consumer

**Filed:** 2026-05-13
**From:** Brian
**Severity:** P2 — strategic, gates v1.0

## TL;DR

Once the v0.3.x cycle wraps (backlog cleared), update `../voice-demo` to
highlight every shipped feature and serve as voice-lib's reference
implementation. This doubles as the second downstream consumer that
v1.0 is gated on (per the API/SDK design review: don't cut v1 with only
SpeakerHero proving the abstraction).

## What `voice-demo` should demonstrate

After v0.3.x ships (~v0.3.3 wraps Workstream B+C):

1. **All TTS providers in one page** — registry-driven swap, side-by-side
   playback so listeners can A/B voice quality. Demonstrates `VoiceProfile`
   symmetry (v0.3.2) — including a Cartesia-only profile.
2. **Streaming TTS** — both `synthesizeSpeech` (buffered) and the
   `/api/tts?stream=1` path (chunked), with TTFA timing displayed.
   Demonstrates the v0.3.2 `AsyncIterable` shape + the "no-real-streaming"
   warning when Cartesia/Deepgram are chosen.
3. **ConvAI session** — using both the legacy `createConvAIAgent` path
   AND the new v0.3.3 `createConvAI({ backend: elevenlabs(...) })`
   abstraction side-by-side, with the universal-agent + signed-URL
   override pattern shown.
4. **Nested config shape** — every new field exercised:
   `agent` / `llm` / `tts` / `vad` / `session` blocks with comments.
5. **`ELEVENLABS_MODELS` switcher** — UI toggle between
   `V3_CONVERSATIONAL` and `FLASH_V2_5` so listeners can hear the
   expressiveness-vs-latency tradeoff live.
6. **Barge-in demo** — agent reading a long monologue, user interrupts,
   verify the v0.3.3 interruption API fires the callback.
7. **Voice waveform visualization** — once the v0.4.0 FFT helpers ship,
   exercise `VoiceWaveform` and `VoiceMeter` components.
8. **Error taxonomy** — deliberately misconfigure agent route, show that
   `ConvAIError.type` / `retryable` / `retryAfterMs` populate correctly
   and the UI responds gracefully (retry on `retryable: true`).

## Why this also satisfies v1.0's "second consumer" gate

The API/SDK design review said: don't ship v1.0 until a second downstream
consumer beyond SpeakerHero has exercised the abstraction. The reasoning:
N=1 consumers calcify weird shapes that don't survive contact with a real
second integration.

`voice-demo` doesn't fully satisfy "second consumer" if it's just a
showcase — both consumers being authored by the same team is suspect. BUT
if `voice-demo` is built genuinely as a fresh consumer that has no shared
patterns with SpeakerHero's `sales-sim-trainer`, the integration surface
*does* get a second exercise. The abstraction either holds or doesn't.

Lower-bar interpretation: `voice-demo` is the *internal validation* that
gives us confidence to invite a real third-party as the actual second
consumer. Either way, do this work post-v0.3.x.

## Repo

- Path: `/Users/briandawson/workspace/voice-demo`
- Current state: Next.js app already exists (`app/`, `components/`, `lib/`,
  `next.config.ts` present). Not currently exercising v0.3.x surface.

## Slotting

Target window: after v0.3.3 ships (Workstream B+C complete) and before
v0.4.0 starts. Could land as `voice-demo v1.0` paired with `voice-lib v0.4.0`
as the "reference app for the multi-backend cycle."
