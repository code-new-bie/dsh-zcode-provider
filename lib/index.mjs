import { createHash } from 'node:crypto';
import { queryQuota, QuotaError } from './quota.mjs';
import { configureProvider } from './provider.mjs';
import { discoverCatalog } from './catalog.mjs';
import { testConnection } from './connection-test.mjs';

export const name = 'zcode-provider';
export const inject = ['connection', 'credentials', 'settings', 'llm'];

const refs = Object.freeze({
  cn: 'ZCODE_CODING_PLAN_CN_API_KEY',
  global: 'ZCODE_CODING_PLAN_GLOBAL_API_KEY',
});
const ttlMs = 60_000;

export function createQuotaService({ resolve, query = queryQuota, now = Date.now }) {
  const cache = new Map();
  const inflight = new Map();
  let disposed = false;
  const read = async (region, { force = false } = {}) => {
    if (disposed || typeof region !== 'string' || !Object.hasOwn(refs, region)) return { status: 'unavailable' };
    try {
      const credential = await resolve(refs[region]);
      if (disposed) return {status:'unavailable'};
      const key = credential?.value;
      const old = inflight.get(region);
      if (typeof key !== 'string' || !key.trim()) {
        cache.delete(region);
        old?.controller.abort();
        inflight.delete(region);
        return {status:'unconfigured'};
      }
      const fingerprint = createHash('sha256').update(key).digest('hex');
      if (old?.fingerprint === fingerprint) return old.promise;
      if (old) { old.controller.abort(); inflight.delete(region); }
      const saved = cache.get(region);
      if (!force && saved?.fingerprint === fingerprint && now()-saved.at >= 0 && now()-saved.at < ttlMs) {
        return {...saved.result,cached:true};
      }
      cache.delete(region);
      const entry = {fingerprint, controller:new AbortController()};
      const run = async () => {
        try {
          const quota = await query({region,key,signal:entry.controller.signal});
          if (disposed || inflight.get(region)!==entry) return {status:'unavailable'};
          const latest = await resolve(refs[region]);
          if (disposed || inflight.get(region)!==entry) return {status:'unavailable'};
          if (latest?.value !== key) return {status:'error',code:'credential-changed'};
          const result = {status:'ok',quota,cached:false};
          cache.set(region,{fingerprint,at:now(),result});
          return result;
        } catch(error) {
          if (disposed || inflight.get(region)!==entry) return {status:'unavailable'};
          if(error instanceof QuotaError) return {status:'error',code:error.code,...(Number.isInteger(error.httpStatus)?{httpStatus:error.httpStatus}:{})};
          return {status:'error'};
        } finally {
          if(inflight.get(region)===entry) inflight.delete(region);
        }
      };
      inflight.set(region,entry);
      entry.promise=run();
      return await entry.promise;
    } catch {
      return {status:'error',code:'credential-read'};
    }
  };
  return {
    read,
    dispose() {
      disposed=true;cache.clear();
      for(const entry of inflight.values())entry.controller.abort();
      inflight.clear();
    },
  };
}

export function apply(ctx) {
  const service = createQuotaService({ resolve: ref => ctx.credentials.resolve(ref) });
  const lifetime = new AbortController();
  ctx.effect(() => () => { lifetime.abort(); service.dispose(); });
  const runningTests = new Set();
  const handle = async (endpoint, payload, signal) => {
    if (!['quota', 'provider-status', 'provider-add', 'provider-repair', 'catalog', 'connection-test'].includes(endpoint) || !payload || typeof payload.region !== 'string' || !Object.hasOwn(refs, payload.region)) {
      return { ok: false, error: { code: 'internal', message: 'Unsupported quota request', details: {} } };
    }
    if (lifetime.signal.aborted) return {ok:true,value:{status:'unavailable'}};
    if (endpoint === 'connection-test') {
      if (payload.confirm !== true) return {ok:false,error:{code:'internal',message:'Explicit confirmation required',details:{}}};
      if (runningTests.has(payload.region)) return {ok:true,value:{status:'busy'}};
      runningTests.add(payload.region);
      try {
        const timeout = AbortSignal.timeout(30000);
        const testSignal = AbortSignal.any([lifetime.signal,timeout,...(signal?[signal]:[])]);
        const value = await testConnection({settings:ctx.settings,llm:ctx.llm,resolve:ref=>ctx.credentials.resolve(ref),region:payload.region,model:payload.model,signal:testSignal});
        return {ok:true,value:lifetime.signal.aborted?{status:'aborted'}:value};
      } finally { runningTests.delete(payload.region); }
    }
    if (endpoint === 'quota') return { ok: true, value: await service.read(payload.region,{force:payload.force===true}) };
    if (endpoint === 'catalog') {
      try {
        const credential = await ctx.credentials.resolve(refs[payload.region]);
        return {ok:true,value:await discoverCatalog({region:payload.region,key:credential?.value})};
      } catch { return {ok:true,value:{status:'error'}}; }
    }
    if (['provider-add','provider-repair'].includes(endpoint) && payload.confirm !== true) {
      return { ok:false,error:{code:'internal',message:'Explicit confirmation required',details:{}} };
    }
    return {ok:true,value:await configureProvider({settings:ctx.settings,region:payload.region,install:endpoint === 'provider-add',repair:endpoint === 'provider-repair'})};
  };
  // Exact shared API routes are carrier-neutral and restricted by DSH to owner peers.
  for (const endpoint of ['quota', 'provider-status', 'provider-add', 'provider-repair', 'catalog', 'connection-test']) {
    const method = 'dsh-zcode-provider.' + endpoint;
    ctx.connection.fetch.register({
      path: '/api/' + method,
      methods: ['POST'],
      requestBody: 'buffered',
      async fetch(request) {
        if (request.headers.get('content-type')?.split(';', 1)[0]?.trim().toLowerCase() !== 'application/json') return new Response('Unsupported media type', {status:415});
        let message;
        try { message = await request.json(); } catch { return new Response('Invalid JSON', {status:400}); }
        if (!message || message.type !== 'client-request' || typeof message.rpcId !== 'string' || message.method !== method || !Object.hasOwn(message, 'payload')) return new Response('Invalid RPC envelope', {status:400});
        let result;
        try { result = await handle(endpoint, message.payload, request.signal); }
        catch { result = {ok:false,error:{code:'internal',message:'Plugin request failed',details:{}}}; }
        return Response.json({type:'server-response',rpcId:message.rpcId,result});
      },
    });
  }
}
