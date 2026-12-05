window.__ModuleLoader__.load({
  id: 'dsh-zcode-provider',
  factory: require => {
    const React = require('react');
    const h = React.createElement;
    const inject = ['slots', 'connection'];
    function apply(ctx) {
      function ModelsPanel() {
        const [region, setRegion] = React.useState('cn');
        const [state, setState] = React.useState({ status: 'idle' });
        const [provider, setProvider] = React.useState({ status: 'idle' });
        const [confirm, setConfirm] = React.useState(false);
        const [catalog, setCatalog] = React.useState({status:'idle'});
        const catalogRequest = React.useRef(0);
        const providerRequest = React.useRef(0);
        const request = React.useRef(0);
        const mounted = React.useRef(false);
        React.useEffect(() => {
          mounted.current = true;
          return () => { mounted.current = false; request.current++; providerRequest.current++; catalogRequest.current++; };
        }, []);
        const select = value => {
          request.current++;
          providerRequest.current++;
          catalogRequest.current++;
          setCatalog({status:'idle'});
          setConfirm(false);
          setProvider({status:'idle'});
          setRegion(value);
          setState({ status: 'idle' });
        };
        const refresh = async () => {
          const seq = ++request.current;
          setState({ status: 'loading' });
          let next = { status: 'error', code: 'rpc-error' };
          try {
            const reply = await ctx.connection.rpc.call('/api', 'dsh-zcode-provider.quota', { region });
            if (reply?.ok && reply.value) next = reply.value;
          } catch {}
          if (mounted.current && seq === request.current) setState(next);
        };
        const checkProvider = React.useCallback(async (install = false) => {
          const seq = ++providerRequest.current;
          setProvider({status:'loading'});
          setConfirm(false);
          let next = {status:'error'};
          try {
            const reply = await ctx.connection.rpc.call('/api', install ? 'dsh-zcode-provider.provider-add' : 'dsh-zcode-provider.provider-status', {region, ...(install ? {confirm:true} : {})});
            if (reply?.ok && reply.value) next = reply.value;
          } catch {}
          if (mounted.current && seq === providerRequest.current) setProvider(next);
        }, [region]);
        React.useEffect(() => {
          checkProvider();
        }, [checkProvider]);
        const providerMessages = { idle:'检查模型配置', loading:'处理中…', configured:'模型供应商已配置', added:'已添加模型供应商，请在本页上方填写 API Key', 'not-configured':'尚未添加模型供应商', existing:'同名配置已存在但不同；已保留，不覆盖', conflict:'配置已被其他操作修改，请重新检查', unverified:'写入后未能确认配置，请在模型设置检查', unavailable:'宿主不支持此操作，请手动添加', error:'设置拒绝修改或操作失败，请检查模型设置' };
        const checkCatalog = async () => {
          const seq = ++catalogRequest.current;
          setCatalog({status:'loading'});
          let next = {status:'error'};
          try {
            const reply = await ctx.connection.rpc.call('/api', 'dsh-zcode-provider.catalog', {region});
            if (reply?.ok && reply.value) next = reply.value;
          } catch {}
          if (mounted.current && seq === catalogRequest.current) setCatalog(next);
        };
        const catalogMessages = {idle:'仅查询，不修改模型配置',loading:'正在查询模型列表…',unsupported:'此网关未提供标准模型列表；保留预置模型',unauthorized:'模型列表鉴权失败；请核对套餐 Key',unconfigured:'请先在模型设置填写套餐 Key',error:'模型列表不可用；保留现有配置',unavailable:'不支持此区域'};
        const quota = state.status === 'ok' ? state.quota : null;
        const labels = { fiveHour: '5 小时', weekly: '每周', mcpMonthly: 'MCP 月度' };
        const messages = { idle: '点击刷新查询套餐额度', loading: '正在查询…', unconfigured: '尚未配置本区域的 Coding Plan 凭据', error: '查询失败，请检查套餐、网络或接口兼容性', unavailable: '服务不可用' };
        const quotaErrors = {
          'rpc-error':'插件通信失败，请确认已更新并重新启用插件。',
          'unauthorized':'额度接口拒绝鉴权，请核对套餐专用 Key 与区域。',
          'invalid-key':'套餐 Key 格式无效，请重新填写。',
          'not-found':'额度接口返回 404，当前网关路径可能不支持查询。',
          'rate-limited':'查询过于频繁，请稍后手动刷新。',
          'http-error':'额度服务器返回 HTTP 错误。',
          'timeout':'额度请求超时，请检查网络。',
          'network':'无法连接额度接口，请检查网络、代理或 TLS。',
          'service-rejected':'额度服务拒绝请求，请核对套餐状态及 Key。',
          'empty-quota':'接口未返回套餐额度。若为团队版，可能需要团队查询权限或组织参数。',
          'unsupported-quota':'接口返回了暂不支持的额度类型。',
          'ambiguous-quota':'同一时间窗口返回多组额度，暂无法确定应展示哪一组。',
          'invalid-response':'额度接口响应格式不兼容。',
        };
        const rowStyle = { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 };
        const btnStyle = { cursor: 'pointer', font: 'inherit', padding: '6px 10px', color: 'inherit', background: 'transparent', border: '1px solid color-mix(in srgb, currentColor 25%, transparent)', borderRadius: 6 };
        return h('section', { 'aria-label': 'GLM Coding Plan', style: { display: 'grid', gap: 12, width: '100%', boxSizing: 'border-box', marginTop: 16, padding: 14, borderRadius: 10, border: '1px solid color-mix(in srgb, currentColor 20%, transparent)', color: 'inherit', fontSize: 13 } },
          h('div', { style: {display:'grid',gap:4} },
            h('strong', {style:{fontSize:14}}, 'ZCode · GLM Coding Plan'),
            h('small', null, '付费套餐模型、目录和剩余额度。API Key 由本页原生模型编辑器管理。')),
          h('div', { style: { display: 'grid', gap: 12 } },
            h('div', { style: rowStyle },
              h('select', { style:{font:'inherit',color:'inherit',background:'Canvas',borderRadius:6,padding:'6px 8px',maxWidth:'100%'}, 'aria-label': '套餐区域', value: region, disabled: provider.status === 'loading', onChange: e => select(e.target.value) },
                h('option', { value: 'cn' }, 'BigModel 国内'),
                h('option', { value: 'global' }, 'Z.ai 国际')),
              h('button', { type: 'button', style: btnStyle, disabled: state.status === 'loading', onClick: refresh }, '刷新')),
            h('div', {style:{display:'grid',gap:8,borderBottom:'1px solid color-mix(in srgb, currentColor 18%, transparent)',paddingBottom:8}},
              h('span', {role:'status'}, providerMessages[provider.status] ?? '配置状态未知'),
              h('div', {style:rowStyle},
                h('button',{type:'button',style:btnStyle,disabled:provider.status==='loading',onClick:()=>checkProvider()},'检查模型'),
                provider.status==='not-configured' && h('button',{type:'button',style:btnStyle,onClick:()=>setConfirm(true)},'添加 GLM 模型')),
              confirm && h('div',null,
                h('p',null,'仅新增当前区域的 GLM-5.4 / GLM-5.3-Flash，不覆盖已有模型，不写入密钥。'),
                h('button',{type:'button',style:btnStyle,onClick:()=>checkProvider(true)},'确认添加'),
                h('button',{type:'button',style:btnStyle,onClick:()=>setConfirm(false)},'取消')),
              ['added','configured'].includes(provider.status) && h('div',{style:{display:'grid',gap:4}},
                h('strong',null,region==='cn'?'ZCode Coding Plan (BigModel)':'ZCode Coding Plan (Z.ai)'),
                h('small',null,'在本页上方找到此供应商，打开编辑器填写个人或团队付费套餐 API Key 并保存。若刚添加但列表尚未更新，请重新进入模型设置。'))),
            h('div',{style:{display:'grid',gap:5,borderBottom:'1px solid color-mix(in srgb, currentColor 18%, transparent)',paddingBottom:8}},
              h('div',{style:rowStyle},h('strong',null,'模型目录'),h('button',{type:'button',style:btnStyle,disabled:catalog.status==='loading',onClick:checkCatalog},'查询')),
              catalog.status==='ok' ? h(React.Fragment,null,
                h('small',null,'网关返回的 GLM 模型（不代表逐个模型已验证可调用）'),
                h('div',{style:{maxHeight:110,overflowY:'auto'}},...(catalog.models??[]).map(model=>h('div',{key:model.id,style:{padding:'2px 0'}},model.id,model.preset?' · 已预置':''))),
                catalog.models?.length===0 && h('small',null,'未返回 GLM 模型'),
                catalog.partial && h('small',null,'列表可能不完整'),
                catalog.notListedPresets?.length>0 && h('small',null,'本次未列出：'+catalog.notListedPresets.join(', ')+'；不移除预置配置'))
              : h('small',{role:'status'},catalogMessages[catalog.status]??'查询失败')),
            h('strong',null,'套餐剩余额度'),
            quota ? h(React.Fragment, null,
              h('div', null, '套餐：' + (quota.plan ?? '未知')),
              ...Object.entries(labels).map(([key, label]) => {
                const win = quota.windows?.[key];
                const pct = win?.remainingPercent;
                return h('div', { key, style: { display: 'grid', gap: 4 } },
                  h('div', { style: rowStyle }, h('span', null, label + (win?.kind === 'credits' ? '（积分）' : win?.kind === 'tokens' ? '（Token）' : '')), h('span', null, Number.isFinite(pct) ? pct.toFixed(1) + '% 剩余' : '未知')),
                  Number.isFinite(pct) && h('progress', { max: 100, value: Math.min(100, Math.max(0, pct)), 'aria-label': label + '剩余额度', style: { width: '100%' } }),
                  win?.resetsAt && h('small', null, '重置：' + new Date(win.resetsAt).toLocaleString()));
              }),
              h('small', null, '查询于 ' + new Date(quota.fetchedAt).toLocaleString() + ' · 60 秒缓存'))
              : h('div', { role: 'status' }, state.status === 'error' ? (quotaErrors[state.code] ?? messages.error) + (Number.isInteger(state.httpStatus) ? ' [HTTP ' + state.httpStatus + ']' : '') + (Object.hasOwn(quotaErrors,state.code) ? ' [' + state.code + ']' : '') : (messages[state.status] ?? '查询失败')),
            h('small', null, '实验性只读查询。使用 DSH 中的专用 Coding Plan API Key；不会读取 ZCode 登录态。')));
      }
      ctx.slots.inject('settings.models.footer', () => ctx.slots.register(
        { name: 'settings.models.footer', id: 'dsh-zcode-provider', order: 100, label: 'GLM Coding Plan' },
        ModelsPanel,
      ));
    }
    return { inject, apply };
  },
});
