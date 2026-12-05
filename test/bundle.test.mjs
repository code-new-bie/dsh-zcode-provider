import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
const patch = readFileSync(new URL('../providers/provider-rows.yml', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const bundle = readFileSync(new URL('../cordis.patch.yml', import.meta.url), 'utf8').replace(/\r\n/g, '\n');

test('bundle declares its packaged patch', () => {
  assert.equal(pkg.dsh.bundle.patch, './cordis.patch.yml');
  assert.ok(pkg.files.includes('cordis.patch.yml'));
  assert.equal(pkg.exports['./cordis.patch.yml'], './cordis.patch.yml');
  assert.equal(bundle, '- insert:\n    - id: dsh-zcode-provider\n      name: dsh-zcode-provider\n');
  assert.ok(pkg.files.includes('providers/provider-rows.yml'));
  assert.equal(pkg.exports['.'].default, './lib/index.mjs');
  assert.equal(pkg.exports['./client'].default, './lib/client.js');
  assert.equal(pkg.dsh.client.platform, 'web');
});

test('two isolated provider rows use only documented paid-plan endpoints', () => {
  const rows = patch.split(/^    - id: /m).slice(1);
  assert.equal(rows.length, 2);
  const expected = [
    ['cn', 'ZCODE_CODING_PLAN_CN_API_KEY', 'https://open.bigmodel.cn/api/anthropic'],
    ['global', 'ZCODE_CODING_PLAN_GLOBAL_API_KEY', 'https://api.z.ai/api/anthropic'],
  ];
  for (let i = 0; i < rows.length; i++) {
    const [region, key, url] = expected[i];
    const lines = rows[i].split('\n').map(line => line.trim());
    assert.equal(lines[0], 'zcode-coding-plan-' + region);
    for (const line of [
      "name: '@deepseek-ai/dsh-llm-pi-ai/provider'",
      'provider: zcode-coding-plan-' + region,
      'apiKeyEnv: ' + key,
      'api: anthropic-messages',
      'baseURL: ' + url,
      '- id: glm-5.4',
      '- id: glm-5.3-flash',
    ]) assert.ok(lines.includes(line), 'missing ' + line);
    assert.equal(lines.filter(line => line.startsWith('baseURL:')).length, 1);
    assert.ok(!lines.some(line => /^apiKey:|^headers:|^providers:/.test(line)));
  }
});

test('no install scripts or credential material in bundle manifest', () => {
  assert.deepEqual(Object.keys(pkg.scripts), ['test']);
  assert.ok(!Object.hasOwn(pkg, 'dependencies'));
});

test('all model rows declare the documented 1M / 128K capacity', () => {
  const models = patch.split(/^          - id: /m).slice(1);
  assert.equal(models.length, 4);
  for (const model of models) {
    assert.match(model, /^            contextWindow: 1000000$/m);
    assert.match(model, /^            maxTokens: 131072$/m);
  }
});

test('each model declares vision and the three ZCode reasoning levels', () => {
  const rows = patch.split(/^    - id: /m).slice(1);
  for (const row of rows) {
    assert.match(row, /^        reasoning: max$/m);
    const models = row.split(/^          - id: /m).slice(1);
    assert.equal(models.length, 2);
    for (const model of models) {
      assert.match(model, /^            input: \[text, image\]$/m);
      assert.match(model, /^            reasoningEfforts:\n              low: low\n              high: high\n              max: max$/m);
      assert.match(model, /^            compat:\n              forceAdaptiveThinking: true$/m);
      assert.doesNotMatch(model, /^              (off|medium|xhigh):/m);
    }
  }
});
