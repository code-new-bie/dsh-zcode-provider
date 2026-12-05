import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import * as plugin from '../lib/index.mjs';

const require = createRequire(join(process.argv[2], '@deepseek-ai/dsh/package.json'));
const load = async id => import(pathToFileURL(require.resolve(id)).href);
const { Context } = await load('@deepseek-ai/cordis');
const { HostConnectionService } = await load('@deepseek-ai/dsh-client-connection');
const ctx = new Context();
let activated = false;
ctx.provide('llm', { stream() { throw new Error('No live inference allowed in CI'); } });
ctx.provide('credentials', { resolve: async () => undefined });
ctx.provide('settings', { writable: true, describe: () => [{ ns: 'llm-pi-ai', revision: 0, value: { providers: {} } }], mutate: async () => {} });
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
