const regions = Object.freeze({
  cn: { id: 'zcode-coding-plan-cn', label: 'BigModel', baseURL: 'https://open.bigmodel.cn/api/anthropic', ref: 'ZCODE_CODING_PLAN_CN_API_KEY' },
  global: { id: 'zcode-coding-plan-global', label: 'Z.ai', baseURL: 'https://api.z.ai/api/anthropic', ref: 'ZCODE_CODING_PLAN_GLOBAL_API_KEY' },
});
const ns = 'llm-pi-ai';

export function makeProvider(region) {
  if (typeof region !== 'string' || !Object.hasOwn(regions, region)) return null;
  const spec = regions[region];
  return {
    id: spec.id,
    profile: {
      displayName: 'ZCode Coding Plan (' + spec.label + ')',
      apiKeyEnv: spec.ref,
      api: 'anthropic-messages',
      baseURL: spec.baseURL,
      reasoning: 'max',
      models: ['glm-5.4', 'glm-5.3-flash'].map((id, i) => ({
        id, name: ['GLM-5.4', 'GLM-5.3-Flash'][i],
        contextWindow: 1000000, maxTokens: 131072, input: ['text', 'image'],
        reasoningEfforts: {low:'low', high:'high', max:'max'},
        compat: {forceAdaptiveThinking:true},
      })),
    },
  };
}

function readDescriptor(settings, id) {
  if (!settings || typeof settings.describe !== 'function') return null;
  const list = settings.describe({ redactSecrets: true });
  const matches = Array.isArray(list) ? list.filter(row => row?.ns === ns) : [];
  const d = matches[0];
  if (matches.length !== 1 || !Number.isSafeInteger(d.revision) || d.revision < 0) return null;
  const providers = d.value?.providers;
  if (!providers || typeof providers !== 'object' || Array.isArray(providers)) return null;
  return { revision:d.revision, existing:Object.hasOwn(providers,id), profile:providers[id] };
}

export async function configureProvider({ settings, region, install = false }) {
  const entry = makeProvider(region);
  if (!entry) return { status:'unavailable' };
  try {
    const current = readDescriptor(settings, entry.id);
    if (!current || typeof settings.mutate !== 'function' || settings.writable === false) return {status:'unavailable'};
    if (current.existing) {
      const p = current.profile;
      const compatible = p && p.baseURL === entry.profile.baseURL && p.api === entry.profile.api &&
        p.apiKeyEnv === entry.profile.apiKeyEnv;
      return {status:compatible?'configured':'existing', provider:entry.id};
    }
    if (!install) return {status:'not-configured',provider:entry.id};
    await settings.mutate(ns, [{op:'set', path:['providers',entry.id], value:entry.profile}], current.revision);
    const saved = readDescriptor(settings, entry.id);
    const p = saved?.profile;
    if (!saved?.existing || !p || p.apiKeyEnv !== entry.profile.apiKeyEnv ||
        p.baseURL !== entry.profile.baseURL || p.api !== entry.profile.api) {
      return {status:'unverified',provider:entry.id};
    }
    return {status:'added',provider:entry.id};
  } catch (error) {
    return {status:error?.code === 'SETTINGS_CONFLICT' ? 'conflict' : 'error',provider:entry.id};
  }
}
