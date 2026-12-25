/* ════════════════════════════════════════
   globalHeaders.js — global and per-endpoint
   custom header request parameters
   ════════════════════════════════════════ */

const GLOBAL_HEADERS_KEY = 'spectra_global_headers';
const EP_HEADERS_KEY     = 'spectra_ep_headers';

/* ── Utility: safe name for an id attribute ── */
function _hdrSafe(name) {
  return String(name).replace(/[^a-zA-Z0-9_-]/g, '_');
}

/* ── Config: global ── */
function getGlobalHeadersConfig() {
  try { return JSON.parse(localStorage.getItem(GLOBAL_HEADERS_KEY)) || []; } catch { return []; }
}
function _saveGlobalHeadersConfig(arr) {
  try { localStorage.setItem(GLOBAL_HEADERS_KEY, JSON.stringify(arr)); } catch {}
}

/* ── Config: per-endpoint ── */
function _getEpHeadersStore() {
  try { return JSON.parse(localStorage.getItem(EP_HEADERS_KEY)) || {}; } catch { return {}; }
}
function getEndpointHeadersConfig(epKey) {
  return _getEpHeadersStore()[epKey] || [];
}
function _saveEndpointHeadersConfig(epKey, arr) {
  const store = _getEpHeadersStore();
  if (arr.length) store[epKey] = arr;
  else delete store[epKey];
  try { localStorage.setItem(EP_HEADERS_KEY, JSON.stringify(store)); } catch {}
}

/* ── Resolve values for sendRequest ── */
function resolveCustomHeaders(configs, prefix) {
  const result = {};
  for (const h of configs) {
    const id = prefix + _hdrSafe(h.name);
    const el = document.getElementById(id);
    let v = el ? el.value : (h.default || '');
    if (h.type === 'array') {
      try {
        const arr = JSON.parse(v);
        v = Array.isArray(arr) && arr.length ? arr.join(', ') : '';
      } catch { /* keep v */ }
    }
    if (v !== '') result[h.name] = v;
  }
  return result;
}

/* ════════════════════════════════════════
   CONFIG EDITOR (modal window)
   ════════════════════════════════════════ */

const _TYPE_COLOR = {
  string: '#4da8ff', integer: '#10d9a0', number: '#10d9a0',
  boolean: '#b57fff', enum: '#ffb347', array: '#5cf2ff'
};

const HDR_TYPES = ['string', 'integer', 'number', 'boolean', 'enum', 'array'];

/* Default-value control for a modal row: select for enum/boolean, input otherwise */
function _hdrDefaultControl(h) {
  const def = h.default || '';
  if (h.type === 'enum') {
    const opts = h.enumValues || [];
    return `<select class="tc-input hdr-default" aria-label="Default value">
      <option value=""${def === '' ? ' selected' : ''}>—</option>
      ${opts.map(o => `<option value="${escapeHtml(o)}"${o === def ? ' selected' : ''}>${escapeHtml(o)}</option>`).join('')}
    </select>`;
  }
  if (h.type === 'boolean') {
    return `<select class="tc-input hdr-default" aria-label="Default value">
      <option value=""${def === '' ? ' selected' : ''}>—</option>
      <option value="true"${def === 'true' ? ' selected' : ''}>true</option>
      <option value="false"${def === 'false' ? ' selected' : ''}>false</option>
    </select>`;
  }
  const ph = h.type === 'array' ? 'e.g. beta, dark-mode' : h.type === 'integer' || h.type === 'number' ? 'e.g. 10' : 'Default value';
  return `<input type="text" class="f-inp hdr-default" placeholder="${ph}" value="${escapeHtml(def)}" autocomplete="off" spellcheck="false" aria-label="Default value">`;
}

/* Modal row: Name / Type / Default value + "⋯" (Duplicate, Delete) */
function _hdrEditorRow(h = {}) {
  const type = h.type || 'string';
  const extraFields = _buildExtraFields({ ...h, type });
  return `
    <div class="gh-row-card gh-arow" data-type="${escapeHtml(type)}">
      <div class="gh-g">
        <input type="text" class="f-inp f-inp--mono gh-name hdr-name" placeholder="X-Header-Name" value="${escapeHtml(h.name || '')}"
               autocomplete="off" spellcheck="false" aria-label="Header name">
        <select class="tc-input gh-type hdr-type" aria-label="Header type">
          ${HDR_TYPES.map(t => `<option value="${t}"${type === t ? ' selected' : ''}>${t}</option>`).join('')}
        </select>
        <div class="gh-def-slot">${_hdrDefaultControl({ ...h, type })}</div>
        <div class="gh-acts">
          <span class="hdr-more">
            <button type="button" class="f-ico hdr-more-btn" aria-label="More actions" aria-haspopup="true">${ICON_HDR_MORE}</button>
            <span class="hdr-more-menu gh-row-menu" role="menu">
              <button type="button" class="gh-menu-item" role="menuitem" data-act="duplicate">Duplicate</button>
              <button type="button" class="gh-menu-item is-danger" role="menuitem" data-act="delete">Delete</button>
            </span>
          </span>
        </div>
      </div>
      <div class="gh-notes"></div>
      ${extraFields ? `<div class="gh-row-fields">${extraFields}</div>` : ''}
    </div>`;
}

/* Enum options as chips ("press Enter or comma to add"); array item type.
   The hidden .hdr-enum-vals keeps the comma-separated value for reading. */
function _buildExtraFields(h) {
  if (h.type === 'enum') {
    const vals = h.enumValues || [];
    return `<div class="gh-field gh-enum-group">
      <label class="gh-field-lbl">Options <span class="gh-field-hint">press Enter or comma to add</span></label>
      <div class="gh-chips">
        ${vals.map(v => `<span class="gh-chip" data-val="${escapeHtml(v)}">${escapeHtml(v)}<button type="button" class="gh-chip-x" aria-label="Remove ${escapeHtml(v)}">×</button></span>`).join('')}
        <input type="text" class="gh-chipin" placeholder="Add option" autocomplete="off" spellcheck="false" aria-label="Add option">
      </div>
      <input type="hidden" class="hdr-enum-vals" value="${escapeHtml(vals.join(', '))}">
    </div>`;
  }
  if (h.type === 'array') {
    return `<div class="gh-field gh-arr-group">
      <label class="gh-field-lbl">Item type</label>
      <select class="tc-input hdr-arr-item-type" style="max-width:200px;">
        ${['string','integer','number','boolean'].map(t =>
          `<option value="${t}"${(h.arrayItemType || 'string') === t ? ' selected' : ''}>${t}</option>`
        ).join('')}
      </select>
    </div>`;
  }
  return '';
}

/* Chips — delegated, so they work in the modal and in the inline editor */
function _ghChipsSync(chips) {
  const vals = [...chips.querySelectorAll('.gh-chip')].map(c => c.dataset.val);
  const group = chips.closest('.gh-enum-group');
  const hidden = group?.querySelector('.hdr-enum-vals');
  if (hidden) hidden.value = vals.join(', ');
  const row = chips.closest('.gh-arow');
  if (row) {                         // modal row: rebuild the default select
    const slot = row.querySelector('.gh-def-slot');
    const cur  = slot.querySelector('.hdr-default')?.value || '';
    slot.innerHTML = _hdrDefaultControl({ type: 'enum', enumValues: vals, default: vals.includes(cur) ? cur : '' });
    initTcControls(slot);
    _ghValidate();
  }
}
function _ghChipAdd(input) {
  const chips = input.closest('.gh-chips');
  const parts = input.value.split(',').map(v => v.trim()).filter(Boolean);
  const have  = new Set([...chips.querySelectorAll('.gh-chip')].map(c => c.dataset.val));
  for (const v of parts) {
    if (have.has(v)) continue;
    have.add(v);
    const chip = document.createElement('span');
    chip.className = 'gh-chip';
    chip.dataset.val = v;
    chip.innerHTML = `${escapeHtml(v)}<button type="button" class="gh-chip-x" aria-label="Remove ${escapeHtml(v)}">×</button>`;
    input.before(chip);
  }
  input.value = '';
  _ghChipsSync(chips);
}
document.addEventListener('keydown', e => {
  const input = e.target.closest?.('.gh-chipin');
  if (!input) return;
  if (e.key === 'Enter' || e.key === ',') { e.preventDefault(); e.stopPropagation(); if (input.value.trim()) _ghChipAdd(input); }
  else if (e.key === 'Backspace' && !input.value) {
    const last = input.closest('.gh-chips').querySelector('.gh-chip:last-of-type');
    if (last) { last.remove(); _ghChipsSync(input.closest('.gh-chips')); }
  }
}, true);
document.addEventListener('focusout', e => {
  const input = e.target.closest?.('.gh-chipin');
  if (input && input.value.trim()) _ghChipAdd(input);
});
document.addEventListener('click', e => {
  const x = e.target.closest?.('.gh-chip-x');
  if (x) { const chips = x.closest('.gh-chips'); x.closest('.gh-chip').remove(); _ghChipsSync(chips); return; }
  const box = e.target.closest?.('.gh-chips');
  if (box && e.target === box) box.querySelector('.gh-chipin')?.focus();
});

function _wireEditorRow(row) {
  const typeEl = row.querySelector('.hdr-type');

  typeEl?.addEventListener('change', function () {
    const t = this.value;
    row.dataset.type = t;
    row.querySelector('.gh-row-fields')?.remove();
    const extra = _buildExtraFields({ type: t, enumValues: [], arrayItemType: 'string' });
    if (extra) {
      const fields = document.createElement('div');
      fields.className = 'gh-row-fields';
      fields.innerHTML = extra;
      row.appendChild(fields);
      initTcControls(fields);
    }
    const slot = row.querySelector('.gh-def-slot');
    slot.innerHTML = _hdrDefaultControl({ type: t, enumValues: [], default: '' });
    initTcControls(slot);
    _ghValidate();
  });

  row.addEventListener('input', () => _ghValidate());
  row.addEventListener('change', () => _ghValidate());
  row.querySelector('.hdr-name')?.addEventListener('blur', () => { row.dataset.touched = '1'; _ghValidate(); });

  row.querySelectorAll('.gh-menu-item').forEach(btn => btn.addEventListener('click', () => {
    document.activeElement?.blur();
    if (btn.dataset.act === 'duplicate') {
      const h = _readEditorRowEl(row) || { type: row.dataset.type };
      if (h.name) h.name = h.name + '-copy';
      _ghAddRow(h, row);
      return;
    }
    const name = row.querySelector('.hdr-name')?.value.trim();
    if (!name) { row.remove(); _updateGhEmpty(); _ghValidate(); return; }
    const confirm = document.createElement('div');
    confirm.className = 'f-confirm-row';
    confirm.innerHTML = `
      <div class="f-confirm-row__text">
        <div class="f-confirm-row__title">Delete “${escapeHtml(name)}”?</div>
        <div class="f-confirm-row__sub">It is removed when you press Save.</div>
      </div>
      <button type="button" class="f-btn f-btn--ghost f-btn--sm" data-act="keep">Keep</button>
      <button type="button" class="f-btn f-btn--danger f-btn--sm" data-act="delete">Delete</button>`;
    confirm.style.marginBottom = '8px';
    row.style.display = 'none';
    row.after(confirm);
    confirm.querySelector('[data-act="keep"]').onclick = () => { confirm.remove(); row.style.display = ''; };
    confirm.querySelector('[data-act="delete"]').onclick = () => { confirm.remove(); row.remove(); _updateGhEmpty(); _ghValidate(); };
    confirm.querySelector('[data-act="keep"]').focus();
  }));
}

function _ghAddRow(h, after) {
  const list = document.getElementById('ghRowsList');
  if (!list) return;
  const div = document.createElement('div');
  div.innerHTML = _hdrEditorRow(h);
  const row = div.firstElementChild;
  if (after) after.after(row); else list.appendChild(row);
  _wireEditorRow(row);
  initTcControls(row);
  _updateGhEmpty();
  _ghValidate();
  row.querySelector('.hdr-name')?.focus();
}

/* Validation: name required, no duplicates (case-insensitive), numeric
   defaults for integer/number; endpoint rows that shadow a global header
   get an info note. Disables Save while there are errors. */
function _ghValidate() {
  const list = document.getElementById('ghRowsList');
  const save = document.getElementById('ghSaveBtn');
  const hint = document.getElementById('ghModalHint');
  if (!list) { if (save) save.disabled = false; return; }
  const rows = [...list.querySelectorAll('.gh-arow')].filter(r => r.style.display !== 'none');
  const names = rows.map(r => r.querySelector('.hdr-name').value.trim().toLowerCase());
  const globalNames = _ghActiveTab === 'endpoint'
    ? (_ghDraft.global || getGlobalHeadersConfig()).map(h => h.name.trim().toLowerCase()) : [];
  let errors = 0;
  rows.forEach((r, i) => {
    const nameEl = r.querySelector('.hdr-name');
    const defEl  = r.querySelector('.hdr-default');
    const name = names[i];
    const def  = defEl?.value?.trim() || '';
    const notes = [];
    let nameBad = false, defBad = false;
    if (!name) {
      if (r.dataset.touched || def) { nameBad = true; notes.push(['err', 'Name is required.']); }
    } else if (names.filter(n => n === name).length > 1) {
      nameBad = true; notes.push(['err', 'This name is already used in this list.']);
    } else if (!/^[!#$%&'*+.^_`|~0-9A-Za-z-]+$/.test(nameEl.value.trim())) {
      nameBad = true; notes.push(['err', 'Use letters, digits and - only.']);
    } else if (globalNames.includes(name)) {
      notes.push(['info', `Overrides the global header “${nameEl.value.trim()}” for this endpoint.`]);
    }
    const t = r.dataset.type;
    if (def && (t === 'integer' || t === 'number') && isNaN(Number(def))) { defBad = true; notes.push(['err', 'Default must be a number.']); }
    if (def && t === 'integer' && !isNaN(Number(def)) && !Number.isInteger(Number(def))) { defBad = true; notes.push(['err', 'Default must be a whole number.']); }
    nameEl.classList.toggle('is-invalid', nameBad);
    if (defEl?.classList.contains('f-inp')) defEl.classList.toggle('is-invalid', defBad);
    if (nameBad || defBad) errors++;
    r.querySelector('.gh-notes').innerHTML = notes.map(([c, t]) =>
      `<div class="gh-note gh-note--${c}">${c === 'err' ? '!' : 'i'}<span>${escapeHtml(t)}</span></div>`).join('');
  });
  if (save) save.disabled = errors > 0;
  if (hint) {
    hint.classList.toggle('is-err', errors > 0);
    if (errors) hint.innerHTML = `${ICON_INFO}Fix ${errors} ${errors === 1 ? 'issue' : 'issues'} to save`;
    else hint.innerHTML = `${ICON_INFO}${_GH_HINT[_ghActiveTab] || ''}`;
  }
}

function _updateGhEmpty() {
  const list  = document.getElementById('ghRowsList');
  const empty = document.getElementById('ghEmptyState');
  const cols  = document.getElementById('ghCols');
  if (!list || !empty) return;
  const n = [...list.children].filter(r => r.style.display !== 'none').length;
  empty.style.display = n === 0 ? '' : 'none';
  if (cols) cols.style.display = n === 0 ? 'none' : '';
  const top = document.querySelector('#ghModalBody .gh-body-top');
  if (top) top.style.display = n === 0 ? 'none' : '';
}

function _readEditorRows(list) {
  return [...list.querySelectorAll('.gh-row-card')].map(row => _readEditorRowEl(row)).filter(Boolean);
}

/* Reads name/type/default (+extra fields) from a single .gh-row-card row
   (used by both the modal and the inline editor in the panel) */
function _readEditorRowEl(row) {
  const name = row.querySelector('.hdr-name')?.value.trim();
  if (!name) return null;
  const type = row.querySelector('.hdr-type')?.value || 'string';
  const def  = row.querySelector('.hdr-default')?.value || '';
  const h    = { name, type, default: def, enumValues: [], arrayItemType: null };
  if (type === 'enum') {
    h.enumValues = (row.querySelector('.hdr-enum-vals')?.value || '')
      .split(',').map(s => s.trim()).filter(Boolean);
  }
  if (type === 'array') {
    h.arrayItemType = row.querySelector('.hdr-arr-item-type')?.value || 'string';
  }
  return h;
}

/* ════════════════════════════════════════
   INLINE EDITOR FOR A SINGLE HEADER (endpoint panel)
   Compact version of .gh-row-card with ✓/✕ instead of a delete-✕ — adds
   and edits a single header right in place, without the modal.
   ════════════════════════════════════════ */

function _hdrInlineEditorRow(h = {}) {
  const type  = h.type || 'string';
  const extraFields = _buildExtraFields(h);

  return `
    <div class="gh-row-card hdr-inline-editor-card">
      <div class="gh-row-top">
        <span class="hdr-inline-dot" aria-hidden="true"></span>
        <input type="text" class="tc-input gh-name hdr-name" placeholder="X-Header-Name" value="${escapeHtml(h.name || '')}"
               autocomplete="off" spellcheck="false" aria-label="Header name">
        <select class="tc-input gh-type hdr-type" aria-label="Header type">
          ${['string','integer','number','boolean','enum','array'].map(t =>
            `<option value="${t}"${type === t ? ' selected' : ''}>${t}</option>`
          ).join('')}
        </select>
        <input type="text" class="tc-input gh-default hdr-default" placeholder="Default value" value="${escapeHtml(h.default || '')}"
               autocomplete="off" spellcheck="false" aria-label="Default value">
        <button type="button" class="f-ico hdr-inline-confirm-btn" data-tooltip="Save" aria-label="Save">
          <svg width="14" height="14" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2.5" d="M20 6L9 17l-5-5"/></svg>
        </button>
        <button type="button" class="f-ico hdr-inline-cancel-btn" data-tooltip="Cancel" aria-label="Cancel">
          <svg width="14" height="14" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2.5" d="M18 6L6 18M6 6l12 12"/></svg>
        </button>
      </div>
      ${extraFields ? `<div class="gh-row-fields">${extraFields}</div>` : ''}
    </div>`;
}

/* Shared handler for type changes (recolors the dot, rebuilds the
   enum/array extra field) + wires up confirm/cancel */
function _wireInlineEditorRow(row, { onConfirm, onCancel }) {
  const typeEl = row.querySelector('.hdr-type');
  typeEl?.addEventListener('change', function () {
    row.querySelector('.gh-row-fields')?.remove();
    const fakeH = { type: this.value, enumValues: [], arrayItemType: 'string' };
    const extra = _buildExtraFields(fakeH);
    if (extra) {
      const fields = document.createElement('div');
      fields.className = 'gh-row-fields';
      fields.innerHTML = extra;
      row.appendChild(fields);
      initTcControls(fields);
    }
  });
  row.querySelector('.hdr-inline-confirm-btn').addEventListener('click', onConfirm);
  row.querySelector('.hdr-inline-cancel-btn').addEventListener('click', onCancel);
  /* Enter in the name/default field acts as confirm, Esc as cancel */
  row.addEventListener('keydown', e => {
    if (e.key === 'Enter' && (e.target.classList.contains('hdr-name') || e.target.classList.contains('hdr-default'))) {
      e.preventDefault(); onConfirm();
    }
    if (e.key === 'Escape') { e.preventDefault(); onCancel(); }
  });
}

/* ── Open the inline add form (bottom of the section, dashed border).
   groupKey: 'global' | 'endpoint' — picked in the "+ Add header" menu. ── */
function hdrToggleInlineAdd(groupKey) {
  const container = document.getElementById('hdrInlineAdd');
  if (!container) return;
  if (container.children.length && container.dataset.group === groupKey) {
    container.innerHTML = '';
    container.style.display = 'none';
    return;
  }
  container.dataset.group = groupKey;
  container.innerHTML = `<div class="hdr-inline-for">${groupKey === 'global' ? 'New global header' : 'New endpoint header'}</div>` + _hdrInlineEditorRow({});
  container.style.display = '';
  const row = container.querySelector('.hdr-inline-editor-card');
  _wireInlineEditorRow(row, {
    onConfirm: () => _hdrInlineAddConfirm(groupKey, row),
    onCancel:  () => { container.innerHTML = ''; container.style.display = 'none'; },
  });
  initTcControls(row);
  row.querySelector('.hdr-name')?.focus();
}

function _hdrInlineAddConfirm(groupKey, row) {
  const h = _readEditorRowEl(row);
  if (!h) { showToast('Enter a header name', 'error'); return; }
  const isGlobal = groupKey === 'global';
  const cfg = isGlobal ? getGlobalHeadersConfig() : getEndpointHeadersConfig(currentEndpointKey);
  if (cfg.some(x => x.name === h.name)) { showToast('A header with this name already exists', 'error'); return; }
  cfg.push(h);
  if (isGlobal) _saveGlobalHeadersConfig(cfg); else _saveEndpointHeadersConfig(currentEndpointKey, cfg);
  rerenderEndpointHeadersSection();
  showToast('Header added', 'success');
}

/* ── Edit an existing header directly in the row ── */
function hdrEditField(btn) {
  const groupKey = btn.dataset.group;
  const name     = btn.dataset.name;
  const row      = btn.closest('.hdr-ep-row');
  if (!row) return;
  const isGlobal = groupKey === 'global';
  const cfg = isGlobal ? getGlobalHeadersConfig() : getEndpointHeadersConfig(currentEndpointKey);
  const h = cfg.find(x => x.name === name);
  if (!h) return;

  const wrap = document.createElement('div');
  wrap.innerHTML = _hdrInlineEditorRow(h);
  const editorRow = wrap.firstElementChild;
  row.replaceWith(editorRow);
  _wireInlineEditorRow(editorRow, {
    onConfirm: () => _hdrInlineEditConfirm(groupKey, name, editorRow),
    onCancel:  () => rerenderEndpointHeadersSection(),
  });
  initTcControls(editorRow);
  editorRow.querySelector('.hdr-name')?.focus();
}

function _hdrInlineEditConfirm(groupKey, oldName, row) {
  const h = _readEditorRowEl(row);
  if (!h) { showToast('Enter a header name', 'error'); return; }
  const isGlobal = groupKey === 'global';
  const cfg = isGlobal ? getGlobalHeadersConfig() : getEndpointHeadersConfig(currentEndpointKey);
  const idx = cfg.findIndex(x => x.name === oldName);
  if (idx === -1) return;
  if (h.name !== oldName && cfg.some(x => x.name === h.name)) {
    showToast('A header with this name already exists', 'error');
    return;
  }
  cfg[idx] = h;
  if (isGlobal) _saveGlobalHeadersConfig(cfg); else _saveEndpointHeadersConfig(currentEndpointKey, cfg);
  rerenderEndpointHeadersSection();
  showToast('Header updated', 'success');
}

/* ── Delete a header — confirmation happens inside the row (variant D) ── */
function hdrDeleteField(btn) {
  const groupKey = btn.dataset.group;
  const name     = btn.dataset.name;
  const row      = btn.closest('.hdr-ep-row');
  const doDelete = () => {
    const isGlobal = groupKey === 'global';
    const cfg = (isGlobal ? getGlobalHeadersConfig() : getEndpointHeadersConfig(currentEndpointKey))
      .filter(x => x.name !== name);
    if (isGlobal) _saveGlobalHeadersConfig(cfg); else _saveEndpointHeadersConfig(currentEndpointKey, cfg);
    rerenderEndpointHeadersSection();
    showToast('Header deleted', 'info');
  };
  if (!row) return doDelete();
  const confirm = document.createElement('div');
  confirm.className = 'f-confirm-row hdr-confirm-row';
  confirm.setAttribute('role', 'alertdialog');
  confirm.innerHTML = `
    <div class="f-confirm-row__text">
      <div class="f-confirm-row__title">Delete “${escapeHtml(name)}”?</div>
      <div class="f-confirm-row__sub">This cannot be undone.</div>
    </div>
    <button type="button" class="f-btn f-btn--ghost f-btn--sm" data-act="keep">Keep</button>
    <button type="button" class="f-btn f-btn--danger f-btn--sm" data-act="delete">Delete</button>`;
  row.replaceWith(confirm);
  confirm.querySelector('[data-act="keep"]').addEventListener('click', () => confirm.replaceWith(row));
  confirm.querySelector('[data-act="delete"]').addEventListener('click', doDelete);
  confirm.addEventListener('keydown', e => { if (e.key === 'Escape') confirm.replaceWith(row); });
  confirm.querySelector('[data-act="keep"]').focus();
}

/* ════════════════════════════════════════
   RENDERING IN THE ENDPOINT PANEL
   ════════════════════════════════════════ */

/* Array item row */
function _hdrArrItemRow(itemType, value = '') {
  const isNum = itemType === 'integer' || itemType === 'number';
  return `<div class="hdr-arr-item-row">
    <input type="${isNum ? 'number' : 'text'}" class="tc-input hdr-arr-item-inp" value="${escapeHtml(value)}" placeholder="${escapeHtml(itemType)}" style="flex:1;min-width:0;">
    <button type="button" class="hdr-arr-item-del" data-click="hdrArrItemRemove">×</button>
  </div>`;
}

function hdrArrItemRemove(btn) {
  const row  = btn.closest('.hdr-arr-item-row');
  const wrap = row?.closest('.hdr-arr-wrap');
  row?.remove();
  if (wrap) _syncHdrArr(wrap);
}

function hdrArrAdd(btn) {
  const wrap     = btn.closest('.hdr-arr-wrap');
  const itemType = wrap?.dataset.itemType || 'string';
  const items    = wrap?.querySelector('.hdr-arr-items');
  if (!items) return;
  const div = document.createElement('div');
  div.innerHTML = _hdrArrItemRow(itemType, '');
  items.appendChild(div.firstElementChild);
  _syncHdrArr(wrap);
}

function _syncHdrArr(wrap) {
  const vals   = [...wrap.querySelectorAll('.hdr-arr-item-inp')].map(el => el.value).filter(v => v !== '');
  const hidden = document.getElementById(wrap.dataset.inputId);
  if (hidden) hidden.value = JSON.stringify(vals);
  if (typeof saveEndpointState === 'function') saveEndpointState();
}

/* Input control for a single header (in the endpoint panel) */
function _renderHdrInput(h, inputId) {
  const val = h.default || '';
  if (h.type === 'boolean') {
    return `<select id="${inputId}" class="tc-input">
      <option value="true"  ${val === 'true'  ? 'selected' : ''}>true</option>
      <option value="false" ${val !== 'true'  ? 'selected' : ''}>false</option>
    </select>`;
  }
  if (h.type === 'enum') {
    return `<select id="${inputId}" class="tc-input">${
      (h.enumValues || []).map(o => `<option value="${escapeHtml(o)}"${o === val ? ' selected' : ''}>${escapeHtml(o)}</option>`).join('')
    }</select>`;
  }
  if (h.type === 'integer' || h.type === 'number') {
    return `<input type="number" id="${inputId}" class="tc-input" value="${escapeHtml(val)}" placeholder="${escapeHtml(h.type)}">`;
  }
  if (h.type === 'array') {
    const itemType = h.arrayItemType || 'string';
    const arrVals  = (() => {
      try { const p = JSON.parse(val); return Array.isArray(p) && p.length ? p : ['']; } catch { return ['']; }
    })();
    return `<div class="hdr-arr-wrap" data-item-type="${escapeHtml(itemType)}" data-input-id="${inputId}">
      <div class="hdr-arr-items">${arrVals.map(v => _hdrArrItemRow(itemType, v)).join('')}</div>
      <button type="button" class="tc-arr-add" data-click="hdrArrAdd" style="margin-top:4px;width:100%;">+ Add</button>
      <input type="hidden" id="${inputId}" value="${escapeHtml(val)}">
    </div>`;
  }
  return `<input type="text" id="${inputId}" class="tc-input" value="${escapeHtml(val)}" placeholder="string">`;
}

const ICON_HDR_RESET = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="1 4 1 10 7 10"/><path d="M3.51 15a9 9 0 1 0 2.13-9.36L1 10"/></svg>`;
const ICON_HDR_MORE  = `<svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="12" cy="5" r="1.7"/><circle cx="12" cy="12" r="1.7"/><circle cx="12" cy="19" r="1.7"/></svg>`;
const ICON_HDR_EDIT  = `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.12 2.12 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>`;
const ICON_HDR_TRASH = `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6"/></svg>`;

/* Reset icon — visible only while the value differs from the default
   (the slot stays reserved so the row doesn't jump). */
function _hdrResetBtnHtml(inputId, apiDefault) {
  return `<button type="button" class="f-ico hdr-reset" data-input-id="${escapeHtml(inputId)}"${apiDefault !== undefined ? ` data-api-default="${escapeHtml(apiDefault)}"` : ''} data-click="hdrResetField" data-tooltip="Reset to default" aria-label="Reset to default">${ICON_HDR_RESET}</button>`;
}

/* Row for a custom header (global/endpoint): input, Reset, and a "⋯" icon
   with an icons-only mini menu (Edit definition / Delete). */
function renderCustomHeaderRow(h, inputId, groupKey) {
  const n = escapeHtml(h.name);
  return `
    <div class="tc-prop-row hdr-ep-row" data-hdr-group="${groupKey}" data-hdr-name="${n}">
      <div class="tc-prop-meta">
        <div class="tc-prop-name" data-tooltip="${n}">${n}</div>
        <div class="tc-prop-info"><span class="tc-prop-type">${escapeHtml(h.type)}</span></div>
      </div>
      <div class="tc-prop-input hdr-ep-input-wrap">
        ${_renderHdrInput(h, inputId)}
        ${_hdrResetBtnHtml(inputId)}
        <span class="hdr-more">
          <button type="button" class="f-ico hdr-more-btn" aria-label="More actions for ${n}" aria-haspopup="true">${ICON_HDR_MORE}</button>
          <span class="hdr-more-menu" role="menu">
            <button type="button" class="hdr-more-item" role="menuitem" data-group="${groupKey}" data-name="${n}" data-click="hdrEditField" data-tooltip="Edit definition" aria-label="Edit definition">${ICON_HDR_EDIT}</button>
            <button type="button" class="hdr-more-item is-danger" role="menuitem" data-group="${groupKey}" data-name="${n}" data-click="hdrDeleteField" data-tooltip="Delete" aria-label="Delete">${ICON_HDR_TRASH}</button>
          </span>
        </span>
      </div>
    </div>`;
}

/* Row for an OpenAPI header param — defined by the spec, so its definition
   can't be edited/deleted, only its value (Reset only, no "⋯"). */
function renderApiHeaderRow(param) {
  const id   = paramId(param.name, 'header');
  const sch  = resolveSchema(param.schema || {}, apiSpec?.components);
  const type = sch.type || 'string';
  const def  = String(sch.default ?? '');
  // Optional enum/boolean headers start empty — an empty header is not sent
  const empty = param.required ? '' : `<option value=""${def === '' ? ' selected' : ''}>—</option>`;

  let ctrl = '';
  if (sch.enum) {
    ctrl = `<select id="${escapeHtml(id)}" class="tc-input">${empty}${
      sch.enum.map(o => `<option value="${escapeHtml(o)}"${String(o) === def ? ' selected' : ''}>${escapeHtml(o)}</option>`).join('')
    }</select>`;
  } else if (type === 'boolean') {
    ctrl = `<select id="${escapeHtml(id)}" class="tc-input">${empty}
      <option value="true"  ${def === 'true'  ? 'selected' : ''}>true</option>
      <option value="false" ${def === 'false' || (param.required && def !== 'true') ? 'selected' : ''}>false</option>
    </select>`;
  } else {
    ctrl = `<input type="text" id="${escapeHtml(id)}" class="tc-input" value="${escapeHtml(def)}" placeholder="${escapeHtml(type)}">`;
  }

  return `
    <div class="tc-prop-row hdr-ep-row hdr-ep-row--api">
      <div class="tc-prop-meta">
        <div class="tc-prop-name" data-tooltip="${escapeHtml(param.name)}">${escapeHtml(param.name)}${param.required ? '<span class="tc-prop-req" data-tooltip="Required">*</span>' : ''}</div>
        <div class="tc-prop-info">
          <span class="tc-prop-type">${escapeHtml(type)}${sch.format ? ' (' + escapeHtml(sch.format) + ')' : ''}</span>
        </div>
      </div>
      <div class="tc-prop-input hdr-ep-input-wrap">
        ${ctrl}
        ${_hdrResetBtnHtml(id, def)}
      </div>
      ${param.description ? `<p class="tc-prop-desc hdr-desc">${escapeHtml(param.description)}</p>` : ''}
    </div>`;
}

/* Default value of a header input (by id) — used for the Reset visibility */
function _hdrDefaultFor(inputId, btn) {
  if (inputId.startsWith('gh-')) {
    const safe = inputId.slice(3);
    return getGlobalHeadersConfig().find(h => _hdrSafe(h.name) === safe)?.default || '';
  }
  if (inputId.startsWith('eh-')) {
    const safe = inputId.slice(3);
    return getEndpointHeadersConfig(currentEndpointKey).find(h => _hdrSafe(h.name) === safe)?.default || '';
  }
  return btn?.dataset.apiDefault || '';
}

function _hdrUpdateResetVisibility() {
  document.querySelectorAll('#epHeadersSection .hdr-reset').forEach(btn => {
    const el = document.getElementById(btn.dataset.inputId);
    if (!el) return;
    const def = _hdrDefaultFor(btn.dataset.inputId, btn);
    let cur = el.value;
    if (el.type === 'hidden') { try { const a = JSON.parse(cur || '[]'); const d = JSON.parse(def || '[]'); cur = JSON.stringify(a); btn.classList.toggle('is-changed', cur !== JSON.stringify(d)); return; } catch {} }
    btn.classList.toggle('is-changed', cur !== def);
  });
}

/* ── Reset a field to its default ── */
function hdrResetField(btn) {
  const inputId = btn.dataset.inputId;
  const el      = document.getElementById(inputId);
  if (!el) return;

  const def = _hdrDefaultFor(inputId, btn);

  if (el.type === 'hidden') {
    const wrap = el.closest('.hdr-arr-wrap');
    if (wrap) {
      const itemType = wrap.dataset.itemType || 'string';
      const arrVals  = (() => {
        try { const p = JSON.parse(def); return Array.isArray(p) && p.length ? p : ['']; } catch { return ['']; }
      })();
      wrap.querySelector('.hdr-arr-items').innerHTML = arrVals.map(v => _hdrArrItemRow(itemType, v)).join('');
      el.value = def;
    }
  } else {
    el.value = def;
  }
  _hdrUpdateResetVisibility();
  if (typeof saveEndpointState === 'function') saveEndpointState();
  if (typeof _updateCodegenPreview === 'function') _updateCodegenPreview();
}

/* ════════════════════════════════════════
   "HEADERS" SECTION IN THE ENDPOINT PANEL
   ════════════════════════════════════════ */

/* Group colours: Global green, Endpoint headers purple, From API spec blue */
const HDR_GROUP_COLORS = { global: '#10d9a0', endpoint: '#b57fff', api: '#4da8ff' };

function _hdrGroupPill(groupKey, title) {
  return `<div class="f-group"><span class="f-group__pill" style="--c:${HDR_GROUP_COLORS[groupKey]}">${title}</span></div>`;
}

/* "Global"/"Endpoint headers" group — values edited in place. An empty
   group isn't shown; headers are added via "+ Add header ▾". */
function _hdrGroupHtml(groupKey, title, configs) {
  if (!configs.length) return '';
  const prefix = groupKey === 'global' ? 'gh-' : 'eh-';
  const rows = configs.map(h => renderCustomHeaderRow(h, prefix + _hdrSafe(h.name), groupKey)).join('');
  return `
    <div class="hdr-group" data-hdr-group="${groupKey}">
      ${_hdrGroupPill(groupKey, title)}
      <div class="hdr-group-rows">${rows}</div>
    </div>`;
}

/* "From API spec" group — definition is read-only, value can be changed/reset */
function _hdrApiGroupHtml(apiParams) {
  if (!apiParams.length) return '';
  return `
    <div class="hdr-group" data-hdr-group="api">
      ${_hdrGroupPill('api', 'From API spec')}
      <div class="hdr-group-rows">${apiParams.map(renderApiHeaderRow).join('')}</div>
    </div>`;
}

/* "+ Add header ▾" — one primary pill with a menu (Global / Endpoint) */
function _hdrAddMenuHtml() {
  const [m, p] = (currentEndpointKey || '').split(' ');
  return `
    <span class="hdr-addm">
      <button type="button" class="f-pill-primary hdr-addb" aria-haspopup="menu" aria-expanded="false">
        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>
        Add header
        <svg class="hdr-addchev" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>
      </button>
      <span class="hdr-addmenu" role="menu">
        <button type="button" class="hdr-addi" role="menuitem" data-click="hdrAddGlobal"><b>Global header</b><span>Sent with every request</span></button>
        <button type="button" class="hdr-addi" role="menuitem" data-click="hdrAddEndpoint"><b>Endpoint header</b><span>Only for ${escapeHtml(m || '')} ${escapeHtml(p || '')}</span></button>
      </span>
    </span>`;
}

function buildEndpointHeadersHtml(ep) {
  const globalCfg = getGlobalHeadersConfig();
  const epCfg     = currentEndpointKey ? getEndpointHeadersConfig(currentEndpointKey) : [];
  const apiParams = (ep.parameters || []).filter(p => p.in === 'header');
  const total     = globalCfg.length + epCfg.length + apiParams.length;
  const canAdd    = SPECTRA_CONFIG.showGlobalHeaders !== false;

  if (!total && !canAdd) return '';
  const anyDesc = apiParams.some(p => p.description);

  return `
    <section id="epHeadersSection" class="ep-section">
      <div class="ep-section-hd">
        <span class="ep-section-title">Headers</span>
        <span class="ep-section-spacer"></span>
        ${anyDesc && typeof descToggleHtml === 'function' ? descToggleHtml() : ''}
        ${canAdd ? _hdrAddMenuHtml() : ''}
      </div>
      <div id="epHeadersContent">
        ${_hdrGroupHtml('global', 'Global', globalCfg)}${_hdrGroupHtml('endpoint', 'Endpoint headers', epCfg)}${_hdrApiGroupHtml(apiParams)}
        ${!total ? '<p class="hdr-empty">No headers yet — add one with “Add header”.</p>' : ''}
      </div>
      <div class="hdr-inline-add" id="hdrInlineAdd" style="display:none;"></div>
    </section>`;
}

/* Rebuild the section after the config changes — handles all three
   transitions: had headers → still has headers (swap in place), had
   headers → now empty (remove), had none → now has some (insert
   fresh, anchored right before the always-present Response section). */
function rerenderEndpointHeadersSection() {
  if (!currentEndpointData) return;

  const old  = document.getElementById('epHeadersSection');
  const html = buildEndpointHeadersHtml(currentEndpointData);

  if (!html) {
    old?.remove();
    return;
  }

  const div   = document.createElement('div');
  div.innerHTML = html;
  const fresh = div.firstElementChild;

  if (old) {
    old.replaceWith(fresh);
  } else {
    // Headers sit right after Parameters (or first, when there are none)
    const params = document.getElementById('paramsSection');
    if (params) params.after(fresh);
    else document.getElementById('tryApiForm')?.prepend(fresh);
  }

  restoreEndpointState();
  initTcControls(document.getElementById('epHeadersSection'));
  _wireHdrSectionInputs();
}

/* Subscribe input/change events to saveEndpointState for custom headers */
function _wireHdrSectionInputs() {
  const section = document.getElementById('epHeadersSection');
  if (!section) return;
  const onChange = () => {
    saveEndpointState();
    _hdrUpdateResetVisibility();
    if (typeof _updateCodegenPreview === 'function') _updateCodegenPreview();
  };
  section.querySelectorAll('[id^="gh-"], [id^="eh-"], [id^="param-"]').forEach(el => {
    el.addEventListener('input',  onChange);
    el.addEventListener('change', onChange);
  });
  _hdrUpdateResetVisibility();
  section.querySelectorAll('.hdr-arr-item-inp').forEach(inp => {
    inp.addEventListener('input', () => {
      const wrap = inp.closest('.hdr-arr-wrap');
      if (wrap) _syncHdrArr(wrap);
    });
  });
}

/* ════════════════════════════════════════
   MODAL WINDOW — opened only via the button on the panel.
   Tabs by source: Global (always) / Endpoint headers +
   From spec (only if an endpoint is currently open).
   ════════════════════════════════════════ */

let _ghEpKey      = null;   // snapshot of currentEndpointKey at open time
let _ghActiveTab  = 'global'; // 'global' | 'endpoint' | 'api'
let _ghDraft      = {};       // unsaved rows per tab: { global: [...], endpoint: [...] }

const ICON_INFO = `<svg width="14" height="14" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true" style="flex-shrink:0;"><circle cx="12" cy="12" r="10" stroke-width="2"/><path stroke-linecap="round" stroke-width="2" d="M12 16v-4M12 8h.01"/></svg>`;
const _GH_HINT = {
  global:   'Changes apply to new requests',
  endpoint: 'Overrides global headers with the same name',
  api:      'Values are set in the endpoint panel',
};

function openHeadersModal() {
  _ghEpKey     = currentEndpointKey || null;
  _ghActiveTab = 'global';
  _ghDraft     = {};
  _renderHdrModalTabs();
  _renderHdrModalActiveTab();
  document.getElementById('globalHeadersModal').classList.add('active');
}

/* Keep what was typed on the current tab before switching */
function _ghStashActiveTab() {
  const list = document.getElementById('ghRowsList');
  if (list && _ghActiveTab !== 'api') _ghDraft[_ghActiveTab] = _readEditorRows(list);
}

function _ghSwitchTab(tab) {
  _ghStashActiveTab();
  _ghActiveTab = tab;
  _renderHdrModalTabs();
  _renderHdrModalActiveTab();
}

function _renderHdrModalTabs() {
  const tabsEl = document.getElementById('ghTabs');
  if (!tabsEl) return;
  if (!_ghEpKey) {
    /* Outside an endpoint there's exactly one source — tabs would just confuse */
    tabsEl.innerHTML = '';
    tabsEl.style.display = 'none';
    return;
  }
  tabsEl.style.display = '';
  tabsEl.className = 'f-tabs gh-tabs';
  tabsEl.setAttribute('role', 'tablist');
  tabsEl.innerHTML = [['global', 'Global'], ['endpoint', 'Endpoint<span class="gh-tab-long"> headers</span>'], ['api', 'From spec']].map(([k, l]) =>
    `<button type="button" class="f-tab gh-tab${k === _ghActiveTab ? ' is-on active' : ''}" role="tab" aria-selected="${k === _ghActiveTab}" data-tab="${k}">${l}</button>`).join('');
  tabsEl.querySelectorAll('.gh-tab').forEach(btn => btn.addEventListener('click', () => _ghSwitchTab(btn.dataset.tab)));
}

function _ghAddMenuHtml() {
  return `
    <span class="hdr-addm gh-addm">
      <button type="button" class="f-pill-add" aria-haspopup="menu">
        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>
        Add header
        <svg class="hdr-addchev" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>
      </button>
      <span class="hdr-addmenu gh-type-menu" role="menu">
        ${HDR_TYPES.map(t => `<button type="button" class="gh-menu-item" role="menuitem" data-add-type="${t}">${t}</button>`).join('')}
      </span>
    </span>`;
}

function _renderHdrModalActiveTab() {
  const tab     = _ghActiveTab;
  const body    = document.getElementById('ghModalBody');
  const badge   = document.getElementById('ghModalModeBadge');
  const sub     = document.getElementById('ghModalSubtitle');
  const epLabel = _ghEpKey || '';

  sub.textContent = tab === 'global' ? 'Sent with every request, for all endpoints.'
    : tab === 'endpoint' ? `Only for ${epLabel}. A header with the same name overrides the global one.`
    : `Declared in the OpenAPI spec for ${epLabel}.`;
  badge.textContent = tab === 'global' ? '' : epLabel;
  badge.style.display = tab === 'global' ? 'none' : '';
  badge.className = `gh-modal-mode-badge gh-badge--${tab}`;

  if (tab === 'api') {
    const apiParams = (currentEndpointData?.parameters || []).filter(p => p.in === 'header');
    body.innerHTML = apiParams.length
      ? `<div class="gh-api-readonly-list">${apiParams.map(_hdrApiReadonlyRow).join('')}</div>`
      : '<div class="gh-empty-state"><p class="gh-empty-sub">This endpoint doesn\'t declare any headers in the spec</p></div>';
    body.querySelectorAll('.gh-ovb:not(.done)').forEach(btn => btn.addEventListener('click', () => {
      _ghDraft.endpoint = (_ghDraft.endpoint || getEndpointHeadersConfig(_ghEpKey)).concat([{ name: btn.dataset.name, type: btn.dataset.type || 'string', default: '', enumValues: btn.dataset.enum ? btn.dataset.enum.split('\u0001') : [], arrayItemType: null }]);
      _ghActiveTab = 'endpoint';
      _renderHdrModalTabs();
      _renderHdrModalActiveTab();
    }));
    _ghValidate();
    document.getElementById('ghModalHint').innerHTML = `${ICON_INFO}${_GH_HINT.api}`;
    return;
  }

  const configs = _ghDraft[tab] || (tab === 'global' ? getGlobalHeadersConfig() : getEndpointHeadersConfig(_ghEpKey));

  body.innerHTML = `
    <div class="gh-body-top">${_ghAddMenuHtml()}</div>
    <div class="gh-cols" id="ghCols"><span>Name</span><span>Type</span><span>Default value</span><span></span></div>
    <div class="gh-empty-state" id="ghEmptyState" style="display:${configs.length ? 'none' : ''};">
      <span class="gh-empty-icon" aria-hidden="true"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M4 6h16M4 12h16M4 18h10"/></svg></span>
      <p class="gh-empty-title">No headers</p>
      <p class="gh-empty-sub">Click “Add header” to create the first one</p>
      <button type="button" class="gh-empty-add" data-add-type="string">+ Add header</button>
    </div>
    <div id="ghRowsList">${configs.map(h => _hdrEditorRow(h)).join('')}</div>`;

  document.getElementById('ghRowsList').querySelectorAll('.gh-row-card').forEach(_wireEditorRow);
  _updateGhEmpty();
  body.querySelectorAll('[data-add-type]').forEach(btn => btn.addEventListener('click', () => {
    document.activeElement?.blur();
    _ghAddRow({ type: btn.dataset.addType });
  }));
  initTcControls(body);
  _updateGhEmpty();
  _ghValidate();
}

/* From spec: read-only definition + "Override in Endpoint headers" */
function _hdrApiReadonlyRow(param) {
  const sch  = param.schema || {};
  const type = sch.enum ? 'enum' : (sch.type || 'string');
  const epNames = (_ghDraft.endpoint || getEndpointHeadersConfig(_ghEpKey)).map(h => h.name.toLowerCase());
  const done = epNames.includes(param.name.toLowerCase());
  return `
    <div class="gh-sp">
      <div style="min-width:0;">
        <div class="gh-api-row-top">
          <span class="gh-api-row-name">${escapeHtml(param.name)}${param.required ? '<span class="tc-prop-req" data-tooltip="Required">*</span>' : ''}</span>
          <span class="gh-api-row-type">${escapeHtml(sch.type || 'string')}${sch.format ? ' (' + escapeHtml(sch.format) + ')' : ''}</span>
        </div>
        ${param.description ? `<p class="gh-api-row-desc">${escapeHtml(param.description)}</p>` : ''}
      </div>
      <button type="button" class="gh-ovb${done ? ' done' : ''}" data-name="${escapeHtml(param.name)}" data-type="${escapeHtml(type)}"${sch.enum ? ` data-enum="${escapeHtml(sch.enum.join('\u0001'))}"` : ''}${done ? ' disabled' : ''}>${done ? 'Overridden in Endpoint headers ✓' : 'Override in Endpoint headers'}</button>
    </div>`;
}

function _saveHdrModal() {
  _ghValidate();
  if (document.getElementById('ghSaveBtn')?.disabled) return;
  _ghStashActiveTab();
  if (_ghDraft.global) _saveGlobalHeadersConfig(_ghDraft.global);
  if (_ghDraft.endpoint && _ghEpKey) _saveEndpointHeadersConfig(_ghEpKey, _ghDraft.endpoint);
  document.getElementById('globalHeadersModal').classList.remove('active');
  rerenderEndpointHeadersSection();
  showToast('Headers saved', 'success');
}

/* ── Init ── */
function initGlobalHeaders() {
  const modal = document.getElementById('globalHeadersModal');

  document.getElementById('globalHeadersBtn').addEventListener('click', () => {
    closeEnvPanel();
    openHeadersModal();
  });

  document.getElementById('ghSaveBtn').addEventListener('click', _saveHdrModal);
  document.getElementById('ghCancelBtn').addEventListener('click', () => modal.classList.remove('active'));
  document.getElementById('closeGhModal').addEventListener('click', () => modal.classList.remove('active'));
  modal.addEventListener('click', e => { if (e.target === modal) modal.classList.remove('active'); });
}
