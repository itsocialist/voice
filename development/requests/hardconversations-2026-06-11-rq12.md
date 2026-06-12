# voice-lib Change Request — Hard Conversations RQ-12 + RQ-13
**Date:** 2026-06-11
**From:** Hard Conversations (hardconversations.speakerhero.app) / itsocialist
**Severity:** RQ-12: P1 — API broken against current ElevenLabs; RQ-13: P1 — breaks consumer prod builds
**Status:** ✅ CLOSED — fixed in v0.4.6 (branch `fix/rq12-signed-url-overrides`)

---

## RQ-12 — `getSignedUrlWithOverrides` 405s against the current ElevenLabs API

### Symptom
Universal-agent pattern (resolveUniversalAgent → getSignedUrlWithOverrides) fails every
call:

```
ConvAIError: getSignedUrlWithOverrides failed (405): {"detail":"Method Not Allowed"}
```

Hard Conversations attempted to land this pattern (their HC-5) on 2026-06-11 and had to
revert to per-session `createConvAI().startSession()` (3 API calls + agent churn per call).

### Root cause
The implementation POSTed a JSON body to `/v1/convai/conversation/get_signed_url`
(underscored). The live endpoint is **`GET /v1/convai/conversation/get-signed-url?agent_id=…`**
(hyphenated, no body) — and it accepts **no override payload at all**. Per-session
overrides are a *client-side* concern in the current API: the browser SDK transmits an
`overrides` object as `conversation_initiation_client_data` when the session opens, and
the agent must have been created with `platform_settings.overrides.conversation_config_override`
permissions.

### Fix (v0.4.6)
1. `getSignedUrlWithOverrides` now GETs the hyphenated endpoint and returns
   `{ agentId, signedUrl, overrides }` where `overrides` is SDK-shaped
   (`ConvAIClientOverrides`, camelCase) for the route to forward to the browser.
2. New `ConvAIAgentConfig.enableOverrides: boolean` — `createConvAIAgent` and
   `resolveUniversalAgent` create the agent with override permissions
   (prompt, first_message, tts.voice_id) when set.
3. React layer: `openElevenLabsSession` applies `data.overrides` to
   `Conversation.startSession`'s `overrides` field when the route response carries it.

### Scope notes
- Per-session overrides support: `systemPrompt`, `firstMessage`, `voiceId`.
- **Not** per-session overridable by ElevenLabs (set on the base agent): llm
  model/temperature/maxTokens, VAD/turn detection. The previous API surface implied these
  worked per-session; they never reached a live session.

### Verification
Live against api.elevenlabs.io (2026-06-11): agent created with `enableOverrides: true`,
signed URL minted (200), overrides round-tripped. Consumer verification: Hard
Conversations re-lands its universal-agent route on 0.4.6 with a full fake-mic Chromium
duplex E2E.

---

## RQ-13 — `webpackIgnore` comment in published dist breaks Turbopack consumers

### Symptom
Next.js 16 / Turbopack consumers fail to build with module-not-found on `hume`: Turbopack
misreads `/* webpackIgnore: true */` inside the published ESM/CJS and tries to statically
bundle the optional `hume` SDK. SpeakerHero documented this against 0.4.3 (2026-05-17)
and shipped a patch-package workaround; Hard Conversations carried the same patch.

### Fix (v0.4.6)
The dynamic import in `react/sessions/hume-session.ts` keeps `/* @vite-ignore */` and
drops `webpackIgnore`. Verified absent from `dist/react/index.js` and `dist/react/index.cjs`
post-build. Consumers on the patch-package workaround should delete their
`@itsocialist+voice+0.4.3.patch` on upgrade.

---

## Associated GitHub issues
- itsocialist/voice — "getSignedUrlWithOverrides: 405 against current ElevenLabs signed-url API" (RQ-12)
- itsocialist/voice — "Published dist carries webpackIgnore; breaks Turbopack consumers" (RQ-13)

Both closed by the v0.4.6 release commit.
