import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import * as plugin from '../lib/index.mjs';
import { makeProvider } from '../lib/provider.mjs';

const require = createRequire(join(process.argv[2], '@deepseek-ai/dsh/package.json'));
const load = async id => import(pathToFileURL(require.resolve(id)).href);
const { Context } = await load('@deepseek-ai/cordis');
const { HostConnectionService } = await load('@deepseek-ai/dsh-client-connection');
const ctx = new Context();
let activated = false;
const preset=makeProvider('cn');
let key,probeCalls=0;
ctx.provide('llm', { async *stream(options) {
  probeCalls++;
  assert.equal(options.provider,preset.id);
  assert.equal(options.model,'glm-5.4');
  assert.equal(options.maxTokens,128);
  yield {type:'text-delta',text:'OK'};
  yield {type:'usage',usage:{inputTokens:5,outputTokens:1}};
  yield {type:'finish',reason:{kind:'stop'}};
} });
ctx.provide('credentials', { resolve: async ref => {assert.equal(ref,preset.profile.apiKeyEnv);return key?{value:key}:undefined;} });
ctx.provide('settings', { writable: true, describe: () => [{ ns: 'llm-pi-ai', revision: 0, value: { providers: {[preset.id]:preset.profile} } }], mutate: async () => {assert.fail('unexpected write');} });
// Desktop-style fixture: actual installed Connection, deliberately no WebServer.
const connection = new HostConnectionService(ctx, [], {});
await ctx.plugin({ inject: plugin.inject, apply(c) { plugin.apply(c); activated = true; } });
assert.equal(activated,true,'plugin did not activate');
const shared = connection.createSharedFetchHandler('/api');
const method = 'dsh-zcode-provider.quota';
const request = () => new Request('http://localhost/api/' + method, {
  method:'POST', headers:{'content-type':'application/json'},
  body:JSON.stringify({type:'client-request',rpcId:'smoke',method,payload:{region:'cn'}}),
});
const denied = await shared.fetch(request(), {principal:{kind:'other'}});
assert.equal(denied.status,403);
const response = await shared.fetch(request(), connection.browserPeer);
assert.equal(response.status,200);
assert.deepEqual(await response.json(),{type:'server-response',rpcId:'smoke',result:{ok:true,value:{status:'unconfigured'}}});
console.log('Real DSH Connection: plugin activated without webServer; owner RPC passed; non-owner rejected');

key='fake-ci-key';
const probeMethod='dsh-zcode-provider.connection-test';
const probeRequest=confirm=>new Request('http://localhost/api/'+probeMethod,{
  method:'POST',headers:{'content-type':'application/json'},
  body:JSON.stringify({type:'client-request',rpcId:'probe',method:probeMethod,payload:{region:'cn',model:'glm-5.4',confirm}})
});
assert.equal((await shared.fetch(probeRequest(true),{principal:{kind:'other'}})).status,403);
const refused=await (await shared.fetch(probeRequest(false),connection.browserPeer)).json();
assert.equal(refused.result.ok,false);
assert.equal(probeCalls,0);
const verified=await (await shared.fetch(probeRequest(true),connection.browserPeer)).json();
assert.equal(verified.result.value.status,'ok');
assert.equal(verified.result.value.usage.outputTokens,1);
assert.equal(probeCalls,1);
assert.ok(!JSON.stringify(verified).includes(key));
console.log('Real DSH Connection: inference RPC confirmation and owner access verified with fake LLM (no network)');
