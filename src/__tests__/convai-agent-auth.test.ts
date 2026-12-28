import { afterEach, describe, expect, it, vi } from 'vitest';
import { createConvAIAgent, resolveUniversalAgent } from '../convai/client';

const config = { agent: { agentName: 'Test', systemPrompt: 'Hi', firstMessage: 'Hello', voiceId: 'v1' } };

/** Runs `create` against a fake API and returns the body sent to agents/create. */
async function createdWith(create: () => Promise<unknown>) {
  const fetchMock = vi.fn(async (_url: string, _init?: RequestInit) =>
    new Response(JSON.stringify({ agent_id: 'a1', token: 't', signed_url: 'wss://x' })));
  vi.stubGlobal('fetch', fetchMock);
  await create();
  const call = fetchMock.mock.calls.find(([url]) => url.endsWith('/convai/agents/create'));
  return JSON.parse(String(call?.[1]?.body));
}

afterEach(() => vi.unstubAllGlobals());

describe.each([
  ['createConvAIAgent', (o: boolean) => createConvAIAgent({ ...config, enableOverrides: o }, 'k')],
  ['resolveUniversalAgent', (o: boolean) => resolveUniversalAgent('U', { ...config, enableOverrides: o }, 'k')],
])('%s', (_name, create) => {
  it('requires authentication', async () => {
    const body = await createdWith(() => create(false));
    expect(body.platform_settings).toEqual({ auth: { enable_auth: true } });
  });

  it('keeps authentication on when overrides are enabled', async () => {
    const { platform_settings: p } = await createdWith(() => create(true));
    expect(p.auth.enable_auth).toBe(true);
    expect(p.overrides.conversation_config_override.agent.prompt.prompt).toBe(true);
  });
});
