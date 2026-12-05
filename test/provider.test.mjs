import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeProvider, configureProvider } from '../lib/provider.mjs';

function harness(providers = {}, {conflict=false, refuse=false, ignore=false} = {}) {
  const data=structuredClone(providers);
  const calls=[];
  let revision=4;
  return {
    data,calls,
    settings:{
      writable:true,
      describe(opts) {
        assert.deepEqual(opts,{redactSecrets:true});
        return [{ns:'llm-pi-ai',revision,value:{providers:structuredClone(data)}}];
      },
      async mutate(ns,ops,expected) {
        assert.equal(ns,'llm-pi-ai');
        assert.equal(expected,revision);
        calls.push({ns,ops,expected});
        if(conflict) throw Object.assign(new Error('conflict'),{code:'SETTINGS_CONFLICT'});
        if(refuse) throw new Error('sensitive details must not leak');
        assert.equal(ops.length,1);
        const [op]=ops;
        assert.equal(op.op,'set');
        assert.equal(op.path[0],'providers');
        assert.equal(Object.hasOwn(data,op.path[1]),false);
        if(!ignore) data[op.path[1]]=structuredClone(op.value);
        revision++;
      },
    }
  };
}
test('add only the selected region, retain all existing routes and never store keys',async()=>{
  const h=harness({deepseek:{baseURL:'https://example.org',custom:'unchanged'},other:{headers:{Authorization:'secret'}}});
  assert.equal((await configureProvider({settings:h.settings,region:'cn'})).status,'not-configured');
  assert.equal(h.calls.length,0);
  assert.equal((await configureProvider({settings:h.settings,region:'cn',install:true})).status,'added');
  assert.deepEqual(h.data.deepseek,{baseURL:'https://example.org',custom:'unchanged'});
  assert.deepEqual(h.data.other,{headers:{Authorization:'secret'}});
  assert.equal(Object.hasOwn(h.data,'zcode-coding-plan-global'),false);
  assert.deepEqual(h.data['zcode-coding-plan-cn'],makeProvider('cn').profile);
  assert.equal(h.calls.length,1);
  assert.ok(!JSON.stringify(h.calls).includes('secret'));
  assert.equal((await configureProvider({settings:h.settings,region:'cn',install:true})).status,'configured');
  assert.equal(h.calls.length,1);
});
test('preserve existing user-customized provider even when endpoint differs',async()=>{
  const existing={baseURL:'https://example.org',models:[{id:'custom'}]};
  const h=harness({'zcode-coding-plan-global':existing});
  assert.equal((await configureProvider({settings:h.settings,region:'global',install:true})).status,'existing');
  assert.deepEqual(h.data['zcode-coding-plan-global'],existing);
  assert.equal(h.calls.length,0);
});
test('refuse stale writes, sanitize errors and verify committed values',async()=>{
  for(const [opts,status] of [[{conflict:true},'conflict'],[{refuse:true},'error'],[{ignore:true},'unverified']]){
    const h=harness({},opts);
    const result=await configureProvider({settings:h.settings,region:'global',install:true});
    assert.deepEqual(result,{status,provider:'zcode-coding-plan-global'});
    assert.equal(Object.keys(h.data).length,0);
  }
});
test('fail closed without service, unique namespace, revision, or supported region',async()=>{
  const h=harness();
  for(const settings of [undefined,{...h.settings,writable:false},{...h.settings,describe:()=>[{ns:'llm-pi-ai',value:{providers:{}}}]},{...h.settings,describe:()=>[{ns:'llm-pi-ai',revision:0,value:{providers:null}}]}]){
    assert.equal((await configureProvider({settings,region:'cn',install:true})).status,'unavailable');
  }
  assert.equal((await configureProvider({settings:h.settings,region:['cn'],install:true})).status,'unavailable');
  assert.equal(h.calls.length,0);
});
test('model presets retain official capacity and independent regional endpoints',()=>{
  for(const region of ['cn','global']){
    const {profile}=makeProvider(region);
    assert.equal(profile.models.length,2);
    assert.equal(profile.api,'anthropic-messages');
    assert.equal(profile.reasoning,'max');
    assert.equal(profile.baseURL,region==='cn'?'https://open.bigmodel.cn/api/anthropic':'https://api.z.ai/api/anthropic');
    for(const model of profile.models){
      assert.equal(model.contextWindow,1000000);
      assert.equal(model.maxTokens,131072);
      assert.deepEqual(model.input,['text','image']);
      assert.deepEqual(model.reasoningEfforts,{low:'low',high:'high',max:'max'});
    }
  }
  assert.equal(makeProvider('__proto__'),null);
});
