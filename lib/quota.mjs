import { pathToFileURL } from 'node:url';

const regions = Object.freeze({
  cn: { origin: 'https://open.bigmodel.cn', env: 'ZCODE_CODING_PLAN_CN_API_KEY' },
  global: { origin: 'https://api.z.ai', env: 'ZCODE_CODING_PLAN_GLOBAL_API_KEY' },
});

const finite = n => typeof n === 'number' && Number.isFinite(n);
const nonnegative = n => finite(n) && n >= 0 ? n : null;

export class QuotaError extends Error {
  constructor(code, message, httpStatus) {
    super(message);
    this.code = code;
    if (Number.isInteger(httpStatus)) this.httpStatus = httpStatus;
  }
}

function windowName(row) {
  const planLimit = ['TOKENS_LIMIT','CREDIT_LIMIT'].includes(row.type);
  if (planLimit && row.unit === 3 && row.number === 5) return 'fiveHour';
  if (planLimit && row.unit === 6) return 'weekly';
  if (row.type === 'TIME_LIMIT' && row.unit === 5 && row.number === 1) return 'mcpMonthly';
  return null;
}

export function normalizeQuota(payload) {
  if (!payload || payload.success === false || (payload.code !== undefined && ![0, 200].includes(payload.code))) {
    throw new QuotaError('service-rejected','Quota service rejected request');
  }
  const data = payload.data;
  if (data === null || (data && Array.isArray(data.limits) && data.limits.length === 0)) throw new QuotaError('empty-quota','No quota data returned');
  if (!data || !Array.isArray(data.limits)) throw new QuotaError('invalid-response','Unsupported quota response');
  const windows = {};
  for (const row of data.limits) {
    if (!row || typeof row !== 'object') continue;
    const name = windowName(row);
    if (!name) continue;
    if (Object.hasOwn(windows, name)) throw new QuotaError('ambiguous-quota','Ambiguous quota window');
    const usedPercent = nonnegative(row.percentage);
    const reset = nonnegative(row.nextResetTime);
    windows[name] = {
      kind: row.type === 'CREDIT_LIMIT' ? 'credits' : row.type === 'TOKENS_LIMIT' ? 'tokens' : 'mcp',
      usedPercent,
      remainingPercent: usedPercent === null ? null : Math.max(0, 100 - usedPercent),
      resetsAt: reset !== null && reset >= 1e12 && reset < 8.64e15 ? new Date(reset).toISOString() : null,
    };
    if (name === 'mcpMonthly' || row.type === 'CREDIT_LIMIT') {
      Object.assign(windows[name], { used: nonnegative(row.currentValue), limit: nonnegative(row.usage), remaining: nonnegative(row.remaining) });
    }
  }
  if (!Object.keys(windows).length) throw new QuotaError('unsupported-quota','No recognized quota windows');
  const plan = typeof data.level === 'string' && /^[a-z0-9_-]{1,32}$/i.test(data.level) ? data.level : null;
  return { plan, windows };
}

export async function queryQuota({ region, key, fetchImpl = fetch, signal }) {
  if (typeof region !== 'string' || !Object.hasOwn(regions, region)) throw new Error('Region must be cn or global');
  if (typeof key !== 'string' || !key.trim() || /[\r\n]/.test(key)) throw new QuotaError('invalid-key','Missing or invalid Coding Plan API Key');
  const url = regions[region].origin + '/api/monitor/usage/quota/limit';
  const timeout=AbortSignal.timeout(10000);
  const requestSignal=signal?AbortSignal.any([signal,timeout]):timeout;
  let response;
  try {
    response = await fetchImpl(url, {
      method: 'GET',
      headers: { Authorization: key.trim(), Accept: 'application/json' },
      redirect: 'error',
      signal: requestSignal,
    });
  } catch (error) {
    throw new QuotaError(error?.name === 'TimeoutError' || error?.name === 'AbortError' ? 'timeout' : 'network','Quota request failed (network, timeout or redirect)');
  }
  if (!response.ok) {
    if (response.body) await response.body.cancel().catch(() => {});
    throw new QuotaError([401,403].includes(response.status) ? 'unauthorized' : response.status === 404 ? 'not-found' : response.status === 429 ? 'rate-limited' : 'http-error','Quota request failed: HTTP ' + response.status,response.status);
  }
  let payload;
  try {
    if (!response.body) throw new Error('Empty response');
    const reader=response.body.getReader();
    const decoder=new TextDecoder();
    let size=0,body='';
    try {
      for(;;){
        const {done,value}=await reader.read();
        if(done)break;
        size+=value.byteLength;
        if(size>256*1024){await reader.cancel().catch(()=>{});throw new QuotaError('oversized-response','Quota response too large');}
        body+=decoder.decode(value,{stream:true});
      }
    }finally{reader.releaseLock();}
    payload=JSON.parse(body+decoder.decode());
  }catch(error){
    if(error instanceof QuotaError)throw error;
    if(requestSignal.aborted||['TimeoutError','AbortError'].includes(error?.name))throw new QuotaError('timeout','Quota response timed out or cancelled');
    throw new QuotaError('invalid-response','Invalid quota response');
  }
  return { region, ...normalizeQuota(payload), fetchedAt: new Date().toISOString() };
}

async function main(args, env) {
  if (args.length !== 1 || !Object.hasOwn(regions, args[0])) {
    throw new Error('Usage: node lib/quota.mjs cn|global');
  }
  const region = args[0];
  const result = await queryQuota({ region, key: env[regions[region].env] });
  process.stdout.write(JSON.stringify(result, null, 2) + '\n');
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main(process.argv.slice(2), process.env).catch(error => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
