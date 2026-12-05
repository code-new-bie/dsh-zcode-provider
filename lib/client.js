window.__ModuleLoader__.load({
  id: 'dsh-zcode-provider',
  factory: require => {
    const React = require('react');
    const h = React.createElement;
    const inject = ['slots', 'connection'];
    function apply(ctx) {
      function QuotaPanel() {
        const [open, setOpen] = React.useState(false);
        const [region, setRegion] = React.useState('cn');
        const [state, setState] = React.useState({ status: 'idle' });
        const request = React.useRef(0);
        const mounted = React.useRef(false);
        React.useEffect(() => {
          mounted.current = true;
          return () => { mounted.current = false; request.current++; };
        }, []);
        const select = value => {
          request.current++;
          setRegion(value);
          setState({ status: 'idle' });
        };
        const refresh = async () => {
          const seq = ++request.current;
          setState({ status: 'loading' });
          let next = { status: 'error' };
          try {
            const reply = await ctx.connection.rpc.call('/dsh-zcode-provider', 'quota', { region });
            if (reply?.ok && reply.value) next = reply.value;
          } catch {}
          if (mounted.current && seq === request.current) setState(next);
        };
        const quota = state.status === 'ok' ? state.quota : null;
        const labels = { fiveHour: '5 小时', weekly: '每周', mcpMonthly: 'MCP 月度' };
        const messages = { idle: '点击刷新查询套餐额度', loading: '正在查询…', unconfigured: '尚未配置本区域的 Coding Plan 凭据', error: '查询失败，请检查套餐、网络或接口兼容性', unavailable: '服务不可用' };
        const rowStyle = { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 };
        const btnStyle = { cursor: 'pointer', font: 'inherit', padding: '4px 8px', color: 'inherit', background: 'transparent', border: '1px solid currentColor', borderRadius: 6 };
        return h('section', { style: { position: 'fixed', right: 16, bottom: 16, zIndex: 50, width: open ? 280 : 'auto', maxWidth: 'calc(100vw - 32px)', padding: 10, borderRadius: 10, border: '1px solid color-mix(in srgb, currentColor 22%, transparent)', color: 'CanvasText', background: 'Canvas', pointerEvents: 'auto', boxShadow: '0 4px 16px #0002', fontSize: 12 } },
          h('div', { style: rowStyle },
            h('strong', null, 'GLM Coding Plan'),
            h('button', { type: 'button', style: btnStyle, 'aria-expanded': open, onClick: () => setOpen(v => !v) }, open ? '收起' : '额度')),
          open && h('div', { style: { display: 'grid', gap: 10, marginTop: 10 } },
            h('div', { style: rowStyle },
              h('select', { 'aria-label': '套餐区域', value: region, onChange: e => select(e.target.value) },
                h('option', { value: 'cn' }, 'BigModel 国内'),
                h('option', { value: 'global' }, 'Z.ai 国际')),
              h('button', { type: 'button', style: btnStyle, disabled: state.status === 'loading', onClick: refresh }, '刷新')),
            quota ? h(React.Fragment, null,
              h('div', null, '套餐：' + (quota.plan ?? '未知')),
              ...Object.entries(labels).map(([key, label]) => {
                const win = quota.windows?.[key];
                const pct = win?.remainingPercent;
                return h('div', { key, style: { display: 'grid', gap: 4 } },
                  h('div', { style: rowStyle }, h('span', null, label), h('span', null, Number.isFinite(pct) ? pct.toFixed(1) + '% 剩余' : '未知')),
                  Number.isFinite(pct) && h('progress', { max: 100, value: Math.min(100, Math.max(0, pct)), 'aria-label': label + '剩余额度', style: { width: '100%' } }),
                  win?.resetsAt && h('small', null, '重置：' + new Date(win.resetsAt).toLocaleString()));
              }),
              h('small', null, '查询于 ' + new Date(quota.fetchedAt).toLocaleString() + ' · 60 秒缓存'))
              : h('div', { role: 'status' }, messages[state.status] ?? '查询失败'),
            h('small', null, '实验性只读查询。使用 DSH 中的专用 Coding Plan API Key；不会读取 ZCode 登录态。')));
      }
      ctx.slots.inject('shell.overlay', () => ctx.slots.register(
        { name: 'shell.overlay', id: 'dsh-zcode-provider', order: 100, label: 'GLM Coding Plan' },
        () => h(QuotaPanel, null),
      ));
    }
    return { inject, apply };
  },
});
