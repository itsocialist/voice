# voice-lib Change Request — SpeakerHero
**Date:** 2026-05-09  
**From:** SpeakerHero / itsocialist  
**Context:** Architecture review of `sales-sim-trainer` identified several gaps between what voice-lib exposes and what the app needs to use it correctly. Currently `app/src/app/api/convai/agent/route.ts` bypasses `createConvAIAgent()` entirely and makes direct ElevenLabs fetch calls — these requests would allow that route to be fully rewritten against voice-lib.

---

## P0 — Blockers for route refactor

### RQ-01 — Universal agent + per-session signed URL override pattern

**Problem:**  
`createConvAIAgent()` creates a new agent per call (3 API calls: create → token → signed URL). At session start this adds ~600–900 ms. The app's current workaround caches one "universal agent" at boot and calls `POST /convai/conversation/get_signed_url` with `conversation_config_override` per session — 1 API call, same latency profile regardless of concurrent users.

Voice-lib has no equivalent. Until it does, the route cannot use voice-lib without a latency regression.

**Requested API:**

```typescript
// Resolve once at server boot; cache the returned agentId
export async function resolveUniversalAgent(
  name: string,
  baseConfig: ConvAIAgentConfig,
  apiKey?: string
): Promise<string> // returns agentId

// Called per session — 1 API call, ~200ms
export async function getSignedUrlWithOverrides(
  agentId: string,
  overrides: ConvAISessionOverrides,
  apiKey?: string
): Promise<ConvAIAgentResult>

export interface ConvAISessionOverrides {
  systemPrompt?: string;
  firstMessage?: string;
  voiceId?: string;
  turnDetection?: ConvAITurnDetection;
}
```

**Usage in route:**
```typescript
import { resolveUniversalAgent, getSignedUrlWithOverrides } from '@itsocialist/voice';

// At module scope — resolved once
let agentIdPromise: Promise<string> | null = null;
function getUniversalAgent() {
  agentIdPromise ??= resolveUniversalAgent('SpeakerHero-Universal', BASE_CONFIG);
  return agentIdPromise;
}

// Per session
const agentId = await getUniversalAgent();
const result = await getSignedUrlWithOverrides(agentId, { systemPrompt, firstMessage, voiceId });
```

**Why this unlocks the refactor:** The route can drop all direct ElevenLabs fetch calls and use voice-lib exclusively. Model management, error handling, and timeout logic live in one place.

---

### RQ-02 — Typed error classes

**Problem:**  
`createConvAIAgent()` throws `new Error(string)`. Route handlers can't distinguish `AGENT_CREATION_FAILED` from `API_KEY_MISSING` from `ELEVENLABS_UNAVAILABLE` without string-matching error messages — brittle and breaks across library versions. Currently the route returns a generic 500 for all failures, hiding the root cause from both logs and client error UI.

**Requested API:**

```typescript
export class ConvAIError extends Error {
  constructor(
    public readonly code:
      | 'API_KEY_MISSING'
      | 'AGENT_CREATION_FAILED'
      | 'SIGNED_URL_FAILED'
      | 'ELEVENLABS_UNAVAILABLE'
      | 'OVERRIDE_FAILED',
    message: string,
    public readonly status?: number  // upstream HTTP status if available
  ) { super(message); this.name = 'ConvAIError'; }
}
```

**Usage in route:**
```typescript
import { createConvAIAgent, ConvAIError } from '@itsocialist/voice';

try {
  const result = await createConvAIAgent(config);
} catch (e) {
  if (e instanceof ConvAIError) {
    if (e.code === 'ELEVENLABS_UNAVAILABLE') return json({ error: 'Voice unavailable' }, { status: 503 });
    if (e.code === 'API_KEY_MISSING') return json({ error: 'Configuration error' }, { status: 500 });
  }
  throw e;
}
```

---

## P1 — Config gaps

### RQ-03 — VAD `turn_detection` in `ConvAIAgentConfig` and session overrides

**Problem:**  
ElevenLabs ConvAI default VAD silence threshold is ~700 ms — users perceive 700 ms of dead air after they stop speaking before the AI responds. Setting `silence_duration_ms: 400` saves ~300 ms of perceived lag. This is a meaningful UX improvement but `ConvAIAgentConfig` has no `turnDetection` field, so it can't be set through voice-lib without bypassing it.

**Requested addition to `ConvAIAgentConfig`:**

```typescript
export interface ConvAITurnDetection {
  type: 'server_vad';
  silence_duration_ms?: number;  // default 700, recommend 400 for sales sims
  threshold?: number;            // VAD sensitivity 0.0–1.0
}

// Add to ConvAIAgentConfig:
turnDetection?: ConvAITurnDetection;
```

Also needed in `ConvAISessionOverrides` (RQ-01) so per-session VAD tuning is possible.

---

### RQ-04 — Configurable fetch timeouts

**Problem:**  
All `fetch()` calls in `src/convai/client.ts` have no timeout. If ElevenLabs is slow, agent creation hangs indefinitely — which hangs the Vercel function until the platform's 300 s limit. The app had to work around this by adding `AbortSignal.timeout(15000)` to its own direct fetch calls rather than using voice-lib.

**Requested addition to `ConvAIAgentConfig`:**

```typescript
// Add to ConvAIAgentConfig:
timeoutMs?: number;  // default 15000; applied to all internal fetch calls
```

Or a library-level default:
```typescript
import { setVoiceLibDefaults } from '@itsocialist/voice';
setVoiceLibDefaults({ fetchTimeoutMs: 15000 });
```

---

## P2 — Observability and React hook gaps

### RQ-05 — `deleteConvAIAgent` error visibility

**Problem:**  
`deleteConvAIAgent()` swallows all errors silently (`.catch(() => {})`). When agent cleanup fails — network blip, expired key, race on unmount — it leaks an agent with no log entry. Over time this inflates the ElevenLabs agent list and obscures billing anomalies.

**Requested change:**  
Accept an optional `onError` callback rather than silencing:

```typescript
export async function deleteConvAIAgent(
  agentId: string,
  options?: { apiKey?: string; onError?: (err: Error) => void }
): Promise<void>
```

Callers that want best-effort (current behavior) pass nothing. Callers that want visibility pass `onError: (e) => console.warn('[voice] agent cleanup failed:', e)`.

---

### RQ-06 — Mic permission monitoring in `useVoiceDuplex`

**Problem:**  
`useVoiceDuplex` (react export) checks microphone permission once at mount. If the user revokes mic permission at the OS level during an active session, the hook doesn't detect it — the app appears connected but audio silently fails. On mobile this is a common scenario (call comes in, user switches apps).

**Requested addition to the hook's return value:**

```typescript
// Add to useVoiceDuplex return:
micPermission: 'granted' | 'denied' | 'prompt' | 'unknown';
```

Implemented via `navigator.permissions.query({ name: 'microphone' }).onchange` — subscribe on mount, unsubscribe on unmount. Safe to no-op on browsers that don't support the Permissions API (Safari iOS).

**Usage:**
```tsx
const { status, micPermission } = useVoiceDuplex({ ... });
if (micPermission === 'denied') return <MicBlockedScreen />;
```

---

## Summary table

| # | Request | Impact | Effort est. |
|---|---|---|---|
| RQ-01 | Universal agent + per-session signed URL override | Unblocks full route refactor; removes all direct ElevenLabs fetch calls from app | M |
| RQ-02 | Typed `ConvAIError` class | Clean HTTP status mapping in route handlers | S |
| RQ-03 | `turnDetection` in config + overrides | ~300ms perceived latency reduction; currently requires direct fetch bypass | S |
| RQ-04 | Configurable fetch timeouts | Prevents indefinite Vercel function hangs on ElevenLabs slowness | S |
| RQ-05 | `deleteConvAIAgent` error callback | Agent leak visibility; billing anomaly detection | XS |
| RQ-06 | Mic permission monitoring in `useVoiceDuplex` | Detects OS-level revocation during active session; surfaced to app UI | S |

**Dependency order:** RQ-01 + RQ-03 together enable the full route refactor. RQ-02 and RQ-04 should ship in the same release as RQ-01. RQ-05 and RQ-06 are independent and can ship any time.
