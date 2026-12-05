import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalizeQuota, queryQuota } from '../lib/quota.mjs';

const fixture = { success: true, data: { level: 'pro', limits: [
  { type: 'TOKENS_LIMIT', unit: 3, number: 5, percentage: 25, nextResetTime: 1800000000000 },
  { type: 'TOKENS_LIMIT', unit: 6, number: 1, percentage: 82 },
  { type: 'TIME_LIMIT', unit: 5, number: 1, percentage: 50, currentValue: 10, usage: 20, remaining: 10 },
] } };

test('normalizes distinct windows, plan and reset timestamp', () => {
  const result = normalizeQuota(fixture);
  assert.equal(result.plan, 'pro');
  assert.equal(result.windows.fiveHour.remainingPercent, 75);
  assert.equal(result.windows.weekly.remainingPercent, 18);
  assert.equal(result.windows.fiveHour.resetsAt, new Date(1800000000000).toISOString());
  assert.equal(result.windows.mcpMonthly.remaining, 10);
});
test('missing or unknown windows are not invented; missing percent stays null', () => {
  const result = normalizeQuota({ data: { limits: [{ type: 'TOKENS_LIMIT', unit: 3, number: 5 }] } });
  assert.equal(result.plan, null);
  assert.equal(result.windows.fiveHour.remainingPercent, null);
  assert.equal(result.windows.weekly, undefined);
});
test('rejects rejected, unknown and duplicate quota responses', () => {
  for (const payload of [{success:false}, {code:403,data:fixture.data}, {data:{limits:[]}}, {data:{limits:[fixture.data.limits[0],fixture.data.limits[0]]}}]) {
    assert.throws(() => normalizeQuota(payload));
  }
});
test('read-only request uses fixed vendor hosts and raw authorization', async () => {
  for (const [region, host] of [['cn','open.bigmodel.cn'],['global','api.z.ai']]) {
    const result = await queryQuota({region,key:'dummy-key',fetchImpl:async (url, options)=>{
      assert.equal(url,'https://' + host + '/api/monitor/usage/quota/limit');
      assert.equal(options.method,'GET');
      assert.equal(options.headers.Authorization,'dummy-key');
      assert.equal(options.redirect,'error');
      assert.ok(options.signal instanceof AbortSignal);
      return new Response(JSON.stringify(fixture));
    }});
    assert.equal(result.region,region);
    assert.ok(!JSON.stringify(result).includes('dummy-key'));
  }
});
test('fails closed on missing key, region, HTTP and network errors without leaking key', async () => {
  const never = async () => { assert.fail('must not send request'); };
  await assert.rejects(queryQuota({region:'other',key:'key',fetchImpl:never}), /Region/);
  await assert.rejects(queryQuota({region:'cn',key:'',fetchImpl:never}), /Key/);
  await assert.rejects(queryQuota({region:'cn',key:'secret',fetchImpl:async()=>new Response('secret',{status:401})}), {message:'Quota request failed: HTTP 401'});
  await assert.rejects(queryQuota({region:'cn',key:'secret',fetchImpl:async()=>{throw new Error('secret')}}), {message:'Quota request failed (network, timeout or redirect)'});
});

test('weekly quota follows official type and unit even when number is absent or changes', () => {
  for(const row of [{type:'TOKENS_LIMIT',unit:6,percentage:12},{type:'TOKENS_LIMIT',unit:6,number:2,percentage:13}]) {
    const value=normalizeQuota({data:{limits:[row]}});
    assert.equal(value.windows.weekly.remainingPercent,100-row.percentage);
  }
});
