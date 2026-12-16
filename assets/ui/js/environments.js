/* ════════════════════════════════════════
   environments.js — environment management:
   unified selector (carousel + list), CRUD
   ════════════════════════════════════════ */

const DEFAULT_ENVIRONMENTS = [{
  name: 'Default',
  baseUrl: window.location.origin,
}];

let environments    = JSON.parse(localStorage.getItem('api_environments')) || DEFAULT_ENVIRONMENTS;
let currentEnvIndex = parseInt(localStorage.getItem('api_current_env_index')) || 0;

// Carousel state
let currentCarouselIndex     = currentEnvIndex;
let currentCarouselTranslate = -100 * currentCarouselIndex;
let isDragging     = false;
let startX         = 0;
let startTranslate = 0;

const carouselContainer = document.querySelector('.env-carousel-wrapper');
const carouselEl        = document.getElementById('envCarousel');

/* ── Getters ── */
function getCurrentEnv() {
  return environments[currentEnvIndex] || environments[0];
}

/* Headers sent only to the active environment (merged after Global, before Endpoint) */
function getCurrentEnvironmentHeaders() {
  const e = getCurrentEnv();
  return Array.isArray(e?.headers) ? e.headers : [];
}

/* ── Select environment (single point of change) ── */
function selectEnvironment(i) {
  currentEnvIndex      = i;
  currentCarouselIndex = i;
  localStorage.setItem('api_current_env_index', i);
  renderEnvLabel();
  renderMobileEnvCarousel();
  renderEnvPanelList();
  _envChanged();
}

/* Refresh things that depend on the active environment */
function _envChanged() {
  if (typeof _updateCodegenPreview === 'function') try { _updateCodegenPreview(); } catch {}
  if (!currentEndpointKey && document.querySelector('#content .home') && typeof renderWelcome === 'function') renderWelcome();
}

/* ── Updates the environment button tooltip with current name/URL ── */
function renderEnvLabel() {
  const btn = document.getElementById('mobileEnvBtn');
  if (!btn) return;
  const e = getCurrentEnv();
  const label = `Environment: ${e.name} (${e.baseUrl})`;
  btn.dataset.tooltip = label;
  btn.setAttribute('aria-label', label);
}

/* ── List of environments inside the panel ── */
function renderEnvPanelList() {
  const list = document.getElementById('envPanelList');
  if (!list) return;

  list.innerHTML = environments.map((e, i) => {
    const url    = e.baseUrl.replace(/^https?:\/\//, '').replace(/\/$/, '');
    const active = i === currentEnvIndex;
    return `
      <div class="env-panel-item${active ? ' active' : ''}" data-index="${i}">
        <span class="env-panel-dot"></span>
        <div class="env-panel-item-body">
          <span class="env-panel-item-name">${escapeHtml(e.name)}</span>
          <span class="env-panel-item-url">${escapeHtml(url)}</span>
        </div>
      </div>`;
  }).join('');

  list.querySelectorAll('.env-panel-item').forEach(el => {
    el.addEventListener('click', () => {
      selectEnvironment(parseInt(el.dataset.index));
      collapseEnvList();
    });
  });

  _updateImportServersBtn();
}

/* ── Servers declared in the spec's servers[] that aren't yet among
   the environments (compared by baseUrl without trailing slash) ── */
function _getUnimportedSpecServers() {
  if (!apiSpec?.servers?.length) return [];
  const known = new Set(environments.map(e => e.baseUrl.replace(/\/$/, '')));
  return apiSpec.servers.filter(s => s.url && !known.has(s.url.replace(/\/$/, '')));
}

function _updateImportServersBtn() {
  const btn = document.getElementById('importSpecServersBtn');
  if (!btn) return;
  const servers = _getUnimportedSpecServers();
  btn.style.display = servers.length ? '' : 'none';
  const label = document.getElementById('importSpecServersBtnLabel');
  if (label) label.textContent = `Import servers from spec (${servers.length})`;
}

function importSpecServers() {
  const servers = _getUnimportedSpecServers();
  if (!servers.length) return;
  servers.forEach((s, i) => {
    environments.push({ name: s.description || `Server ${i + 1}`, baseUrl: s.url.replace(/\/$/, '') });
  });
  localStorage.setItem('api_environments', JSON.stringify(environments));
  renderEnvLabel();
  renderMobileEnvCarousel();
  renderEnvPanelList();
  showToast(`Imported ${servers.length} environment(s)`, 'success');
}

/* ── Carousel ── */
function renderMobileEnvCarousel() {
  carouselEl.innerHTML = '';
  environments.forEach(env => {
    const item = document.createElement('div');
    item.className = 'env-item';
    item.textContent = env.name;
    carouselEl.appendChild(item);
  });
  currentCarouselIndex     = currentEnvIndex;
  currentCarouselTranslate = -100 * currentCarouselIndex;
  carouselEl.style.transform = `translateX(${currentCarouselTranslate}%)`;
  updateEnvCarouselActive();
}

function updateEnvCarouselPosition() {
  currentCarouselTranslate = -100 * currentCarouselIndex;
  carouselEl.style.transform = `translateX(${currentCarouselTranslate}%)`;
}

function updateEnvCarouselActive() {
  carouselEl.querySelectorAll('.env-item').forEach((el, i) => {
    el.classList.toggle('active', i === currentCarouselIndex);
  });
}

/* ── Carousel drag / swipe ── */
function startDrag(e) {
  isDragging     = true;
  startX         = 'touches' in e ? e.touches[0].clientX : e.clientX;
  startTranslate = currentCarouselTranslate;
  carouselEl.style.transition = 'none';
  e.preventDefault();
}

function moveDrag(e) {
  if (!isDragging) return;
  const currentX = 'touches' in e ? e.touches[0].clientX : e.clientX;
  const delta    = (currentX - startX) / carouselContainer.clientWidth * 100;
  carouselEl.style.transform = `translateX(${startTranslate + delta}%)`;
  e.preventDefault();
}

function endDrag(e) {
  if (!isDragging) return;
  isDragging = false;
  carouselEl.style.transition = 'transform 0.3s ease-out';

  const currentX     = 'changedTouches' in e ? e.changedTouches[0].clientX : e.clientX;
  const movedPercent = (currentX - startX) / carouselContainer.clientWidth * 100;
  let proposed = Math.round(-(startTranslate + movedPercent) / 100);
  proposed = Math.max(0, Math.min(proposed, environments.length - 1));

  currentCarouselTranslate = -100 * proposed;
  carouselEl.style.transform = `translateX(${currentCarouselTranslate}%)`;

  if (proposed !== currentCarouselIndex) {
    currentCarouselIndex = proposed;
    currentEnvIndex      = proposed;
    localStorage.setItem('api_current_env_index', currentEnvIndex);
    renderEnvLabel();
    updateEnvCarouselActive();
    renderEnvPanelList();
    _envChanged();
  }
}

carouselContainer.addEventListener('touchstart', startDrag, { passive: false });
carouselContainer.addEventListener('touchmove',  moveDrag,  { passive: false });
carouselContainer.addEventListener('touchend',   endDrag);
carouselContainer.addEventListener('mousedown',  startDrag);
document.addEventListener('mousemove', moveDrag);
document.addEventListener('mouseup',   endDrag);

/* ── Open / close panel ── */
function openEnvPanel() {
  renderMobileEnvCarousel();
  updateEnvCarouselPosition();
  updateEnvCarouselActive();
  // don't auto-expand the list — user toggles it manually
  document.getElementById('envSelectorPanel').classList.add('active');
  document.getElementById('mobileEnvBtn')?.classList.add('is-open');
}

function closeEnvPanel() {
  document.getElementById('envSelectorPanel').classList.remove('active');
  document.getElementById('mobileEnvBtn')?.classList.remove('is-open');
  // collapse the list too when closing the panel
  collapseEnvList();
}

function collapseEnvList() {
  const list   = document.getElementById('envPanelList');
  const toggle = document.getElementById('envListToggle');
  list?.classList.remove('open');
  toggle?.classList.remove('open');
}

/* ── List toggle inside the panel ── */
document.getElementById('envListToggle').addEventListener('click', () => {
  const list   = document.getElementById('envPanelList');
  const toggle = document.getElementById('envListToggle');
  const isOpen = list.classList.contains('open');
  if (isOpen) {
    list.classList.remove('open');
    toggle.classList.remove('open');
  } else {
    renderEnvPanelList();
    list.classList.add('open');
    toggle.classList.add('open');
  }
});

document.getElementById('mobileEnvBtn').addEventListener('click', () => {
  document.getElementById('envSelectorPanel').classList.contains('active')
    ? closeEnvPanel()
    : openEnvPanel();
});

document.addEventListener('click', e => {
  if (document.getElementById('envSelectorPanel').classList.contains('active') &&
      !e.target.closest('#mobileEnvBtn') &&
      !e.target.closest('#envSelectorPanel')) {
    closeEnvPanel();
  }
});

/* ── Modal CRUD ── */
let isAddingNewEnv = false;
let _envTouched = {};

function _envIsLocked(e) { return !!e && e.baseUrl === window.location.origin; }

function _envHeaderRow(h = {}) {
  return `<div class="env-hr">
    <div class="env-fld"><input type="text" class="mono env-h-name" placeholder="X-Header-Name" value="${escapeHtml(h.name || '')}" autocomplete="off" spellcheck="false" aria-label="Header name"></div>
    <div class="env-fld"><input type="text" class="env-h-value" placeholder="Value" value="${escapeHtml(h.value || '')}" autocomplete="off" spellcheck="false" aria-label="Header value"></div>
    <button type="button" class="env-xb" aria-label="Remove header" data-tooltip="Remove"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12"/></svg></button>
    <div class="env-err env-h-err" hidden></div>
  </div>`;
}

function _envRenderHeaders(list) {
  const box = document.getElementById('envHeadersList');
  box.innerHTML = list.length ? list.map(_envHeaderRow).join('') : '<p class="env-hl" style="margin:0;">No headers. Add one to send it only to this environment.</p>';
}

function _envReadHeaders() {
  return [...document.querySelectorAll('#envHeadersList .env-hr')].map(r => ({
    name: r.querySelector('.env-h-name').value.trim(),
    value: r.querySelector('.env-h-value').value,
    _row: r,
  }));
}

function _envSetErr(fldId, errId, msg) {
  document.getElementById(fldId)?.classList.toggle('bad', !!msg);
  const el = document.getElementById(errId);
  if (el) { el.hidden = !msg; el.textContent = msg || ''; }
}

/* Validates the form; returns true when it can be saved. `force` marks all fields as touched. */
function _envValidate(force) {
  if (force) _envTouched = { name: true, url: true, headers: true };
  const idx = isAddingNewEnv ? -1 : currentEnvIndex;
  const locked = !isAddingNewEnv && _envIsLocked(environments[idx]);
  const n = document.getElementById('envName').value.trim();
  const u = document.getElementById('envBaseUrl').value.trim();
  let nameErr = '', urlErr = '';
  if (!n) nameErr = 'Name is required.';
  else if (environments.some((e, i) => i !== idx && e.name.trim().toLowerCase() === n.toLowerCase())) nameErr = 'An environment with this name already exists.';
  if (!locked) {
    if (!u || u === 'https://' || u === 'http://') urlErr = 'Base URL is required.';
    else if (!/^https?:\/\/[^\s/]+/i.test(u)) urlErr = 'Enter a valid URL starting with http:// or https://.';
    else if (environments.some((e, i) => i !== idx && e.baseUrl.replace(/\/$/, '') === u.replace(/\/$/, ''))) urlErr = 'Another environment already uses this Base URL.';
  }
  _envSetErr('envNameFld', 'envNameErr', _envTouched.name ? nameErr : '');
  _envSetErr('envUrlFld', 'envUrlErr', _envTouched.url ? urlErr : '');

  const hs = _envReadHeaders();
  const seen = new Set();
  let hBad = false;
  hs.forEach(h => {
    let msg = '';
    const key = h.name.toLowerCase();
    if (!h.name && (h.value || _envTouched.headers)) msg = 'Header name is required.';
    else if (h.name && !/^[!#$%&'*+.^_`|~0-9A-Za-z-]+$/.test(h.name)) msg = 'Use letters, digits and - only.';
    else if (h.name && seen.has(key)) msg = `“${h.name}” is already set for this environment.`;
    if (h.name) seen.add(key);
    if (msg && (h.name || h.value || _envTouched.headers)) hBad = true;
    h._row.querySelector('.env-h-name').parentElement.classList.toggle('bad', !!msg);
    const err = h._row.querySelector('.env-h-err');
    err.hidden = !msg; err.textContent = msg;
  });
  const ok = !nameErr && !urlErr && !hBad;
  document.getElementById('saveEnvBtn').classList.toggle('is-off', !ok && force !== undefined && !!(_envTouched.name || _envTouched.url));
  return ok;
}

function _envOpenModal(e, adding) {
  isAddingNewEnv = adding;
  _envTouched = {};
  const locked = !adding && _envIsLocked(e);
  document.getElementById('envModalTitle').textContent = adding ? 'New environment' : 'Environment settings';
  document.getElementById('envModalSub').textContent = adding ? 'Requests and code snippets will use its Base URL.'
    : locked ? 'Default · this site’s origin' : `Editing ${e.name}`;
  document.getElementById('envName').value = adding ? '' : e.name;
  const url = document.getElementById('envBaseUrl');
  url.value = adding ? 'https://' : e.baseUrl;
  url.disabled = locked;
  document.getElementById('envUrlFld').classList.toggle('lock', locked);
  document.getElementById('envUrlHint').hidden = !locked;
  document.getElementById('deleteEnvBtn').style.display = (adding || locked || environments.length <= 1) ? 'none' : '';
  document.getElementById('envDeleteConfirm').innerHTML = '';
  document.querySelector('#envModal .env-ft').style.display = '';
  _envRenderHeaders(adding ? [] : (e.headers || []));
  _envSetErr('envNameFld', 'envNameErr', '');
  _envSetErr('envUrlFld', 'envUrlErr', '');
  document.getElementById('saveEnvBtn').classList.remove('is-off');
  document.getElementById('envModal').classList.add('active');
  setTimeout(() => document.getElementById(adding ? 'envName' : (locked ? 'envName' : 'envBaseUrl'))?.focus(), 60);
}

function openEnvModal(i = currentEnvIndex) {
  if (!environments[i]) i = 0;
  currentEnvIndex = i;
  _envOpenModal(environments[i], false);
}

function addNewEnv() { _envOpenModal(null, true); }

function _closeEnvModal() {
  isAddingNewEnv = false;
  document.getElementById('envModal').classList.remove('active');
}

function _envPersist() {
  localStorage.setItem('api_environments', JSON.stringify(environments));
  localStorage.setItem('api_current_env_index', currentEnvIndex);
  renderEnvLabel();
  renderMobileEnvCarousel();
  renderEnvPanelList();
  _envChanged();
}

function saveCurrentEnv() {
  if (!_envValidate(true)) {
    document.querySelector('#envModal .bad input')?.focus();
    return;
  }
  const n = document.getElementById('envName').value.trim();
  const locked = !isAddingNewEnv && _envIsLocked(environments[currentEnvIndex]);
  const u = locked ? environments[currentEnvIndex].baseUrl : document.getElementById('envBaseUrl').value.trim().replace(/\/$/, '');
  const headers = _envReadHeaders().filter(h => h.name).map(({ name, value }) => ({ name, value }));
  if (isAddingNewEnv) {
    environments.push({ name: n, baseUrl: u, headers });
    currentEnvIndex = environments.length - 1;
  } else {
    environments[currentEnvIndex] = { ...environments[currentEnvIndex], name: n, baseUrl: u, headers };
  }
  _envPersist();
  _closeEnvModal();
  showToast('Environment saved', 'success');
}

function deleteCurrentEnv() {
  if (!environments[currentEnvIndex]) currentEnvIndex = 0;
  const e = environments[currentEnvIndex];
  if (_envIsLocked(e) || environments.length <= 1) return;
  const box = document.getElementById('envDeleteConfirm');
  const ft  = document.querySelector('#envModal .env-ft');
  box.innerHTML = `<div class="f-confirm-row" style="margin-top:20px;">
      <div class="f-confirm-row__text">
        <div class="f-confirm-row__title">Delete “${escapeHtml(e.name)}”?</div>
        <div class="f-confirm-row__sub">Its Base URL and headers are removed. This cannot be undone.</div>
      </div>
      <button type="button" class="f-btn f-btn--ghost f-btn--sm" id="envKeepBtn">Keep</button>
      <button type="button" class="f-btn f-btn--danger f-btn--sm" id="envDelYesBtn">Delete</button>
    </div>`;
  ft.style.display = 'none';
  const keep = () => { box.innerHTML = ''; ft.style.display = ''; document.getElementById('deleteEnvBtn').focus(); };
  document.getElementById('envKeepBtn').onclick = keep;
  document.getElementById('envKeepBtn').focus();
  document.getElementById('envDelYesBtn').onclick = () => {
    const at = currentEnvIndex, wasCurrent = true;
    const [removed] = environments.splice(at, 1);
    currentEnvIndex = Math.min(at, environments.length - 1);
    _envPersist();
    _closeEnvModal();
    showToast('Environment deleted', 'info', { undo: () => {
      environments.splice(Math.min(at, environments.length), 0, removed);
      if (wasCurrent) currentEnvIndex = at;
      _envPersist();
    } });
  };
}

/* ── Init ── */
function initEnvironments() {
  renderEnvLabel();
  renderMobileEnvCarousel();

  document.getElementById('mobileAddEnvBtn').addEventListener('click', () => {
    closeEnvPanel();
    addNewEnv();
  });
  document.getElementById('mobileEditEnvBtn').addEventListener('click', () => {
    closeEnvPanel();
    openEnvModal(currentEnvIndex);
  });
  document.getElementById('importSpecServersBtn').addEventListener('click', importSpecServers);

  document.getElementById('saveEnvBtn').addEventListener('click',   saveCurrentEnv);
  document.getElementById('deleteEnvBtn').addEventListener('click', deleteCurrentEnv);
  document.getElementById('cancelEnvBtn').addEventListener('click', _closeEnvModal);
  document.getElementById('envModal').addEventListener('click', e => {
    if (e.target === document.getElementById('envModal')) _closeEnvModal();
  });
  document.getElementById('envModal').addEventListener('keydown', e => {
    if (e.key === 'Enter' && e.target.tagName === 'INPUT') { e.preventDefault(); saveCurrentEnv(); }
  });
  document.getElementById('envName').addEventListener('blur', () => { _envTouched.name = true; _envValidate(); });
  document.getElementById('envBaseUrl').addEventListener('blur', () => { _envTouched.url = true; _envValidate(); });
  document.getElementById('envModal').addEventListener('input', () => _envValidate());
  document.getElementById('envAddHeaderBtn').addEventListener('click', () => {
    const cur = _envReadHeaders().map(({ name, value }) => ({ name, value }));
    _envRenderHeaders(cur.concat([{ name: '', value: '' }]));
    const rows = document.querySelectorAll('#envHeadersList .env-hr');
    rows[rows.length - 1]?.querySelector('.env-h-name').focus();
  });
  document.getElementById('envHeadersList').addEventListener('click', e => {
    const x = e.target.closest('.env-xb');
    if (!x) return;
    x.closest('.env-hr').remove();
    if (!document.querySelector('#envHeadersList .env-hr')) _envRenderHeaders([]);
    _envValidate();
  });
  document.getElementById('envOpenGhBtn').addEventListener('click', () => {
    _closeEnvModal();
    if (typeof openHeadersModal === 'function') openHeadersModal();
  });
}
