/* ════════════════════════════════════════
   app.js — entry point:
   global state, spec loading,
   welcome screen, theme, global events
   ════════════════════════════════════════ */

/* ── Global state ──
   window.__SPECTRA_CONFIG__ is provided by the host (e.g.
   Spectra.AspNetCore when embedded into an ASP.NET Core app) —
   if it's absent, defaults are used for local
   development of the prototype itself. */
const SPECTRA_CONFIG   = window.__SPECTRA_CONFIG__ || {};
const OPENAPI_FILE     = SPECTRA_CONFIG.specUrl || 'eip-openapi.json';
/* Roles required per endpoint ("METHOD /path" -> string[]), read straight
   from the host app's own [Authorize(Roles=...)] — see FolioRoleReader in
   the package. Empty when Folio isn't embedded (local prototype dev) or
   the host app declares no role-restricted endpoints. */
let FOLIO_ROLES          = {};
let apiSpec             = null;
let currentEndpointKey  = null;
let currentEndpointData = null;

/* ── Persistent endpoint state ── */
const STATE_KEY = 'swapi_ep_state';

function saveEndpointState() {
  if (!currentEndpointKey || !currentEndpointData) return;
  const parts  = currentEndpointKey.split(' ');
  const method = parts[0];
  const path   = parts.slice(1).join(' ');

  const state = { key: currentEndpointKey, path, method, params: {}, body: null, response: null };

  for (const par of currentEndpointData.parameters || []) {
    const el = document.getElementById(paramId(par.name, par.in));
    if (el && el.type !== 'file') state.params[el.id] = el.value;
  }

  // Save runtime values of custom headers (G, E)
  document.querySelectorAll('[id^="gh-"], [id^="eh-"]').forEach(el => {
    if (el.id) state.params[el.id] = el.value;
  });

  const ta = document.getElementById('requestBody');
  if (ta) state.body = ta.value;

  const rb = document.getElementById('responseBlock');
  const rc = document.getElementById('responseContent');
  const re = document.getElementById('responseExample');
  if (rb && !rb.classList.contains('hidden') && rc) {
    state.response = {
      html:          rc.innerHTML,
      className:     rc.className,
      exampleHidden: re?.classList.contains('hidden') ?? false
    };
  }

  try { localStorage.setItem(STATE_KEY, JSON.stringify(state)); } catch {}
}

function restoreEndpointState() {
  if (!currentEndpointKey) return;
  let state;
  try { state = JSON.parse(localStorage.getItem(STATE_KEY)); } catch { return; }
  if (!state || state.key !== currentEndpointKey) return;

  for (const [id, value] of Object.entries(state.params || {})) {
    const el = document.getElementById(id);
    if (el) el.value = value;
  }

  if (state.body !== null && state.body !== undefined) {
    const ta = document.getElementById('requestBody');
    if (ta) { ta.value = state.body; validateJson(ta); syncHighlight(ta); }
  }

  if (state.response) {
    const rb = document.getElementById('responseBlock');
    const rc = document.getElementById('responseContent');
    const re = document.getElementById('responseExample');
    if (rb && rc) {
      rc.innerHTML = sanitizeSavedHtml(state.response.html);
      rc.className = state.response.className;
      rb.classList.remove('hidden');
      if (state.response.exampleHidden && re) re.classList.add('hidden');
    }
  }
}

function clearEndpointState() {
  try { localStorage.removeItem(STATE_KEY); } catch {}
}

/* ── Recent endpoints ── */
const RECENT_KEY = 'swapi_recent';
const RECENT_MAX = 10;

function saveRecentEndpoint(path, method) {
  const summary = apiSpec?.paths?.[path]?.[method.toLowerCase()]?.summary || '';
  let list = getRecentEndpoints().filter(e => !(e.path === path && e.method === method));
  list.unshift({ path, method, summary });
  try { localStorage.setItem(RECENT_KEY, JSON.stringify(list.slice(0, RECENT_MAX))); } catch {}
}

function getRecentEndpoints() {
  try { return JSON.parse(localStorage.getItem(RECENT_KEY)) || []; } catch { return []; }
}

/* ── Narrow/overflow mode only ("More" is visible, see @media in
   env-panel.css) — while an endpoint is open, the "Schema" button's slot
   in the main row is taken by "Execute request" (the most frequent action
   on mobile), and the schema button itself moves into envPanelOverflow —
   accessible via "More". On desktop the button order never changes:
   Execute stays last, as before. ── */
const _envOverflowMedia = window.matchMedia('(max-width: 600px)');

function _swapSchemaForExecute() {
  const anchor    = document.getElementById('schemaBarAnchor');
  const schemaBtn = document.getElementById('schemaViewBtn');
  const execBtn   = document.getElementById('executeRequestBtn');
  const overflow  = document.getElementById('envPanelOverflow');
  if (!anchor || !schemaBtn || !execBtn || !overflow) return;
  if (anchor.nextElementSibling === execBtn) return; // already swapped
  anchor.after(execBtn);
  overflow.prepend(schemaBtn);
}
function _restoreSchemaInBar() {
  const anchorBar      = document.getElementById('schemaBarAnchor');
  const anchorOverflow = document.getElementById('executeOverflowAnchor');
  const schemaBtn      = document.getElementById('schemaViewBtn');
  const execBtn        = document.getElementById('executeRequestBtn');
  if (!anchorBar || !anchorOverflow || !schemaBtn || !execBtn) return;
  if (anchorBar.nextElementSibling === schemaBtn) return; // already restored
  anchorBar.after(schemaBtn);
  anchorOverflow.after(execBtn);
}
/* Recomputes the needed layout for the current screen width and
   state (whether an endpoint is open) — called both when opening/closing
   an endpoint and when crossing the breakpoint during resize. */
function _updateExecuteSlot() {
  const endpointOpen = document.getElementById('endpointActions')?.style.display === 'flex';
  if (endpointOpen && _envOverflowMedia.matches) _swapSchemaForExecute();
  else _restoreSchemaInBar();
}
_envOverflowMedia.addEventListener('change', _updateExecuteSlot);

/* ── Open an endpoint (from the welcome screen or from search) ── */
function openEndpoint(path, method) {
  currentEndpointKey  = `${method} ${path}`;
  currentEndpointData = apiSpec.paths[path][method.toLowerCase()];
  showEndpoint(path, method);
  document.querySelectorAll('.endpoint-item').forEach(x => x.classList.remove('active'));
  document.querySelector(`.endpoint-item[data-path="${CSS.escape(path)}"][data-method="${CSS.escape(method)}"]`)?.classList.add('active');
  document.getElementById('endpointActions').style.display = 'flex';
  _updateExecuteSlot();
  saveRecentEndpoint(path, method);
  history.replaceState(null, '', '#' + method + path);
}

/* ── Open an endpoint from the URL hash ── */
function openFromHash() {
  const hash = decodeURIComponent(window.location.hash.slice(1));
  if (!hash) return false;
  const slashIdx = hash.indexOf('/');
  if (slashIdx === -1) return false;
  const method = hash.slice(0, slashIdx).toUpperCase();
  const path   = hash.slice(slashIdx);
  if (HTTP_METHODS.includes(method) && apiSpec?.paths?.[path]?.[method.toLowerCase()]) {
    openEndpoint(path, method);
    return true;
  }
  return false;
}

/* ── Shared query-to-endpoint matching logic ──
   Used by both the sidebar search and the welcome-screen search,
   so the same query gives the same set of matches in both places. */
function endpointMatchesQuery(path, method, query) {
  const q = (query || '').trim().toLowerCase();
  if (!q) return true;
  const data = apiSpec?.paths?.[path]?.[method.toLowerCase()];
  const text = `${method} ${path} ${data?.summary || ''} ${(data?.tags || []).join(' ')}`.toLowerCase();
  return text.includes(q);
}

/* ── Endpoint search for the welcome screen ──
   Returns { results, total }: results — at most `limit` cards to
   display, total — how many matches were found overall (so we can
   show "showing N of total" if the result was truncated). */
function searchEndpointsWelcome(query, limit = 10) {
  const all = [];
  for (const [path, methods] of Object.entries(apiSpec.paths || {})) {
    for (const method of Object.keys(methods)) {
      const m = method.toUpperCase();
      if (!HTTP_METHODS.includes(m)) continue;
      if (endpointMatchesQuery(path, m, query)) {
        const data = apiSpec.paths[path][method];
        all.push({ path, method: m, summary: data.summary || '' });
      }
    }
  }
  return { results: all.slice(0, limit), total: all.length };
}

/* ── Welcome screen (MainNew) ── */
const HOME_GUIDE_KEY = 'folio_home_guide_hidden';
const HOME_RECENT_SHOWN = 5;
const _ICO_CHECK = '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 6 9 17l-5-5"/></svg>';
const _ICO_COPY = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V5a2 2 0 0 1 2-2h10"/></svg>';
const _ICO_CHEV_R = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 6 6 6-6 6"/></svg>';

function _homeEpRow({ path, method, summary }) {
  return `<button type="button" class="home-ep welcome-ep-item" data-path="${escapeHtml(path)}" data-method="${escapeHtml(method)}">
      <span class="method-badge method-${escapeHtml(method.toLowerCase())}">${escapeHtml(method)}</span>
      <span class="home-ep-path">${escapeHtml(path)}</span>
      ${summary ? `<span class="home-ep-sum">${escapeHtml(summary)}</span>` : ''}
    </button>`;
}

function _homeStep(n, done, title, text, foot) {
  return `<div class="home-step${done ? ' is-done' : ''}">
      <div class="home-step-hd"><span class="home-step-n">${done ? _ICO_CHECK : n}</span><span class="home-step-t">${title}</span></div>
      <p class="home-step-p">${text}</p>
      <div class="home-step-ft">${foot}</div>
    </div>`;
}

function _homeGuideHtml() {
  const env = typeof getCurrentEnv === 'function' ? getCurrentEnv() : null;
  const envIsProd = env && /prod/i.test(env.name);
  const envDone = typeof environments !== 'undefined' && (environments.length > 1 || currentEnvIndex > 0);
  const schemes = apiSpec?.components?.securitySchemes || {};
  const hasAuth = SPECTRA_CONFIG.showAuthorize !== false && Object.keys(schemes).length > 0;
  const authCfg = hasAuth ? getAuthSchemesConfig() : {};
  const authDone = hasAuth && Object.keys(schemes).some(n => _authIsSchemeConfigured(n, schemes[n], authCfg));

  const recent = getRecentEndpoints().filter(e => apiSpec.paths?.[e.path]?.[e.method.toLowerCase()]);
  let target = recent[0];
  if (!target) {
    outer: for (const [path, ms] of Object.entries(apiSpec.paths || {})) {
      for (const m of Object.keys(ms)) if (m.toLowerCase() === 'get') { target = { path, method: 'GET' }; break outer; }
    }
  }
  if (!target) {
    any: for (const [path, ms] of Object.entries(apiSpec.paths || {})) {
      for (const m of Object.keys(ms)) if (HTTP_METHODS.includes(m.toUpperCase())) { target = { path, method: m.toUpperCase() }; break any; }
    }
  }

  const steps = [];
  steps.push(_homeStep(steps.length + 1, envDone, 'Choose environment',
    'Requests go to the selected server.' + (envIsProd ? ' Production means live data.' : ''),
    `<span class="home-pill${envIsProd ? ' is-warn' : ' is-ok'}"><span class="home-pill-dot"></span>${escapeHtml(env?.name || 'Default')}</span>
     <button type="button" class="f-btn f-btn--ghost f-btn--sm" id="homeEnvBtn">Change</button>`));
  if (hasAuth) steps.push(_homeStep(steps.length + 1, authDone, 'Authorize', 'Protected endpoints need a token.',
    `${authDone ? `<span class="home-pill is-ok">${_ICO_CHECK}Authorized</span>` : '<span class="home-pill">Not set</span>'}
     <button type="button" class="f-btn f-btn--ghost f-btn--sm" id="homeAuthBtn">${authDone ? 'Manage' : 'Authorize'}</button>`));
  steps.push(_homeStep(steps.length + 1, false, 'Send a request',
    'Open an endpoint from a group or from Recent, fill in the fields and press Send.',
    target ? `<button type="button" class="f-btn f-btn--ghost f-btn--sm home-open" data-path="${escapeHtml(target.path)}" data-method="${escapeHtml(target.method)}">Open ${escapeHtml(target.method)} <span class="home-open-path">${escapeHtml(target.path)}</span></button>` : ''));
  return `<div class="home-steps home-steps--${steps.length}">${steps.join('')}</div>`;
}

/** Long API descriptions are collapsed to a few lines with a "Show more" toggle. */
const HOME_DESC_MAX = 220;
function _homeDescCollapse() {
  const wrap = document.getElementById('homeDescWrap');
  if (!wrap) return;
  const desc = wrap.querySelector('.home-desc');
  const btn = document.getElementById('homeDescMore');
  if (desc.scrollHeight <= HOME_DESC_MAX + 40) return;
  wrap.classList.add('is-collapsible', 'is-collapsed');
  btn.hidden = false;
  btn.addEventListener('click', () => {
    const collapsed = wrap.classList.toggle('is-collapsed');
    btn.textContent = collapsed ? 'Show more' : 'Show less';
    btn.setAttribute('aria-expanded', String(!collapsed));
  });
  btn.setAttribute('aria-expanded', 'false');
}

function renderWelcome() {
  const content = document.getElementById('content');
  const info    = apiSpec.info || {};
  const env     = typeof getCurrentEnv === 'function' ? getCurrentEnv() : null;
  const baseUrl = env?.baseUrl || apiSpec.servers?.[0]?.url || window.location.origin;
  const version = info.version ? String(info.version).replace(/^v/i, '') : '';

  const groups = groupEndpointsByTag(apiSpec.paths || {});
  const tagDesc = Object.fromEntries((apiSpec.tags || []).map(t => [t.name, t.description || '']));
  let total = 0;
  const groupCards = Object.entries(groups).map(([tag, eps]) => {
    total += eps.length;
    const counts = {};
    eps.forEach(e => counts[e.method] = (counts[e.method] || 0) + 1);
    const dots = HTTP_METHODS.filter(m => counts[m]).map(m =>
      `<span class="home-dot-c"><span class="home-dot m-${m.toLowerCase()}"></span>${counts[m]} ${m}</span>`).join('');
    return `<button type="button" class="home-grp" data-tag="${escapeHtml(tag)}">
        <span class="home-grp-hd"><span class="home-grp-name">${escapeHtml(tag)}</span><span class="home-grp-n">${eps.length}${_ICO_CHEV_R}</span></span>
        ${tagDesc[tag] ? `<span class="home-grp-desc">${escapeHtml(String(tagDesc[tag]).split('\n')[0])}</span>` : ''}
        <span class="home-grp-dots">${dots}</span>
      </button>`;
  }).join('');
  const nGroups = Object.keys(groups).length;

  const recent = getRecentEndpoints().filter(e => apiSpec.paths?.[e.path]?.[e.method.toLowerCase()]).slice(0, HOME_RECENT_SHOWN);
  const guideHidden = localStorage.getItem(HOME_GUIDE_KEY) === '1';

  content.innerHTML = `
    <div class="home">
      <div class="home-hero">
        <div class="home-title-row">
          <h1 class="home-title">${escapeHtml(info.title || 'API Documentation')}</h1>
          ${version ? `<span class="home-ver">v${escapeHtml(version)}</span>` : ''}
        </div>
        ${info.description ? `<div class="home-desc-wrap" id="homeDescWrap"><div class="home-desc md">${renderMarkdown(info.description)}</div><button type="button" class="home-desc-more" id="homeDescMore" hidden>Show more</button></div>` : ''}
        <div class="home-meta">
          <div class="home-base">
            <span class="home-base-l">Base URL</span>
            <span class="home-base-u" id="homeBaseUrl">${escapeHtml(baseUrl)}</span>
            <button type="button" class="home-base-copy" id="homeCopyBase" aria-label="Copy base URL" data-tooltip="Copy">${_ICO_COPY}</button>
          </div>
          <span class="home-keys">Press <kbd>/</kbd> to search · <kbd>?</kbd> for shortcuts</span>
        </div>
      </div>

      <div id="homeSearchResults" class="home-sec" hidden></div>

      <div id="homeMain">
        <section class="home-sec">
          <div class="home-sec-hd"><h2 class="home-sec-t">Get started</h2><button type="button" class="home-link" id="homeGuideToggle">${guideHidden ? 'Show guide' : 'Hide guide'}</button></div>
          ${guideHidden ? '' : _homeGuideHtml()}
        </section>

        ${recent.length ? `
        <section class="home-sec" id="welcomeRecent">
          <div class="home-sec-hd"><h2 class="home-sec-t">Recent</h2><button type="button" class="home-link" id="homeClearRecent">Clear</button></div>
          <div class="home-eps">${recent.map(_homeEpRow).join('')}</div>
        </section>` : ''}

        <section class="home-sec">
          <div class="home-sec-hd"><h2 class="home-sec-t">API groups</h2><span class="home-sec-meta">${total} endpoint${total === 1 ? '' : 's'} in ${nGroups} group${nGroups === 1 ? '' : 's'}</span></div>
          <div class="home-grps">${groupCards}</div>
        </section>
      </div>
    </div>`;

  const root = content.querySelector('.home');
  root.addEventListener('click', e => {
    const ep = e.target.closest('.home-ep, .home-open');
    if (ep) { openEndpoint(ep.dataset.path, ep.dataset.method); return; }
    const grp = e.target.closest('.home-grp');
    if (grp) { _homeRevealGroup(grp.dataset.tag); return; }
  });
  document.getElementById('homeCopyBase').addEventListener('click', ev => flashCopied(ev.currentTarget, baseUrl));
  _homeDescCollapse();
  document.getElementById('homeGuideToggle').addEventListener('click', () => {
    localStorage.setItem(HOME_GUIDE_KEY, guideHidden ? '0' : '1');
    renderWelcome();
  });
  document.getElementById('homeClearRecent')?.addEventListener('click', () => {
    const saved = getRecentEndpoints();
    try { localStorage.removeItem(RECENT_KEY); } catch {}
    renderWelcome();
    showToast('Recent cleared', 'info', { undo: () => { localStorage.setItem(RECENT_KEY, JSON.stringify(saved)); renderWelcome(); } });
  });
  document.getElementById('homeEnvBtn')?.addEventListener('click', ev => { ev.stopPropagation(); openEnvPanel(); });
  document.getElementById('homeAuthBtn')?.addEventListener('click', () => openAuthorizeModal());

  const q = document.getElementById('searchInput')?.value.trim();
  if (q) _renderHomeSearch(q);
}

/* Sidebar search mirrors into the home page: results replace Recent/Groups while typing */
function _renderHomeSearch(q, showAll) {
  const box  = document.getElementById('homeSearchResults');
  const main = document.getElementById('homeMain');
  if (!box || !main) return;
  if (!q) { box.hidden = true; main.hidden = false; return; }
  const { results, total } = searchEndpointsWelcome(q, showAll ? Infinity : 10);
  box.innerHTML = `
    <div class="home-sec-hd"><h2 class="home-sec-t">Results</h2><span class="home-sec-meta">${total} match${total === 1 ? '' : 'es'}</span></div>
    ${results.length ? `<div class="home-eps">${results.map(_homeEpRow).join('')}</div>` : `<p class="home-empty">Nothing matches “${escapeHtml(q)}”.</p>`}
    ${total > results.length ? `<button type="button" class="home-link" id="homeShowAll" style="margin-top:10px;">Show all ${total}</button>` : ''}`;
  box.hidden = false; main.hidden = true;
  box.querySelectorAll('.home-ep').forEach(el => el.addEventListener('click', () => openEndpoint(el.dataset.path, el.dataset.method)));
  document.getElementById('homeShowAll')?.addEventListener('click', () => _renderHomeSearch(q, true));
}

function _homeRevealGroup(tag) {
  const pick = navs => {
    for (const nav of navs) {
      const grp = [...(nav?.querySelectorAll('.sidebar-group') || [])].find(g => g.firstElementChild?.textContent.trim() === tag);
      if (grp && grp.offsetParent !== null) return grp;
    }
    return null;
  };
  let grp = pick([document.getElementById('sidebarNav')]);
  if (!grp) {
    document.getElementById('mobileMenuBtn')?.click();
    grp = pick([document.getElementById('mobileSidebarNav')]);
  }
  if (!grp) return;
  grp.scrollIntoView({ behavior: 'smooth', block: 'start' });
  grp.classList.remove('is-flash'); void grp.offsetWidth; grp.classList.add('is-flash');
}

/* ── Navigate home ── */
function goHome() {
  if (!apiSpec) return;
  currentEndpointKey  = null;
  currentEndpointData = null;
  clearEndpointState();
  document.querySelectorAll('.endpoint-item').forEach(x => x.classList.remove('active'));
  document.getElementById('endpointActions').style.display = 'none';
  _updateExecuteSlot();
  renderWelcome();
  history.replaceState(null, '', window.location.pathname + window.location.search);
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

/* ── Load OpenAPI spec ── */
async function initApp() {
  if (SPECTRA_CONFIG.title) {
    document.title = SPECTRA_CONFIG.title;
    const headerTitleEl = document.getElementById('headerTitleText');
    if (headerTitleEl) headerTitleEl.textContent = SPECTRA_CONFIG.title;
  }

  if (SPECTRA_CONFIG.logoutUrl) {
    const logoutBtn = document.getElementById('logoutBtn');
    if (logoutBtn) {
      logoutBtn.href = SPECTRA_CONFIG.logoutUrl;
      logoutBtn.style.display = '';
    }
  }

  if (SPECTRA_CONFIG.showTryItOut === false) {
    document.getElementById('executeRequestBtn')?.style.setProperty('display', 'none');
  }
  if (SPECTRA_CONFIG.showSchema === false) {
    document.getElementById('schemaViewBtn')?.style.setProperty('display', 'none');
  }
  if (SPECTRA_CONFIG.showHome === false) {
    document.getElementById('homeBtn')?.style.setProperty('display', 'none');
  }
  if (SPECTRA_CONFIG.showEnvironmentSwitcher === false) {
    document.getElementById('mobileEnvBtn')?.style.setProperty('display', 'none');
  }
  if (SPECTRA_CONFIG.showGlobalHeaders === false) {
    document.getElementById('globalHeadersBtn')?.style.setProperty('display', 'none');
  }
  if (SPECTRA_CONFIG.showExamples === false) {
    document.getElementById('saveExampleBtn')?.style.setProperty('display', 'none');
    document.getElementById('showExamplesBtn')?.style.setProperty('display', 'none');
  }
  if (SPECTRA_CONFIG.showShare === false) {
    document.getElementById('shareBtn')?.style.setProperty('display', 'none');
  }

  /* Best-effort — an older Folio version, a 404, or plain local dev
     without the package should never block loading the spec itself.
     Skipped entirely when showRoles is off — no point fetching data
     that won't be rendered. */
  if (SPECTRA_CONFIG.showRoles !== false) {
    try {
      const rolesResponse = await fetch('api/roles');
      if (rolesResponse.ok) FOLIO_ROLES = await rolesResponse.json();
    } catch { /* no roles endpoint available — fine, badges just won't show */ }
  }

  try {
    const response = await fetch(OPENAPI_FILE);
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    apiSpec = normalizeSpec(await response.json());
    renderSidebar();
    document.getElementById('schemaViewBtn').disabled = false;
    _updateImportServersBtn();
    _updateAuthorizeBtnState();

    /* URL hash takes priority — direct link to an endpoint */
    if (openFromHash()) return;

    let savedState;
    try { savedState = JSON.parse(localStorage.getItem(STATE_KEY)); } catch {}

    if (savedState?.path && apiSpec.paths?.[savedState.path]?.[savedState.method?.toLowerCase()]) {
      openEndpoint(savedState.path, savedState.method);
    } else {
      renderWelcome();
    }
  } catch (err) {
    document.getElementById('content').innerHTML = `
      <div class="bg-red-100 border-l-4 border-red-500 text-red-700 p-4 rounded dark:bg-red-900/30 dark:text-red-200">
        <p class="font-bold">Failed to load OpenAPI spec</p>
        <p>${escapeHtml(err.message)}</p>
      </div>`;
  }
}

/* ── Theme ── */
function initTheme() {
  const saved    = localStorage.getItem('theme');
  const prefDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
  if (saved === 'dark' || (!saved && prefDark)) {
    document.documentElement.classList.add('dark');
  }

  document.getElementById('themeToggle').addEventListener('click', () => {
    document.documentElement.classList.toggle('dark');
    localStorage.setItem('theme', document.documentElement.classList.contains('dark') ? 'dark' : 'light');
  });
}

/* ── Execute button ── */
function initExecuteBtn() {
  document.getElementById('executeRequestBtn').addEventListener('click', sendRequest);
}

/* ── Home navigation ── */
function initHomeNav() {
  document.getElementById('homeBtn').addEventListener('click', goHome);
  document.getElementById('headerBrand').addEventListener('click', goHome);
}

/* ── Share button ── */
function initShareBtn() {
  document.getElementById('shareBtn').addEventListener('click', () => {
    const url = window.location.href;

    const fallback = () => {
      const ta = Object.assign(document.createElement('textarea'), {
        value: url, style: 'position:fixed;opacity:0'
      });
      document.body.appendChild(ta);
      ta.select();
      try { document.execCommand('copy'); } catch {}
      ta.remove();
      showToast('Link copied', 'success');
    };

    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(url)
        .then(() => showToast('Link copied', 'success'))
        .catch(fallback);
    } else {
      fallback();
    }
  });

  window.addEventListener('hashchange', () => {
    if (apiSpec) openFromHash();
  });
}

/* ── Keyboard shortcuts ── */
function initShortcuts() {
  const modal      = document.getElementById('shortcutsModal');
  const openModal  = () => modal.classList.add('active');
  const closeModal = () => modal.classList.remove('active');

  document.getElementById('shortcutsBtn').addEventListener('click', openModal);
  document.getElementById('closeShortcutsModal').addEventListener('click', closeModal);
  modal.addEventListener('click', e => { if (e.target === modal) closeModal(); });

  document.addEventListener('keydown', e => {
    const tag      = document.activeElement?.tagName;
    const editing  = ['INPUT', 'TEXTAREA', 'SELECT'].includes(tag) ||
                     document.activeElement?.isContentEditable;

    /* / — focus the search input */
    if (e.key === '/' && !editing) {
      e.preventDefault();
      const s = document.getElementById('searchInput');
      if (s) { s.focus(); s.select(); }
    }

    /* Ctrl/Cmd + Enter — execute request */
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
      e.preventDefault();
      const btn = document.getElementById('executeRequestBtn');
      if (btn && !btn.disabled) btn.click();
    }

    /* Esc — close the active modal */
    if (e.key === 'Escape') {
      document.querySelector('.modal-overlay.active')?.classList.remove('active');
    }

    /* ? — cheat sheet */
    if (e.key === '?' && !editing) modal.classList.toggle('active');
  });
}

/* ── "More" in the button panel (narrow screens where all 9 buttons don't fit) ── */
function initEnvPanelOverflow() {
  const btn     = document.getElementById('envMoreBtn');
  const overlay = document.getElementById('envPanelOverflow');
  if (!btn || !overlay) return;

  const isOpen = () => overlay.classList.contains('env-overflow-open');

  function openOverflow() {
    overlay.classList.add('env-overflow-open');
    btn.setAttribute('aria-expanded', 'true');
  }
  function closeOverflow() {
    overlay.classList.remove('env-overflow-open');
    btn.setAttribute('aria-expanded', 'false');
  }

  btn.addEventListener('click', e => {
    e.stopPropagation();
    isOpen() ? closeOverflow() : openOverflow();
  });

  /* Close on click outside the popover, on Esc, and on click on any button inside
     (after an action — save example, share, etc. — there's no reason for the popover to stay open) */
  document.addEventListener('click', e => {
    if (isOpen() && !e.target.closest('#envPanelOverflow') && !e.target.closest('#envMoreBtn')) {
      closeOverflow();
    }
  });
  overlay.addEventListener('click', e => {
    if (e.target.closest('.env-btn')) closeOverflow();
  });
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape' && isOpen()) closeOverflow();
  });
}

/* ── Panel button tooltips on touch devices: shown on long-press,
   not on a regular tap ── */
function initEnvBtnTouchTooltips() {
  const DELAY = 500;
  let timer      = null;
  let activeEl   = null;
  let longPressed = false;

  function reset() {
    clearTimeout(timer);
    activeEl?.classList.remove('tc-tooltip-show');
    activeEl = null;
    longPressed = false;
  }

  document.addEventListener('touchstart', e => {
    const el = e.target.closest('[data-tooltip]');
    if (!el) return;
    activeEl = el;
    longPressed = false;
    timer = setTimeout(() => {
      longPressed = true;
      el.classList.add('tc-tooltip-show');
    }, DELAY);
  }, { passive: true });

  document.addEventListener('touchend', e => {
    clearTimeout(timer);
    if (longPressed && activeEl) {
      /* The long-press was for the tooltip — don't let this same touch
         also fire as a regular click on the button */
      e.preventDefault();
    }
    reset();
  }, { passive: false });

  document.addEventListener('touchmove', reset, { passive: true });
  document.addEventListener('touchcancel', reset, { passive: true });
}

/* ── Sidebar resize ── */
function initSidebarResize() {
  const wrap      = document.getElementById('sidebarWrap');
  const resizer   = document.getElementById('sidebarResizer');
  const STORE_KEY = 'sidebar_w';
  const MIN = 220, MAX = 600;

  /* Restore width from localStorage */
  const saved = parseInt(localStorage.getItem(STORE_KEY));
  if (saved >= MIN && saved <= MAX) {
    wrap.style.width    = saved + 'px';
    wrap.style.minWidth = 'unset';
  }

  resizer.addEventListener('mousedown', e => {
    e.preventDefault();
    const startX     = e.clientX;
    const startWidth = wrap.offsetWidth;

    document.body.style.userSelect = 'none';
    document.body.style.cursor     = 'col-resize';
    resizer.classList.add('is-dragging');

    const onMove = e => {
      const w = Math.min(MAX, Math.max(MIN, startWidth + e.clientX - startX));
      wrap.style.width    = w + 'px';
      wrap.style.minWidth = 'unset';
    };

    const onUp = () => {
      document.body.style.userSelect = '';
      document.body.style.cursor     = '';
      resizer.classList.remove('is-dragging');
      localStorage.setItem(STORE_KEY, wrap.offsetWidth);
      document.removeEventListener('mousemove', onMove);
      document.removeEventListener('mouseup',   onUp);
    };

    document.addEventListener('mousemove', onMove);
    document.addEventListener('mouseup',   onUp);
  });
}

/* ── Bootstrap everything ── */
initTheme();
initEnvironments();
initGlobalHeaders();
initAuth();
initExamplesListeners();
initSearch();
initMobileMenu();
initExecuteBtn();
initHomeNav();
initSchemaModal();
initShortcuts();
initShareBtn();
initSidebarResize();
initEnvPanelOverflow();
initEnvBtnTouchTooltips();
initApp();
