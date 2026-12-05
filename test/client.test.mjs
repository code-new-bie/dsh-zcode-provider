import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const source=readFileSync(new URL('../lib/client.js',import.meta.url),'utf8');
test('native Models footer and isolated provider cards without floating UI',()=>{
  let plugin;
  const mounts=new Map(),registered=new Map();
  const React={
    createElement:(type,props,...children)=>({type,props,children}),
    useState:initial=>[initial,()=>{}],
    useRef:initial=>({current:initial}),
    useEffect:()=>{},
    useCallback:fn=>fn,
  };
  runInNewContext(source,{window:{__ModuleLoader__:{load:entry=>{
    assert.equal(entry.id,'dsh-zcode-provider');
    plugin=entry.factory(name=>{assert.equal(name,'react');return React;});
  }}}});
  plugin.apply({slots:{
    inject:(name,fn)=>mounts.set(name,fn),
    register:(meta,render)=>registered.set(meta.name,{meta,render}),
  }});
  assert.deepEqual([...mounts.keys()],['settings.models.footer','settings.models.provider-card']);
  assert.equal(registered.size,0);
  for(const mount of mounts.values())mount();
  const footer=registered.get('settings.models.footer');
  assert.equal(footer.meta.id,'dsh-zcode-provider');
  assert.match(JSON.stringify(footer.render()),/ZCode · GLM Coding Plan/);
  const card=registered.get('settings.models.provider-card');
  assert.equal(card.meta.key,'llm-pi-ai');
  assert.equal(card.meta.priority,1000);
  for(const provider of ['deepseek','anthropic','zcode-coding-plan-cn-other']){
    assert.equal(card.render({provider:{provider,settingsNs:'llm-pi-ai'},configured:true}),null);
  }
  assert.equal(card.render({provider:{provider:'zcode-coding-plan-cn',settingsNs:'other'},configured:true}),null);
  assert.equal(card.render({provider:{provider:'zcode-coding-plan-cn',settingsNs:'llm-pi-ai'},configured:false}),null);
  for(const region of ['cn','global']){
    const node=card.render({provider:{provider:'zcode-coding-plan-'+region,settingsNs:'llm-pi-ai'},configured:true,keyConfigured:true});
    assert.equal(node.props.region,region);
    const tree=node.type(node.props);
    assert.match(JSON.stringify(tree),/套餐剩余额度/);
    assert.match(JSON.stringify(tree),/模型连接测试/);
  }
  assert.doesNotMatch(source,/shell\.overlay|position:\s*['"]fixed/);
});

test('configured native card reads once on entry and refresh explicitly bypasses cache',async()=>{
  let plugin,card,states=0;
  const effects=[],calls=[];
  const React={
    createElement:(type,props,...children)=>({type,props,children}),
    useState:initial=>[states++===2?{status:'configured'}:initial,()=>{}],
    useRef:initial=>({current:initial}),
    useEffect:fn=>effects.push(fn),
    useCallback:fn=>fn,
  };
  runInNewContext(source,{window:{__ModuleLoader__:{load:entry=>{plugin=entry.factory(()=>React);}}}});
  plugin.apply({slots:{
    inject:(_name,fn)=>fn(),
    register:(meta,render)=>{if(meta.name==='settings.models.provider-card')card=render;},
  },connection:{rpc:{call:async(path,method,payload)=>{calls.push({path,method,payload:JSON.parse(JSON.stringify(payload))});return {ok:true,value:{status:'unconfigured'}};}}}});
  const node=card({provider:{provider:'zcode-coding-plan-cn',settingsNs:'llm-pi-ai'},configured:true,keyConfigured:true});
  const tree=node.type(node.props);
  for(const effect of effects)effect();
  assert.equal(calls.filter(c=>c.method.endsWith('.quota')).length,1);
  assert.deepEqual(calls.find(c=>c.method.endsWith('.quota')).payload,{region:'cn'});
  const findButton=(n)=>{
    if(!n||typeof n!=='object')return undefined;
    if(n.type==='button'&&n.children.includes('刷新额度'))return n;
    for(const child of n.children??[]){const b=findButton(child);if(b)return b;}
  };
  const refresh=findButton(tree);
  assert.ok(refresh);
  assert.equal(refresh.props.disabled,false);
  await refresh.props.onClick();
  assert.deepEqual(calls.filter(c=>c.method.endsWith('.quota')).at(-1).payload,{region:'cn',force:true});
  assert.equal(calls.some(c=>c.method.endsWith('.connection-test')),false);
});
