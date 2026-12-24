// The UI keeps working: every kind of generated button, field names with special characters,
// Markdown, saved responses. Runs with the Content-Security-Policy as shipped.
import assert from 'node:assert/strict';
import http from 'node:http';
import { after, afterEach, before, beforeEach, describe, test } from 'node:test';
import { goto, open } from './browser.mjs';

describe('features', () => {
  let app, page;
  before(async () => { app = await open(); });
  after(() => app?.close());
  beforeEach(async () => { page = await app.page(); });
  afterEach(async () => { const { problems } = page; await page.context().close(); assert.deepEqual(problems, []); });

  const body = () => page.evaluate(() => JSON.parse(document.getElementById('requestBody').value));

  test('Markdown keeps its formatting', async () => {
    await goto(page, app.url);
    const md = await page.evaluate(() => {
      const d = document.querySelector('.home-desc');
      return { strong: d.querySelector('strong')?.textContent, rows: d.querySelectorAll('td').length, items: d.querySelectorAll('li').length, code: d.querySelector('code')?.textContent, target: d.querySelector('a').target, rel: d.querySelector('a').rel, summary: d.querySelector('details summary')?.textContent };
    });
    assert.deepEqual(md, { strong: 'Bold', rows: 2, items: 2, code: 'code', target: '_blank', rel: 'noopener noreferrer', summary: 'More' });
  });

  test('body fields: buttons, lists, unusual names', async () => {
    await goto(page, app.url + '#POST/orders');
    await page.click('.body-toggle-btn[data-view="cards"]');
    const cards = page.locator('#bodyCardsView');
    assert.equal(await cards.locator('.tc-prop-desc').first().textContent(), 'List<string> of 1 & 2');

    await cards.locator('[data-tc-name="address"] > .tc-obj-hd').click();
    await cards.locator('[data-tc-field="city"]').fill('Paris');
    await cards.locator('[data-tc-field="we\\"ird]"]').fill('odd "name"');

    await cards.locator('.tc-prim-arr .tc-arr-add').click();
    await cards.locator('.tc-prim-item input').last().fill('second');
    assert.equal(await cards.locator('.tc-prim-item').count(), 2);
    await cards.locator('.tc-prim-remove').first().click();

    await cards.locator('.tc-arr-hd').click();
    await cards.locator('.tc-card--arr-obj > .tc-arr-add').click();
    const items = cards.locator('.tc-arr-item');
    const before = await items.count();
    await items.last().locator('[data-tc-field="sku"]').fill('A-1');
    await items.first().locator('.tc-arr-item-remove').click();
    assert.equal(await items.count(), before - 1);
    const collapsed = () => items.last().evaluate(e => e.classList.contains('tc-collapsed'));
    const was = await collapsed();
    await items.last().locator('.tc-arr-item-label').click();
    assert.notEqual(await collapsed(), was);

    await cards.locator('[data-tc-name="status"] .tc-select-btn').click();
    await cards.locator('.tc-select-opt', { hasText: 'a "b" <c>' }).click();
    assert.equal(await cards.locator('[data-tc-name="status"] .tc-select-label').textContent(), 'a "b" <c>');

    const json = await body();
    assert.equal(json.address.city, 'Paris');
    assert.equal(json['we"ird]'], 'odd "name"');
    assert.equal(json.status, 'a "b" <c>');
    assert.deepEqual(json.tags, ['second']);
    assert.equal(json.lines.at(-1).sku, 'A-1');

    await page.click('.body-toggle-btn[data-view="json"]');
    await page.click('.body-toggle-btn[data-view="cards"]');
    assert.equal(await cards.locator('[data-tc-field="we\\"ird]"]').inputValue(), 'odd "name"');
    assert.deepEqual(await body(), json);
  });

  test('headers: add, reset, edit, delete, list items', async () => {
    await goto(page, app.url + '#GET/orders');
    for (const [action, name] of [['hdrAddGlobal', 'X-One'], ['hdrAddEndpoint', 'X-Two']]) {
      await page.hover('.hdr-addm');
      await page.click('.hdr-addb');
      await page.locator(`[data-click="${action}"]`).evaluate(e => e.click());
      await page.fill('#hdrInlineAdd .hdr-name', name);
      await page.fill('#hdrInlineAdd .hdr-default', 'v1');
      await page.click('#hdrInlineAdd .hdr-inline-confirm-btn');
    }
    const row = name => page.locator(`.hdr-ep-row[data-hdr-name="${name}"]`);
    assert.equal(await row('X-Two').count(), 1);

    await row('X-One').locator('input').fill('changed');
    await row('X-One').locator('[data-click="hdrResetField"]').evaluate(e => e.click());
    assert.equal(await row('X-One').locator('input').inputValue(), 'v1');

    await row('X-One').locator('[data-click="hdrEditField"]').evaluate(e => e.click());
    await page.fill('.hdr-inline-editor-card .hdr-name', 'X-Renamed');
    await page.click('.hdr-inline-editor-card .hdr-inline-confirm-btn');
    assert.equal(await row('X-Renamed').count(), 1);

    await row('X-Two').locator('[data-click="hdrDeleteField"]').evaluate(e => e.click());
    await page.click('.hdr-confirm-row [data-act="delete"]');
    assert.equal(await row('X-Two').count(), 0);

    await page.evaluate(() => { _saveGlobalHeadersConfig([{ name: 'X-List', type: 'array', arrayItemType: 'string', default: '["a"]', enumValues: [] }]); rerenderEndpointHeadersSection(); });
    await page.click('[data-click="hdrArrAdd"]');
    await page.locator('.hdr-arr-item-inp').last().fill('b');
    assert.equal(await page.locator('.hdr-arr-item-inp').count(), 2);
    await page.locator('[data-click="hdrArrItemRemove"]').first().click();
    assert.equal(await page.locator('.hdr-arr-item-inp').count(), 1);
    assert.match(await page.textContent('#codegenPre'), /curl -X GET/);
  });

  test('a sent request, its response, and the same response after a reload', async () => {
    await goto(page, app.url + '#POST/echo');
    await page.click('#executeRequestBtn');
    await page.waitForSelector('#responseContent pre');
    assert.deepEqual(JSON.parse(await page.textContent('#responseContent pre')), await body());
    const html = () => page.evaluate(() => { const t = document.createElement('div'); t.innerHTML = document.getElementById('responseContent').innerHTML; return [...t.querySelectorAll('*')].map(e => e.tagName + [...e.attributes].map(a => ` ${a.name}=${a.value}`).sort().join('') + '|' + (e.children.length ? '' : e.textContent)); });
    const sent = await html();
    await page.reload();
    await page.waitForSelector('#responseContent pre');
    assert.deepEqual(await html(), sent);
    await page.click('#respTabs [data-resp-tab="headers"]');
    assert.ok(await page.locator('.resp-hdr-row').count() > 0);
    assert.match(await page.textContent('#respStatusWrap'), /200/);
  });

  test('the policy does not stop requests to an API on another address', async () => {
    const api = http.createServer((_, res) => res.writeHead(200, { 'access-control-allow-origin': '*' }).end('from another address'));
    await new Promise(done => api.listen(0, '127.0.0.1', done));
    try {
      await goto(page, app.url);
      assert.equal(await page.evaluate(async url => (await fetch(url)).text(), `http://127.0.0.1:${api.address().port}/`), 'from another address');
    } finally { api.close(); }
  });

  test('schema, models, examples and authorization windows open', async () => {
    await goto(page, app.url + '#POST/orders');
    await page.click('#schemaViewBtn');
    assert.match(await page.textContent('#schemaModalBody'), /"address"/);
    await page.locator('#schemaModalBody .pj-link').first().click();
    assert.ok(await page.locator('#modelsModal.active').count());
    await page.keyboard.press('Escape');
    await page.click('#saveExampleBtn');
    await page.fill('#promptInput', 'My <b>example</b>');
    await page.click('#promptOk');
    await page.click('#showExamplesBtn');
    assert.equal(await page.textContent('.ex-nm-t'), 'My <b>example</b>');
    await page.click('#closeExamplesModal');
    await page.click('#authorizeBtn');
    await page.locator('#authSchemesList .auth-input').first().fill('token');
    assert.ok(await page.locator('.au-ok:visible').count());
  });
});
