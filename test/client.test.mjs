import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

test('client registers only the native shell overlay and no DOM injection', () => {
  let module, registered;
  runInNewContext(readFileSync(new URL('../lib/client.js', import.meta.url), 'utf8'), {
    window: {__ModuleLoader__:{load: entry => {
      assert.equal(entry.id,'dsh-zcode-provider');
      module = entry.factory(name => {assert.equal(name,'react');return {createElement: (type,props) => ({type,props})};});
    }}},
  });
  assert.ok(module.inject.includes('connection'));
  module.apply({slots:{
    inject: (name,fn) => {assert.equal(name,'shell.overlay');fn();},
    register: (meta,factory) => {registered=meta;assert.equal(typeof factory().type,'function');},
  }});
  assert.equal(registered.id,'dsh-zcode-provider');
});
