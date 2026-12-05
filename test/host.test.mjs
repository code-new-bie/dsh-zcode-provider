import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createQuotaService, apply } from '../lib/index.mjs';
import { QuotaError } from '../lib/quota.mjs';
import { makeProvider } from '../lib/provider.mjs';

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
  assert.equal(routes.size,6);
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
  assert.equal((await call('provider-repair',{region:'cn'})).ok,false);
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

test('manual refresh bypasses cache while normal page entry reuses it',async()=>{
  let calls=0;
  const service=createQuotaService({resolve:async()=>({value:'key'}),query:async()=>({windows:{},plan:'lite',generation:++calls}),now:()=>0});
  const a=await service.read('cn');
  assert.equal(a.cached,false);
  const b=await service.read('cn');
  assert.equal(b.cached,true);
  assert.equal(b.quota.generation,1);
  const c=await service.read('cn',{force:true});
  assert.equal(c.cached,false);
  assert.equal(c.quota.generation,2);
  assert.equal(calls,2);
});
test('credential rotation during an active query cannot return old account data',async()=>{
  let key='old-key',finishOld,startOld;
  const started=new Promise(resolve=>{startOld=resolve});
  const service=createQuotaService({
    resolve:async()=>({value:key}),
    query:async({key,signal})=>{
      if(key==='old-key'){
        startOld(signal);
        await new Promise(resolve=>{finishOld=resolve});
        return {plan:'old-account',windows:{}};
      }
      return {plan:'new-account',windows:{}};
    },
  });
  const old=service.read('cn');
  const signal=await started;
  key='new-key';
  const fresh=await service.read('cn');
  assert.equal(fresh.quota.plan,'new-account');
  assert.equal(signal.aborted,true);
  finishOld();
  assert.deepEqual(await old,{status:'unavailable'});
  assert.equal((await service.read('cn')).quota.plan,'new-account');
});
test('recheck credential after query and discard response if changed',async()=>{
  let key='old-key';
  const service=createQuotaService({resolve:async()=>({value:key}),query:async()=>{key='new-key';return {plan:'old-account',windows:{}};}});
  assert.deepEqual(await service.read('cn'),{status:'error',code:'credential-changed'});
});
test('dispose aborts in-flight quota and discards late completion',async()=>{
  let done,start;
  const started=new Promise(resolve=>{start=resolve});
  const service=createQuotaService({resolve:async()=>({value:'key'}),query:async({signal})=>{start(signal);await new Promise(resolve=>{done=resolve});return {plan:'lite',windows:{}};}});
  const pending=service.read('cn');
  const signal=await started;
  service.dispose();
  assert.equal(signal.aborted,true);
  done();
  assert.deepEqual(await pending,{status:'unavailable'});
});

test('disable cancels active inference and refuses further requests',async()=>{
  const preset=makeProvider('cn');
  const routes=new Map();
  let dispose,start;
  const started=new Promise(resolve=>{start=resolve});
  let calls=0;
  apply({
    credentials:{resolve:async()=>({value:'test-key'})},
    settings:{writable:true,describe:()=>[{ns:'llm-pi-ai',revision:1,value:{providers:{[preset.id]:preset.profile}}}],mutate:async()=>{assert.fail('must not write settings');}},
    llm:{async *stream({signal}){
      calls++;
      start(signal);
      if(!signal.aborted)await new Promise(resolve=>signal.addEventListener('abort',resolve,{once:true}));
      yield {type:'finish',reason:{kind:'aborted'}};
    }},
    effect:fn=>{dispose=fn();},
    connection:{fetch:{register:route=>routes.set(route.path,route.fetch)}},
  });
  const method='dsh-zcode-provider.connection-test';
  const invoke=async()=>{
    const response=await routes.get('/api/'+method)(new Request('http://localhost/api/'+method,{
      method:'POST',headers:{'content-type':'application/json'},
      body:JSON.stringify({type:'client-request',rpcId:'lifecycle',method,payload:{region:'cn',model:'glm-5.4',confirm:true}})
    }));
    return (await response.json()).result;
  };
  const pending=invoke();
  const signal=await started;
  assert.deepEqual(await invoke(),{ok:true,value:{status:'busy'}});
  dispose();
  assert.equal(signal.aborted,true);
  assert.deepEqual(await pending,{ok:true,value:{status:'aborted'}});
  assert.deepEqual(await invoke(),{ok:true,value:{status:'unavailable'}});
  assert.equal(calls,1);
});
