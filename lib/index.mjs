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
  const read = async region => {
    if (disposed || !Object.hasOwn(refs, region)) return { status: 'unavailable' };
    if (inflight.has(region)) return inflight.get(region);
    const task = (async () => {
      try {
        const credential = await resolve(refs[region]);
        const key = credential?.value;
        if (typeof key !== 'string' || !key.trim()) {
          cache.delete(region);
          return { status: 'unconfigured' };
        }
        const { createHash } = await import('node:crypto');
        const fingerprint = createHash('sha256').update(key).digest('hex');
        const old = cache.get(region);
        if (old && old.fingerprint === fingerprint && now() - old.at < ttlMs) return old.result;
        cache.delete(region);
        const result = { status: 'ok', quota: await query({ region, key }) };
        if (!disposed) cache.set(region, { fingerprint, at: now(), result });
        return result;
      } catch (error) {
        cache.delete(region);
        if (error instanceof QuotaError) return {status:'error',code:error.code,...(Number.isInteger(error.httpStatus)?{httpStatus:error.httpStatus}:{})};
        return { status: 'error' };
      }
    })();
    inflight.set(region, task);
    try { return await task; } finally { inflight.delete(region); }
  };
  return {
    read,
    dispose() { disposed = true; cache.clear(); inflight.clear(); },
  };
}

export function apply(ctx) {
  const service = createQuotaService({ resolve: ref => ctx.credentials.resolve(ref) });
  ctx.effect(() => () => service.dispose());
  const runningTests = new Set();
  const handle = async (endpoint, payload, signal) => {
    if (!['quota', 'provider-status', 'provider-add', 'catalog', 'connection-test'].includes(endpoint) || !payload || typeof payload.region !== 'string' || !Object.hasOwn(refs, payload.region)) {
      return { ok: false, error: { code: 'internal', message: 'Unsupported quota request', details: {} } };
    }
    if (endpoint === 'connection-test') {
      if (payload.confirm !== true) return {ok:false,error:{code:'internal',message:'Explicit confirmation required',details:{}}};
      if (runningTests.has(payload.region)) return {ok:true,value:{status:'busy'}};
      runningTests.add(payload.region);
      try {
        const timeout = AbortSignal.timeout(30000);
        const value = await testConnection({settings:ctx.settings,llm:ctx.llm,resolve:ref=>ctx.credentials.resolve(ref),region:payload.region,model:payload.model,signal:signal?AbortSignal.any([signal,timeout]):timeout});
        return {ok:true,value};
      } finally { runningTests.delete(payload.region); }
    }
    if (endpoint === 'quota') return { ok: true, value: await service.read(payload.region) };
    if (endpoint === 'catalog') {
      try {
        const credential = await ctx.credentials.resolve(refs[payload.region]);
        return {ok:true,value:await discoverCatalog({region:payload.region,key:credential?.value})};
      } catch { return {ok:true,value:{status:'error'}}; }
    }
    if (endpoint === 'provider-add' && payload.confirm !== true) {
      return { ok:false,error:{code:'internal',message:'Explicit confirmation required',details:{}} };
    }
    return {ok:true,value:await configureProvider({settings:ctx.settings,region:payload.region,install:endpoint === 'provider-add'})};
  };
  // Exact shared API routes are carrier-neutral and restricted by DSH to owner peers.
  for (const endpoint of ['quota', 'provider-status', 'provider-add', 'catalog', 'connection-test']) {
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
