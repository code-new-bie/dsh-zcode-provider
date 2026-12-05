import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalizeCatalog, discoverCatalog } from '../lib/catalog.mjs';

const fixture={data:[
  {id:'glm-5.4',max_input_tokens:900000,max_tokens:131072},
  {id:'GLM-5.3-Flash'},
  {id:'glm-new',max_input_tokens:1,max_tokens:-1},
  {id:'GLM-5.4'},
  {id:'unrelated'},
  {id:'glm-<script>'},
]};
test('listing deduplicates GLM ids without inventing model capacity',()=>{
  const r=normalizeCatalog(fixture,'cn');
  assert.deepEqual(r.models,[
    {id:'glm-5.4',preset:true,maxInputTokens:900000,maxTokens:131072},
    {id:'GLM-5.3-Flash',preset:true,maxInputTokens:null,maxTokens:null},
    {id:'glm-new',preset:false,maxInputTokens:1,maxTokens:null},
  ]);
  assert.deepEqual(r.notListedPresets,[]);
  assert.equal(r.partial,false);
  const p=normalizeCatalog({data:[],has_more:true},'global');
  assert.equal(p.partial,true);
  assert.deepEqual(p.notListedPresets,['glm-5.4','glm-5.3-flash']);
  assert.throws(()=>normalizeCatalog({models:[]},'cn'));
});
test('catalog sends read-only request only to regional paid-plan endpoint',async()=>{
  for(const [region,host] of [['cn','open.bigmodel.cn'],['global','api.z.ai']]){
    const result=await discoverCatalog({region,key:'test-key',fetchImpl:async(url,opts)=>{
      assert.equal(url,'https://'+host+'/api/anthropic/v1/models?limit=100');
      assert.equal(opts.method,'GET');
      assert.equal(opts.headers['x-api-key'],'test-key');
      assert.equal(opts.redirect,'error');
      assert.ok(opts.signal instanceof AbortSignal);
      return new Response(JSON.stringify(fixture));
    }});
    assert.equal(result.status,'ok');
    assert.ok(!JSON.stringify(result).includes('test-key'));
  }
});
test('no request without a valid key or known region; never echo response errors',async()=>{
  const never=async()=>{assert.fail('unexpected fetch')};
  assert.deepEqual(await discoverCatalog({region:'cn',key:'',fetchImpl:never}),{status:'unconfigured'});
  assert.deepEqual(await discoverCatalog({region:['cn'],key:'secret',fetchImpl:never}),{status:'unavailable'});
  assert.deepEqual(await discoverCatalog({region:'cn',key:'a\nb',fetchImpl:never}),{status:'error'});
  for(const [status,expected] of [[404,'unsupported'],[405,'unsupported'],[501,'unsupported'],[403,'unauthorized'],[401,'unauthorized'],[429,'error'],[500,'error']]){
    assert.deepEqual(await discoverCatalog({region:'cn',key:'secret',fetchImpl:async()=>new Response('secret',{status})}),{status:expected});
  }
  assert.deepEqual(await discoverCatalog({region:'cn',key:'secret',fetchImpl:async()=>{throw new Error('secret')}}),{status:'error'});
});
test('rejects oversized and malformed listings',async()=>{
  for(const body of ['x'.repeat(300000),'not json','{}']){
    assert.deepEqual(await discoverCatalog({region:'cn',key:'secret',fetchImpl:async()=>new Response(body)}),{status:'error'});
  }
});
