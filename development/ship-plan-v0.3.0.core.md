# VOICE-LIB-SHIP-PLAN-V0.3.0.core v1
# ═══════════════════════════════════════════════════════════════════
# encoding: core/1.0
# created: 2026-05-12
# author: Brian Dawson <stylz> (synthesized via Claude Code)
# namespace: project:voice-lib
# direction_policy: bidirectional
# domain: voice-lib-producer-side-ship-plan
# decoder: /mnt/skills/user/core-format/SKILL.md
# ═══════════════════════════════════════════════════════════════════

## Ω (omega: purpose)
voice_lib_v0.3.0 := foundation_fix ∧ surface_cleanup ∧ convai_abstraction_skeleton
goal_hierarchy := human_likeness > latency > cost
ship_window := 2026-05-12 → 2026-05-26 (two-week sprint)
¬v1.0_before_q4_2026 (gates: 2nd_consumer ∧ all_abstractions_have_impl ∧ clean_cycle)

## Σ (sigma: state)
```
SHIPPED_THROUGH_v0.2.2 := {
  v0.1.0: TTS providers (ElevenLabs, Fish, OpenAI, Cartesia, Deepgram), STT (Deepgram, WebSpeech), ConvAI (ElevenLabs only),
  v0.2.0: universal agent + signed-url overrides, ConvAIError, timeoutMs, turnDetection, device selection, micPermission, v3_conversational default,
  v0.2.1: changeInputDevice/changeOutputDevice forwards, WebRTC initial-mic auto-fix, conversation_token transport,
  v0.2.2: expressiveMode + suggestedAudioTags (RQ-11)
}
DOWNSTREAM_CONSUMERS := { SpeakerHero (sales-sim-trainer, only known consumer) }
GITHUB := github.com/itsocialist/voice (tags v0.1.0..v0.2.2)
NPM := @itsocialist/voice (published 2026-05-12 with bypass-2FA granular token)
```

## Φ (phi: patterns — design discipline anchored by 2x consultant critique)
```
consumer_critique := { senior frontend at voice-first startup }
  → package_portability_is_the_blocker (source-only TS = adoption-fatal)
  → fake_synthesizeStream_is_worse_than_missing (logs success, returns one chunk)
  → latencyMode_is_magic_default_footgun → use MODEL_PRESETS
  → VoiceProfile required fields are type bug, not feature gap
  → barge-in/interruption is TABLE STAKES for sales/coaching, currently absent
  → BREAKING.md separate from CHANGELOG, codemods for renames

api_sdk_design_expert := { 20yr Stripe/Twilio/Vercel veteran }
  → ConvAIAgentConfig becoming kitchen-sink (12→16 fields) — subdivide NOW
  → silence_duration_ms snake_case is wire-format leak — fix in 0.3.0
  → backend abstraction = provider object with methods (steal Vercel AI SDK pattern),
    ¬string discriminator (breaks when auth shapes diverge)
  → error taxonomy: refactor ConvAIError BEFORE multi-provider (stripe-node + AWS SDK v3 shape)
  → streaming canonical: AsyncIterable<Uint8Array>, ReadableStream as adapter
  → don't v1.0 yet — gate on (a) 2nd consumer, (b) every abstraction has impl, (c) clean cycle
  → rename to provider-neutral verbs NOW: startConvAISession / resumeConvAISession / endConvAISession,
    keep createConvAIAgent as deprecated alias

convergence := both_consultants_agreed_on := {
  package_portability_is_THE_p0,
  fake_synthesizeStream_must_die,
  latencyMode_wrong_shape,
  multi_backend_convai_is_the_moat,
  CI_overdue,
  README_misleading,
  VoiceProfile_required_fields_are_a_bug
}

reconciled_disagreement := {
  RQ-12_LLM_selection: side_with_expert → ship_in_v0.3.0_inside_nested_shape (llm: { model, temperature, maxTokens }),
  convai_abstraction_timing: side_with_expert → skeleton_NOW_with_only_elevenlabs_behind_it,
  v0.3.0_scope: bigger_than_original → 3 coordinated workstreams bundled
}
```

## Ρ (rho: roadmap)
```
v0.3.0 := workstream_A ∧ workstream_B ∧ workstream_C (BREAKING, single release)
  workstream_A_foundation := {
    tsup_build → dist/_esm+cjs,
    conditional_exports_map_in_package.json,
    drop_main:./src/index.ts,
    explicit_types_field,
    CI_workflow := { tsc_noemit, vitest_run, check-providers, server_entry_react_clean_smoke_test },
    README_rewrite (drop_stale_caveats, document_full_v0.2.x_surface, VoiceDuplexProvider_in_step_0),
    BREAKING.md_separate_doc,
    fix_@briandawson_vs_@itsocialist_inconsistency (agent.md:11, src/types.ts:2),
    peer_dep_cap: react@>=18 <20
  }
  workstream_B_surface_cleanup := {
    subdivide_ConvAIAgentConfig: { agent, llm, tts, vad, session } with one-cycle flat-input acceptance,
    subdivide_ConvAISessionOverrides_mirror,
    camelCase_turnDetection: silenceDurationMs (translate at boundary),
    error_taxonomy_refactor: ConvAIError gains { type, provider, retryable, retryAfterMs, cause },
    VoiceProfile: make elevenlabsVoiceId/fishModelId/openaiVoice optional + runtime-warn on missing-for-route,
    getProviderStatus_stops_throwing,
    remove_or_fix_fake_synthesizeStream (Cartesia, Deepgram) + add provider supportsStreaming: boolean,
    synthesizeSpeechStream_reachable_through_next_handler,
    streaming_canonical_shape: { chunks: AsyncIterable<Uint8Array>, toReadableStream() },
    barge_in_interruption_API_on_useConversation (consumer-flagged table stakes),
    RQ-12: ship as nested llm.{model, temperature, maxTokens}
  }
  workstream_C_convai_abstraction := {
    ConvAIBackend_interface,
    createConvAI({ backend: elevenlabs({ apiKey }) }) factory,
    public_verbs: startConvAISession / resumeConvAISession / endConvAISession,
    SessionHandle opaque type (¬leak agentId/signedUrl/conversationToken in public type),
    deprecated_aliases: createConvAIAgent, resolveUniversalAgent, getSignedUrlWithOverrides delegate to new surface,
    only_backend_in_v0.3.0: elevenlabs (skeleton only for hume, cartesia-line, openai-realtime)
  }

v0.4.0 := strategic_human_likeness_lever
  → Hume EVI 3 as 2nd ConvAI backend (biggest empathy axis for sales-sim use cases),
  → audio cache by (profileKey, text, format) hash,
  → TTS router retry/backoff/circuit-breaker + onProviderFallback / onLatency observability hooks,
  → @itsocialist/voice/edge build (after node/buffer/crypto audit),
  → cost telemetry on TTSResponse,
  → migration guide doc: raw ElevenLabs/Cartesia SDK → voice-lib (consumer-flagged need)

v0.5.0+ := portfolio_completion
  → Cartesia Line as 3rd ConvAI backend (latency winner),
  → OpenAI Realtime as 4th ConvAI backend (tool-heavy agents),
  → unified emotion-tag markup compiler (only meaningful at N≥2 backends),
  → MCP-for-voice abstraction

v1.0.0 := q4_2026_target
  gates := {
    second_downstream_consumer_beyond_speakerhero: ⊥,
    every_p2_abstraction_has_concrete_impl: ⊥,
    clean_release_cycle_with_zero_breakage: ⊥
  }
  ¬ship_v1_before_all_three := ⊤
```

## Γ (gamma: constraints / DO NOT)
```
¬ship_latencyMode_as_top_level_config_flag (use preset functions or MODEL_PRESETS constants)
¬v1.0_before_second_backend_exists
¬MCP_for_voice_until_core_abstraction_stable (locks in)
¬keep_main:./src/index.ts_past_v0.3.0
¬tighten_VoiceProfile_required_fields_in_minor_version (only in major)
¬change_defaults_silently_between_minors (latencyMode_was_an_example)
¬ship_synthesizeStream_that_doesn't_actually_stream (worse_than_missing)
¬string_discriminator_for_convai_backend (string_discriminators_break_when_auth_shapes_diverge)
¬keep_ELEVENLABS_UNAVAILABLE_as_error_code_post_multi_backend (provider_baked_into_error_is_category_mistake)
¬defer_error_taxonomy_to_v0.4 (more_downstream_code_breaks_the_longer_you_wait)
```

## Λ (lambda: architecture decisions)
```
build_tool := tsup (esbuild-based, dual ESM/CJS, .d.ts emission)
exports_map := {
  ".": { import, require, types },
  "./next": { import, require, types },
  "./next/tts-handler": { import, require, types },  # deep imports must work, README uses them
  "./next/stt-handler": { ... },
  "./next/convai-handler": { ... },
  "./react": { ... }
}
streaming_canonical := AsyncIterable<Uint8Array>
  rationale := composes_with_for_await, works_everywhere, modern_SDK_default (OpenAI, Anthropic, Vercel AI)
  adapter := .toReadableStream() for ReadableStream consumers
backend_pattern := ConvAIBackend_interface_returning_opaque_SessionHandle
  rationale := Vercel_AI_SDK_provider_model_proven_pattern,
    string_discriminators_fail_when_auth_shapes_diverge_across_providers
error_pattern := stripe_node + aws_sdk_v3 hybrid
  fields := { type, code, provider, statusCode, retryable, retryAfterMs, cause }
config_subdivision := nested_groups_avoid_kitchen_sink
  groups := { agent, llm, tts, vad, session }
  migration := one_cycle_accept_flat_with_deprecation_warning_at_runtime
```

## ε (epsilon: explicit_tradeoffs)
```
tradeoff_v0.3.0_size := {
  pro: bundle_all_breakage_in_one_release, fewer_migration_cycles,
  con: bigger_changeset_for_speakerhero_to_absorb,
  mitigation: BREAKING.md + codemod_script + pre-release_npm_tag (alpha/beta)
}

tradeoff_subdivide_config_now := {
  pro: avoids_kitchen_sink_rot_seen_in_openai_chatcompletion,
  con: speakerhero_must_update_call_sites,
  mitigation: accept_flat_input_for_one_cycle_with_runtime_warning
}

tradeoff_convai_abstraction_skeleton_with_n=1 := {
  pro: locks_in_provider_neutral_naming_BEFORE_multiple_impls_calcify_leaky_shapes,
  con: feels_like_overengineering_to_speakerhero_who_only_needs_elevenlabs_today,
  mitigation: keep_old_function_names_as_deprecated_aliases_delegating_to_new_surface
}

tradeoff_defer_hume_to_v0.4 := {
  pro: ships_v0.3.0_in_two_weeks,
  con: speakerhero_doesnt_get_empathic_buyer_personas_until_v0.4,
  reasoning: skeleton_must_be_solid_before_2nd_backend_lands_or_we_calcify_around_elevenlabs_quirks
}

speakerhero_alignment := {
  latency_complaint_2-5s_per_turn := root_cause_is_v3_conversational_model_choice_not_v0.2.x_changes,
  RQ-12_LLM_model_fix := lands_in_v0.3.0_under_new_nested_shape,
  RQ-10_auto_reconnect := still_deferred_to_v0.4.0_or_later,
  strictmode_guard := still_deferred_(lifecycle_contract_discussion_needed)
}
```

## ν (nu: open_questions)
```
Q_v3_model_default := should_v0.3.0_change_default_from_eleven_v3_conversational_back_to_eleven_flash_v2_5_for_realtime?
  → answer_pending: speakerhero_must_pick_human_likeness_vs_latency_tradeoff
  → v0.3.0_action: keep_default, expose MODEL_PRESETS, document_tradeoff_loudly_in_README

Q_second_consumer := who_is_consumer_#2_to_validate_abstraction_before_v1.0?
  → candidates_unknown,
  → v0.3.0_action: dogfood_via_voice-demo_subdir_or_invite_one_alpha_user

Q_convai_backend_interface_shape := what_methods_must_every_backend_expose?
  → minimum: startSession, endSession,
  → maybe: resumeSession (hume-specific), createKnowledgeBase (elevenlabs-specific), registerTool (mcp-driven),
  → resolve_during_workstream_C_design_pass
```

## χ (chi: verification)
```
Q1: how many ConvAI backends in v0.3.0? A: skeleton supports N, only ElevenLabs has an impl
Q2: package can be imported from Remix/Vite/Bun/Workers? A: yes after v0.3.0 (tsup dist), no today
Q3: latencyMode in v0.3.0? A: NO — MODEL_PRESETS constants and/or preset() helper functions
Q4: cut v1.0 in v0.3.0 cycle? A: NO — gate on 2nd consumer + every abstraction has impl + clean cycle
Q5: breaking changes? A: yes — config subdivision, error taxonomy, camelCase turnDetection, opaque SessionHandle
Q6: barge-in/interruption API in v0.3.0? A: yes (consumer-flagged table stakes)
Q7: Hume EVI 3 in v0.3.0? A: NO — interface stub only, impl in v0.4.0
Q8: addresses SpeakerHero's per-turn latency complaint? A: not directly — root cause is v3 model; v0.3.0 makes the model switch ergonomic via MODEL_PRESETS
Q9: when to file ElevenLabs upstream PR for audioCaptureDefaults? A: after v0.3.0 cuts (RQ-08 full-fix needs SDK cooperation)
```

## Π (pi: deliverables_by_workstream)
```
workstream_A_artifacts := {
  package.json (build script + exports map + main/module/types),
  tsup.config.ts,
  dist/ (ESM + CJS + d.ts),
  .github/workflows/ci.yml,
  README.md (full rewrite),
  BREAKING.md,
  scripts/check-providers.ts (wired into CI)
}
workstream_B_artifacts := {
  src/types.ts (subdivided ConvAIAgentConfig + ConvAISessionOverrides),
  src/convai/client.ts (camelCase boundary + new error taxonomy),
  src/router/tts.ts (supportsStreaming flag + retry primitives stubbed for v0.4),
  src/providers/tts/{cartesia,deepgram}.ts (remove fake stream OR implement real WS stream),
  next/tts-handler.ts (stream=1 path),
  react/hooks/useConversation.ts (barge-in API + nested-config consumption)
}
workstream_C_artifacts := {
  src/convai/backend.ts (ConvAIBackend interface),
  src/convai/createConvAI.ts (factory),
  src/convai/backends/elevenlabs.ts (only impl),
  src/convai/legacy.ts (deprecated aliases for v0.2.x function names)
}
```

# ═══════════════════════════════════════════════════════════════════
# EOF
# ═══════════════════════════════════════════════════════════════════
