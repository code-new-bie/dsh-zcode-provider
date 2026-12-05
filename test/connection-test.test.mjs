import { test } from 'node:test';
import assert from 'node:assert/strict';
import { testConnection } from '../lib/connection-test.mjs';
import { makeProvider } from '../lib/provider.mjs';

const preset=makeProvider('cn');
function fixture(overrides={}){
  let count=0;
  const opts={
    settings:{describe:()=>[{ns:'llm-pi-ai',revision:1,value:{providers:{[preset.id]:preset.profile}}}],mutate:async()=>{assert.fail('must not write settings');}},
    resolve:async ref=>{assert.equal(ref,preset.profile.apiKeyEnv);return {value:'private-key'};},
    llm:{async *stream(request){
      count++;
      assert.equal(request.provider,preset.id);
      assert.equal(request.model,'glm-5.4');
      assert.equal(request.reasoningEffort,'low');
      assert.equal(request.maxTokens,128);
      assert.deepEqual(request.messages,[{role:'user',content:[{type:'text',text:'Reply only OK.'}]}]);
      assert.deepEqual(request.tools,[]);
      assert.ok(request.signal instanceof AbortSignal);
      yield {type:'reasoning-delta',text:'private reasoning'};
      yield {type:'text-delta',text:'OK'};
      yield {type:'usage',usage:{inputTokens:10,outputTokens:2,cacheReadTokens:0,other:'private-key'}};
      yield {type:'finish',reason:{kind:'stop'}};
    }},
    region:'cn',model:'glm-5.4',now:(()=>{let t=0;return()=>t+=10;})(),
    ...overrides,
  };
  return {opts,count:()=>count};
}
test('probe uses actual selected DSH route and bounded fixed message, returns only metrics',async()=>{
  const h=fixture();
  const result=await testConnection(h.opts);
  assert.deepEqual(result,{status:'ok',model:'glm-5.4',finish:'stop',firstTextMs:10,elapsedMs:20,usage:{inputTokens:10,outputTokens:2,cacheReadTokens:0}});
  assert.equal(h.count(),1);
  assert.ok(!JSON.stringify(result).includes('private'));
});
test('never invokes model for unknown region, unknown model, incompatible route or missing key',async()=>{
  for(const [overrides,status] of [[{region:'unknown'},'unavailable'],[{model:'other'},'unavailable'],[{settings:undefined},'route-mismatch'],[{resolve:async()=>undefined},'unconfigured']]){
    const h=fixture(overrides);
    assert.deepEqual(await testConnection(h.opts),{status});
    assert.equal(h.count(),0);
  }
});
test('distinguishes missing text, error finish, incomplete streams, abort and timeout',async()=>{
  for(const [chunks,status] of [
    [[{type:'finish',reason:{kind:'stop'}}],'no-text'],
    [[{type:'finish',reason:{kind:'error',failure:{message:'private-key'}}}],'model-error'],
    [[{type:'text-delta',text:'OK'}],'model-error'],
    [[{type:'finish',reason:{kind:'aborted'}}],'aborted'],
  ]){
    const h=fixture({llm:{async *stream(){yield* chunks;}}});
    const result=await testConnection(h.opts);
    assert.equal(result.status,status);
    assert.ok(!JSON.stringify(result).includes('private-key'));
  }
  const h=fixture({llm:{async *stream(){throw Error('private-key');}}});
  assert.deepEqual(await testConnection(h.opts),{status:'model-error'});
  const aborted=fixture({signal:AbortSignal.abort()});
  assert.equal((await testConnection(aborted.opts)).status,'timeout');
});

test('native model failure returns only allowlisted code and HTTP status',async()=>{
  for(const [failure,expected] of [
    [{code:'AUTH',status:401,message:'private-key'},{status:'model-error',code:'AUTH',httpStatus:401}],
    [{code:'QUOTA',status:429,message:'private-key'},{status:'model-error',code:'QUOTA',httpStatus:429}],
    [{code:'private-key',status:12345,message:'private-key'},{status:'model-error'}]
  ]){
    const h=fixture({llm:{async *stream(){yield {type:'finish',reason:{kind:'error',failure}};}}});
    assert.deepEqual(await testConnection(h.opts),expected);
  }
});

test('discard a successful inference result after credential rotation',async()=>{
  let key='old-key';
  const h=fixture({
    resolve:async()=>({value:key}),
    llm:{async *stream(){
      yield {type:'text-delta',text:'OK'};
      key='new-key';
      yield {type:'finish',reason:{kind:'stop'}};
    }},
  });
  assert.deepEqual(await testConnection(h.opts),{status:'credential-changed'});
});
