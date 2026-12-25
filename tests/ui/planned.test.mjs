// Known defects with a planned release. They run and report their real result, but as "todo"
// they do not fail the run. When one is fixed, remove its `todo` so it starts guarding the fix.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { after, before, describe, test } from 'node:test';
import vm from 'node:vm';
import { goto, open } from './browser.mjs';

const planned = JSON.parse(fs.readFileSync(new URL('../specs/planned.json', import.meta.url)));
const todo = '1.8.0';

/** The UI's own functions without a browser. */
function core() {
  const context = vm.createContext({ document: { addEventListener() {} }, localStorage: { getItem: () => null }, window: {}, console });
  for (const f of ['utils', 'schema', 'request']) vm.runInContext(fs.readFileSync(new URL(`../../assets/ui/js/${f}.js`, import.meta.url), 'utf8'), context);
  return context;
}
const generate = (lang, method, body) => {
  const c = core();
  c.args = { method, body };
  return vm.runInContext(`CODEGEN_LANGS.${lang}.build(args.method, 'https://api.test/items/1', {}, args.body)`, c);
};

test('C#: DELETE with a JSON body stays a DELETE', { todo }, () => {
  const code = generate('csharp', 'DELETE', { json: { a: 1 } });
  assert.doesNotMatch(code, /PostAsync/);
  assert.match(code, /HttpMethod\.Delete/);
});

test('C#: HEAD stays a HEAD', { todo }, () => assert.match(generate('csharp', 'HEAD', { json: null }), /HttpMethod\.Head/));

test('Python: a request without headers does not mention them', { todo }, () => {
  const code = generate('python', 'GET', { json: null });
  assert.ok(!code.includes('headers=headers') || /^headers\s*=/m.test(code), code);
});

test('22 models that refer to each other open in under a second', { todo }, () => {
  const c = core();
  const schemas = {};
  for (let i = 0; i < 22; i++) {
    schemas[`M${i}`] = { type: 'object', properties: Object.fromEntries([1, 2, 3].map(k => [`r${k}`, { $ref: `#/components/schemas/M${(i + k) % 22}` }])) };
  }
  c.components = { schemas };
  vm.runInContext("resolveSchema({ $ref: '#/components/schemas/M0' }, components)", c, { timeout: 1000 });
});

describe('in the browser', () => {
  let app, page;
  before(async () => { app = await open(); page = await app.page({ spec: planned }); await goto(page, app.url); });
  after(() => app?.close());
  const openEndpoint = (path, method) => page.evaluate(([p, m]) => window.openEndpoint(p, m), [path, method]);

  test('parameters declared on the path are shown', { todo }, async () => {
    await openEndpoint('/path-level/{id}', 'GET');
    assert.equal(await page.locator('#paramsSection input').count(), 1);
  });
  test('a parameter given as $ref is shown', { todo }, async () => {
    await openEndpoint('/ref-parameter', 'GET');
    assert.equal(await page.locator('#paramsSection input').count(), 1);
  });
  test('a request body given as $ref is shown', { todo }, async () => {
    await openEndpoint('/ref-body', 'POST');
    assert.equal(await page.locator('#requestBody').count(), 1);
  });
  test('a form can be saved as an example', { todo }, async () => {
    await openEndpoint('/form', 'POST');
    await page.fill('#mpCardsView [data-tc-field="title"]', 'Cover');
    await page.click('#saveExampleBtn');
    assert.equal(await page.locator('#promptModal.active').count(), 1);
  });
});
