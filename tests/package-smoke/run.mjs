// Checks a real Folio package:
//   node tests/package-smoke/run.mjs --package artifacts/Folio.AspNetCore.1.6.1.nupkg
//   node tests/package-smoke/run.mjs --version 1.6.1              (installs from nuget.org)
// Options: --tfm net8.0,net10.0   --keep <folder>   --no-pin-sdk (use the newest SDK for every target)
import fs from 'node:fs';
import { parseArgs } from 'node:util';
import { publishApps, startApp } from './harness.mjs';

const { values: opt } = parseArgs({ options: {
  package: { type: 'string' }, version: { type: 'string' }, tfm: { type: 'string' }, keep: { type: 'string' }, 'no-pin-sdk': { type: 'boolean' },
} });
if (!opt.package === !opt.version) { console.error('Pass either --package <file> or --version <x.y.z>'); process.exit(2); }
const tfms = (opt.tfm || 'net6.0,net7.0,net8.0,net9.0,net10.0,net11.0').split(',');

const TYPES = { js: /javascript/, css: /text\/css/, png: /image\/png/, woff2: /font\/woff2/ };

function check(ok, message) { if (!ok) throw new Error(message); }

async function fetchFile(url) {
  const res = await fetch(url);
  const body = Buffer.from(await res.arrayBuffer());
  check(res.status === 200, `${url} returned ${res.status}`);
  check(body.length > 0, `${url} is empty`);
  const ext = new URL(url).pathname.split('.').pop();
  check(TYPES[ext]?.test(res.headers.get('content-type')), `${url} has type ${res.headers.get('content-type')}`);
  return body;
}

async function checkUi(dll) {
  const app = await startApp(dll);
  try {
    const redirect = await fetch(`${app.url}/folio`, { redirect: 'manual' });
    check(redirect.status === 302, `/folio returned ${redirect.status}`);

    const page = await fetch(`${app.url}/folio/`);
    const html = await page.text();
    check(page.status === 200 && html.includes('Package check'), `/folio/ returned ${page.status}`);

    const linked = [...html.matchAll(/(?:src|href)="((?:js|css|img)\/[^"]+)"/g)].map(m => m[1]);
    check(linked.length > 25, `The page links only ${linked.length} files`);
    let files = 0;
    for (const link of new Set(linked)) {
      const url = new URL(link, `${app.url}/folio/`);
      const body = await fetchFile(url.href);
      files++;
      if (!url.pathname.endsWith('.css')) continue;
      for (const [, ref] of body.toString().matchAll(/url\(["']?([^"')]+\.(?:woff2|png))["']?\)/g)) { await fetchFile(new URL(ref, url).href); files++; }
    }
    check((await fetch(`${app.url}/folio/api/roles`)).status === 200, '/folio/api/roles failed');
    check((await fetch(`${app.url}/folio/js/missing.js`)).status === 404, 'A missing file did not return 404');
    return files;
  } finally { await app.stop(); }
}

async function checkLogin(dll) {
  const app = await startApp(dll, ['login']);
  try {
    const page = await fetch(`${app.url}/folio/`, { redirect: 'manual', headers: { accept: 'text/html' } });
    check(page.status === 302 && page.headers.get('location').includes('/folio/login'), `Without a login /folio/ returned ${page.status}`);
    check((await fetch(`${app.url}/folio/js/app.js`)).status === 401, 'Files are readable without a login');
    const login = await fetch(`${app.url}/folio/login`, {
      method: 'POST', redirect: 'manual', body: new URLSearchParams({ user: 'tester', pass: 'test-only', ReturnUrl: '/folio/' }),
    });
    check(login.status === 302, `The login returned ${login.status}`);
    const cookie = login.headers.getSetCookie()[0].split(';')[0];
    check((await fetch(`${app.url}/folio/`, { headers: { cookie } })).status === 200, '/folio/ is closed after the login');
  } finally { await app.stop(); }
}

const { root, dlls } = await publishApps(
  opt.package ? { nupkg: opt.package } : { version: opt.version }, tfms, { workDir: opt.keep, pinSdk: !opt['no-pin-sdk'] });
let failed = 0;
for (const tfm of tfms) {
  try {
    if (dlls[tfm] instanceof Error) throw dlls[tfm];
    const files = await checkUi(dlls[tfm]);
    await checkLogin(dlls[tfm]);
    console.log(`ok    ${tfm.padEnd(8)} started, ${files} files served, login works`);
  } catch (e) {
    failed++;
    console.log(`FAIL  ${tfm.padEnd(8)} ${e.message}`);
  }
}
if (!opt.keep) fs.rmSync(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
console.log(failed ? `${failed} of ${tfms.length} targets failed` : `All ${tfms.length} targets passed on ${process.platform}`);
process.exit(failed ? 1 : 0);
