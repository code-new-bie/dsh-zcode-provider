import { makeProvider, configureProvider } from './provider.mjs';

const allowedModels = new Set(['glm-5.4','glm-5.3-flash']);
const usageFields = ['inputTokens','outputTokens','totalTokens','cacheReadTokens','cacheWriteTokens','reasoningTokens'];
const failureCodes=new Set(['AUTH','INVALID_CREDENTIAL','MISSING_CREDENTIAL','ACCOUNT_QUOTA','QUOTA','RATE_LIMIT','TIMEOUT','TRANSPORT','SERVER','NO_ADAPTER','UNKNOWN_MODEL','MODEL_UNSUPPORTED','INVALID_REQUEST','INVALID_CONFIG','UNSUPPORTED_REASONING_EFFORT','INVALID_MODEL_MAX_TOKENS','EMPTY_RESPONSE','STREAM_CLOSED','MALFORMED_RESPONSE','PI_AI_ERROR']);
function failureResult(failure) {
  const code=failureCodes.has(failure?.code)?failure.code:undefined;
  const status=failure?.status;
  return {status:'model-error',...(code?{code}:{}),...(Number.isInteger(status)&&status>=100&&status<=599?{httpStatus:status}:{})};
}
export async function testConnection({ settings, llm, resolve, region, model, now = () => performance.now(), signal = AbortSignal.timeout(30000) }) {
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
    let firstText = null, usage = {}, finish = null, failure;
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
      if(chunk.type === 'finish') {finish=chunk.reason?.kind;failure=chunk.reason?.failure;break;}
    }
    if(signal.aborted) return {status:'timeout'};
    if(finish === 'aborted') return {status:'aborted'};
    if(!['stop','max-tokens'].includes(finish)) return failureResult(failure);
    if(firstText === null) return {status:'no-text',finish};
    const elapsedMs=Math.max(0,now()-start);
    const latest=await resolve(preset.profile.apiKeyEnv);
    if(signal.aborted)return {status:'timeout'};
    if(latest?.value!==credential.value)return {status:'credential-changed'};
    return {status:'ok',model,finish,firstTextMs:firstText,elapsedMs,usage};
  } catch(error) {
    return signal.aborted?{status:'timeout'}:failureResult(error);
  }
}
