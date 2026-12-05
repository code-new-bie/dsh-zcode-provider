import { pathToFileURL } from 'node:url';

const regions = Object.freeze({
  cn: { origin: 'https://open.bigmodel.cn', env: 'ZCODE_CODING_PLAN_CN_API_KEY' },
  global: { origin: 'https://api.z.ai', env: 'ZCODE_CODING_PLAN_GLOBAL_API_KEY' },
});

const finite = n => typeof n === 'number' && Number.isFinite(n);
const nonnegative = n => finite(n) && n >= 0 ? n : null;

function windowName(row) {
  if (row.type === 'TOKENS_LIMIT' && row.unit === 3 && row.number === 5) return 'fiveHour';
  if (row.type === 'TOKENS_LIMIT' && row.unit === 6 && [1, 7].includes(row.number)) return 'weekly';
  if (row.type === 'TIME_LIMIT' && row.unit === 5 && row.number === 1) return 'mcpMonthly';
  return null;
}

export function normalizeQuota(payload) {
  if (!payload || payload.success === false || (payload.code !== undefined && ![0, 200].includes(payload.code))) {
    throw new Error('Quota service rejected request');
  }
  const data = payload.data;
  if (!data || !Array.isArray(data.limits)) throw new Error('Unsupported quota response');
  const windows = {};
  for (const row of data.limits) {
    if (!row || typeof row !== 'object') continue;
    const name = windowName(row);
    if (!name) continue;
    if (Object.hasOwn(windows, name)) throw new Error('Ambiguous quota window');
    const usedPercent = nonnegative(row.percentage);
    const reset = nonnegative(row.nextResetTime);
    windows[name] = {
      usedPercent,
      remainingPercent: usedPercent === null ? null : Math.max(0, 100 - usedPercent),
      resetsAt: reset !== null && reset >= 1e12 && reset < 8.64e15 ? new Date(reset).toISOString() : null,
    };
    if (name === 'mcpMonthly') {
      Object.assign(windows[name], { used: nonnegative(row.currentValue), limit: nonnegative(row.usage), remaining: nonnegative(row.remaining) });
    }
  }
  if (!Object.keys(windows).length) throw new Error('No recognized quota windows');
  const plan = typeof data.level === 'string' && /^[a-z0-9_-]{1,32}$/i.test(data.level) ? data.level : null;
  return { plan, windows };
}

export async function queryQuota({ region, key, fetchImpl = fetch }) {
  if (!Object.hasOwn(regions, region)) throw new Error('Region must be cn or global');
  if (typeof key !== 'string' || !key.trim() || /[\r\n]/.test(key)) throw new Error('Missing or invalid Coding Plan API Key');
  const url = regions[region].origin + '/api/monitor/usage/quota/limit';
  let response;
  try {
    response = await fetchImpl(url, {
      method: 'GET',
      headers: { Authorization: key.trim(), Accept: 'application/json' },
      redirect: 'error',
      signal: AbortSignal.timeout(10000),
    });
  } catch {
    throw new Error('Quota request failed (network, timeout or redirect)');
  }
  if (!response.ok) {
    if (response.body) await response.body.cancel().catch(() => {});
    throw new Error('Quota request failed: HTTP ' + response.status);
  }
  let payload;
  try { payload = await response.json(); } catch { throw new Error('Invalid quota response'); }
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
