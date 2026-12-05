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

test('credit-based V3 plans support both windows even without MCP', () => {
  const result = normalizeQuota({code:200,success:true,data:{level:'pro',limits:[
    {type:'CREDIT_LIMIT',unit:3,number:5,usage:12000,currentValue:3120,remaining:8880,percentage:26},
    {type:'CREDIT_LIMIT',unit:6,number:1,usage:60000,currentValue:60016,remaining:0,percentage:100,nextResetTime:1793830124999}
  ]}});
  assert.equal(result.windows.fiveHour.remainingPercent,74);
  assert.equal(result.windows.fiveHour.kind,'credits');
  assert.equal(result.windows.weekly.remainingPercent,0);
  assert.equal(result.windows.mcpMonthly,undefined);
});
test('legacy token windows and new credit windows retain distinct units',()=>{
  assert.equal(normalizeQuota(fixture).windows.fiveHour.kind,'tokens');
  assert.equal(normalizeQuota(fixture).windows.mcpMonthly.kind,'mcp');
});
test('safe diagnostic codes distinguish empty, rejected, unsupported, HTTP and transport errors',async()=>{
  for(const [payload,code] of [
    [{code:200,data:null},'empty-quota'],
    [{code:200,data:{limits:[]}},'empty-quota'],
    [{success:false,code:1000,msg:'secret'},'service-rejected'],
    [{data:{limits:[{type:'NEW_LIMIT',unit:3,number:5}]}},'unsupported-quota'],
    [{data:{}},'invalid-response']
  ]) assert.throws(()=>normalizeQuota(payload),{code});
  for(const [status,code] of [[401,'unauthorized'],[403,'unauthorized'],[404,'not-found'],[429,'rate-limited'],[500,'http-error']]){
    await assert.rejects(queryQuota({region:'cn',key:'secret',fetchImpl:async()=>new Response('secret',{status})}),{code,httpStatus:status});
  }
  await assert.rejects(queryQuota({region:'cn',key:'secret',fetchImpl:async()=>{throw new DOMException('secret','TimeoutError')}}),{code:'timeout'});
});

test('credit counts preserve reported totals without inventing absent values',()=>{
  const result=normalizeQuota({data:{level:'lite',limits:[
    {type:'CREDIT_LIMIT',unit:3,number:5,percentage:75,usage:12000,currentValue:9000,remaining:3000},
    {type:'CREDIT_LIMIT',unit:6,percentage:58}
  ]}});
  assert.equal(result.windows.fiveHour.remainingPercent,25);
  assert.equal(result.windows.fiveHour.remaining,3000);
  assert.equal(result.windows.fiveHour.limit,12000);
  assert.equal(result.windows.weekly.remainingPercent,42);
  assert.equal(result.windows.weekly.remaining,null);
  assert.equal(result.windows.weekly.limit,null);
});
test('oversized quota payload is rejected and body abort is classified',async()=>{
  await assert.rejects(queryQuota({region:'cn',key:'key',fetchImpl:async()=>new Response('x'.repeat(300000))}),{code:'oversized-response'});
  const response=new Response(new ReadableStream({start(controller){controller.error(new DOMException('private','AbortError'));}}));
  await assert.rejects(queryQuota({region:'cn',key:'key',fetchImpl:async()=>response}),{code:'timeout'});
});
