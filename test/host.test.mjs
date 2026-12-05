import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createQuotaService, apply } from '../lib/index.mjs';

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
test('RPC is restricted to loopback, known endpoint and region', async () => {
  let rpc, dispose;
  apply({
    credentials: { resolve: async ref => {assert.equal(ref, 'ZCODE_CODING_PLAN_GLOBAL_API_KEY'); return undefined;} },
    effect: fn => {dispose = fn();},
    connection: {rpc:{handle:(path, fn, opts) => {
      assert.equal(path, '/dsh-zcode-provider');
      assert.deepEqual(opts, {authority:'loopback'});
      rpc = fn;
    }}},
  });
  assert.equal((await rpc('bad', {region:'cn'})).ok, false);
  assert.equal((await rpc('provider-add', {region:'cn'})).ok,false);
  assert.equal((await rpc('provider-add', {region:'cn',confirm:'true'})).ok,false);
  assert.deepEqual(await rpc('provider-status',{region:'cn'}),{ok:true,value:{status:'unavailable'}});
  assert.deepEqual(await rpc('provider-add',{region:'cn',confirm:true}),{ok:true,value:{status:'unavailable'}});
  assert.equal((await rpc('quota', {region:'unknown'})).ok, false);
  assert.deepEqual(await rpc('quota',{region:'global'}), {ok:true,value:{status:'unconfigured'}});
  dispose();
});
