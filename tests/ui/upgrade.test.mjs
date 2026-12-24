// An app moves from an earlier Folio to this one while the browser keeps its cache and saved data.
// Needs FOLIO_OLD_APP: the same test app published with the earlier version.
import assert from 'node:assert/strict';
import path from 'node:path';
import { test } from 'node:test';
import { chromium } from 'playwright-core';
import { startApp } from '../package-smoke/harness.mjs';
import { goto } from './browser.mjs';

const { FOLIO_APP, FOLIO_OLD_APP } = process.env;

test('update in place', { skip: !FOLIO_OLD_APP && 'FOLIO_OLD_APP is not set' }, async () => {
  const browser = await chromium.launch({ channel: 'chrome' });
  let app = await startApp(path.resolve(FOLIO_OLD_APP));
  try {
    const page = await browser.newPage();
    const url = `${app.url}/folio/`;
    await goto(page, url + '#POST/echo');
    await page.evaluate(() => { _saveGlobalHeadersConfig([{ name: 'X-Kept', type: 'string', default: 'v', enumValues: [] }]); saveRequestBody('Kept example', { a: 1 }); });
    await page.click('#executeRequestBtn');
    await page.waitForSelector('#responseContent pre');
    const answer = await page.textContent('#responseContent pre');
    assert.equal(await page.evaluate(() => typeof DOMPurify), 'undefined', 'FOLIO_OLD_APP should be older than 1.6.1');

    const port = new URL(app.url).port;
    await app.stop();
    app = await startApp(path.resolve(FOLIO_APP), [], { port });
    const errors = [];
    page.on('pageerror', e => errors.push(String(e)));
    await page.goto('about:blank');
    await goto(page, url + '#POST/echo');

    const now = await page.evaluate(() => ({
      purify: typeof DOMPurify,
      unversioned: performance.getEntriesByType('resource').map(r => r.name).filter(n => /\/(js|css)\//.test(n) && /\.(js|css)$/.test(n)),
      inline: document.querySelectorAll('[onclick]').length,
      headers: getGlobalHeadersConfig().map(h => h.name),
      examples: loadRequestBodies().map(e => e.name),
      answer: document.querySelector('#responseContent pre')?.textContent,
    }));
    assert.deepEqual(now, { purify: 'function', unversioned: [], inline: 0, headers: ['X-Kept'], examples: ['Kept example'], answer });
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
    await app.stop();
  }
});
