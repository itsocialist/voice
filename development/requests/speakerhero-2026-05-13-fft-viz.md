# voice-lib Backlog — FFT visualization helpers
**Date:** 2026-05-13
**From:** SpeakerHero / itsocialist
**Severity:** P2 — quality-of-life, not blocking

---

## TL;DR

voice-lib should ship first-class helpers (and ideally a ready-made React
component) for visualizing voice activity from `useConversation` /
`useVoiceDuplex`. SpeakerHero is having trouble building this on top of the
current raw-FFT-data primitives.

## What exists today

`UseConversationResult` exposes two optional methods (passthroughs to the
ElevenLabs SDK's AnalyserNode):

```ts
getInputByteFrequencyData?: () => Uint8Array;   // mic input frequency bins (0–255)
getOutputByteFrequencyData?: () => Uint8Array;  // agent output frequency bins (0–255)
```

Plus a binary `agentVolume: 0 | 1` which is documented as not useful for
real visualization (the v0.2.x audit explicitly called this out).

## What consumers actually need

To render a real-time waveform / frequency-bar UI from `useConversation`,
a consumer must today:

1. Call `getInputByteFrequencyData()` (or output) inside a `requestAnimationFrame`
   loop
2. Allocate a `Uint8Array(N)` buffer and reuse it across frames (no helper)
3. Aggregate the 1024 raw bins into a manageable band count (no helper)
4. Normalize values, handle silence floor, smooth jitter (no helper)
5. Render to a Canvas or via DOM (no component)

That's a lot of plumbing per consumer. The result is fragile: SpeakerHero's
waveform UI doesn't reflect actual speech well, and the team isn't sure
whether the issue is their rendering, their normalization, or the underlying
data.

## Proposed scope (target v0.4.0)

Two layers, additive:

### Layer 1: normalized helpers on `useConversation`

```ts
// Adds to UseConversationResult:
inputLevel: number;            // 0.0–1.0 RMS amplitude of mic, smoothed
outputLevel: number;           // 0.0–1.0 RMS amplitude of agent audio, smoothed
inputBands: (count: number) => number[];   // 0.0–1.0 per band, mic
outputBands: (count: number) => number[];  // 0.0–1.0 per band, agent

// Plus: an internal rAF loop driven by the hook (off when no consumer reads
// these fields, on when at least one does — useSyncExternalStore-friendly).
```

`inputLevel` / `outputLevel` give a useful continuous-volume scalar (replacing
the 0/1 `agentVolume` quirk). `inputBands(N)` aggregates the raw frequency
bins into N evenly-spaced bands, log-scaled for human-perception fidelity.

### Layer 2: ready-made React components

```tsx
import { VoiceWaveform, VoiceMeter } from '@itsocialist/voice/react';

// Frequency-band bars (audio visualizer style)
<VoiceWaveform
  source="input" | "output" | "both"
  bands={24}
  className="..."
  // styling tokens: barColor, gapPx, minHeightPx, etc.
/>

// Single-value volume meter (radial / linear)
<VoiceMeter source="input" />
```

Self-managing canvas + rAF loop. Drop-in for the 80% case. Consumers who
want custom rendering use Layer 1 helpers instead.

## Why this is non-blocking

SpeakerHero can keep using the raw `getInputByteFrequencyData` /
`getOutputByteFrequencyData` paths. They work; they're just unergonomic.
Voice-lib should ship the helpers + components but it's not a P0.

## Open questions

- **Should `inputLevel` come from the same AnalyserNode as the SDK uses, or
  from a separate Web Audio chain?** Same AnalyserNode is simpler but means
  we're tied to the SDK's analyser config (FFT size, smoothingTimeConstant).
  Separate chain gives us control but doubles the analyser cost.
- **Band aggregation: linear vs log frequency scale?** Linear is simpler;
  log is what human ears want. Default to log; allow `scale: 'linear' | 'log'`
  on `inputBands(count, opts)`.
- **rAF loop: hook-internal or consumer-driven?** Hook-internal is the pleasant
  API but adds a constant rAF cost. Hide it behind opt-in (only runs when
  someone subscribes to `inputLevel` / etc).

## Slotting

Filed for v0.4.0 alongside the audio cache, observability hooks, and Hume EVI
3 backend. None of those are blocking either, but together they make a
coherent "polish + multi-backend" release after the v0.3.x cycle wraps.
