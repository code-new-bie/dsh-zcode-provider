import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createQuotaService, apply } from '../lib/index.mjs';
import { QuotaError } from '../lib/quota.mjs';

test('uses only region-specific credentials, caches for 60s, invalidates on key change', async () => {
  let clock = 0;
  let key = 'first-secret';
  let calls = 0;
  const service = createQuotaService({
    resolve: async ref => {
      assert.equal(ref, 'ZCODE_CODING_PLAN_CN_API_KEY');
      return key ? { value: key } : undefined;
    },
    query: async ({ region, key }) => {
      calls++;
      assert.equal(region, 'cn');
      assert.ok(key);
      return { plan: 'pro', windows: {} };
    },
    now: () => clock,
  });
  const first = await service.read('cn');
  assert.equal(first.status, 'ok');
  assert.ok(!JSON.stringify(first).includes(key));
  await service.read('cn');
  assert.equal(calls, 1);
  clock += 60_001;
  await service.read('cn');
  assert.equal(calls, 2);
  key = 'second-secret';
  await service.read('cn');
  assert.equal(calls, 3);
  key = '';
  assert.deepEqual(await service.read('cn'), {status:'unconfigured'});
  assert.equal(calls, 3);
  assert.deepEqual(await service.read('invalid'), {status:'unavailable'});
  service.dispose();
  assert.deepEqual(await service.read('cn'), {status:'unavailable'});
});
test('concurrent queries coalesce and errors are sanitized', async () => {
  let calls = 0;
  const service = createQuotaService({
    resolve: async () => ({value:'secret'}),
    query: async () => { calls++; throw new Error('secret'); },
  });
  const replies = await Promise.all([service.read('global'), service.read('global')]);
  assert.equal(calls, 1);
  assert.deepEqual(replies, [{status:'error'}, {status:'error'}]);
});
test('shared API registration requires no webServer and validates envelopes', async () => {
  const routes = new Map();
  let dispose;
  apply({
    credentials: { resolve: async ref => {assert.equal(ref, 'ZCODE_CODING_PLAN_GLOBAL_API_KEY'); return undefined;} },
    settings: undefined,
    effect: fn => {dispose = fn();},
    connection: {
      get rpc() {throw new Error('legacy RPC forbidden');},
      fetch:{register:route=>{
        assert.deepEqual(route.methods,['POST']);
        assert.equal(route.requestBody,'buffered');
        routes.set(route.path,route.fetch);
      }},
    },
  });
  assert.equal(routes.size,5);
  async function call(endpoint,payload,overrides={}) {
    const method='dsh-zcode-provider.'+endpoint;
    const response=await routes.get('/api/'+method)(new Request('http://localhost/api/'+method,{
      method:'POST',headers:{'content-type':'application/json'},
      body:JSON.stringify({type:'client-request',rpcId:'test-id',method,payload,...overrides}),
    }));
    if(!response.ok) return response.status;
    const envelope=await response.json();
    assert.equal(envelope.rpcId,'test-id');
    assert.equal(envelope.type,'server-response');
    return envelope.result;
  }
  assert.equal((await call('provider-add',{region:'cn'})).ok,false);
  assert.equal((await call('provider-add',{region:'cn',confirm:'true'})).ok,false);
  assert.deepEqual(await call('provider-status',{region:'cn'}),{ok:true,value:{status:'unavailable'}});
  assert.deepEqual(await call('provider-add',{region:'cn',confirm:true}),{ok:true,value:{status:'unavailable'}});
  assert.equal((await call('connection-test',{region:'cn',model:'glm-5.4'})).ok,false);
  assert.deepEqual(await call('connection-test',{region:'cn',model:'glm-5.4',confirm:true}),{ok:true,value:{status:'route-mismatch'}});
  assert.equal((await call('quota',{region:'unknown'})).ok,false);
  assert.deepEqual(await call('quota',{region:'global'}),{ok:true,value:{status:'unconfigured'}});
  assert.equal(await call('quota',{region:'global'},{method:'other'}),400);
  dispose();
});

test('quota diagnostics expose only known status and not raw secret response',async()=>{
  const service=createQuotaService({
    resolve:async()=>({value:'private-key'}),
    query:async()=>{throw new QuotaError('unauthorized','private-key',401);}
  });
  assert.deepEqual(await service.read('cn'),{status:'error',code:'unauthorized',httpStatus:401});
});
