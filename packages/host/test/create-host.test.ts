import assert from 'node:assert/strict';
import {mkdirSync, mkdtempSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {test} from 'node:test';

import {
  bootHost,
  connectInMemory,
  createHost,
  HOST_FLAG_DEFAULTS,
} from '../src/index.ts';
import {testEnv} from './host-env.ts';

test('bootHost serves the portable contract through the memory transport, with no Electron', async () => {
  const dataDir = mkdtempSync(join(tmpdir(), 'loop-create-host-'));
  const project = join(dataDir, 'project');
  mkdirSync(project);

  const host = await bootHost({
    env: testEnv(dataDir),
    loadCatalog: false,
    storage: 'files',
  });

  const client = connectInMemory(
    host.dispatcher(() => ({}) as never),
    host.events,
    {remote: true},
  );

  const settings = await client.invoke('getSettings');
  assert.ok(settings);

  await client.invoke('createProject', {
    name: 'demo',
    sources: [{kind: 'folder', path: project}],
  });

  const workspace = await client.invoke('getWorkspace');
  assert.ok(workspace.projects.some(p => p.name === 'demo'));

  client.close();
  await host.dispose(100);
});

test('bootHost starts on the host flag defaults, which the shell can override', async () => {
  const dataDir = mkdtempSync(join(tmpdir(), 'loop-boot-host-flags-'));
  const host = await bootHost({
    env: {...testEnv(dataDir), featureFlags: {board: true}},
    loadCatalog: false,
  });

  for (const [id, on] of Object.entries(HOST_FLAG_DEFAULTS))
    assert.equal(
      host.context.settings.featureFlag(id as keyof typeof HOST_FLAG_DEFAULTS),
      id === 'board' ? true : on,
    );

  assert.equal(host.context.settings.featureFlag('scriptMode'), true);
  await host.context.settings.update({featureFlags: {scriptMode: false}});
  assert.equal(host.context.settings.featureFlag('scriptMode'), false);

  await host.dispose(100);
});

test('disposing the host cancels its pending MCP startup timer', async t => {
  const schedule = t.mock.method(globalThis, 'setTimeout');
  const cancel = t.mock.method(globalThis, 'clearTimeout');
  const dataDir = mkdtempSync(join(tmpdir(), 'loop-boot-host-mcp-'));
  const host = await bootHost({
    env: testEnv(dataDir),
    loadCatalog: false,
    startMcpAfterMs: 60_123,
  });

  const timer = schedule.mock.calls.find(
    call => call.arguments[1] === 60_123,
  )?.result;

  assert.ok(timer);
  t.after(() => clearTimeout(timer));
  await host.dispose(100);
  assert.ok(cancel.mock.calls.some(call => call.arguments[0] === timer));
});

test('createHost dispose always closes storage even when MCP teardown hangs', async () => {
  const dataDir = mkdtempSync(join(tmpdir(), 'loop-create-host-dispose-'));
  let storageClosed = false;

  const host = await createHost({
    env: testEnv(dataDir),
    loadCatalog: false,
    storage: {
      close: async () => {
        storageClosed = true;
      },
    },
  });

  // Simulate a hung MCP server close that never resolves.
  host.context.mcp.close = () => new Promise<void>(() => {});

  const started = Date.now();
  await host.dispose(50);
  const elapsed = Date.now() - started;

  assert.equal(storageClosed, true);
  assert.ok(elapsed < 1_500, `dispose took too long: ${elapsed}ms`);
});

test('createHost refreshes the model catalog periodically in the background and clears the timer on dispose', async t => {
  let fetches = 0;
  const origFetch = globalThis.fetch;
  globalThis.fetch = (async (input: string | URL | Request) => {
    if (String(input) === 'https://models.dev/api.json') {
      fetches++;

      return new Response(
        JSON.stringify({
          anthropic: {
            id: 'anthropic',
            name: 'Anthropic',
            npm: '@ai-sdk/anthropic',
            env: ['ANTHROPIC_API_KEY'],
            models: {
              [`claude-test-${fetches}`]: {
                id: `claude-test-${fetches}`,
                name: `Claude Test ${fetches}`,
                tool_call: true,
                limit: {context: 200_000, output: 8_192},
              },
            },
          },
        }),
        {status: 200, headers: {'content-type': 'application/json'}},
      );
    }

    return new Response('not found', {status: 404});
  }) as typeof fetch;

  t.after(() => {
    globalThis.fetch = origFetch;
  });

  const schedule = t.mock.method(globalThis, 'setInterval');
  const cancel = t.mock.method(globalThis, 'clearInterval');
  const dataDir = mkdtempSync(join(tmpdir(), 'loop-catalog-refresh-'));

  const host = await createHost({
    env: testEnv(dataDir),
    loadCatalog: 'background',
    catalogRefreshIntervalMs: 123_456,
  });

  const call = schedule.mock.calls.find(c => c.arguments[1] === 123_456);
  assert.ok(call, 'expected background catalog refresh interval');
  const timer = call.result;
  t.after(() => clearInterval(timer));

  // Wait for the initial boot refresh to settle.
  await host.context.refreshCatalog();
  assert.equal(fetches, 1);
  assert.ok(
    host.context.catalog.anthropic?.models.some(m => m.id === 'claude-test-1'),
  );

  // Trigger the periodic tick and verify it bypasses the fresh cache and broadcasts updated settings.
  let settingsPushes = 0;
  const off = host.events.subscribe(name => {
    if (name === 'settingsChanged') settingsPushes++;
  });

  t.after(off);

  const tick = call.arguments[0] as () => void;
  tick();

  // Wait for the forced refresh triggered by the tick.
  for (let i = 0; i < 50 && fetches < 2; i++) {
    await new Promise(resolve => setTimeout(resolve, 10));
  }

  await host.context.refreshCatalog();

  assert.equal(fetches, 2);
  assert.ok(
    host.context.catalog.anthropic?.models.some(m => m.id === 'claude-test-2'),
  );

  assert.ok(settingsPushes >= 1, 'expected settingsChanged broadcast');

  await host.dispose(100);
  assert.ok(cancel.mock.calls.some(c => c.arguments[0] === timer));
});
