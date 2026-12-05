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

test('recognizes all three documented regional endpoint and protocol pairs',async()=>{
  for(const region of ['cn','global']){
    const {id,profile}=makeProvider(region);
    for(const [api,path] of [['openai-responses','/api/v1'],['openai-completions','/api/coding/paas/v4']]){
      const next=structuredClone(profile);
      next.api=api;
      next.baseURL=new URL(profile.baseURL).origin+path+'/';
      for(const model of next.models)delete model.compat;
      const h=harness({[id]:next});
      assert.equal((await configureProvider({settings:h.settings,region})).status,'configured');
      assert.equal(h.calls.length,0);
      next.baseURL=new URL(profile.baseURL).origin+'/api/paas/v4';
      const wrong=harness({[id]:next});
      assert.equal((await configureProvider({settings:wrong.settings,region,repair:true})).status,'existing');
      assert.equal(wrong.calls.length,0);
    }
  }
});
test('explicit repair unsets only stale adaptive-thinking fields and preserves user settings',async()=>{
  const {id,profile}=makeProvider('cn');
  profile.api='openai-responses';
  profile.baseURL='https://open.bigmodel.cn/api/v1';
  profile.compat={forceAdaptiveThinking:true,supportsDeveloperRole:false};
  profile.models[0].compat.supportsStrictMode=false;
  profile.modelOverrides={'glm-5.4':{compat:{forceAdaptiveThinking:false,supportsMaxOutputTokens:true}}};
  profile.models[1].contextWindow=500000;
  let revision=7,calls=0;
  const providers={[id]:profile,other:{api:'unrelated',compat:{forceAdaptiveThinking:true}}};
  const settings={
    writable:true,
    describe:()=>[{ns:'llm-pi-ai',revision,value:{providers:structuredClone(providers)}}],
    async mutate(ns,ops,expected){
      assert.equal(ns,'llm-pi-ai');
      assert.equal(expected,revision);
      calls++;
      assert.equal(ops.length,4);
      for(const op of ops){
        assert.equal(op.op,'unset');
        assert.equal(op.path[1],id);
        assert.equal(op.path.at(-1),'forceAdaptiveThinking');
        const parent=op.path.slice(1,-1).reduce((node,k)=>node[k],providers);
        delete parent[op.path.at(-1)];
      }
      revision++;
    }
  };
  assert.equal((await configureProvider({settings,region:'cn'})).status,'compat-mismatch');
  assert.equal(calls,0);
  assert.equal((await configureProvider({settings,region:'cn',repair:true})).status,'configured');
  assert.equal(calls,1);
  assert.deepEqual(profile.compat,{supportsDeveloperRole:false});
  assert.deepEqual(profile.models[0].compat,{supportsStrictMode:false});
  assert.deepEqual(profile.modelOverrides['glm-5.4'].compat,{supportsMaxOutputTokens:true});
  assert.equal(profile.models[1].contextWindow,500000);
  assert.equal(profile.api,'openai-responses');
  assert.equal(profile.baseURL,'https://open.bigmodel.cn/api/v1');
  assert.equal(providers.other.compat.forceAdaptiveThinking,true);
  assert.equal((await configureProvider({settings,region:'cn',repair:true})).status,'configured');
  assert.equal(calls,1);
});
test('Anthropic retains adaptive thinking, and repair never creates missing providers',async()=>{
  const {id,profile}=makeProvider('cn');
  const h=harness({[id]:profile});
  assert.equal((await configureProvider({settings:h.settings,region:'cn',repair:true})).status,'configured');
  assert.equal(h.calls.length,0);
  const missing=harness();
  assert.equal((await configureProvider({settings:missing.settings,region:'cn',repair:true})).status,'not-configured');
  assert.equal(missing.calls.length,0);
});
