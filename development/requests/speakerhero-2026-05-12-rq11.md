# voice-lib Change Request — SpeakerHero RQ-11
**Date:** 2026-05-12 (afternoon)
**From:** SpeakerHero / itsocialist
**Severity:** P1 — production behavior bug, prompt-level workaround in place

---

## TL;DR

`createConvAIAgent()` does not send `conversation_config.tts.expressive_mode` or
`conversation_config.tts.suggested_audio_tags` to the ElevenLabs API. The agents we create
end up with expressive-mode prompt augmentation OFF (despite ElevenLabs docs claiming it's
"enabled by default" for v3 models — that default appears to apply to the dashboard, not
to API-created agents).

The user-facing symptom: model occasionally outputs invented bracket tags like
`[interested]`, `[analytical]`, `[pleased]`, and those tags get **spoken aloud** in the
agent's voice instead of being interpreted as performance cues. Official tags like
`[slow]` and `[laughs]` work correctly when used, but the model has no signal to prefer
them over invented ones.

We're patching with a prompt-level workaround ("only use official tags") and a transcript
regex scrub, but the proper fix is config fields on voice-lib's `ConvAIAgentConfig`.

---

## The two fields

Per the ElevenLabs API spec
([Create agent reference](https://elevenlabs.io/docs/api-reference/agents/create))
`TTSConversationalConfig-Input`:

| Field | Description (verbatim from spec) |
|---|---|
| `expressive_mode: boolean` | "When enabled, applies expressive audio tags prompt. Automatically disabled for non-v3 models." |
| `suggested_audio_tags: string[]` (max 20) | "Suggested audio tags to boost expressive speech (for eleven_v3 and eleven_v3_conversational models). Optional descriptions for when each tag should be used." |

Currently voice-lib's `createConvAIAgent` sends only:

```typescript
tts: {
  voice_id,
  model_id,         // eleven_v3_conversational
  stability,
  similarity_boost,
}
```

It should send these two additional fields (when the consumer passes them).

---

## Requested API

```typescript
export interface ConvAIAgentConfig {
  // existing fields...
  systemPrompt: string;
  firstMessage: string;
  voiceId: string;
  agentName: string;
  maxDurationSeconds?: number;
  modelId?: string;
  stability?: number;
  similarityBoost?: number;
  turnDetection?: ConvAITurnDetection;
  timeoutMs?: number;

  // NEW (RQ-11):

  /**
   * Enables expressive audio-tag prompt augmentation in the LLM and TTS-side
   * tag interpretation. Default `true` on v3 models per ElevenLabs docs, but
   * the API itself does not auto-default — explicit `true` is recommended.
   * Has no effect on non-v3 models (silently disabled upstream).
   */
  expressiveMode?: boolean;

  /**
   * Constrains the LLM to prefer this set of audio tags when adding inflection.
   * Up to 20 tags. Reduces the "model invents [interested] / [analytical] /
   * [pleased]" failure mode where invented tags get spoken aloud instead of
   * stripped. Each entry can be a plain tag (e.g. "excited") or a tag with
   * usage hint (`["thoughtful", "When the prospect is considering a tradeoff"]`).
   *
   * Recommended SpeakerHero default if user passes nothing:
   *   ["curious", "thoughtful", "skeptical", "interested", "amused"]
   */
  suggestedAudioTags?: Array<string | { tag: string; description?: string }>;
}
```

Wire to the API call:

```typescript
tts: {
  voice_id: config.voiceId,
  model_id: config.modelId ?? 'eleven_v3_conversational',
  stability: config.stability ?? 0.5,
  similarity_boost: config.similarityBoost ?? 0.75,
  ...(config.expressiveMode !== undefined && { expressive_mode: config.expressiveMode }),
  ...(config.suggestedAudioTags && {
    suggested_audio_tags: config.suggestedAudioTags.map(t =>
      typeof t === 'string' ? { tag: t } : t
    ),
  }),
}
```

And mirror the same in `resolveUniversalAgent` (the universal-agent path used by
RQ-01).

`getSignedUrlWithOverrides` should accept the same two fields as session overrides
so individual sessions can tune them without recreating the universal agent.

---

## Recommended default in voice-lib

Strong suggestion: when `modelId === 'eleven_v3_conversational'` (or v3) AND the
consumer didn't explicitly set `expressiveMode`, **default it to `true`**. The whole
reason consumers pick the v3 model is the expressive features — silently leaving it
off is a footgun. This matches the dashboard default.

```typescript
const isV3 = (config.modelId ?? 'eleven_v3_conversational').startsWith('eleven_v3');
const expressiveMode = config.expressiveMode ?? isV3;
```

---

## What SpeakerHero will do once shipped

In `app/src/app/api/convai/agent/route.ts`:

```typescript
await createConvAIAgent({
  systemPrompt,
  firstMessage,
  voiceId,
  agentName,
  maxDurationSeconds: 1200,
  turnDetection: { type: 'server_vad', silence_duration_ms: 400 },
  // RQ-11 additions:
  expressiveMode: true,
  suggestedAudioTags: [
    { tag: 'curious', description: 'When asking a probing question' },
    { tag: 'thoughtful', description: 'When considering a tradeoff' },
    { tag: 'skeptical', description: 'When the rep makes an unsupported claim' },
    { tag: 'interested', description: 'When a value prop lands' },
    { tag: 'amused', description: 'When the rep says something light or charming' },
  ],
}, ELEVENLABS_API_KEY);
```

Then we can remove:
- The prompt-level "do not invent emotion tags" instruction in `buildConvAIPrompt`
- The transcript regex scrub in `ElevenLabsConversation.tsx`'s `onMessage` callback

---

## Acceptance criteria

```bash
# Type definition includes the new fields:
grep -A2 "expressiveMode\|suggestedAudioTags" node_modules/@itsocialist/voice/src/types.ts

# Network: agent creation POST body to ElevenLabs includes the new fields when set:
# tts: { ..., expressive_mode: true, suggested_audio_tags: [...] }
```

Manual verification in the wild:
- After a session, transcript should contain only official tags like `[laughs]`, `[slow]`,
  `[excited]` — no invented `[interested]`, `[analytical]`, etc.
- None of the bracket tag content should be heard in the spoken audio.

---

## Severity / urgency

P1, not P0. The current workaround (prompt + regex scrub) keeps things functional. The
real fix is mostly hygiene — gives correctness instead of patching the symptom. Schedule
for v0.2.2 or v0.3.0 whenever convenient.

Thanks!
