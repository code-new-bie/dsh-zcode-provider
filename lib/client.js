window.__ModuleLoader__.load({
  id: 'dsh-zcode-provider',
  factory: require => {
    const React = require('react');
    const h = React.createElement;
    const inject = ['slots', 'connection'];
    const regions = {
      cn: {id:'zcode-coding-plan-cn',name:'BigModel 国内'},
      global: {id:'zcode-coding-plan-global',name:'Z.ai 国际'},
    };
    const row = {display:'flex',alignItems:'center',justifyContent:'space-between',gap:8,flexWrap:'wrap'};
    const stack = {display:'grid',gap:8,minWidth:0};
    const buttonStyle = {font:'inherit',color:'inherit',background:'transparent',border:'1px solid color-mix(in srgb,currentColor 24%,transparent)',borderRadius:6,padding:'5px 10px',cursor:'pointer'};
    const button = (label,fn,disabled=false) => h('button',{type:'button',style:buttonStyle,onClick:fn,disabled},label);
    const errors = {
      'rpc-error':'插件通信失败，请重新启用插件。',
      'unauthorized':'额度接口拒绝鉴权，请核对套餐 Key 与区域。',
      'invalid-key':'套餐 Key 格式无效。',
      'not-found':'当前套餐网关未提供额度查询接口。',
      'rate-limited':'查询过于频繁，请稍后刷新。',
      'http-error':'额度服务器返回 HTTP 错误。',
      'timeout':'请求超时，请检查网络。',
      'network':'无法连接额度接口，请检查网络、代理或 TLS。',
      'service-rejected':'额度服务拒绝请求，请核对套餐状态。',
      'empty-quota':'接口未返回额度；团队套餐可能需要组织级查询权限。',
      'unsupported-quota':'接口返回暂不支持的额度类型。',
      'ambiguous-quota':'同一窗口存在多组额度，无法确定应展示哪组。',
      'invalid-response':'额度接口响应格式不兼容。',
      'oversized-response':'额度响应超过安全大小限制。',
      'credential-changed':'查询期间密钥已变化，请重新刷新。',
      'credential-read':'读取宿主凭据失败，请检查原生模型设置。',
    };
    function apply(ctx) {
      async function call(endpoint,payload) {
        try {
          const reply=await ctx.connection.rpc.call('/api','dsh-zcode-provider.'+endpoint,payload);
          if(reply?.ok && reply.value) return reply.value;
        } catch {}
        return {status:'error',code:'rpc-error'};
      }
      function useTask() {
        const [state,setState]=React.useState({status:'idle'});
        const seq=React.useRef(0);
        React.useEffect(()=>()=>{seq.current++;},[]);
        const reset=React.useCallback(()=>{seq.current++;setState({status:'idle'});},[]);
        const run=React.useCallback(async(endpoint,payload)=>{
          const id=++seq.current;
          setState({status:'loading'});
          const result=await call(endpoint,payload);
          if(id===seq.current)setState(result);
          return result;
        },[]);
        return {state,run,reset};
      }
      function RegionTools({region,keyConfigured}) {
        const quota=useTask(),probe=useTask(),route=useTask();
        const [model,setModel]=React.useState('glm-5.3-flash');
        const [confirm,setConfirm]=React.useState(false);
        const [repair,setRepair]=React.useState(false);
        React.useEffect(()=>{
          setRepair(false);quota.reset();probe.reset();setConfirm(false);
          route.run('provider-status',{region});
        },[region,keyConfigured]);
        const ready=route.state.status==='configured' && keyConfigured!==false;
        const mismatch=route.state.status==='compat-mismatch';
        React.useEffect(()=>{
          if(route.state.status==='configured' && keyConfigured===true) quota.run('quota',{region});
        },[region,keyConfigured,route.state.status]);
        const q=ready&&quota.state.status==='ok'?quota.state.quota:null;
        const p=probe.state;
        const probeLabels={idle:'尚未测试模型',loading:'正在通过 DSH 原生模型适配器测试…',unconfigured:'请先保存套餐 API Key',unavailable:'当前宿主或模型不支持测试','route-mismatch':'模型供应商配置与插件预设不一致，未发送请求',busy:'已有测试运行中',timeout:'模型请求超时',aborted:'模型请求已取消','model-error':'模型调用失败，请检查 DSH 原生会话错误','no-text':'模型结束但未返回可见文本','credential-changed':'测试期间密钥已变化，请重新测试。',error:'测试通信失败'};
        return h('div',{style:{...stack,padding:'10px 0',borderTop:'1px solid color-mix(in srgb,currentColor 16%,transparent)'}},
          h('div',{style:row},h('strong',null,'GLM Coding Plan'),h('small',null,keyConfigured===false?'未配置 API Key':ready?'供应商配置匹配':'检查供应商配置')),
          keyConfigured===false&&h('small',null,'通过本卡片的编辑按钮保存付费套餐 Key。'),
          mismatch&&h('div',{style:stack},h('small',{role:'status'},'当前协议不支持旧的 forceAdaptiveThinking 参数。'),repair?h('div',{style:row},button('确认移除不兼容参数',()=>{setRepair(false);route.run('provider-repair',{region,confirm:true});}),button('取消',()=>setRepair(false))):button('修复协议兼容参数',()=>setRepair(true))),
          !ready && !mismatch && h('small',{role:'status'},route.state.status==='loading'?'正在检查模型配置…':keyConfigured===false?'请先配置并保存 Key。':'供应商地址、协议或凭据引用与预设不一致；请检查配置。'),
          h('div',{style:row},h('strong',null,'套餐剩余额度'),button('刷新额度',()=>quota.run('quota',{region,force:true}),!ready||quota.state.status==='loading')),
          q?h(React.Fragment,null,
            h('small',null,'套餐：'+(q.plan?q.plan.toUpperCase():'未知')),
            ...Object.entries({fiveHour:'5 小时',weekly:'每周',mcpMonthly:'MCP 月度'}).filter(([k])=>q.windows?.[k]).map(([k,label])=>{
              const w=q.windows[k],pct=w.remainingPercent;
              return h('div',{key:k,style:{display:'grid',gap:4}},
                h('div',{style:row},h('span',null,label+(w.kind==='credits'?'（积分）':w.kind==='tokens'?'（Token）':'')),h('span',null,Number.isFinite(pct)?pct.toFixed(1)+'% 剩余':'未知')),
                Number.isFinite(pct)&&h('progress',{max:100,value:Math.min(100,Math.max(0,pct)),'aria-label':label+'剩余额度',style:{width:'100%'}}),
                w.kind==='credits'&&Number.isFinite(w.remaining)&&Number.isFinite(w.limit)&&h('small',null,w.remaining.toLocaleString()+' / '+w.limit.toLocaleString()+' 积分剩余'),
                w.resetsAt&&h('small',null,'重置：'+new Date(w.resetsAt).toLocaleString()));
            }),
            h('small',null,'查询于 '+new Date(q.fetchedAt).toLocaleString()+(quota.state.cached?' · 缓存':' · 实时查询')))
          :h('small',{role:'status'},quota.state.status==='loading'?'正在查询…':quota.state.status==='unconfigured'?'请先保存套餐 Key':quota.state.status==='error'?(errors[quota.state.code]??'额度查询失败')+(Number.isInteger(quota.state.httpStatus)?' [HTTP '+quota.state.httpStatus+']':'')+' ['+(Object.hasOwn(errors,quota.state.code)?quota.state.code:'unknown')+']':'尚未查询'),
          h('div',{style:row},h('strong',null,'模型连接测试'),
            h('select',{'aria-label':'测试模型',value:model,onChange:e=>{setModel(e.target.value);probe.reset();setConfirm(false);},disabled:p.status==='loading',style:{font:'inherit',color:'inherit',background:'Canvas',maxWidth:'100%'}},
              h('option',{value:'glm-5.3-flash'},'GLM-5.3-Flash'),h('option',{value:'glm-5.4'},'GLM-5.4')),
            button('测试连接',()=>setConfirm(true),!ready||p.status==='loading')),
          ready&&confirm&&h('div',{style:stack},h('small',null,'将使用所选模型发送一条固定测试消息，可能消耗少量套餐额度，不使用当前会话内容。'),
            h('div',{style:row},button('确认测试',()=>{setConfirm(false);probe.run('connection-test',{region,model,confirm:true});}),button('取消',()=>setConfirm(false)))),
          h('small',{role:'status'},p.status==='ok'?'连接成功 · 首段文本 '+Math.round(p.firstTextMs)+' ms · 总耗时 '+Math.round(p.elapsedMs)+' ms':(probeLabels[p.status]??'测试失败')+(p.code?' ['+p.code+']':'')+(Number.isInteger(p.httpStatus)?' [HTTP '+p.httpStatus+']':'')),
          p.status==='ok'&&h('div',{style:{...stack,gap:4}},
            h('small',null,Object.entries({inputTokens:'未缓存输入',outputTokens:'输出',cacheReadTokens:'缓存读取',cacheWriteTokens:'缓存写入',reasoningTokens:'推理'}).filter(([k])=>Number.isSafeInteger(p.usage?.[k])).map(([k,label])=>label+' '+p.usage[k].toLocaleString()).join(' · ')||'服务端未返回用量'),
            h('small',null,'本次测试不代表工具调用、图片或套餐扣减已验证。可刷新额度核对。')));
      }
      function ProviderCard(props) {
        const region=Object.keys(regions).find(k=>regions[k].id===props.provider?.provider);
        if(!region||props.provider.settingsNs!=='llm-pi-ai'||!props.configured)return null;
        return h(RegionTools,{key:region,region,keyConfigured:props.keyConfigured});
      }
      function SetupRow({region}) {
        const task=useTask();
        const [confirm,setConfirm]=React.useState(false);
        const [fallback,setFallback]=React.useState(false);
        React.useEffect(()=>{task.run('provider-status',{region});},[region]);
        const status=task.state.status;
        const labels={idle:'检查配置中',loading:'处理中…',configured:'已添加',added:'已添加，请编辑上方供应商并保存 Key','not-configured':'尚未添加',existing:'同名配置不同，未覆盖','compat-mismatch':'协议兼容参数需修复',conflict:'配置已变化，请重新检查',unverified:'写入结果待确认',unavailable:'宿主不支持自动配置',error:'配置检查失败'};
        return h('div',{style:stack},
          h('div',{style:row},h('strong',null,regions[region].name),h('small',{role:'status'},labels[status]??'未知'),
            status==='not-configured'?button('添加 GLM 模型',()=>setConfirm(true)):button('检查',()=>task.run('provider-status',{region}),status==='loading')),
          confirm&&h('div',{style:stack},h('small',null,'新增两个预置模型，不修改已有供应商和密钥。'),h('div',{style:row},button('确认添加',()=>{setConfirm(false);task.run('provider-add',{region,confirm:true});}),button('取消',()=>setConfirm(false)))),
          ['configured','added','compat-mismatch'].includes(status)&&h('div',{style:stack},
            h('small',null,'请在上方对应 ZCode 供应商卡片中配置 Key、测试连接和查询额度。'),
            button(fallback?'收起备用诊断':'卡片未显示？备用诊断',()=>setFallback(v=>!v)),
            fallback&&h(RegionTools,{region})));
      }
      function SetupFooter() {
        return h('section',{'aria-label':'ZCode · GLM Coding Plan',style:{...stack,width:'100%',boxSizing:'border-box',marginTop:12,padding:12,border:'1px solid color-mix(in srgb,currentColor 18%,transparent)',borderRadius:8}},
          h('strong',null,'ZCode · GLM Coding Plan'),
          h('small',null,'添加付费套餐供应商。密钥、模型与诊断集中在对应原生卡片。'),
          h(SetupRow,{region:'cn'}),h(SetupRow,{region:'global'}));
      }
      ctx.slots.inject('settings.models.footer',()=>ctx.slots.register({name:'settings.models.footer',id:'dsh-zcode-provider',order:100,label:'GLM Coding Plan'},SetupFooter));
      // A keyed slot is shared by the adapter family; lower priorities win.
      // Use a low-precedence seat and keep an explicit footer fallback.
      ctx.slots.inject('settings.models.provider-card',()=>ctx.slots.register({name:'settings.models.provider-card',key:'llm-pi-ai',priority:1000,label:'GLM Coding Plan'},ProviderCard));
    }
    return {inject,apply};
  },
});
