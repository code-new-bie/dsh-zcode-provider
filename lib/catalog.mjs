import { makeProvider } from './provider.mjs';

const maxBytes = 256 * 1024;
const validId = id => typeof id === 'string' && /^glm-[a-z0-9][a-z0-9._-]{0,78}$/i.test(id);
const validCap = n => Number.isSafeInteger(n) && n > 0 ? n : null;

export function normalizeCatalog(payload, region) {
  const preset = makeProvider(region);
  if (!preset || !Array.isArray(payload?.data)) throw new Error('Unsupported model listing');
  const known = new Map(preset.profile.models.map(model => [model.id.toLowerCase(), model]));
  const found = new Map();
  for (const row of payload.data) {
    if (!row || !validId(row.id)) continue;
    const id = row.id.toLowerCase();
    if (found.has(id)) continue;
    const local = known.get(id);
    found.set(id, {
      id: row.id,
      preset: Boolean(local),
      maxInputTokens: validCap(row.max_input_tokens),
      maxTokens: validCap(row.max_tokens),
    });
    if (found.size >= 100) break;
  }
  return {
    models: [...found.values()],
    notListedPresets: [...known.keys()].filter(id => !found.has(id)),
    partial: payload.has_more === true || found.size >= 100,
  };
}

async function readBounded(response) {
  if (!response.body) throw new Error('Empty model listing');
  const reader = response.body.getReader();
  let total = 0;
  const decoder = new TextDecoder();
  let text = '';
  try {
    for (;;) {
      const {done,value} = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel().catch(() => {});
        throw new Error('Model listing too large');
      }
      text += decoder.decode(value,{stream:true});
    }
    return JSON.parse(text + decoder.decode());
  } finally { reader.releaseLock(); }
}

export async function discoverCatalog({region, key, fetchImpl = fetch}) {
  const preset = makeProvider(region);
  if (!preset) return {status:'unavailable'};
  if (typeof key !== 'string' || !key.trim()) return {status:'unconfigured'};
  if (/[\r\n]/.test(key)) return {status:'error'};
  // Probe the standard Anthropic model listing on the *same* official plan
  // endpoint used for inference. The vendor may not implement this operation.
  const url = preset.profile.baseURL + '/v1/models?limit=100';
  try {
    const response = await fetchImpl(url,{
      method:'GET',
      headers:{'x-api-key':key.trim(),'anthropic-version':'2023-06-01',accept:'application/json'},
      redirect:'error',
      signal:AbortSignal.timeout(10000),
    });
    if (!response.ok) {
      if (response.body) await response.body.cancel().catch(() => {});
      const status = [404,405,501].includes(response.status) ? 'unsupported'
        : [401,403].includes(response.status) ? 'unauthorized' : 'error';
      return {status};
    }
    return {status:'ok',...normalizeCatalog(await readBounded(response),region)};
  } catch { return {status:'error'}; }
}
