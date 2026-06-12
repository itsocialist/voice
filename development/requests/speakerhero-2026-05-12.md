# voice-lib Change Request — SpeakerHero
**Date:** 2026-05-12
**From:** SpeakerHero / itsocialist
**Severity:** P0 — blocking production deploys

---

## TL;DR

Voice-lib v0.2.0 features (shipped per the 2026-05-09 RQ-01 through RQ-06) exist only in a local tarball at `~/workspace/voice-lib/itsocialist-voice-0.2.0.tgz`. The `github:itsocialist/voice` repo HEAD still reports `version: 0.1.0` and is missing the types/exports we depend on. Vercel cannot build against the local tarball, so production deploys have been failing for at least 24 hours.

Please publish v0.2.0 to the github repo's main branch.

---

## What's broken

`app/package.json` was at some point changed from:

```json
"@itsocialist/voice": "github:itsocialist/voice"
```

to:

```json
"@itsocialist/voice": "file:../../voice-lib/itsocialist-voice-0.2.0.tgz"
```

This builds locally (the tarball is on the developer machine) but fails on Vercel:

```
npm error code ENOENT
npm error path /vercel/voice-lib/itsocialist-voice-0.2.0.tgz
Error: Command "npm install" exited with 254
```

We reverted to `github:itsocialist/voice` in commit `e90c316` so deploys would succeed. This works, but the GitHub HEAD is v0.1.0 — missing the v0.2.0 features the app was written against.

## What we had to strip to deploy

When we switched back to the GitHub source, the following TypeScript compile errors appeared, which we worked around by removing the v0.2.0-only API usage from `sales-sim-trainer`:

| Field / Export | Where used | Workaround applied |
|---|---|---|
| `ConvAIAgentConfig.turnDetection` | `app/src/app/api/convai/agent/route.ts` `createConvAIAgent({ turnDetection: { type: 'server_vad', silence_duration_ms: 400 } })` | Removed — back to ElevenLabs ~700ms default VAD. **Lost the 300ms latency win** documented in CLAUDE.md. |
| `UseVoiceDuplexOptions.inputDeviceId` / `outputDeviceId` | `app/src/components/ElevenLabsConversation.tsx` `useVoiceDuplex({ inputDeviceId, outputDeviceId })` | Removed from the `useVoiceDuplex` call. Device selection is now handled post-`onConnect` via `useConversationControls.changeInputDevice` from `@elevenlabs/react` directly — works fine, more reliable anyway. |

Other v0.2.0 features we have NOT had to remove (because we never adopted them yet) but want available once you publish:
- `resolveUniversalAgent` + `getSignedUrlWithOverrides` (RQ-01) — for the route refactor that's still pending
- `ConvAIError` typed class (RQ-02)
- `timeoutMs` config (RQ-04)
- `deleteConvAIAgent(id, { onError })` (RQ-05)
- `micPermission` from `useVoiceDuplex` (RQ-06)

## What we need

**RQ-07 — Publish v0.2.0 to `github:itsocialist/voice` main**

That's it. Push the v0.2.0 codebase (the same code that's in the local `itsocialist-voice-0.2.0.tgz` tarball) to the GitHub repo's main branch. Bump the `version` field in `package.json` to `0.2.0` and tag the commit `v0.2.0`.

**Acceptance criteria:**

```bash
# This should report 0.2.0, not 0.1.0:
git clone --depth=1 https://github.com/itsocialist/voice.git /tmp/v && grep version /tmp/v/package.json

# This should resolve and install successfully:
cd /tmp && npm init -y && npm install github:itsocialist/voice

# This should print all the v0.2.0 exports:
node -e "console.log(Object.keys(require('@itsocialist/voice')))"
# Expected to include: resolveUniversalAgent, getSignedUrlWithOverrides, ConvAIError, ...

# This should print useVoiceDuplex options including inputDeviceId, outputDeviceId:
grep -E "inputDeviceId|outputDeviceId" /tmp/v/react/hooks/useConversation.ts
```

**Bonus (optional but appreciated):**
- Publish to npm as `@itsocialist/voice@0.2.0` so the consumer doesn't need git-over-https credentials. The current setup requires Vercel to have GitHub access for private repo clone — works, but npm is more idiomatic.
- Add a `CHANGELOG.md` line for v0.2.0 listing the new exports/fields so consumers know what to look for.

## Why this is urgent

1. **Production deploys are blocked** until we have a working voice-lib reference. Workaround in place (stripping v0.2.0 fields) is a regression — the 300ms VAD latency win is real and noticeable in the live agent-response timing.
2. **The next route refactor** (using `resolveUniversalAgent` + `getSignedUrlWithOverrides` to drop the per-session 3-API-call agent creation) cannot proceed until v0.2.0 is on GitHub. That work is queued in HANDOFF.md as a P0 for AG.
3. **CI doesn't catch this** because local builds use the tarball and pass. We only learn it's broken when Vercel tries to deploy and we're already past the merge.

## How to prevent recurrence

Whoever changed `app/package.json` from the GitHub reference to a local tarball did so to consume v0.2.0 without it being published. That's understandable as a quick local-dev unblock — but the change must not be committed because it breaks every consumer that isn't the developer's laptop.

Suggestions:
1. **CI guard**: lint step in `sales-sim-trainer` rejecting `file:` protocol package references in `package.json` (similar pattern to the existing CI guards for `Math.random()`, direct SDK imports, etc).
2. **Local override via npm overrides**: if you need to test against an unpublished voice-lib build, use `npm pkg set overrides[\"@itsocialist/voice\"]=\"file:../voice-lib\"` in a `.npmrc` or developer-local config rather than committing to `package.json`.
3. **Publish-first workflow**: any v0.2.x change that the app needs gets published to GitHub `voice@x.y.z` tag *before* the app starts using it.

---

## Quick reference — files touched in `sales-sim-trainer` to unblock deploy

For your awareness, these are the files we modified to make the GitHub v0.1.0 reference compile:

```
app/package.json                              — github:itsocialist/voice
app/package-lock.json                         — regenerated
app/src/app/api/convai/agent/route.ts         — removed turnDetection field
app/src/components/ElevenLabsConversation.tsx — removed inputDeviceId / outputDeviceId
                                                from useVoiceDuplex call
```

When v0.2.0 lands on GitHub main, the SpeakerHero side can:
1. `npm install` (will pull the new version from github HEAD)
2. Re-add `turnDetection: { type: 'server_vad', silence_duration_ms: 400 }` to `createConvAIAgent` call
3. Re-add `inputDeviceId, outputDeviceId` to `useVoiceDuplex` options
4. Restore the 300ms latency win and clean up the post-connect `changeInputDevice` device-routing workaround.

Thanks!
