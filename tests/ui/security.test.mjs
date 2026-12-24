// No text from an OpenAPI document may run a script, on any screen.
// Every case runs twice: as shipped, and with the Content-Security-Policy switched off, so
// that the policy cannot hide a missing escape.
import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import { goto, open } from './browser.mjs';
import { evil, hostileSpec } from './hostile.mjs';

let app;
before(async () => { app = await open(); });
after(() => app?.close());

async function assertClean(page, where) {
  await page.waitForTimeout(60);
  const found = await page.evaluate(() => ({
    ran: window.__ran || [],
    injected: [...document.querySelectorAll('.evil-probe')].map(e => e.outerHTML.slice(0, 90) + ' in ' + e.parentElement.className),
    handlers: [...document.querySelectorAll('*')].flatMap(e => [...e.attributes].filter(a => /^on/i.test(a.name)).map(a => `${e.tagName} ${a.name}=${a.value.slice(0, 40)}`)),
    links: [...document.querySelectorAll('a')].flatMap(e => [...e.attributes].filter(a => /href/i.test(a.name) && /^[\u0000-\u0020]*(j\s*a\s*v\s*a\s*s\s*c\s*r\s*i\s*p\s*t|vbscript|data)\s*:/i.test(a.value)).map(a => a.value)),
  }));
  assert.deepEqual(found, { ran: [], injected: [], handlers: [], links: [] }, where);
}

for (const bypassCSP of [false, true]) {
  describe(bypassCSP ? 'policy switched off' : 'as shipped', { concurrency: 3 }, () => {
    const roles = Object.fromEntries(['GET /get', 'DELETE /get', 'POST /form'].map(k => [k, [evil('role1'), evil('role2')]]));
    const storage = { spectra_global_headers: JSON.stringify([
      { name: 'X-Keep', type: 'string', default: evil('hdr'), enumValues: [] },
      { name: 'X-Odd', type: evil('hdrtype'), default: evil('hdrdef'), enumValues: [] },
      { name: 'X-List', type: 'array', arrayItemType: evil('hdritem'), default: JSON.stringify([evil('hdrlist')]), enumValues: [] },
      { name: 'X-Enum', type: 'enum', default: '', enumValues: [evil('hdrenum')] },
    ]) };
    const start = async options => { const page = await app.page({ spec: hostileSpec(), roles, bypassCSP, storage, ...options }); await goto(page, app.url); return page; };

    test('home page, sidebar, search, environments', async () => {
      const page = await start();
      await assertClean(page, 'home');
      assert.equal(await page.evaluate(() => document.querySelector('.home-desc strong')?.textContent), 'bold', 'Markdown is still rendered');

      await page.evaluate(() => { for (const id of ['md1', 'md2', 'md3', 'md4', 'md5']) document.getElementById(id)?.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true })); });
      await assertClean(page, 'clicks inside a description');
      assert.ok(await page.evaluate(() => localStorage.spectra_global_headers.includes('X-Keep')), 'a description must not press Folio buttons');

      await page.fill('#searchInput', 'json');
      await assertClean(page, 'search');
      await page.fill('#searchInput', '');
      await page.click('#mobileEnvBtn');
      await page.evaluate(() => { importSpecServers(); renderEnvPanelList(); renderMobileSidebar(); });
      await assertClean(page, 'environments and the mobile menu');
      await page.context().close();
    });

    test('every endpoint: fields, JSON, code, response, examples', async () => {
      const page = await start();
      const endpoints = await page.evaluate(() => [...document.querySelectorAll('#sidebarNav .endpoint-item')].map(e => [e.dataset.method, e.dataset.path]));
      assert.equal(endpoints.length, 6);
      assert.ok(endpoints.every(([m]) => /^[A-Z]+$/.test(m)), 'the operation cannot replace its method');

      for (const [method, path] of endpoints) {
        const where = `${method} ${path.slice(0, 20)}`;
        await page.evaluate(([m, p]) => openEndpoint(p, m), [method, path]);
        await assertClean(page, where);
        await page.evaluate(() => {
          document.querySelector('.body-toggle-btn[data-view="cards"]')?.click();
          document.querySelectorAll('#content .tc-collapsed').forEach(e => e.classList.remove('tc-collapsed'));
          for (const b of [...document.querySelectorAll('#content .tc-arr-add')]) b.click();
          for (const b of [...document.querySelectorAll('#content .hdr-more-btn, #content .hdr-reset')]) b.click();
          document.querySelectorAll('#content .tc-select-opt').forEach(o => o.click());
        });
        await assertClean(page, `${where}: fields`);
        await page.evaluate(() => { for (const id of Object.keys(CODEGEN_LANGS)) _selectCodegenLang(id); document.querySelector('.body-toggle-btn[data-view="json"]')?.click(); });
        await assertClean(page, `${where}: code`);
        await page.evaluate(() => { for (const c of _respState.codes) { _respState.selected = c; _renderResponseView(); } });
        await assertClean(page, `${where}: responses`);
        for (const view of ['schema', 'table']) {
          await page.evaluate(v => { localStorage.setItem('folio_schema_view', v); showSchemaModal(); }, view);
          await assertClean(page, `${where}: ${view} view`);
        }
        await page.evaluate(() => document.getElementById('schemaModal').classList.remove('active'));
      }

      // A real answer that carries markup, then the same page after a reload
      await page.evaluate(() => { openEndpoint('/echo', 'POST'); return sendRequest(); });
      await page.waitForSelector('#responseContent pre');
      await assertClean(page, 'response');
      await page.evaluate(t => _showActualResponse({ status: 200, text: t, ms: 1, ct: t, error: false, headers: [[t, t]] }, t, escapeHtml(t)), evil('resp'));
      await assertClean(page, 'response metadata and headers');
      await goto(page, app.url + '#POST/echo');
      await assertClean(page, 'response after a reload');

      await page.evaluate(t => { saveRequestBody(t, { a: t }); renderExamplesModal(); showToast(t, 'error'); }, evil('example'));
      await assertClean(page, 'examples');
      await page.context().close();
    });

    test('models, headers and authorization', async () => {
      const page = await start();
      await page.evaluate(() => showModelsModal());
      for (const view of ['schema', 'table']) {
        await page.evaluate(v => { localStorage.setItem('folio_schema_view', v); for (const n of Object.keys(apiSpec.components.schemas)) selectModel(n); }, view);
        await assertClean(page, `models, ${view} view`);
      }
      await page.evaluate(() => {
        document.getElementById('modelsModal').classList.remove('active');
        for (const n of Object.keys(apiSpec.components.securitySchemes)) { _authActiveTab = n; openAuthorizeModal(); }
      });
      await assertClean(page, 'authorization');
      await page.evaluate(() => { closeAuthorizeModal(); openEndpoint('/get', 'GET'); openHeadersModal(); });
      for (const tab of ['api', 'endpoint', 'global']) {
        await page.evaluate(t => _ghSwitchTab(t), tab);
        await assertClean(page, `headers, ${tab}`);
      }
      await page.evaluate(() => { _ghSwitchTab('api'); document.querySelectorAll('.gh-ovb:not(.done)').forEach(b => b.click()); });
      await assertClean(page, 'headers copied from the document');
      await page.context().close();
    });

    test('a response saved by an older version', async () => {
      const html = `<span class="resp-meta-data" hidden data-status="200" data-ms="1" data-headers="[]"></span><pre class="code-pre">${evil('saved')}</pre>`;
      const page = await app.page({ bypassCSP, storage: { swapi_ep_state: JSON.stringify({ key: 'POST /echo', path: '/echo', method: 'POST', params: {}, body: '{}', response: { html, className: 'response-block f-code' } }) } });
      await goto(page, app.url + '#POST/echo');
      assert.match(await page.textContent('#responseContent pre'), /saved/);
      const bad = await page.evaluate(() => ({ ran: window.__ran || [], handlers: document.querySelectorAll('[onerror]').length }));
      assert.deepEqual(bad, { ran: [], handlers: 0 });
      await page.context().close();
    });
  });
}

test('the policy stops a script even if markup gets into the page', async () => {
  const page = await app.page();
  await goto(page, app.url);
  await page.evaluate(() => document.getElementById('content').insertAdjacentHTML('beforeend', '<img src=x onerror="window.__ran=1">'));
  await page.waitForTimeout(400);
  assert.equal(await page.evaluate(() => window.__ran), undefined);
  assert.ok(page.problems.some(p => /Content Security Policy/.test(p)), 'the browser reports the blocked script');
  await page.context().close();
});
