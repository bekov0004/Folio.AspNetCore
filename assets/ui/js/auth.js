/* Authorization: support for OpenAPI security schemes (apiKey, http basic/bearer). */

const AUTH_STORAGE_KEY = 'spectra_auth_schemes';

function getAuthSchemesConfig() {
  try { return JSON.parse(localStorage.getItem(AUTH_STORAGE_KEY)) || {}; }
  catch { return {}; }
}

function _saveAuthSchemesConfig(cfg) {
  localStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify(cfg));
  _updateAuthorizeBtnState();
}

function _authIsSchemeConfigured(schemeName, scheme, cfg) {
  const v = cfg[schemeName];
  if (!v) return false;
  if (scheme.type === 'http' && String(scheme.scheme).toLowerCase() === 'basic') {
    return !!(v.username || v.password);
  }
  return !!v.value;
}

function _authSupported(scheme) {
  return scheme && (scheme.type === 'apiKey' || (scheme.type === 'http' && ['bearer', 'basic'].includes(String(scheme.scheme).toLowerCase())));
}

function _updateAuthorizeBtnState() {
  const btn = document.getElementById('authorizeBtn');
  if (!btn) return;
  if (SPECTRA_CONFIG.showAuthorize === false) { btn.style.display = 'none'; return; }
  const schemes = apiSpec?.components?.securitySchemes || {};
  const names = Object.keys(schemes);
  btn.style.display = names.length ? '' : 'none';
  if (!names.length) return;
  const cfg = getAuthSchemesConfig();
  const anyConfigured = names.some(n => _authIsSchemeConfigured(n, schemes[n], cfg));
  btn.classList.toggle('env-btn--active', anyConfigured);
  btn.classList.toggle('is-auth-ok', anyConfigured);
  btn.style.color = '';
  btn.setAttribute('data-tooltip', anyConfigured ? 'Authorization · set' : 'Authorization');
}

function _authSchemeLabel(scheme) {
  if (scheme.type === 'http' && String(scheme.scheme).toLowerCase() === 'bearer') return 'HTTP Bearer';
  if (scheme.type === 'http' && String(scheme.scheme).toLowerCase() === 'basic')  return 'HTTP Basic';
  if (scheme.type === 'apiKey') return 'API Key';
  if (scheme.type === 'oauth2') return 'OAuth2';
  if (scheme.type === 'openIdConnect') return 'OpenID Connect';
  return scheme.type || 'Scheme';
}

const ICON_AU_OK   = '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 6 9 17l-5-5"/></svg>';
const ICON_AU_EYE  = '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>';
const ICON_AU_EYEX = '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M17.94 17.94A10.07 10.07 0 0 1 12 19c-6.5 0-10-7-10-7a18.4 18.4 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c6.5 0 10 7 10 7a18.5 18.5 0 0 1-2.16 3.19M1 1l22 22"/><path d="M14.12 14.12a3 3 0 1 1-4.24-4.24"/></svg>';
const ICON_AU_INFO = '<svg width="14" height="14" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true" style="flex-shrink:0;"><circle cx="12" cy="12" r="10" stroke-width="2"/><path stroke-linecap="round" stroke-width="2" d="M12 16v-4M12 8h.01"/></svg>';

let _authActiveTab = null;

function _authField(name, field, label, value, opts = {}) {
  const id = `au-${name}-${field}`.replace(/[^a-zA-Z0-9_-]/g, '_');
  return `
    <div style="flex:1;min-width:0;">
      <label class="f-label au-lbl" for="${id}">${label}</label>
      <div class="au-fld">
        <input id="${id}" class="auth-input${opts.mono ? ' mono' : ''}" type="${opts.secret ? 'password' : 'text'}"
               data-scheme="${escapeHtml(name)}" data-field="${field}" value="${escapeHtml(value || '')}"
               placeholder="${escapeHtml(opts.placeholder || '')}" autocomplete="off" spellcheck="false">
        ${opts.secret ? `<button type="button" class="au-ico au-eye" aria-label="Show or hide ${label.toLowerCase()}" data-tooltip="Show">${ICON_AU_EYE}</button>` : ''}
        ${opts.copy ? `<button type="button" class="au-ico au-copy" aria-label="Copy ${label.toLowerCase()}">Copy</button>` : ''}
      </div>
    </div>`;
}

function _authSchemeCard(name, scheme, cfg) {
  const v = cfg[name] || {};
  const set = _authIsSchemeConfigured(name, scheme, cfg);
  const label = _authSchemeLabel(scheme);
  const isBasic = scheme.type === 'http' && String(scheme.scheme).toLowerCase() === 'basic';
  const isBearer = scheme.type === 'http' && !isBasic;
  let fields;
  if (isBasic) {
    fields = `<div class="au-row">
      ${_authField(name, 'username', 'Username', v.username, { placeholder: 'Username' })}
      ${_authField(name, 'password', 'Password', v.password, { placeholder: 'Password', secret: true })}
    </div>`;
  } else if (isBearer) {
    fields = _authField(name, 'value', 'Token', v.value, { placeholder: 'JWT token', mono: true, secret: true, copy: true });
  } else {
    fields = _authField(name, 'value', 'Value', v.value, { placeholder: scheme.in === 'query' ? 'Query value' : 'Header value', mono: true });
  }
  return `
    <div class="au-sc" data-scheme="${escapeHtml(name)}">
      <div class="au-sh">
        <span class="au-pill">${escapeHtml(label)}</span>
        ${scheme.type === 'apiKey' ? `<span class="au-pill mono" data-tooltip="${escapeHtml(scheme.in || '')}">${escapeHtml(scheme.name || '')}</span>` : ''}
        <span class="au-ok"${set ? '' : ' hidden'}>${ICON_AU_OK}Set</span>
        <button type="button" class="au-clr auth-clear-btn" data-scheme="${escapeHtml(name)}"${set ? '' : ' hidden'}>Clear</button>
      </div>
      ${scheme.description ? `<p class="au-ds">${escapeHtml(scheme.description)}</p>` : ''}
      ${fields}
    </div>`;
}

function _authUnsupportedCard(name, scheme) {
  return `
    <div class="au-sc au-sc--off">
      <div class="au-sh">
        <span class="au-nm">${escapeHtml(name)}</span>
        <span class="au-pill">${escapeHtml(_authSchemeLabel(scheme))}</span>
        <span class="au-pill au-pill--dash">Not supported yet</span>
      </div>
      <p class="au-ds">Folio cannot run this flow yet. Set the final token manually in Global headers.</p>
      ${SPECTRA_CONFIG.showGlobalHeaders !== false ? `<button type="button" class="gh-ovb au-open-gh">Open Global headers
        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg></button>` : ''}
    </div>`;
}

function _authUpdateSummary() {
  const schemes = apiSpec?.components?.securitySchemes || {};
  const names = Object.keys(schemes).filter(n => _authSupported(schemes[n]));
  const cfg = getAuthSchemesConfig();
  const n = names.filter(k => _authIsSchemeConfigured(k, schemes[k], cfg)).length;
  const el = document.getElementById('authSummary');
  if (el) el.innerHTML = names.length ? `${ICON_AU_INFO}${n} of ${names.length} ${names.length === 1 ? 'scheme' : 'schemes'} set` : '';
  // tab ticks + card "Set"/Clear without re-rendering (keeps focus)
  document.querySelectorAll('#authSchemesList [data-au-tab]').forEach(t => {
    const k = t.dataset.auTab;
    t.querySelector('.au-tab-ok').hidden = !_authIsSchemeConfigured(k, schemes[k], cfg);
  });
  document.querySelectorAll('#authSchemesList .au-sc[data-scheme]').forEach(c => {
    const k = c.dataset.scheme, set = _authIsSchemeConfigured(k, schemes[k], cfg);
    c.querySelector('.au-ok').hidden = !set;
    c.querySelector('.au-clr').hidden = !set;
  });
}

function _renderAuthSchemesList() {
  const wrap = document.getElementById('authSchemesList');
  if (!wrap) return;
  const schemes = apiSpec?.components?.securitySchemes || {};
  const cfg = getAuthSchemesConfig();
  const all = Object.keys(schemes);
  const supported = all.filter(n => _authSupported(schemes[n]));
  const unsupported = all.filter(n => !_authSupported(schemes[n]));

  if (!all.length) {
    wrap.innerHTML = '<p class="au-ds">The spec does not declare any security schemes.</p>';
    _authUpdateSummary();
    return;
  }
  if (!supported.includes(_authActiveTab)) _authActiveTab = supported[0] || null;

  const tabs = supported.length > 1 ? `
    <div class="f-tabs f-tabs--full au-tabs" role="tablist" aria-label="Security scheme">
      ${supported.map(n => `<button type="button" role="tab" class="f-tab${n === _authActiveTab ? ' is-on' : ''}" aria-selected="${n === _authActiveTab}" data-au-tab="${escapeHtml(n)}">
        <span class="au-tab-name">${escapeHtml(n)}</span><span class="au-tab-ok" title="Set"${_authIsSchemeConfigured(n, schemes[n], cfg) ? '' : ' hidden'}>${ICON_AU_OK}</span></button>`).join('')}
    </div>` : '';
  const active = _authActiveTab
    ? `${supported.length === 1 ? `<div class="au-single-name">${escapeHtml(_authActiveTab)}</div>` : ''}${_authSchemeCard(_authActiveTab, schemes[_authActiveTab], cfg)}` : '';

  wrap.innerHTML = tabs + `<div class="au-panel">${active}</div>` + unsupported.map(n => _authUnsupportedCard(n, schemes[n])).join('');

  wrap.querySelectorAll('[data-au-tab]').forEach(t => t.addEventListener('click', () => {
    _authActiveTab = t.dataset.auTab;
    _renderAuthSchemesList();
  }));

  wrap.querySelectorAll('.auth-input').forEach(inp => {
    inp.addEventListener('input', () => {
      const cfg2 = getAuthSchemesConfig();
      cfg2[inp.dataset.scheme] = { ...(cfg2[inp.dataset.scheme] || {}), [inp.dataset.field]: inp.value };
      _saveAuthSchemesConfig(cfg2);
      _authUpdateSummary();
      if (typeof _updateCodegenPreview === "function") try { _updateCodegenPreview(); } catch {}
    });
  });

  wrap.querySelectorAll('.au-eye').forEach(btn => btn.addEventListener('click', () => {
    const inp = btn.parentElement.querySelector('input');
    const show = inp.type === 'password';
    inp.type = show ? 'text' : 'password';
    btn.innerHTML = show ? ICON_AU_EYEX : ICON_AU_EYE;
    btn.setAttribute('data-tooltip', show ? 'Hide' : 'Show');
  }));

  wrap.querySelectorAll('.au-copy').forEach(btn => btn.addEventListener('click', () => {
    const val = btn.parentElement.querySelector('input').value;
    if (!val) return;
    if (typeof flashCopied === 'function') flashCopied(btn, val);
    else navigator.clipboard?.writeText(val);
  }));

  wrap.querySelectorAll('.auth-clear-btn').forEach(btn => btn.addEventListener('click', () => {
    const cfg2 = getAuthSchemesConfig();
    delete cfg2[btn.dataset.scheme];
    _saveAuthSchemesConfig(cfg2);
    _renderAuthSchemesList();
    if (typeof _updateCodegenPreview === "function") try { _updateCodegenPreview(); } catch {}
  }));

  wrap.querySelector('.au-open-gh')?.addEventListener('click', () => {
    closeAuthorizeModal();
    if (typeof openHeadersModal === 'function') openHeadersModal();
  });

  _authUpdateSummary();
}

function openAuthorizeModal() {
  _renderAuthSchemesList();
  document.getElementById('authorizeModal')?.classList.add('active');
}

function closeAuthorizeModal() {
  document.getElementById('authorizeModal')?.classList.remove('active');
  if (!currentEndpointKey && document.querySelector('#content .home') && typeof renderWelcome === 'function') renderWelcome();
}

/* Substitutes authorization values into headers/query based on the
   operation's security requirements (or global ones, if the operation has none). */
function applyAuthToRequest(ep, headers, query) {
  const schemes = apiSpec?.components?.securitySchemes;
  if (!schemes) return;
  const requirements = ep?.security ?? apiSpec?.security ?? [];
  const cfg = getAuthSchemesConfig();

  const neededNames = new Set();
  for (const req of requirements) {
    for (const name of Object.keys(req)) neededNames.add(name);
  }
  if (!neededNames.size) return;

  for (const name of neededNames) {
    const scheme = schemes[name];
    const v = cfg[name];
    if (!scheme || !v) continue;

    if (scheme.type === 'http' && String(scheme.scheme).toLowerCase() === 'bearer') {
      if (v.value) headers['Authorization'] = `Bearer ${v.value}`;
    } else if (scheme.type === 'http' && String(scheme.scheme).toLowerCase() === 'basic') {
      if (v.username || v.password) headers['Authorization'] = `Basic ${btoa(`${v.username || ''}:${v.password || ''}`)}`;
    } else if (scheme.type === 'apiKey') {
      if (!v.value) continue;
      if (scheme.in === 'header') headers[scheme.name] = v.value;
      else if (scheme.in === 'query') query[scheme.name] = v.value;
    }
  }
}

function initAuth() {
  document.getElementById('authorizeBtn')?.addEventListener('click', openAuthorizeModal);
  document.getElementById('closeAuthorizeModal')?.addEventListener('click', closeAuthorizeModal);
  document.getElementById('authorizeCloseBtn')?.addEventListener('click', closeAuthorizeModal);
  document.getElementById('authorizeModal')?.addEventListener('click', (e) => {
    if (e.target.id === 'authorizeModal') closeAuthorizeModal();
  });
}
