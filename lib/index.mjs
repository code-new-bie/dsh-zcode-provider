import { queryQuota } from './quota.mjs';
import { configureProvider } from './provider.mjs';
import { discoverCatalog } from './catalog.mjs';

export const name = 'zcode-provider';
export const inject = ['connection', 'credentials'];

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
      } catch {
        cache.delete(region);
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
  ctx.connection.rpc.handle('/dsh-zcode-provider', async (endpoint, payload) => {
    if (!['quota', 'provider-status', 'provider-add', 'catalog'].includes(endpoint) || !payload || typeof payload.region !== 'string' || !Object.hasOwn(refs, payload.region)) {
      return { ok: false, error: { code: 'internal', message: 'Unsupported quota request', details: {} } };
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
    return {ok:true,value:await configureProvider({settings:ctx.get?.('settings'),region:payload.region,install:endpoint === 'provider-add'})};
  }, { authority: 'loopback' });
}
