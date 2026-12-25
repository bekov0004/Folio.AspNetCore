// A saved response is cleaned before it is shown again. The response text is taken out first and
// highlighted anew, so a large one stays fast; these tests keep the result and the protection the same.
import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import { goto, open } from './browser.mjs';
import { evil } from './hostile.mjs';

const items = n => Array.from({ length: n }, (_, id) => ({ id, name: `it's <b>&amp; "${id}"`, ok: true, price: -1.5e3, none: null }));

describe('saved response', () => {
  let app, page;
  before(async () => {
    app = await open();
    // Without the policy, so that it cannot hide a script that gets through
    page = await app.page({ bypassCSP: true });
    await goto(page, app.url + '#POST/echo');
    await page.evaluate(() => {
      window.tree = html => {
        const walk = n => n.nodeType === 3 ? n.data : [n.tagName, [...n.attributes].map(a => `${a.name}=${a.value}`).sort(), [...n.childNodes].map(walk)];
        return JSON.stringify([...new DOMParser().parseFromString(html.trim(), 'text/html').body.childNodes].map(walk));
      };
      window.show = (info, raw, html) => {
        _showActualResponse({ status: 200, text: 'OK', ms: 1, ct: 'application/json', error: false, headers: [['x-a', "it's <1>"]], ...info }, raw, html);
        return document.getElementById('responseContent').innerHTML;
      };
    });
  });
  after(() => app?.close());

  test('a large one is not taken through DOMPurify piece by piece', async () => {
    const seen = await page.evaluate(data => {
      const raw = JSON.stringify(data, null, 2);
      const html = show({}, raw, highlightJson(raw));
      let count = 0;
      DOMPurify.addHook('uponSanitizeElement', () => { count++; });
      try { sanitizeSavedHtml(html); } finally { DOMPurify.removeAllHooks(); }
      return { count, spans: html.match(/<span/g).length };
    }, items(1000));
    assert.ok(seen.spans > 9000, `only ${seen.spans} spans`);
    assert.ok(seen.count < 200, `DOMPurify went through ${seen.count} nodes`);
  });

  test('looks exactly like the one that was saved', async () => {
    const results = await page.evaluate(data => {
      const json = JSON.stringify(data, null, 2);
      const cases = {
        json: show({}, json, highlightJson(json)),
        'json scalar': show({}, '"<b>&lt;"', highlightJson('"<b>&lt;"')),
        'invalid json': show({}, '{"a": <img> \'x\'', highlightJson('{"a": <img> \'x\'')),
        text: show({ ct: 'text/plain' }, 'a <b> &amp; "c"\n\n  d', escapeHtml('a <b> &amp; "c"\n\n  d')),
        'text that looks like highlighted json': show({ ct: 'text/html' }, '<span class="json-key">"a"</span>', escapeHtml('<span class="json-key">"a"</span>')),
        empty: show({ status: 204 }, '', ''),
        error: show({ status: 0, error: true, ct: '' }, 'Failed <x>', escapeHtml('Failed <x>')),
        image: show({ binary: true, ct: 'image/png' }, 'Binary', '<div class="resp-img-wrap"><img class="resp-img" src="data:image/png;base64,iVBORw0KGgo=" alt="Response image"></div><div class="resp-bin">Binary</div>'),
      };
      return Object.entries(cases).map(([name, html]) => ({ name, same: tree(sanitizeSavedHtml(html)) === tree(html), sameAsPlain: tree(sanitizeSavedHtml(html)) === tree(DOMPurify.sanitize(html)) }));
    }, items(50));
    assert.equal(results.length, 8);
    for (const r of results) assert.deepEqual(r, { name: r.name, same: true, sameAsPlain: true });
  });

  test('cannot bring a script back through the highlighting', async () => {
    const shells = [
      x => `<pre class="code-pre">${x}</pre>`,
      x => `<pre class="code-pre"><span class="json-key">"a"</span>${x}</pre>`,
      x => `<pre class="code-pre"><span class="json-str" onmouseover="window.__ran=['attr']">${x}</span></pre>`,
      x => `<pre class="code-pre"><span class="json-key">k</span>${x.replace(/&/g, '&amp;').replace(/</g, '&lt;')}</pre>`,
      x => `<pre class="code-pre" onclick="window.__ran=['pre']" data-click="hdrDeleteField">${x}</pre>`,
      x => `<pre class="code-pre">a<pre class="code-pre">${x}</pre></pre>${x}`,
      x => `<svg><foreignObject><pre class="code-pre">${x}</pre></foreignObject></svg>`,
      x => `<math><mtext><table><mglyph><style><pre class="code-pre">${x}</pre></style></mglyph></table></mtext></math>`,
      x => `<form><pre class="code-pre">${x}</pre></form><noscript><pre class="code-pre">${x}</pre></noscript>`,
      x => `<template><pre class="code-pre">${x}</pre></template><textarea><pre class="code-pre">${x}</pre></textarea>`,
      x => `<iframe srcdoc='<pre class="code-pre">${x}</pre>'></iframe><script>window.__ran=['tag']</script>`,
      x => x,
    ];
    const payloads = [evil('saved'), '<img src=x onerror="window.__ran=[1]">', '"</pre><img src=x onerror="window.__ran=[2]">"', '<svg onload="window.__ran=[3]">', '<a href="java\tscript:window.__ran=[4]">x</a>', '&lt;img src=x onerror="window.__ran=[5]"&gt;'];
    for (const [i, shell] of shells.entries()) {
      for (const payload of payloads) {
        const found = await page.evaluate(async html => {
          window.__ran = undefined;
          const box = document.getElementById('responseContent');
          box.innerHTML = sanitizeSavedHtml(html);
          box.querySelectorAll('*').forEach(e => e.dispatchEvent(new MouseEvent('mouseover', { bubbles: true })));
          await new Promise(r => setTimeout(r, 15));
          return {
            ran: window.__ran,
            handlers: [...box.querySelectorAll('*')].filter(e => [...e.attributes].some(a => /^on/i.test(a.name))).length,
            links: [...box.querySelectorAll('[href]')].filter(e => /script:/i.test(e.getAttribute('href').replace(/\s/g, ''))).length,
            tags: box.querySelectorAll('script, iframe, object, embed').length,
          };
        }, shell(payload));
        assert.deepEqual(found, { ran: undefined, handlers: 0, links: 0, tags: 0 }, `shell ${i}, payload ${payload}`);
      }
    }
  });
});

test('Folio itself makes no outside requests; an image in a description is loaded from its address', async () => {
  const app = await open();
  try {
    const outside = [];
    const visit = async spec => {
      outside.length = 0;
      const page = await app.page({ spec });
      const requested = [];
      page.on('request', r => { if (!r.url().startsWith(new URL(app.url).origin) && !r.url().startsWith('data:')) requested.push(r.url()); });
      await page.route('https://images.example/**', r => r.abort());
      await goto(page, app.url);
      await page.evaluate(() => { showModelsModal(); openAuthorizeModal(); openEnvPanel(); });
      await page.waitForTimeout(300);
      await page.context().close();
      return requested;
    };
    const spec = description => ({ openapi: '3.0.3', info: { title: 'T', version: '1', description }, paths: { '/x': { get: { responses: { 200: { description: 'OK' } } } } }, components: { schemas: {} } });
    assert.deepEqual(await visit(undefined), []);
    assert.deepEqual(await visit(spec('text')), []);
    assert.deepEqual(await visit(spec('![logo](https://images.example/logo.png)')), ['https://images.example/logo.png']);
  } finally { await app.close(); }
});
