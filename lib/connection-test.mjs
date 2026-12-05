import { makeProvider, configureProvider } from './provider.mjs';

const allowedModels = new Set(['glm-5.4','glm-5.3-flash']);
const usageFields = ['inputTokens','outputTokens','totalTokens','cacheReadTokens','cacheWriteTokens','reasoningTokens'];
export async function testConnection({ settings, llm, resolve, region, model, now = Date.now, signal = AbortSignal.timeout(30000) }) {
  const preset = makeProvider(region);
  if (!preset || !allowedModels.has(model)) return {status:'unavailable'};
  if (signal.aborted) return {status:'timeout'};
  try {
    const route = await configureProvider({settings,region});
    if (route.status !== 'configured') return {status:'route-mismatch'};
    const credential = await resolve(preset.profile.apiKeyEnv);
    if (typeof credential?.value !== 'string' || !credential.value.trim()) return {status:'unconfigured'};
    if (signal.aborted) return {status:'timeout'};
    if (typeof llm?.stream !== 'function') return {status:'unavailable'};
    const start = now();
    let firstText = null, usage = {}, finish = null;
    for await (const chunk of llm.stream({
      provider:preset.id, model, reasoningEffort:'low', maxTokens:128,
      messages:[{role:'user',content:[{type:'text',text:'Reply only OK.'}]}],
      tools:[], signal,
    })) {
      if (signal.aborted) return {status:'timeout'};
      if (chunk.type === 'text-delta' && typeof chunk.text === 'string' && chunk.text.trim() && firstText === null) firstText = Math.max(0,now()-start);
      if (chunk.type === 'usage') {
        for(const key of usageFields) {
          const n=chunk.usage?.[key];
          if(Number.isSafeInteger(n) && n>=0) usage[key]=n;
        }
      }
      if(chunk.type === 'finish') {finish=chunk.reason?.kind;break;}
    }
    if(signal.aborted) return {status:'timeout'};
    if(finish === 'aborted') return {status:'aborted'};
    if(!['stop','max-tokens'].includes(finish)) return {status:'model-error'};
    if(firstText === null) return {status:'no-text',finish};
    return {status:'ok',model,finish,firstTextMs:firstText,elapsedMs:Math.max(0,now()-start),usage};
  } catch {
    return {status:signal.aborted?'timeout':'model-error'};
  }
}
