import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { makeProvider } from '../lib/provider.mjs';

// Resolve the adapter from the installed host, not from a mock or checkout.
const root = process.argv[2];
assert.ok(root, 'Pass npm root -g as argument');
const require = createRequire(join(root, '@deepseek-ai/dsh/package.json'));
const adapter = await import(pathToFileURL(require.resolve('@deepseek-ai/dsh-llm-pi-ai')).href);
assert.equal(typeof adapter.Config, 'function');
for (const region of ['cn', 'global']) {
  const { id, profile } = makeProvider(region);
  const validated = adapter.Config({ providers: { [id]: profile } });
  const providers = typeof validated.providers?.get === 'function'
    ? validated.providers.get() : validated.providers;
  const saved = providers?.[id];
  assert.ok(saved, id);
  assert.equal(saved.api, profile.api);
  assert.equal(saved.baseURL, profile.baseURL);
  assert.equal(saved.apiKeyEnv, profile.apiKeyEnv);
  assert.equal(saved.reasoning, 'max');
  assert.equal(saved.models.length, 2);
  for (const model of saved.models) {
    assert.equal(model.contextWindow, 1000000);
    assert.equal(model.maxTokens, 131072);
    assert.deepEqual(model.input, ['text', 'image']);
    assert.equal(model.reasoningEfforts.low, 'low');
    assert.equal(model.reasoningEfforts.high, 'high');
    assert.equal(model.reasoningEfforts.max, 'max');
    assert.equal(model.compat.forceAdaptiveThinking, true);
  }
  console.log('Installed DSH adapter Config accepts ' + id);
}

for (const region of ['cn','global']) {
  for (const [api,path] of [['openai-responses','/api/v1'],['openai-completions','/api/coding/paas/v4']]) {
    const {id,profile}=makeProvider(region);
    profile.api=api;
    profile.baseURL=new URL(profile.baseURL).origin+path;
    for(const model of profile.models) delete model.compat;
    const validated=adapter.Config({providers:{[id]:profile}});
    const providers=typeof validated.providers?.get==='function'?validated.providers.get():validated.providers;
    assert.equal(providers[id].api,api);
    for(const model of providers[id].models)assert.equal(model.compat?.forceAdaptiveThinking,undefined);
    console.log('Installed DSH adapter Config accepts protocol '+api+' for '+id);
  }
}
