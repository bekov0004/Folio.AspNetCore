import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright-core';
import { startApp } from '../package-smoke/harness.mjs';

/**
 * Starts the published test app and Chrome. To run the tests against a package:
 *   node tests/package-smoke/run.mjs --package <file.nupkg> --tfm net10.0 --keep <folder>
 *   cd tests/ui && npm ci && FOLIO_APP=<folder>/net10.0/out/App.dll node --test
 */
export async function open() {
  const dll = process.env.FOLIO_APP;
  if (!dll || !fs.existsSync(dll)) throw new Error('Set FOLIO_APP to the App.dll made by tests/package-smoke/run.mjs --keep <folder>');
  const app = await startApp(path.resolve(dll));
  const browser = await chromium.launch({ channel: 'chrome' });
  return {
    url: `${app.url}/folio/`,
    /** A page with its own storage. `spec`/`roles` replace what the server returns; problems collects errors. */
    async page({ spec, roles, bypassCSP = false, storage = {}, viewport = { width: 1400, height: 900 } } = {}) {
      const context = await browser.newContext({ bypassCSP, viewport });
      const json = body => route => route.fulfill({ json: body });
      if (spec) await context.route('**/specs/*.json', json(spec));
      if (roles) await context.route('**/api/roles', json(roles));
      await context.addInitScript(items => { for (const [k, v] of Object.entries(items)) if (localStorage.getItem(k) === null) localStorage.setItem(k, v); }, storage);
      const page = await context.newPage();
      page.problems = [];
      page.on('pageerror', e => page.problems.push(String(e)));
      page.on('console', m => { if (m.type() === 'error') page.problems.push(m.text()); });
      return page;
    },
    async close() { await browser.close(); await app.stop(); },
  };
}

export async function goto(page, url) {
  await page.goto(url);
  await page.waitForFunction(() => typeof apiSpec !== 'undefined' && apiSpec && document.querySelector('.home, .endpoint-card'));
}
