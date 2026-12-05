import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const source=readFileSync(new URL('../lib/client.js',import.meta.url),'utf8');
test('client registers only native Models footer, not a floating overlay',()=>{
  let plugin,registered,component;
  const effects=[];
  const React={
    createElement:(type,props,...children)=>({type,props,children}),
    useState:initial=>[initial,()=>{}],
    useRef:initial=>({current:initial}),
    useEffect:fn=>effects.push(fn),
    useCallback:fn=>fn,
  };
  runInNewContext(source,{
    window:{__ModuleLoader__:{load:entry=>{
      assert.equal(entry.id,'dsh-zcode-provider');
      plugin=entry.factory(name=>{assert.equal(name,'react');return React;});
    }}},
  });
  assert.ok(plugin.inject.includes('connection'));
  let mount;
  plugin.apply({slots:{
    inject:(name,fn)=>{assert.equal(name,'settings.models.footer');mount=fn;},
    register:(meta,render)=>{registered=meta;component=render;},
  }});
  assert.equal(registered,undefined,'wait for Models slot declaration');
  mount();
  assert.equal(registered.name,'settings.models.footer');
  assert.equal(registered.id,'dsh-zcode-provider');
  assert.equal(typeof component,'function');
  const tree=component();
  assert.equal(tree.type,'section');
  assert.equal(tree.props.style.width,'100%');
  assert.equal(tree.props.style.position,undefined);
  assert.match(JSON.stringify(tree),/ZCode · GLM Coding Plan/);
  assert.match(JSON.stringify(tree),/API Key/);
  assert.match(JSON.stringify(tree),/模型目录/);
  assert.match(JSON.stringify(tree),/套餐剩余额度/);
  assert.doesNotMatch(source,/shell\.overlay|position:\s*['"]fixed/);
  assert.equal(effects.length,2);
});
