/* ════════════════════════════════════════
   request.js — type-based body cards,
                request sending
   ════════════════════════════════════════ */

let _bodyViewMode      = 'json';
let _currentBodySchema = null;
let _lastRequestSnapshot = null; // { method, url, headers, json, multipart, form } for the last executed request
let _codegenLang       = 'curl'; // active tab in the code-generation block

/* Registry of code generators, keyed by tab id — each takes the same
   (method, url, headers, { json, multipart, form }) signature as
   _buildCurlCommand so they can share a single request snapshot. */
const CODEGEN_LANGS = {
  curl:       { label: 'cURL',       build: _buildCurlCommand },
  javascript: { label: 'JavaScript', build: _buildJsFetch },
  python:     { label: 'Python',     build: _buildPythonRequests },
  csharp:     { label: 'C#',         build: _buildCSharpHttpClient },
  go:         { label: 'Go',         build: _buildGoNetHttp },
  powershell: { label: 'PowerShell', build: _buildPowerShell },
};

const BODY_INPUT_CLS = 'tc-input';

/* Remove the "required field not filled" highlight as soon as
   the user starts editing it */
['input', 'change'].forEach(t => document.addEventListener(t, e => {
  const t0 = e.target;
  if (!t0?.classList?.contains('tc-input-invalid') && !t0?.closest?.('.tc-input-invalid')) return;
  const box = t0.closest('.tc-prop-input, .fz, .tc-select-wrap, .tc-number-wrap') || t0.parentElement;
  const scope = box?.closest('.tc-prop-input') || box;
  t0.classList.remove('tc-input-invalid');
  if (scope) _clearInvalid(scope);
}));

function _isBinary(schema)     { return schema?.format === 'binary'; }
function _isPrimArray(itemSch) {
  return itemSch && ['string','number','integer','boolean'].includes(itemSch.type) && !itemSch.properties;
}

/* ── Human-readable type ── */
function _tcType(schema) {
  const t = schema.type || (schema.properties ? 'object' : schema.items ? 'array' : '');
  if (_isBinary(schema))         return 'file';
  if (t === 'array') {
    if (_isBinary(schema.items)) return 'file[]';
    if (schema.items?.type && !schema.items.properties) return `${schema.items.type}[]`;
    if (schema.items?.properties) return 'object[]';
    return 'array';
  }
  return t || 'any';
}

/* ── Primitive array row ── */
function _tcPrimRow(isch, value) {
  const type = isch?.type || 'string';
  let ctrl = '';
  if (isch?.enum) {
    ctrl = `<select class="${BODY_INPUT_CLS}">${isch.enum.map(o => `<option value="${escapeHtml(o)}" ${String(o)===String(value??isch.enum[0])?'selected':''}>${escapeHtml(o)}</option>`).join('')}</select>`;
  } else if (type === 'boolean') {
    ctrl = `<select class="${BODY_INPUT_CLS}">
      <option value="true"  ${value===true||value==='true' ?'selected':''}>true</option>
      <option value="false" ${value===false||value==='false'?'selected':''}>false</option>
    </select>`;
  } else if (type === 'integer' || type === 'number') {
    ctrl = `<input type="number" value="${escapeHtml(value??'')}" class="${BODY_INPUT_CLS}">`;
  } else {
    ctrl = `<input type="text" value="${escapeHtml(value??'')}" placeholder="${escapeHtml(type)}" class="${BODY_INPUT_CLS}">`;
  }
  return `<div class="tc-prim-item">${ctrl}<button type="button" class="tc-prim-remove" data-click="tcPrimArrRemove">×</button></div>`;
}

/* ── Object array item (inline cards) ── */
function _tcObjItem(itemSchema, initValues, idx, depth = 0) {
  const childReq = itemSchema.required || [];
  const initObj  = (typeof initValues === 'object' && initValues !== null) ? initValues : {};
  const childCards = Object.entries(itemSchema.properties || {})
    .map(([n, p]) => renderTypeCard(n, p, childReq.includes(n), initObj[n], depth))
    .join('');
  return `
    <div class="tc-arr-item tc-collapsed">
      <div class="tc-arr-item-hd" data-click="tcToggleArrItem">
        <svg class="tc-chevron" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path stroke-linecap="round" stroke-linejoin="round" d="M9 18l6-6-6-6"/></svg>
        <span class="tc-arr-item-label">Item ${idx}</span>
        <span class="tc-obj-counter" style="margin-left:auto;margin-right:4px;"></span>
        <button type="button" class="tc-arr-item-remove" data-click="tcArrRemove">×</button>
      </div>
      <div class="tc-arr-item-body">${childCards}</div>
    </div>`;
}

/* ══════════════════════════════════════════
   Main function — renders a card by type
   ══════════════════════════════════════════ */
function renderTypeCard(name, schema, isRequired, initValue, depth = 0) {
  const type      = schema.type || (schema.properties ? 'object' : schema.items ? 'array' : '');
  const typeLabel = escapeHtml(_tcType(schema));
  const nameHtml  = escapeHtml(name);
  const descHtml  = schema.description ? escapeHtml(schema.description) : '';

  /* Property Row — for primitives */
  /* Whether the key was in the JSON the cards were built from, so an empty field can round-trip
     ("" stays "", null stays null, a missing key stays missing) */
  const tcInit = initValue === undefined ? 'absent' : initValue === null ? 'null' : 'present';
  const leaf = (ctrl) => `
    <div class="tc-prop-row" data-tc-name="${nameHtml}" data-tc-init="${tcInit}">
      <div class="tc-prop-meta">
        <div class="tc-prop-name" data-tooltip="${nameHtml}">${nameHtml}${isRequired ? '<span class="tc-prop-req" data-tooltip="Required field">*</span>' : ''}</div>
        <div class="tc-prop-info">
          <span class="tc-prop-type">${typeLabel}${schema.format ? ' ('+escapeHtml(schema.format)+')' : ''}${schema.nullable ? ' | null' : ''}</span>
        </div>
      </div>
      <div class="tc-prop-input">
        ${ctrl}
        ${descHtml ? `<p class="tc-prop-desc">${descHtml}</p>` : ''}
      </div>
    </div>`;

  /* ─ Enum ─ */
  if (schema.enum) {
    const allowEmpty = schema.nullable || !isRequired;
    const cur   = initValue === null && allowEmpty ? '' : (initValue ?? schema.enum[0] ?? '');
    const empty = allowEmpty ? `<option value="" ${cur === '' ? 'selected' : ''}>${schema.nullable ? 'null' : '—'}</option>` : '';
    return leaf(`<select data-tc-field="${nameHtml}" class="${BODY_INPUT_CLS}">${empty}${schema.enum.map(o => `<option value="${escapeHtml(o)}" ${String(o)===String(cur)?'selected':''}>${escapeHtml(o)}</option>`).join('')}</select>`);
  }

  /* ─ Boolean ─ */
  if (type === 'boolean') {
    const cur = String(initValue ?? 'false');
    return leaf(`<select data-tc-field="${nameHtml}" class="${BODY_INPUT_CLS}">
      <option value="true"  ${cur==='true' ?'selected':''}>true</option>
      <option value="false" ${cur==='false'?'selected':''}>false</option>
    </select>`);
  }

  /* ─ Binary file ─ */
  if (_isBinary(schema)) {
    return leaf(`<input type="file" data-tc-field="${nameHtml}" class="tc-input">`);
  }

  /* ─ Number / Integer ─ */
  if (type === 'integer' || type === 'number') {
    return leaf(`<input type="number" data-tc-field="${nameHtml}" value="${escapeHtml(initValue??schema.default??'')}" placeholder="${type}" class="${BODY_INPUT_CLS}">`);
  }

  /* ─ String (format-aware) ─ */
  if (type === 'string') {
    const cur = escapeHtml(String(initValue ?? schema.default ?? ''));
    const f   = schema.format;
    let ctrl = '';
    if      (f === 'date-time') ctrl = `<input type="datetime-local" data-tc-field="${nameHtml}" value="${cur ? cur.slice(0,16) : ''}" class="${BODY_INPUT_CLS}">`;
    else if (f === 'date')      ctrl = `<input type="date"           data-tc-field="${nameHtml}" value="${cur}" class="${BODY_INPUT_CLS}">`;
    else if (f === 'time')      ctrl = `<input type="time"           data-tc-field="${nameHtml}" value="${cur}" class="${BODY_INPUT_CLS}">`;
    else if (f === 'email')     ctrl = `<input type="email"          data-tc-field="${nameHtml}" value="${cur}" placeholder="user@example.com" class="${BODY_INPUT_CLS}">`;
    else if (f === 'uri')       ctrl = `<input type="url"            data-tc-field="${nameHtml}" value="${cur}" placeholder="https://" class="${BODY_INPUT_CLS}">`;
    else if (f === 'password')  ctrl = `<input type="password"       data-tc-field="${nameHtml}" value="${cur}" placeholder="••••••••" class="${BODY_INPUT_CLS}">`;
    else if (f === 'uuid')      ctrl = `<input type="text"           data-tc-field="${nameHtml}" value="${cur}" placeholder="xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx" class="${BODY_INPUT_CLS}">`;
    else                        ctrl = `<input type="text"           data-tc-field="${nameHtml}" value="${cur}" placeholder="${escapeHtml(f || 'string')}" class="${BODY_INPUT_CLS}">`;
    return leaf(ctrl);
  }

  /* ─ File array ─ */
  if (type === 'array' && _isBinary(schema.items)) {
    return leaf(`<input type="file" data-tc-field="${nameHtml}" multiple class="tc-input">`);
  }

  /* ─ Primitive array ─ */
  if (type === 'array' && _isPrimArray(schema.items)) {
    const isch    = schema.items;
    const initArr = Array.isArray(initValue) ? initValue : (initValue !== undefined ? [initValue] : ['']);
    const rows    = initArr.map(v => _tcPrimRow(isch, v)).join('');
    return leaf(`
      <div class="tc-prim-arr" data-item-schema="${escapeHtml(JSON.stringify(isch))}">
        <div class="tc-prim-arr-items">${rows}</div>
        <button type="button" class="tc-arr-add" data-click="tcPrimArrAdd">+ Add</button>
      </div>`);
  }

  /* ─ Array of objects (inline expandable) ─ */
  if (type === 'array' && schema.items?.properties && Object.keys(schema.items.properties).length) {
    const initArr = Array.isArray(initValue) ? initValue : [];
    const items   = initArr.map((v, i) => _tcObjItem(schema.items, v, i + 1, depth + 1)).join('');
    return `
      <div class="tc-card tc-card--arr-obj tc-collapsed" data-tc-name="${nameHtml}" data-item-schema="${escapeHtml(JSON.stringify(schema.items))}" data-depth="${depth % 5}">
        <div class="tc-arr-hd" data-click="tcToggleArr">
          <svg class="tc-chevron" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path stroke-linecap="round" stroke-linejoin="round" d="M9 18l6-6-6-6"/></svg>
          <div class="tc-prop-name">${nameHtml}${isRequired ? '<span class="tc-prop-req">*</span>' : ''}</div>
          <div class="tc-prop-info">
            <span class="tc-prop-type">${typeLabel}</span>
          </div>
          <span class="tc-arr-counter tc-obj-counter"></span>
        </div>
        ${descHtml ? `<p class="tc-prop-desc" style="padding:4px 14px 0;">${descHtml}</p>` : ''}
        <div class="tc-arr-items">${items}</div>
        <button type="button" class="tc-arr-add" data-click="tcArrAdd">+ Add item</button>
      </div>`;
  }

  /* ─ Array without schema (textarea fallback) ─ */
  if (type === 'array') {
    const cur = initValue !== undefined ? (typeof initValue === 'string' ? initValue : safeJsonStringify(initValue)) : '[]';
    return leaf(`<textarea data-tc-field="${nameHtml}" class="${BODY_INPUT_CLS}" rows="3" style="font-family:'JetBrains Mono',monospace;font-size:12px;resize:vertical;" spellcheck="false" placeholder="[...]">${escapeHtml(cur)}</textarea>`);
  }

  /* ─ Object with known fields (inline collapsible) ─ */
  if ((type === 'object' || schema.properties) && schema.properties && Object.keys(schema.properties).length) {
    const childReq  = schema.required || [];
    const initObj   = (typeof initValue === 'object' && initValue !== null) ? initValue : {};
    const childCards = Object.entries(schema.properties)
      .map(([n, p]) => renderTypeCard(n, p, childReq.includes(n), initObj[n], depth + 1))
      .join('');
    return `
      <div class="tc-card tc-card--object tc-collapsed" data-tc-name="${nameHtml}" data-depth="${depth % 5}">
        <button type="button" class="tc-obj-hd" data-click="tcToggleObj">
          <svg class="tc-chevron" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path stroke-linecap="round" stroke-linejoin="round" d="M9 18l6-6-6-6"/></svg>
          <div class="tc-prop-name">${nameHtml}${isRequired ? '<span class="tc-prop-req">*</span>' : ''}</div>
          <div class="tc-prop-info">
            <span class="tc-prop-type">${typeLabel}</span>
          </div>
          <span class="tc-obj-counter"></span>
        </button>
        ${descHtml ? `<p class="tc-prop-desc" style="padding:4px 14px 0;">${descHtml}</p>` : ''}
        <div class="tc-obj-body">${childCards}</div>
      </div>`;
  }

  /* ─ Object without schema (textarea fallback) ─ */
  {
    const cur = initValue !== undefined ? (typeof initValue === 'string' ? initValue : safeJsonStringify(initValue)) : '{}';
    return leaf(`<textarea data-tc-field="${nameHtml}" class="${BODY_INPUT_CLS}" rows="3" style="font-family:'JetBrains Mono',monospace;font-size:12px;resize:vertical;" spellcheck="false" placeholder="{...}">${escapeHtml(cur)}</textarea>`);
  }
}

/* ── Collapse/expand object ── */
function tcToggleObj(btn) {
  const card = btn.closest('.tc-card--object');
  if (!card) return;
  card.classList.toggle('tc-collapsed');
}

function tcToggleArr(hd) {
  hd.closest('.tc-card--arr-obj')?.classList.toggle('tc-collapsed');
}

function tcToggleArrItem(hd) {
  hd.closest('.tc-arr-item')?.classList.toggle('tc-collapsed');
}

/* ── Add an item to an object array ── */
function tcArrAdd(btn) {
  const card  = btn.closest('.tc-card--arr-obj');
  const items = card?.querySelector('.tc-arr-items');
  if (!card || !items) return;
  const isch  = JSON.parse(card.dataset.itemSchema || '{}');
  const depth = parseInt(card.dataset.depth || '0', 10);
  const idx   = items.querySelectorAll(':scope > .tc-arr-item').length + 1;
  const div   = document.createElement('div');
  /* start from the schema's example so the new item's JSON matches what its fields show */
  let seed = {};
  try { seed = generateExampleFromSchema(isch, apiSpec?.components) || {}; } catch {}
  div.innerHTML = _tcObjItem(isch, seed, idx, depth);
  items.appendChild(div.firstElementChild);
  const newItem = items.lastElementChild;
  newItem.classList.remove('tc-collapsed');
  initTcControls(newItem);
  tcSyncCards();
}

/* ── Remove an item from an object array ── */
function tcArrRemove(btn) {
  const item  = btn.closest('.tc-arr-item');
  const items = item?.closest('.tc-arr-items');
  item?.remove();
  if (items) {
    items.querySelectorAll(':scope > .tc-arr-item .tc-arr-item-label')
      .forEach((lbl, i) => { lbl.textContent = `Item ${i + 1}`; });
  }
  tcSyncCards();
}

/* ── Add a primitive array row ── */
function tcPrimArrAdd(btn) {
  const wrap  = btn.closest('.tc-prim-arr');
  const isch  = JSON.parse(wrap?.dataset.itemSchema || '{}');
  const items = wrap?.querySelector('.tc-prim-arr-items');
  if (!items) return;
  const div = document.createElement('div');
  div.innerHTML = _tcPrimRow(isch, '');
  items.appendChild(div.firstElementChild);
  const newItem = items.lastElementChild;
  initTcControls(newItem);
  (newItem?.querySelector('.tc-select-btn') ?? newItem?.querySelector('input'))?.focus();
  tcSyncCards();
}

/* ── Remove a primitive array row ── */
function tcPrimArrRemove(btn) {
  const item = btn.closest('.tc-prim-item');
  const list = item?.parentElement;
  if (!item || !list) return;
  if (list.children.length > 1) item.remove();
  else { const el = item.querySelector('input,select'); if (el) el.value = ''; }
  tcSyncCards();
}

/* ══════════════════════════════════════
   DOM → JSON (schema-driven traversal)
   ══════════════════════════════════════ */

function _tcVal(schema, name, containerEl) {
  const type = schema.type || (schema.properties ? 'object' : schema.items ? 'array' : '');

  /* Object with fields → recurse into .tc-obj-body */
  if ((type === 'object' || schema.properties) && schema.properties && Object.keys(schema.properties).length) {
    const body = containerEl.querySelector(`:scope > .tc-card--object[data-tc-name="${CSS.escape(name)}"] > .tc-obj-body`);
    if (!body) return undefined;
    return buildJsonFromDom(schema, body);
  }

  /* Array of objects → iterate over .tc-arr-item */
  if (type === 'array' && schema.items?.properties && Object.keys(schema.items.properties).length) {
    const card = containerEl.querySelector(`:scope > .tc-card--arr-obj[data-tc-name="${CSS.escape(name)}"]`);
    if (!card) return undefined;
    const result = [];
    for (const body of card.querySelectorAll(':scope > .tc-arr-items > .tc-arr-item > .tc-arr-item-body')) {
      result.push(buildJsonFromDom(schema.items, body));
    }
    return result.length ? result : undefined;
  }

  /* Binary → skip for JSON */
  if (_isBinary(schema) || (type === 'array' && _isBinary(schema.items))) return undefined;

  /* Primitive array */
  if (type === 'array' && _isPrimArray(schema.items)) {
    const card = containerEl.querySelector(`:scope > [data-tc-name="${CSS.escape(name)}"]`);
    if (!card) return undefined;
    const it   = schema.items.type;
    const vals = Array.from(card.querySelectorAll('.tc-prim-arr-items > .tc-prim-item input, .tc-prim-arr-items > .tc-prim-item select'))
      .map(el => {
        const v = el.value;
        if (it === 'integer' || it === 'number') return v === '' ? null : (isNaN(Number(v)) ? v : Number(v));
        if (it === 'boolean') return v === 'true';
        return v;
      }).filter(v => v !== '' && v !== null && v !== undefined);
    return vals.length ? vals : undefined;
  }

  /* Leaf / fallback → look for [data-tc-field] inside the card */
  const card = containerEl.querySelector(`:scope > [data-tc-name="${CSS.escape(name)}"]`);
  if (!card) return undefined;
  const el = card.querySelector('[data-tc-field]');
  if (!el) return undefined;
  const v = el.value;
  /* Not in the JSON and never edited: leave it out, even when the control shows a default (false, first enum value) */
  if (card.dataset.tcInit === 'absent' && el.dataset.tcTouched !== '1') return undefined;
  if (v === '' || v == null) {
    /* Cleared by the user: keep the key ("" for text, null otherwise); untouched: give back what the JSON had */
    if (el.dataset.tcTouched === '1') {
      if (schema.enum) return schema.nullable ? null : undefined;
      return type === 'string' && !_tcIsNonTextString(schema) ? '' : null;
    }
    const init = card.dataset.tcInit;
    if (init === 'null') return null;
    if (init === 'present') return type === 'string' ? '' : null;
    return undefined;
  }
  if (type === 'integer' || type === 'number') return isNaN(Number(v)) ? v : Number(v);
  if (type === 'boolean') return v === 'true';
  if (type === 'array' || type === 'object') {
    try { return JSON.parse(v); } catch { return v; }
  }
  return v;
}

/* date/time inputs can't hold an empty string meaningfully: a cleared one means "no value" */
function _tcIsNonTextString(schema) {
  return ['date-time', 'date', 'time'].includes(schema.format);
}

/* ══════════════════════════════════════
   DOM → form fields (multipart / urlencoded)
   Nested values get ASP.NET model-binding keys: "cover.caption",
   "slides[0].file"; a primitive array repeats its key. Files sit at
   their own path, so a file inside an object or a list binds too.
   ══════════════════════════════════════ */
function collectFormFields(schema, containerEl, append, prefix = '') {
  for (const [name, prop] of Object.entries(schema.properties || {})) {
    const key  = prefix + name;
    const type = prop.type || (prop.properties ? 'object' : prop.items ? 'array' : '');

    if ((type === 'object' || prop.properties) && prop.properties && Object.keys(prop.properties).length) {
      const body = containerEl.querySelector(`:scope > .tc-card--object[data-tc-name="${CSS.escape(name)}"] > .tc-obj-body`);
      if (body) collectFormFields(prop, body, append, key + '.');
      continue;
    }
    if (type === 'array' && prop.items?.properties && Object.keys(prop.items.properties).length) {
      const card = containerEl.querySelector(`:scope > .tc-card--arr-obj[data-tc-name="${CSS.escape(name)}"]`);
      card?.querySelectorAll(':scope > .tc-arr-items > .tc-arr-item > .tc-arr-item-body')
        .forEach((body, i) => collectFormFields(prop.items, body, append, `${key}[${i}].`));
      continue;
    }
    const card = containerEl.querySelector(`:scope > [data-tc-name="${CSS.escape(name)}"]`);
    if (!card) continue;
    if (_isBinary(prop) || (type === 'array' && _isBinary(prop.items))) {
      for (const file of card.querySelector('input[type="file"]')?.files || []) append(key, file);
      continue;
    }
    if (type === 'array' && _isPrimArray(prop.items)) {
      card.querySelectorAll('.tc-prim-arr-items > .tc-prim-item input, .tc-prim-arr-items > .tc-prim-item select')
        .forEach(el => { if (el.value !== '') append(key, el.value); });
      continue;
    }
    const el = card.querySelector('[data-tc-field]');
    if (el && el.value !== '') append(key, el.value);
  }
}

function buildJsonFromDom(schema, containerEl) {
  const obj = {};
  for (const [name, prop] of Object.entries(schema.properties || {})) {
    const val = _tcVal(prop, name, containerEl);
    if (val !== undefined) obj[name] = val;
  }
  return obj;
}

/* ── Marks a field as actually changed by the user ── */
function markTcFieldTouched(el) {
  if (el?.matches?.('[data-tc-field]')) el.dataset.tcTouched = '1';
}

/* A field is considered "filled" only if the user actually edited it
   (otherwise auto-generated placeholders like "string"/0/false would
   immediately count as filled) */
function _tcIsFilled(el) {
  return el.dataset.tcTouched === '1' && el.value !== '';
}

/* ── Update filled-field counters across all objects and arrays ── */
function updateObjCounters(container) {
  /* object cards */
  container.querySelectorAll('.tc-card--object').forEach(card => {
    const body    = card.querySelector(':scope > .tc-obj-body');
    const counter = card.querySelector(':scope > .tc-obj-hd > .tc-obj-counter');
    if (!body || !counter) return;
    const fields = [...body.querySelectorAll('[data-tc-field]:not([type="file"])')];
    const total  = fields.length;
    const filled = fields.filter(_tcIsFilled).length;
    counter.textContent = `${filled} / ${total}`;
    counter.title = `Filled in by user: ${filled} of ${total}`;
    counter.classList.toggle('tc-obj-counter--has', filled > 0);
  });

  /* array items */
  container.querySelectorAll('.tc-arr-item').forEach(item => {
    const body    = item.querySelector(':scope > .tc-arr-item-body');
    const counter = item.querySelector(':scope > .tc-arr-item-hd .tc-obj-counter');
    if (!body || !counter) return;
    const fields = [...body.querySelectorAll('[data-tc-field]:not([type="file"])')];
    const total  = fields.length;
    const filled = fields.filter(_tcIsFilled).length;
    counter.textContent = `${filled} / ${total}`;
    counter.title = `Filled in by user: ${filled} of ${total}`;
    counter.classList.toggle('tc-obj-counter--has', filled > 0);
  });

  /* array container — item count */
  container.querySelectorAll('.tc-card--arr-obj').forEach(card => {
    const counter = card.querySelector(':scope > .tc-arr-hd .tc-arr-counter');
    if (!counter) return;
    const n = card.querySelectorAll(':scope > .tc-arr-items > .tc-arr-item').length;
    counter.textContent = n > 0 ? String(n) : '';
    counter.classList.toggle('tc-obj-counter--has', n > 0);
  });
}

/* ── Sync cards → JSON textarea ── */
function tcSyncCards() {
  if (!_currentBodySchema) return;
  const container = document.getElementById('bodyCardsView');
  if (!container) return;
  const ta = document.getElementById('requestBody');
  if (!ta) return;
  ta.value = safeJsonStringify(buildJsonFromDom(_currentBodySchema, container));
  validateJson(ta); syncHighlight(ta); saveEndpointState();
  updateObjCounters(container);
  /* the textarea was set from code (no input event), so refresh the generated cURL/C#/... ourselves */
  if (typeof _updateCodegenPreview === 'function') _updateCodegenPreview();
}

/* ══════════════════════════════════
   Entry points for the view toggle
   ══════════════════════════════════ */

function buildBodyCardsHtml(resolved, initBodyStr) {
  const props = resolved.properties || {};
  const req   = resolved.required   || [];
  let   init  = {};
  try { init = JSON.parse(initBodyStr || '{}'); } catch {}
  let html = '';
  for (const [name, prop] of Object.entries(props)) {
    html += renderTypeCard(name, prop, req.includes(name), init[name]);
  }
  return html || '<p style="color:var(--text-muted);font-size:13px;">No fields to display</p>';
}

function syncBodyCardsToJson(_resolved) {
  tcSyncCards();
}

function syncJsonToBodyCards(resolved) {
  const ta = document.getElementById('requestBody');
  if (!ta) return;
  const container = document.getElementById('bodyCardsView');
  if (!container) return;
  /* Rebuild with current values */
  container.innerHTML = buildBodyCardsHtml(resolved, ta.value);
  container.addEventListener('input',  e => { markTcFieldTouched(e.target); tcSyncCards(); });
  container.addEventListener('change', e => { markTcFieldTouched(e.target); tcSyncCards(); });
  initTcControls(container);
  updateObjCounters(container);
}

/* ── Initialize the JSON ↔ Fields toggle ── */
function initBodyToggle(resolved, initBody) {
  const jsonView  = document.getElementById('bodyJsonView');
  const cardsView = document.getElementById('bodyCardsView');
  const btns      = document.querySelectorAll('.body-toggle-btn');
  if (!jsonView || !cardsView || !btns.length) return;

  function applyView(view) {
    _bodyViewMode = view;
    btns.forEach(b => { const on = b.dataset.view === view; b.classList.toggle('active', on); b.classList.toggle('is-on', on); });
    document.getElementById('bodySection')?.classList.toggle('body-mode-cards', view === 'cards');
    if (view === 'cards') {
      syncJsonToBodyCards(resolved);
      jsonView.style.display  = 'none';
      cardsView.style.display = '';
    } else {
      syncBodyCardsToJson(resolved);
      jsonView.style.display  = '';
      cardsView.style.display = 'none';
      /* Sync height and highlighting when switching back */
      const ta = document.getElementById('requestBody');
      if (ta) syncHighlight(ta);
    }
  }

  btns.forEach(btn => btn.addEventListener('click', () => applyView(btn.dataset.view)));
  document.getElementById('bodySection')?.classList.toggle('body-mode-cards', _bodyViewMode === 'cards');
  document.getElementById('resetFieldsBtn')?.addEventListener('click', () => document.getElementById('resetBodyBtn')?.click());

  /* Event delegation — also works for dynamically added elements */
  cardsView.addEventListener('input',  e => markTcFieldTouched(e.target));
  cardsView.addEventListener('change', e => markTcFieldTouched(e.target));

  document.getElementById('resetBodyBtn')?.addEventListener('click', () => {
    if (_bodyViewMode === 'cards') {
      const ta = document.getElementById('requestBody');
      if (ta) { ta.value = initBody; validateJson(ta); syncHighlight(ta); }
      syncJsonToBodyCards(resolved);
      if (typeof _updateCodegenPreview === 'function') _updateCodegenPreview();
    }
  });
}

/**
 * Recursively generates an example value from an OpenAPI schema
 */
function generateExampleFromSchema(schema, components, visited = new Set()) {
  if (!schema) return null;
  if (schema.example !== undefined) return schema.example;

  if (schema.$ref) {
    if (schema.default !== undefined && schema.default !== null) return schema.default;
    const name = schema.$ref.replace('#/components/schemas/', '');
    if (visited.has(name)) return null;
    const ref  = components?.schemas?.[name];
    if (!ref) return null;
    const next = new Set(visited);
    next.add(name);
    return generateExampleFromSchema(ref, components, next);
  }

  if (schema.allOf) {
    const { allOf, ...outer } = schema;
    let out = {};
    for (const part of [...allOf, outer]) {
      const ex = generateExampleFromSchema(part, components, visited);
      if (ex && typeof ex === 'object' && !Array.isArray(ex)) out = { ...out, ...ex };
    }
    return out;
  }

  const variants = schema.oneOf || schema.anyOf;
  if (variants?.length && !schema.properties) {
    const ex   = generateExampleFromSchema(variants[0], components, visited);
    const prop = schema.discriminator?.propertyName;
    if (prop && ex && typeof ex === 'object') return { [prop]: _variantKey(schema, variants[0], 0), ...ex };
    return ex;
  }

  const s = normalizeSchemaShape(schema);
  if (s.default !== undefined && s.default !== null) return s.default;
  if (s.enum?.length) return s.enum[0];

  const type = s.type || (s.properties || s.additionalProperties ? 'object' : s.items ? 'array' : '');

  if (type === 'array') {
    const item = generateExampleFromSchema(s.items, components, visited);
    return item !== null && item !== undefined ? [item] : [];
  }

  if (type === 'object') {
    const obj = {};
    for (const prop in s.properties || {}) {
      const val = generateExampleFromSchema(s.properties[prop], components, visited);
      obj[prop] = val === undefined ? null : val;
    }
    if (s.additionalProperties && typeof s.additionalProperties === 'object' && !s.properties) {
      const val = generateExampleFromSchema(s.additionalProperties, components, visited);
      obj.key = val === undefined ? null : val;
    }
    return obj;
  }

  if (type === 'string') {
    switch (s.format) {
      case 'binary':    return null;
      case 'date-time': return new Date().toISOString();
      case 'date':      return new Date().toISOString().split('T')[0];
      case 'time':      return '12:00:00';
      case 'uuid':      return '3fa85f64-5717-4562-b3fc-2c963f66afa6';
      case 'email':     return 'user@example.com';
      case 'uri':       return 'https://example.com';
      case 'byte':      return 'ZXhhbXBsZQ==';
    }
    if (s.pattern && /\\d\{2\}:\\d\{2\}/.test(s.pattern)) return '00:00:00';   // TimeSpan
    return 'string';
  }

  if (type === 'boolean') return false;
  if (type === 'integer' || type === 'number') {
    if (typeof s.minimum === 'number' && s.minimum > 0) return s.minimum;
    return 0;
  }

  return null;
}

/**
 * Renders a parameter card: meta on the left, input on the right
 * (used for path / query / header)
 */
function renderParamCard(param, value = '') {
  const id   = escapeHtml(paramId(param.name, param.in));
  const sch  = resolveSchema(param.schema || {}, apiSpec?.components);
  const req  = param.required;
  const type = sch.type || 'string';
  if ((value === '' || value == null) && sch.default != null) value = sch.default;
  value = value == null ? '' : String(value);

  const inputCls = BODY_INPUT_CLS;
  const itemSch  = type === 'array' ? (sch.items || {}) : null;
  const typeLbl  = itemSch ? `${itemSch.type || 'string'}[]` : type;

  let control = '';
  if (sch.enum) {
    // Optional enums get an empty choice so nothing is sent until one is picked
    const empty = req ? '' : `<option value="" ${value === '' ? 'selected' : ''}>—</option>`;
    control = `<select id="${id}" class="${inputCls}">${empty}${sch.enum.map(o => `<option value="${escapeHtml(o)}" ${String(o) === value ? 'selected' : ''}>${escapeHtml(o)}</option>`).join('')}</select>`;
  } else if (sch.type === 'boolean') {
    const empty = req ? '' : `<option value="" ${value === '' ? 'selected' : ''}>—</option>`;
    control = `<select id="${id}" class="${inputCls}">${empty}<option value="true" ${value === 'true' ? 'selected' : ''}>true</option><option value="false" ${value === 'false' ? 'selected' : ''}>false</option></select>`;
  } else if (sch.format === 'binary') {
    control = `<input type="file" id="${id}" class="tc-input" />`;
  } else if (itemSch) {
    // Arrays: comma-separated in the UI, sent as repeated keys (?ids=1&ids=2)
    const hint = itemSch.enum ? itemSch.enum.join(', ') : `${itemSch.type || 'value'}, ${itemSch.type || 'value'}`;
    control = `<input type="text" id="${id}" data-array="1" value="${escapeHtml(value)}" placeholder="${escapeHtml(hint)}" class="${inputCls}" />`;
  } else if (type === 'integer' || type === 'number') {
    control = `<input type="number" id="${id}" value="${escapeHtml(value)}" placeholder="${escapeHtml(type)}" class="${inputCls}" />`;
  } else if (sch.format === 'date' || sch.format === 'time') {
    control = `<input type="${sch.format}" id="${id}" value="${escapeHtml(value)}" class="${inputCls}" />`;
  } else if (sch.format === 'date-time') {
    control = `<input type="datetime-local" id="${id}" value="${escapeHtml(value.slice(0, 16))}" class="${inputCls}" />`;
  } else {
    const ph = sch.format === 'uuid' ? 'xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx' : (sch.format || type);
    control = `<input type="text" id="${id}" value="${escapeHtml(value)}" placeholder="${escapeHtml(ph)}" class="${inputCls}" />`;
  }

  return `
    <div class="tc-prop-row tc-prop-row--${escapeHtml(param.in)}">
      <div class="tc-prop-meta">
        <div class="tc-prop-name" data-tooltip="${escapeHtml(param.name)}">${escapeHtml(param.name)}${req ? '<span class="tc-prop-req" data-tooltip="Required parameter">*</span>' : ''}</div>
        <div class="tc-prop-info">
          <span class="tc-prop-type">${escapeHtml(typeLbl)}${sch.format ? ' ('+escapeHtml(sch.format)+')' : ''}</span>
        </div>
      </div>
      <div class="tc-prop-input">
        ${control}
        ${param.description ? `<p class="tc-prop-desc">${escapeHtml(param.description)}</p>` : ''}
      </div>
    </div>`;
}

/**
 * Builds the HTML for one section — a separate card with a 15/600 title.
 * `badge` is kept for call-compatibility but no longer rendered (the new
 * design has no counters). opts: { id, actions } — actions = HTML placed on
 * the right side of the section header.
 */
function epSection(title, badge, content, opts = {}) {
  return `
    <section class="ep-section"${opts.id ? ` id="${opts.id}"` : ''}>
      <div class="ep-section-hd">
        <span class="ep-section-title">${title}</span>
        ${opts.lead || ''}
        <span class="ep-section-spacer"></span>
        ${opts.actions || ''}
      </div>
      ${content}
    </section>`;
}

/* "Show descriptions / Hide descriptions" pill — toggles .show-desc on its
   own section only, so Parameters and Headers stay independent. */
const _svg = d => `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
const ICON_RESET     = _svg('<polyline points="1 4 1 10 7 10"/><path d="M3.51 15a9 9 0 1 0 2.13-9.36L1 10"/>');
const ICON_PRETTIFY  = _svg('<line x1="3" y1="6" x2="21" y2="6"/><line x1="3" y1="12" x2="15" y2="12"/><line x1="3" y1="18" x2="18" y2="18"/>');
const ICON_MINIFY    = _svg('<polyline points="4 14 10 14 10 20"/><polyline points="20 10 14 10 14 4"/><line x1="14" y1="10" x2="21" y2="3"/><line x1="3" y1="21" x2="10" y2="14"/>');
const ICON_STRINGIFY = _svg('<path d="M3 21c3 0 7-1 7-8V5c0-1.25-.76-2-2-2H4c-1.25 0-2 .75-2 2v6c0 1.25.75 2 2 2h4"/><path d="M15 21c3 0 7-1 7-8V5c0-1.25-.76-2-2-2h-4c-1.25 0-2 .75-2 2v6c0 1.25.75 2 2 2h4"/>');
const ICON_DESC = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 6h16M4 12h16M4 18h10"/></svg>`;
function descToggleHtml() {
  return `<button type="button" class="f-toggle ep-desc-toggle" aria-pressed="false">${ICON_DESC}<span class="ep-desc-off"><span class="ep-desc-verb">Show </span>descriptions</span><span class="ep-desc-on"><span class="ep-desc-verb">Hide </span>descriptions</span></button>`;
}
document.addEventListener('click', e => {
  const btn = e.target.closest?.('.ep-desc-toggle');
  if (!btn) return;
  const sec = btn.closest('.ep-section');
  const on  = !sec.classList.contains('show-desc');
  sec.classList.toggle('show-desc', on);
  btn.classList.toggle('is-on', on);
  btn.setAttribute('aria-pressed', String(on));
});

/* Group pill colours (Path / Query / Cookie …) */
const PARAM_GROUP_COLORS = { path: '#4da8ff', query: '#10d9a0', cookie: '#b57fff', header: '#ffb347' };
function paramGroupPillHtml(loc) {
  const label = loc.charAt(0).toUpperCase() + loc.slice(1);
  return `<div class="f-group"><span class="f-group__pill" style="--c:${PARAM_GROUP_COLORS[loc] || 'var(--accent)'}">${escapeHtml(label)}</span></div>`;
}

/* ── Copy pill: copies text and turns into a green "Copied" for 1.8s ── */
const ICON_CHECK = `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 6 9 17l-5-5"/></svg>`;
function copyPillHtml(id, label = 'Copy') {
  return `<button type="button" class="f-copy" id="${id}" data-label="${label}">${ICON_COPY}<span>${label}</span></button>`;
}
function downloadPillHtml(id, ext = 'json') {
  return `<button type="button" class="f-copy" id="${id}" aria-label="Download .${ext}">${ICON_DOWNLOAD}<span>.${ext}</span></button>`;
}

/* File extension for a response content type */
function _extForCt(ct = '') {
  const t = ct.split(';')[0].trim().toLowerCase();
  const map = { 'application/json': 'json', 'text/csv': 'csv', 'application/xml': 'xml', 'text/xml': 'xml', 'text/html': 'html',
    'text/plain': 'txt', 'image/png': 'png', 'image/jpeg': 'jpg', 'image/gif': 'gif', 'image/svg+xml': 'svg', 'image/webp': 'webp',
    'application/pdf': 'pdf', 'application/zip': 'zip', 'text/markdown': 'md', 'application/javascript': 'js', 'text/css': 'css' };
  if (map[t]) return map[t];
  if (/[+/]json$/.test(t)) return 'json';
  if (/[+/]xml$/.test(t)) return 'xml';
  return t.startsWith('text/') ? 'txt' : 'bin';
}

/* Binary = anything we should not decode as text */
function _isBinaryCt(ct = '') {
  const t = ct.split(';')[0].trim().toLowerCase();
  if (!t || t.startsWith('text/') || /json|xml|javascript|x-www-form-urlencoded/.test(t)) return false;
  return true;
}

function _fmtBytes(n) {
  return n < 1024 ? `${n} B` : n < 1048576 ? `${(n / 1024).toFixed(1)} KB` : `${(n / 1048576).toFixed(1)} MB`;
}
function flashCopied(btn, text) {
  const done = () => {
    if (!btn) return;
    btn.classList.add('is-ok');
    btn.innerHTML = `${ICON_CHECK}<span>Copied</span>`;
    clearTimeout(btn._copyT);
    btn._copyT = setTimeout(() => {
      btn.classList.remove('is-ok');
      btn.innerHTML = `${ICON_COPY}<span>${escapeHtml(btn.dataset.label || 'Copy')}</span>`;
    }, 1800);
  };
  const fallback = () => {
    const ta = Object.assign(document.createElement('textarea'), { value: text, style: 'position:fixed;opacity:0' });
    document.body.appendChild(ta); ta.select();
    try { document.execCommand('copy'); } catch {}
    ta.remove(); done();
  };
  if (navigator.clipboard?.writeText) navigator.clipboard.writeText(text).then(done).catch(fallback);
  else fallback();
}

/* ── Popover menus (More ▾, status select): one open at a time ── */
function _closeEpMenus(except) {
  document.querySelectorAll('.ep-menu-wrap.open').forEach(w => {
    if (w === except) return;
    w.classList.remove('open');
    w.querySelector('[aria-expanded]')?.setAttribute('aria-expanded', 'false');
  });
}
document.addEventListener('click', e => {
  const trigger = e.target.closest?.('.ep-menu-trigger');
  if (trigger) {
    const wrap = trigger.closest('.ep-menu-wrap');
    const open = !wrap.classList.contains('open');
    _closeEpMenus(wrap);
    wrap.classList.toggle('open', open);
    trigger.setAttribute('aria-expanded', String(open));
    return;
  }
  if (!e.target.closest?.('.ep-menu-wrap')) _closeEpMenus();
});
document.addEventListener('keydown', e => { if (e.key === 'Escape') _closeEpMenus(); });

/* Code tabs: the first CODEGEN_VISIBLE languages are tabs, the rest live in "More ▾" */
const CODEGEN_TAB_ORDER = ['curl', 'csharp', 'go', 'javascript', 'python', 'powershell'];
const CODEGEN_VISIBLE   = 4;
const ICON_CHEVRON = `<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>`;

function _codegenTabsHtml() {
  const visible = CODEGEN_TAB_ORDER.slice(0, CODEGEN_VISIBLE);
  const more    = CODEGEN_TAB_ORDER.slice(CODEGEN_VISIBLE);
  const moreSel = more.includes(_codegenLang);
  return `
    <div class="f-seg codegen-tabs" role="tablist" aria-label="Code language">
      ${visible.map(id => `<button type="button" class="f-seg__btn${id === _codegenLang ? ' is-on' : ''}" role="tab" aria-selected="${id === _codegenLang}" data-lang="${id}">${escapeHtml(CODEGEN_LANGS[id].label)}</button>`).join('')}
      ${more.length ? `
      <span class="ep-menu-wrap">
        <button type="button" class="f-seg__btn ep-menu-trigger${moreSel ? ' is-on' : ''}" aria-haspopup="menu" aria-expanded="false">${moreSel ? escapeHtml(CODEGEN_LANGS[_codegenLang].label) : 'More'} ${ICON_CHEVRON}</button>
        <div class="f-menu ep-menu" role="menu">
          ${more.map(id => `<button type="button" class="f-menu__item${id === _codegenLang ? ' is-on' : ''}" role="menuitem" data-lang="${id}">${escapeHtml(CODEGEN_LANGS[id].label)}</button>`).join('')}
        </div>
      </span>` : ''}
    </div>`;
}

function _selectCodegenLang(id) {
  if (!CODEGEN_LANGS[id]) return;
  _codegenLang = id;
  const tabs = document.querySelector('#codeSection .codegen-tabs');
  if (tabs) tabs.outerHTML = _codegenTabsHtml();
  _renderCodegen();
}

/* Long responses are folded to 360px with a "Show full response" pill */
const LONG_RESPONSE_LINES = 30;
function _foldableHtml(innerPre, lineCount) {
  const long = lineCount > LONG_RESPONSE_LINES;
  return `<div class="rsp-fold${long ? ' collapsed' : ''}">${innerPre}${long ? `
    <div class="rsp-fade"></div>
    <div class="rsp-more"><button type="button" class="f-copy rsp-more-btn"><span class="rsp-more-show">Show full response</span><span class="rsp-more-less">Show less</span> ${ICON_CHEVRON}</button></div>` : ''}</div>`;
}
document.addEventListener('click', e => {
  const btn = e.target.closest?.('.rsp-more-btn');
  if (!btn) return;
  const fold = btn.closest('.rsp-fold');
  const collapsed = fold.classList.toggle('collapsed');
  fold.classList.toggle('open', !collapsed);
});

function _statusClass(code) {
  const n = Number(code);
  if (n >= 200 && n < 300) return '2xx';
  if (n >= 300 && n < 400) return '3xx';
  if (n >= 400 && n < 500) return '4xx';
  if (n >= 500) return '5xx';
  return code === 'default' ? '2xx' : 'err';
}
const HTTP_REASON = { 200:'OK',201:'Created',202:'Accepted',204:'No Content',301:'Moved Permanently',302:'Found',304:'Not Modified',400:'Bad Request',401:'Unauthorized',403:'Forbidden',404:'Not Found',405:'Method Not Allowed',409:'Conflict',410:'Gone',415:'Unsupported Media Type',422:'Unprocessable Entity',429:'Too Many Requests',500:'Internal Server Error',502:'Bad Gateway',503:'Service Unavailable',504:'Gateway Timeout' };
function _statusLabel(code) {
  return HTTP_REASON[code] ? `${code} ${HTTP_REASON[code]}` : String(code);
}

/**
 * Renders the selected endpoint's panel into #content
 */
function showEndpoint(path, method) {
  const ep      = currentEndpointData;
  const content = document.getElementById('content');
  let formContent    = '';
  let initBody       = '';
  _currentBodySchema = null;

  // ── Access — roles required to reach this endpoint, read straight from
  //    the host app's own [Authorize(Roles=...)] (see FolioRoleReader in
  //    the package). Rendered as a small icon next to the endpoint header
  //    with a hover popover listing the roles — see accessIconHtml() below.
  //    Omitted entirely when the endpoint has no role requirement. ──
  const requiredRoles = SPECTRA_CONFIG.showRoles !== false ? FOLIO_ROLES[`${method} ${path}`] : null;

  // ── Parameters — path and query (header params moved to the "Headers" section) ──
  const paramOrder = ['path', 'query'];
  const grouped    = {};
  let   paramCount = 0;
  for (const par of (ep.parameters || []).filter(p => paramOrder.includes(p.in))) {
    (grouped[par.in] ||= []).push(par);
    paramCount++;
  }

  if (paramCount > 0) {
    let groupsHtml = '';
    for (const loc of paramOrder) {
      if (!grouped[loc]) continue;
      const cards = grouped[loc].map(par => renderParamCard(par, '')).join('');
      groupsHtml += `
        <div class="param-location-group">
          ${paramGroupPillHtml(loc)}
          <div class="param-cards-list">${cards}</div>
        </div>`;
    }
    const anyDesc = (ep.parameters || []).some(p => paramOrder.includes(p.in) && p.description);
    formContent += epSection('Parameters', '', groupsHtml, { id: 'paramsSection', actions: anyDesc ? descToggleHtml() : '' });
  }

  // ── Headers (global + endpoint-custom + OpenAPI in:header) ──
  formContent += buildEndpointHeadersHtml(ep);

  // ── Request body ──
  let bodyActions = '', bodyIsCards = false;
  if (ep.requestBody) {
    const pick       = _pickBodyContent(ep.requestBody);
    const jsonSchema = pick?.kind === 'json' ? pick.schema : null;
    const ctPill     = pick && pick.ct !== 'application/json' ? `<span class="body-ct">${escapeHtml(pick.ct)}</span>` : '';
    if (jsonSchema) {
      const resolved  = resolveSchema(jsonSchema, apiSpec.components);
      _currentBodySchema = resolved;
      const example   = generateExampleFromSchema(jsonSchema, apiSpec.components);
      initBody        = example ? safeJsonStringify(example) : '{}';
      const hasProps  = !!(resolved.properties && Object.keys(resolved.properties).length);
      const isCards   = _bodyViewMode === 'cards' && hasProps;

      const toggleHtml = hasProps ? `
        <button type="button" class="f-toggle body-fields-reset" id="resetFieldsBtn">${ICON_RESET} Reset</button>
        <div class="f-seg body-view-toggle" role="group" aria-label="Body view">
          <button type="button" class="f-seg__btn body-toggle-btn${!isCards ? ' active is-on' : ''}" data-view="json">JSON</button>
          <button type="button" class="f-seg__btn body-toggle-btn${isCards  ? ' active is-on' : ''}" data-view="cards">Fields</button>
        </div>` : '';
      bodyActions = ctPill + toggleHtml;
      bodyIsCards = isCards;

      const bodyHtml = `
        <div>
          <div id="bodyJsonView"${isCards ? ' style="display:none;"' : ''}>
            <div class="json-editor-wrap" id="jsonEditorWrap">
              <div class="json-toolbar">
                <button type="button" class="f-seg__btn json-tool" id="resetBodyBtn">${ICON_RESET} Reset</button>
                <span class="json-toolbar-sep"></span>
                <div class="f-seg json-fmt" role="group" aria-label="Format">
                  <button type="button" class="f-seg__btn json-tool" id="prettifyBtn">${ICON_PRETTIFY} Prettify</button>
                  <button type="button" class="f-seg__btn json-tool" id="minifyBtn">${ICON_MINIFY} Minify</button>
                  <button type="button" class="f-seg__btn json-tool" id="stringifyBtn">${ICON_STRINGIFY} Stringify</button>
                </div>
                <div class="json-status valid" id="jsonStatus">
                  <div class="json-status-dot"></div>
                  <span class="json-status-text">Valid JSON</span>
                </div>
              </div>
              <div class="json-hl-container f-code-host">
                <pre class="json-hl-backdrop" id="jsonHlBackdrop" aria-hidden="true"></pre>
                <textarea id="requestBody" spellcheck="false" aria-label="Request body JSON">${escapeHtml(initBody)}</textarea>
                <div class="f-code-actions">${copyPillHtml('copyBodyBtn')}${downloadPillHtml('downloadBodyBtn')}</div>
              </div>
              <div class="json-error-msg" id="jsonErrorMsg"></div>
            </div>
          </div>
          ${hasProps ? `<div id="bodyCardsView" class="param-cards-list"${!isCards ? ' style="display:none;"' : ''}>${buildBodyCardsHtml(resolved, initBody)}</div>` : ''}
        </div>`;
      formContent += epSection('Request body', '', bodyHtml, { id: 'bodySection', actions: bodyActions });
    } else if (pick?.kind === 'multipart' || pick?.kind === 'urlencoded') {
      const resolvedMp = resolveSchema(pick.schema, apiSpec.components);
      const mpReq      = resolvedMp.required || [];
      let cards = '';
      for (const [pn, pr] of Object.entries(resolvedMp.properties || {})) {
        cards += renderTypeCard(pn, pr, mpReq.includes(pn), undefined);
      }
      if (!cards) cards = `<p class="body-empty">This form has no described fields.</p>`;
      formContent += epSection('Request body', '', `<div class="param-cards-list" id="mpCardsView">${cards}</div>`, { id: 'bodySection', actions: ctPill });
    } else if (pick?.kind === 'text') {
      const ex = pick.schema?.example ?? '';
      formContent += epSection('Request body', '', `
        <textarea id="requestTextBody" class="tc-input body-raw" rows="8" spellcheck="false" aria-label="Request body" placeholder="${escapeHtml(pick.ct)} content">${escapeHtml(String(ex))}</textarea>`,
        { id: 'bodySection', actions: ctPill });
    } else if (pick?.kind === 'binary') {
      formContent += epSection('Request body', '', `
        <input type="file" id="requestFileBody" class="tc-input" aria-label="File to send as the request body">
        <p class="tc-prop-desc">The file is sent as the raw body.</p>`,
        { id: 'bodySection', actions: ctPill });
    }
  }

  // ── Code — its own card between the body and Response ──
  if (SPECTRA_CONFIG.showCodeGenerator !== false) {
    formContent += epSection('Code', '', `
      <div id="codegenBlock" class="f-code codegen-box hidden">
        <div class="f-code-actions">${copyPillHtml('copyCodegenBtn')}</div>
        <pre class="code-pre" id="codegenPre"></pre>
      </div>`, { id: 'codeSection', actions: _codegenTabsHtml() });
  }

  // ── Response — one status select pill; spec examples or the actual response ──
  const responseCodes = Object.keys(ep.responses || {});
  const preferredCode = ['200', '201', 'default'].find(c => responseCodes.includes(c)) || responseCodes[0] || null;
  _respState = { actual: null, selected: preferredCode, codes: responseCodes };

  formContent += epSection('Response', '', `
    <div class="resp-meta" id="respMeta">
      <span class="resp-desc" id="respDesc"></span>
      <span class="resp-ct" id="respCt"></span>
    </div>
    <div id="responseBlock" class="hidden">
      <div id="responseContent" class="response-block f-code"></div>
    </div>
    <div id="responseHeadersBlock" class="hidden resp-headers">
      <span id="responseHeadersCount" hidden></span>
      <div id="responseHeadersContent"></div>
    </div>
    <div id="responseExample"></div>`, {
      id: 'responseSection',
      lead: `
        <div class="f-seg resp-tabs hidden" id="respTabs" role="tablist" aria-label="Response view">
          <button type="button" class="f-seg__btn is-on" data-resp-tab="body" role="tab" aria-selected="true">Body</button>
          <button type="button" class="f-seg__btn" data-resp-tab="headers" role="tab" aria-selected="false">Headers</button>
        </div>`,
      actions: `
        <span class="resp-dur hidden" id="respDur"></span>
        <span class="ep-menu-wrap resp-status-wrap" id="respStatusWrap"></span>`
    });

  // Roles sit on the summary line: orange shield + one pill per role (N_Response)
  const rolesHtml = requiredRoles?.length
    ? `<span class="ep-roles" title="Requires one of these roles"><svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10Z"/></svg><span class="sr-only">Requires role:</span>${requiredRoles.map((r, i) => `${i ? '<span class="sr-only">or</span>' : ''}<span class="f-role">${escapeHtml(r)}</span>`).join('')}</span>`
    : '';

  content.innerHTML = `
    <div class="endpoint-card">
      <div class="endpoint-header">
        <div style="display:flex;align-items:center;flex-wrap:wrap;gap:8px;${ep.summary || ep.description || rolesHtml ? 'margin-bottom:8px;' : ''}min-width:0;">
          <span class="method-badge method-${escapeHtml(method.toLowerCase())}" style="font-size:12px;padding:4px 12px;flex-shrink:0;">${escapeHtml(method)}</span>
          <h2 style="flex:1;"${ep.deprecated ? ' class="is-deprecated"' : ''}>${escapeHtml(path)}</h2>
          ${ep.deprecated ? '<span class="ep-deprecated">Deprecated</span>' : ''}
        </div>
        ${ep.summary || rolesHtml ? `<div class="ep-summary-row">${ep.summary ? `<p class="ep-summary">${escapeHtml(ep.summary)}</p>` : ''}${rolesHtml}</div>` : ''}
        ${ep.description ? `<div class="ep-description">${renderMarkdown(ep.description)}</div>` : ''}
      </div>
      <form id="tryApiForm" enctype="multipart/form-data">${formContent}</form>
    </div>`;

  initJsonEditor(initBody);
  if (_currentBodySchema) initBodyToggle(_currentBodySchema, initBody);
  restoreEndpointState();
  _adoptRestoredResponse();
  saveEndpointState();
  initTcControls(content);
  updateObjCounters(content);

  document.getElementById('requestBody')
    ?.addEventListener('input', () => { saveEndpointState(); _updateCodegenPreview(); });
  // Multipart / form / text / file bodies: their fields live outside #requestBody
  if (!document.getElementById('requestBody')) {
    const bs = document.getElementById('bodySection');
    ['input', 'change'].forEach(t => bs?.addEventListener(t, e => {
      markTcFieldTouched(e.target);
      if (bs) updateObjCounters(bs);
      saveEndpointState(); _updateCodegenPreview();
    }));
  }
  document.querySelectorAll('#content .tc-prop-row--path .tc-prop-input input, #content .tc-prop-row--path .tc-prop-input select, #content .tc-prop-row--query .tc-prop-input input, #content .tc-prop-row--query .tc-prop-input select')
    .forEach(el => el.addEventListener('input', () => { saveEndpointState(); _updateCodegenPreview(); }));

  // Wire custom header inputs (G, E) + API header params to saveEndpointState
  _wireHdrSectionInputs();
  // Also subscribe API header params (they now live in the Headers section, not Parameters)
  const apiHdrParams = (ep.parameters || []).filter(p => p.in === 'header');
  for (const par of apiHdrParams) {
    const el = document.getElementById(paramId(par.name, 'header'));
    if (el) el.addEventListener('input', () => { saveEndpointState(); _updateCodegenPreview(); });
  }

  /* Show a code preview immediately, before the request is ever sent. */
  _updateCodegenPreview();

  /* Click a value in the response block — copy without quotes */
  document.getElementById('responseContent')?.addEventListener('click', e => {
    const span = e.target.closest('.json-str, .json-num, .json-bool');
    if (!span) return;
    let val = span.textContent;
    if (span.classList.contains('json-str') && val.startsWith('"') && val.endsWith('"')) {
      val = val.slice(1, -1);
    }
    copyToClipboard(val, 'Value copied');
  });

  _renderResponseView();

  document.getElementById('responseSection')?.addEventListener('click', e => {
    const item = e.target.closest('[data-resp-code]');
    if (item) {
      _respState.selected = item.dataset.respCode;
      _closeEpMenus();
      _renderResponseView();
      return;
    }
    const tab = e.target.closest('[data-resp-tab]');
    if (tab) _setRespTab(tab.dataset.respTab);
  });

  document.getElementById('codeSection')?.addEventListener('click', e => {
    const b = e.target.closest('[data-lang]');
    if (b) { _closeEpMenus(); _selectCodegenLang(b.dataset.lang); }
  });

  document.getElementById('copyCodegenBtn')?.addEventListener('click', e => {
    const pre = document.getElementById('codegenPre');
    flashCopied(e.currentTarget, pre?.textContent || '');
  });
}

/* ════════════════════════════════════════
   RESPONSE CARD
   ════════════════════════════════════════ */

/* { actual: null | { status, text, ms, ct, error, headers }, selected: 'actual' | code, codes } */
let _respState = { actual: null, selected: null, codes: [] };

function _specResponse(code) {
  return code != null ? currentEndpointData?.responses?.[code] : null;
}

function _statusPillHtml(code, text, { actual = false } = {}) {
  const cls = code === 'error' ? 'err' : _statusClass(code);
  const label = code === 'error' ? 'Network error' : (text ? `${code} ${text}` : _statusLabel(code));
  return { cls, label, actual };
}

function _renderStatusSelect() {
  const wrap = document.getElementById('respStatusWrap');
  if (!wrap) return;
  const st = _respState;
  const items = [];
  if (st.actual) {
    const a = st.actual;
    items.push({ key: 'actual', ...(_statusPillHtml(a.error ? 'error' : a.status, a.text)), actual: true });
  }
  for (const c of st.codes) {
    if (st.actual && !st.actual.error && String(st.actual.status) === c) continue; // same status: the actual one stands for it
    items.push({ key: c, ..._statusPillHtml(c, _specResponse(c)?.description && HTTP_REASON[c] ? HTTP_REASON[c] : '') });
  }
  if (!items.length) { wrap.innerHTML = ''; return; }
  const cur = items.find(i => i.key === st.selected) || items[0];
  st.selected = cur.key;
  wrap.innerHTML = `
    <button type="button" class="f-status f-status--${cur.cls} ep-menu-trigger" aria-haspopup="menu" aria-expanded="false" aria-label="Response status: ${escapeHtml(cur.label)}">${escapeHtml(cur.label)} ${ICON_CHEVRON}</button>
    ${items.length > 1 ? `<div class="f-menu ep-menu ep-menu--right" role="menu">
      ${items.map(i => `<button type="button" class="f-menu__item${i.key === cur.key ? ' is-on' : ''}" role="menuitem" data-resp-code="${escapeHtml(i.key)}">
        <span class="resp-dot resp-dot--${i.cls}"></span><span>${escapeHtml(i.label)}</span>${i.actual ? '<span class="resp-actual-tag">actual</span>' : ''}
      </button>`).join('')}
    </div>` : ''}`;
}

function _setRespTab(tab) {
  document.querySelectorAll('#respTabs [data-resp-tab]').forEach(b => {
    const on = b.dataset.respTab === tab;
    b.classList.toggle('is-on', on);
    b.setAttribute('aria-selected', String(on));
  });
  const showHeaders = tab === 'headers';
  document.getElementById('responseBlock')?.classList.toggle('hidden', showHeaders);
  document.getElementById('responseHeadersBlock')?.classList.toggle('hidden', !showHeaders);
  // Caption/note follow the tab (design: N_Response)
  const a = _respState?.selected === 'actual' ? _respState.actual : null;
  if (a) {
    const descEl = document.getElementById('respDesc'), ctEl = document.getElementById('respCt');
    const ct = a.ct ? a.ct.split(';')[0] : '';
    if (showHeaders) { descEl.textContent = 'Headers returned by the server.'; ctEl.textContent = 'Actual response'; }
    else {
      const spec = !a.error ? _specResponse(String(a.status)) : null;
      descEl.textContent = a.error ? 'The request did not reach the server.' : (spec?.description || a.text || '');
      ctEl.textContent = 'Actual response' + (ct && !a.error ? ' · ' + ct : '');
    }
  }
}

function _renderResponseView() {
  const st = _respState;
  _renderStatusSelect();
  const descEl = document.getElementById('respDesc');
  const ctEl   = document.getElementById('respCt');
  const durEl  = document.getElementById('respDur');
  const tabs   = document.getElementById('respTabs');
  const rb     = document.getElementById('responseBlock');
  const hb     = document.getElementById('responseHeadersBlock');
  const exEl   = document.getElementById('responseExample');
  if (!descEl || !exEl) return;

  if (st.selected === 'actual' && st.actual) {
    const a = st.actual;
    const spec = !a.error ? _specResponse(String(a.status)) : null;
    descEl.textContent = spec?.description || '';
    ctEl.textContent   = 'Actual response' + (a.ct ? ' · ' + a.ct.split(';')[0] : '');
    document.getElementById('responseContent')?.setAttribute('data-st', a.error ? 'err' : _statusClass(String(a.status)));
    durEl.textContent  = `${a.ms} ms`;
    durEl.classList.remove('hidden');
    tabs.classList.toggle('hidden', !(a.headers && a.headers.length));
    exEl.classList.add('hidden');
    _setRespTab('body');
    return;
  }

  // Spec example for the selected code
  rb?.classList.add('hidden');
  hb?.classList.add('hidden');
  tabs.classList.add('hidden');
  durEl.classList.add('hidden');
  exEl.classList.remove('hidden');

  const code = st.selected;
  const resp = _specResponse(code);
  if (!resp) {
    descEl.textContent = '';
    ctEl.textContent = '';
    exEl.innerHTML = `<p class="resp-empty">No responses defined in the spec</p>`;
    return;
  }
  const ctKeys = Object.keys(resp.content || {});
  const ctKey = ctKeys.includes('application/json') ? 'application/json' : (ctKeys[0] || '');
  const jc = resp.content?.['application/json'] || (ctKey ? resp.content[ctKey] : null);
  let ex = '';
  if (jc?.example !== undefined) ex = typeof jc.example === 'string' ? jc.example : safeJsonStringify(jc.example);
  else if (jc?.schema) { const exa = generateExampleFromSchema(jc.schema, apiSpec.components); ex = exa !== undefined && exa !== null ? safeJsonStringify(exa) : '{}'; }
  descEl.textContent = resp.description || '';
  ctEl.textContent   = 'Example from spec' + (ctKey ? ' · ' + ctKey : '');

  if (!ex) {
    exEl.innerHTML = `<p class="resp-empty">No response body in the spec</p>`;
    return;
  }
  const lines = ex.split('\n').length;
  exEl.innerHTML = `
    <div class="f-code resp-code">
      <div class="f-code-actions">${copyPillHtml('copyExampleBtn')}${downloadPillHtml('downloadExampleBtn')}</div>
      ${_foldableHtml(`<pre class="code-pre">${highlightJson(ex)}</pre>`, lines)}
    </div>`;
  document.getElementById('copyExampleBtn')?.addEventListener('click', e => flashCopied(e.currentTarget, ex));
  document.getElementById('downloadExampleBtn')?.addEventListener('click', () => {
    const parts    = currentEndpointKey.split(' ');
    const pathPart = (parts[1] || '').replace(/\//g, '-').replace(/[{}]/g, '').replace(/^-/, '');
    downloadJson(ex, `example-${parts[0]}-${code}-${pathPart}.json`);
  });
}

/* After restoreEndpointState() put a saved response back into
   #responseContent, read its metadata so the header (status, time, tabs)
   matches it. */
function _adoptRestoredResponse() {
  const meta = document.querySelector('#responseContent .resp-meta-data');
  if (!meta || document.getElementById('responseBlock')?.classList.contains('hidden')) return;
  let headers = [];
  try { headers = JSON.parse(meta.dataset.headers || '[]'); } catch {}
  _respState.actual = {
    status: Number(meta.dataset.status) || 0, text: meta.dataset.text || '', ms: meta.dataset.ms || '0',
    ct: meta.dataset.ct || '', error: meta.dataset.error === '1', headers
  };
  _respState.selected = 'actual';
  _renderResponseHeaders(headers);
  bindResponseActions(document.querySelector('#responseContent pre')?.textContent || '', { ct: meta.dataset.ct || 'application/json' });
  // A restored image preview is a data URL — rebuild the blob so Download still saves the image
  const img = document.querySelector('#responseContent .resp-img');
  if (img?.src.startsWith('data:')) {
    fetch(img.src).then(r => r.blob()).then(blob => bindResponseActions('', { blob, ct: meta.dataset.ct })).catch(() => {});
  }
}

/**
 * (Re)renders the code-gen <pre> for the currently selected language
 * from the last executed request's snapshot.
 */
function _renderCodegen() {
  const pre = document.getElementById('codegenPre');
  if (!pre || !_lastRequestSnapshot) return;
  const { method, url, headers, json, multipart, form } = _lastRequestSnapshot;
  const code = CODEGEN_LANGS[_codegenLang].build(method, url, headers, { json, multipart, form });
  pre.innerHTML = highlightCode(code, _codegenLang);
}

/**
 * Builds the equivalent cURL command for the last executed request
 */
/* Chooses which request-body content type to edit:
   JSON (incl. *+json) → form (multipart when a file is involved, else urlencoded) → text/xml → raw binary */
function _pickBodyContent(rb) {
  const c = rb?.content || {};
  const keys = Object.keys(c);
  if (!keys.length) return null;
  const json = keys.find(k => k === 'application/json') || keys.find(k => /[/+]json\b/i.test(k));
  if (json) return { kind: 'json', ct: json, schema: c[json].schema || {} };
  const mp = c['multipart/form-data'], ue = c['application/x-www-form-urlencoded'];
  const hasFile = sch => /"format":"binary"/.test(JSON.stringify(resolveSchema(sch || {}, apiSpec?.components)));
  if (mp && (!ue || hasFile(mp.schema))) return { kind: 'multipart', ct: 'multipart/form-data', schema: mp.schema || {} };
  if (ue) return { kind: 'urlencoded', ct: 'application/x-www-form-urlencoded', schema: ue.schema || {} };
  const text = keys.find(k => k.startsWith('text/') || /xml/i.test(k));
  if (text) return { kind: 'text', ct: text, schema: c[text].schema || {} };
  return { kind: 'binary', ct: keys[0], schema: c[keys[0]].schema || {} };
}

/* A non-JSON request body (text/plain, x-www-form-urlencoded, …) travels
   through the same `json` slot of the snapshot as a RawBody. */
class RawBody {
  constructor(text, type, file = null) { this.text = text; this.type = type; this.file = file; }
}
function _bodyStr(json, pretty = false) {
  return json instanceof RawBody ? json.text : JSON.stringify(json, null, pretty ? 2 : undefined);
}
function _bodyCt(json) {
  return json instanceof RawBody ? json.type : 'application/json';
}

function _buildCurlCommand(method, url, headers, { json, multipart, form } = {}) {
  const escSingle = s => String(s).replace(/'/g, `'\\''`);
  const lines = [`curl -X ${method} '${escSingle(url)}'`];

  for (const [k, v] of Object.entries(headers || {})) {
    lines.push(`  -H '${escSingle(k)}: ${escSingle(v)}'`);
  }

  if (multipart && form) {
    for (const [k, v] of form.entries()) {
      if (v instanceof File) lines.push(`  -F '${escSingle(k)}=@${escSingle(v.name)}'`);
      else lines.push(`  -F '${escSingle(k)}=${escSingle(v)}'`);
    }
  } else if (json !== null && json !== undefined) {
    lines.push(json instanceof RawBody && json.file
      ? `  --data-binary '@${escSingle(json.file.name)}'`
      : `  -d '${escSingle(_bodyStr(json))}'`);
  }

  return lines.join(' \\\n');
}

/**
 * Builds an equivalent JavaScript fetch() snippet
 */
function _buildJsFetch(method, url, headers, { json, multipart, form } = {}) {
  const lines = [];

  if (multipart && form) {
    lines.push(`const formData = new FormData();`);
    for (const [k, v] of form.entries()) {
      if (v instanceof File) lines.push(`formData.append('${k}', /* File */ fileInput.files[0]); // ${v.name}`);
      else lines.push(`formData.append('${k}', ${JSON.stringify(String(v))});`);
    }
    lines.push('');
  }

  lines.push(`const response = await fetch('${url}', {`);
  lines.push(`  method: '${method}',`);
  const hdrEntries = Object.entries(headers || {});
  if (hdrEntries.length) {
    lines.push(`  headers: {`);
    hdrEntries.forEach(([k, v], i) => {
      lines.push(`    ${JSON.stringify(k)}: ${JSON.stringify(String(v))}${i < hdrEntries.length - 1 ? ',' : ''}`);
    });
    lines.push(`  },`);
  }
  if (multipart && form) {
    lines.push(`  body: formData,`);
  } else if (json !== null && json !== undefined) {
    if (json instanceof RawBody) {
      lines.push(`  body: ${JSON.stringify(json.text)},`);
    } else {
      const body = JSON.stringify(json, null, 2).split('\n').map((l, i) => i === 0 ? l : `  ${l}`).join('\n');
      lines.push(`  body: JSON.stringify(${body}),`);
    }
  }
  lines.push(`});`);
  lines.push(``);
  lines.push(`const data = await response.json();`);

  return lines.join('\n');
}

/**
 * Builds an equivalent Python (requests) snippet
 */
function _buildPythonRequests(method, url, headers, { json, multipart, form } = {}) {
  const pyStr = s => `"${String(s).replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`;
  const lines = [`import requests`, ``, `url = ${pyStr(url)}`, ``];

  const hdrEntries = Object.entries(headers || {});
  if (hdrEntries.length) {
    lines.push(`headers = {`);
    hdrEntries.forEach(([k, v], i) => lines.push(`    ${pyStr(k)}: ${pyStr(v)}${i < hdrEntries.length - 1 ? ',' : ''}`));
    lines.push(`}`);
    lines.push('');
  }

  const callArgs = [`url`, `headers=headers`];

  if (multipart && form) {
    const fileEntries = [...form.entries()].filter(([, v]) => v instanceof File);
    const dataEntries  = [...form.entries()].filter(([, v]) => !(v instanceof File));
    if (fileEntries.length) {
      lines.push(`files = {`);
      fileEntries.forEach(([k, v], i) => lines.push(`    ${pyStr(k)}: open(${pyStr(v.name)}, "rb")${i < fileEntries.length - 1 ? ',' : ''}`));
      lines.push(`}`);
      callArgs.push('files=files');
    }
    if (dataEntries.length) {
      lines.push(`data = {`);
      dataEntries.forEach(([k, v], i) => lines.push(`    ${pyStr(k)}: ${pyStr(v)}${i < dataEntries.length - 1 ? ',' : ''}`));
      lines.push(`}`);
      callArgs.push('data=data');
    }
    lines.push('');
  } else if (json !== null && json !== undefined) {
    const body = _bodyStr(json, true).replace(/"""/g, '\\"\\"\\"');
    lines.push(`payload = """${body}"""`);
    callArgs.push('data=payload');
    lines.push('');
  }

  lines.push(`response = requests.request(${pyStr(method)}, ${callArgs.join(', ')})`);
  lines.push(`data = response.json()`);

  return lines.join('\n');
}

/**
 * Builds an equivalent C# (HttpClient) snippet
 */
function _buildCSharpHttpClient(method, url, headers, { json, multipart, form } = {}) {
  const csVerbatim = s => `@"${String(s).replace(/"/g, '""')}"`;
  const lines = [`using var client = new HttpClient();`];

  const hdrEntries = Object.entries(headers || {}).filter(([k]) => k.toLowerCase() !== 'content-type');
  for (const [k, v] of hdrEntries) {
    lines.push(`client.DefaultRequestHeaders.Add(${csVerbatim(k)}, ${csVerbatim(v)});`);
  }
  lines.push('');

  const methodPascal = method.charAt(0).toUpperCase() + method.slice(1).toLowerCase();

  if (multipart && form) {
    lines.push(`using var content = new MultipartFormDataContent();`);
    for (const [k, v] of form.entries()) {
      if (v instanceof File) lines.push(`// content.Add(new ByteArrayContent(fileBytes), ${csVerbatim(k)}, ${csVerbatim(v.name)});`);
      else lines.push(`content.Add(new StringContent(${csVerbatim(v)}), ${csVerbatim(k)});`);
    }
    lines.push('');
    lines.push(`using var response = await client.${['Get', 'Delete'].includes(methodPascal) ? methodPascal : 'PostAsync'}(${csVerbatim(url)}${['Get', 'Delete'].includes(methodPascal) ? '' : ', content'});`);
  } else if (json !== null && json !== undefined) {
    lines.push(`var json = ${csVerbatim(_bodyStr(json, true))};`);
    lines.push(`using var content = new StringContent(json, Encoding.UTF8, "${_bodyCt(json)}");`);
    lines.push('');
    lines.push(`using var response = await client.${methodPascal === 'Put' ? 'PutAsync' : methodPascal === 'Patch' ? 'PatchAsync' : 'PostAsync'}(${csVerbatim(url)}, content);`);
  } else {
    lines.push(`using var response = await client.${methodPascal === 'Delete' ? 'DeleteAsync' : 'GetAsync'}(${csVerbatim(url)});`);
  }

  lines.push('');
  lines.push(`var body = await response.Content.ReadAsStringAsync();`);

  return lines.join('\n');
}

/**
 * Builds an equivalent PowerShell (Invoke-RestMethod) snippet
 */
function _buildPowerShell(method, url, headers, { json, multipart, form } = {}) {
  const psStr = s => `'${String(s).replace(/'/g, "''")}'`;
  const lines = [];

  const hdrEntries = Object.entries(headers || {});
  if (hdrEntries.length) {
    lines.push(`$headers = @{`);
    hdrEntries.forEach(([k, v]) => lines.push(`    ${psStr(k)} = ${psStr(v)}`));
    lines.push(`}`);
    lines.push('');
  }

  const args = [`-Uri ${psStr(url)}`, `-Method ${psStr(method)}`];
  if (hdrEntries.length) args.push('-Headers $headers');

  if (multipart && form) {
    lines.push(`$form = @{`);
    for (const [k, v] of form.entries()) {
      lines.push(v instanceof File
        ? `    ${psStr(k)} = Get-Item ${psStr(v.name)}`
        : `    ${psStr(k)} = ${psStr(v)}`);
    }
    lines.push(`}`);
    lines.push('');
    args.push('-Form $form');
  } else if (json !== null && json !== undefined) {
    lines.push(`$body = @'`);
    lines.push(_bodyStr(json, true));
    lines.push(`'@`);
    lines.push('');
    args.push('-Body $body');
    args.push(`-ContentType '${_bodyCt(json)}'`);
  }

  lines.push(`Invoke-RestMethod ${args.join(' ')}`);

  return lines.join('\n');
}

/**
 * Builds an equivalent Go (net/http) snippet
 */
function _buildGoNetHttp(method, url, headers, { json, multipart, form } = {}) {
  const goStr = s => `"${String(s).replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`;
  const goRaw = s => String(s).includes('`') ? goStr(s) : `\`${s}\``;

  const lines = [
    `package main`,
    ``,
    `import (`,
    `\t"fmt"`,
    `\t"io"`,
    `\t"net/http"`,
  ];

  if (multipart && form) {
    lines.push(`\t"bytes"`, `\t"mime/multipart"`);
  } else if (json !== null && json !== undefined) {
    lines.push(`\t"strings"`);
  }
  lines.push(`)`, ``, `func main() {`, `\turl := ${goStr(url)}`, ``);

  if (multipart && form) {
    lines.push(`\tvar buf bytes.Buffer`);
    lines.push(`\twriter := multipart.NewWriter(&buf)`);
    for (const [k, v] of form.entries()) {
      if (v instanceof File) {
        lines.push(`\t// part, _ := writer.CreateFormFile(${goStr(k)}, ${goStr(v.name)})`);
        lines.push(`\t// io.Copy(part, file) // open and copy the file into part`);
      } else {
        lines.push(`\twriter.WriteField(${goStr(k)}, ${goStr(v)})`);
      }
    }
    lines.push(`\twriter.Close()`, ``);
    lines.push(`\treq, err := http.NewRequest(${goStr(method)}, url, &buf)`);
    lines.push(`\tif err != nil {`, `\t\tpanic(err)`, `\t}`, ``);
    lines.push(`\treq.Header.Set("Content-Type", writer.FormDataContentType())`);
  } else if (json !== null && json !== undefined) {
    lines.push(`\tbody := strings.NewReader(${goRaw(_bodyStr(json, true))})`, ``);
    lines.push(`\treq, err := http.NewRequest(${goStr(method)}, url, body)`);
    lines.push(`\tif err != nil {`, `\t\tpanic(err)`, `\t}`, ``);
  } else {
    lines.push(`\treq, err := http.NewRequest(${goStr(method)}, url, nil)`);
    lines.push(`\tif err != nil {`, `\t\tpanic(err)`, `\t}`, ``);
  }

  for (const [k, v] of Object.entries(headers || {})) {
    lines.push(`\treq.Header.Set(${goStr(k)}, ${goStr(v)})`);
  }

  lines.push(
    ``,
    `\tres, err := http.DefaultClient.Do(req)`,
    `\tif err != nil {`,
    `\t\tpanic(err)`,
    `\t}`,
    `\tdefer res.Body.Close()`,
    ``,
    `\trespBody, err := io.ReadAll(res.Body)`,
    `\tif err != nil {`,
    `\t\tpanic(err)`,
    `\t}`,
    `\tfmt.Println(string(respBody))`,
    `}`,
  );

  return lines.join('\n');
}

/**
 * Builds the list of response headers — neutral rows in the code-block
 * style; each value can be copied on hover, plus "Copy all".
 */
function _responseHeadersHtml(entries) {
  if (!entries.length) return '';
  return `
    <div class="f-code resp-hdr-list">
      <div class="f-code-actions">${copyPillHtml('copyAllHeadersBtn', 'Copy all')}</div>
      ${entries.map(([k, v], i) => `
        <div class="resp-hdr-row">
          <span class="resp-hdr-key">${escapeHtml(k)}</span>
          <span class="resp-hdr-val">${escapeHtml(v)}</span>
          <button type="button" class="f-ico resp-hdr-copy" data-hdr-idx="${i}" aria-label="Copy ${escapeHtml(k)}" data-tooltip="Copy value">${ICON_COPY}</button>
        </div>`).join('')}
    </div>`;
}

function _renderResponseHeaders(entries) {
  const content = document.getElementById('responseHeadersContent');
  const count   = document.getElementById('responseHeadersCount');
  if (!content) return;
  content.innerHTML = _responseHeadersHtml(entries || []);
  if (count) count.textContent = entries?.length ? `(${entries.length})` : '';
  document.getElementById('copyAllHeadersBtn')?.addEventListener('click', e =>
    flashCopied(e.currentTarget, entries.map(([k, v]) => `${k}: ${v}`).join('\n')));
  content.querySelectorAll('.resp-hdr-copy').forEach(btn => btn.addEventListener('click', () =>
    copyToClipboard(entries[Number(btn.dataset.hdrIdx)][1], 'Value copied')));
}

/**
 * Checks required path/query/header parameters and required
 * top-level body fields before sending. Returns the first
 * invalid element (for scroll/focus) and a message for the toast.
 */
function _validateRequiredFields(ep, json) {
  _clearInvalid();

  for (const par of ep.parameters || []) {
    if (!par.required) continue;
    const el = document.getElementById(paramId(par.name, par.in));
    if (el && el.type !== 'file' && el.value === '') {
      _markInvalid(el, `Enter a value for ${par.name}`);
      return { el, message: `Fill in the required parameter "${par.name}"` };
    }
  }

  // Form-shaped bodies (multipart / urlencoded): check the cards themselves
  const mp = document.getElementById('mpCardsView');
  let req = _currentBodySchema?.required || [];
  if (mp) {
    const pick = _pickBodyContent(ep.requestBody);
    req = (pick?.schema && resolveSchema(pick.schema, apiSpec.components)?.required) || [];
    for (const name of req) {
      /* the top-level card only: a nested field with the same name is not this one */
      const el = mp.querySelector(`:scope > .tc-prop-row[data-tc-name="${CSS.escape(name)}"] [data-tc-field]`);
      if (!el) continue;
      const empty = el.type === 'file' ? !el.files.length : el.value === '';
      if (empty) {
        _markInvalid(el, el.type === 'file' ? 'Choose a file' : `Enter a value for ${name}`);
        return { el: el.closest('.fz') || el, message: `Fill in the required field "${name}"` };
      }
    }
    return {};
  }
  if (!req.length) return {};

  if (json && typeof json === 'object' && !Array.isArray(json)) {
    const missing = req.filter(name => {
      const v = json[name];
      return v === undefined || v === null || v === '';
    });
    if (missing.length) {
      // Fields mode visible: point at the first empty card; else at the JSON editor
      const cards = document.getElementById('bodyCardsView');
      const field = cards && cards.offsetParent !== null
        ? cards.querySelector(`[data-tc-field="${CSS.escape(missing[0])}"]`) : null;
      if (field) {
        _markInvalid(field, `Enter a value for ${missing[0]}`);
        return { el: field, message: `Fill in the required request body fields: ${missing.join(', ')}` };
      }
      const ta = document.getElementById('requestBody');
      ta?.classList.add('tc-input-invalid');
      return { el: ta, message: `Fill in the required request body fields: ${missing.join(', ')}` };
    }
  }

  return {};
}

/* Red outline + a short message under the control (design: N_RequestFields) */
function _markInvalid(el, msg) {
  const shown = el.closest('.fz') || el.closest('.tc-select-wrap, .tc-number-wrap, .tc-date-wrap, .tc-password-wrap') || el;
  shown.classList.add('tc-input-invalid');
  if (el !== shown) el.classList.add('tc-input-invalid');
  const host = shown.parentElement;
  if (host && !host.querySelector(':scope > .tc-field-err')) {
    const d = document.createElement('div');
    d.className = 'tc-field-err';
    d.textContent = msg;
    shown.after(d);
  }
}
function _clearInvalid(scope = document) {
  scope.querySelectorAll('.tc-input-invalid').forEach(el => el.classList.remove('tc-input-invalid'));
  scope.querySelectorAll('.tc-field-err').forEach(el => el.remove());
}

/**
 * Collects the current form state (params, headers, body) for the open
 * endpoint into a request snapshot — shared by the live code preview
 * and the actual send. Returns null if there's nothing to build (no
 * endpoint open) or { error: 'invalid-json' } if the body doesn't parse.
 */
function _buildRequestSnapshot(ep) {
  if (!ep || !currentEndpointKey) return null;

  const env        = getCurrentEnv();
  const query      = {};
  const pathParams = {};

  // Merge order: global → environment → endpoint custom → auth → OpenAPI header params.
  const headers = {
    ...resolveCustomHeaders(getGlobalHeadersConfig(), 'gh-'),
    ...(typeof getCurrentEnvironmentHeaders === 'function'
      ? Object.fromEntries(getCurrentEnvironmentHeaders().filter(h => h && h.name).map(h => [h.name, h.value ?? '']))
      : {}),
    ...resolveCustomHeaders(getEndpointHeadersConfig(currentEndpointKey), 'eh-'),
  };
  applyAuthToRequest(ep, headers, query);

  let multipart = false;
  let json      = null;
  let form      = null;

  // Collect params
  for (const par of ep.parameters || []) {
    const el = document.getElementById(paramId(par.name, par.in));
    if (!el || el.type === 'file') continue;
    let v = el.value;
    if (el.type === 'datetime-local' && v) v = v.length === 16 ? v + ':00' : v;
    if (el.dataset.array && par.in === 'query') {
      query[par.name] = v.split(',').map(x => x.trim()).filter(Boolean);
      continue;
    }
    if (par.in === 'query')  query[par.name]   = v;
    if (par.in === 'header' && v !== '') headers[par.name] = v;  // overrides custom headers
    if (par.in === 'path')   pathParams[par.name] = v;
  }

  // Body
  if (ep.requestBody) {
    const pick = _pickBodyContent(ep.requestBody);
    const mpContainer = document.getElementById('mpCardsView');
    if (pick?.kind === 'multipart') {
      multipart = true;
      form = new FormData();
      if (mpContainer) {
        collectFormFields(resolveSchema(pick.schema, apiSpec.components), mpContainer, (k, v) => form.append(k, v));
      }
    } else if (pick?.kind === 'urlencoded') {
      const usp = new URLSearchParams();
      if (mpContainer) {
        collectFormFields(resolveSchema(pick.schema, apiSpec.components), mpContainer,
          (k, v) => { if (!(v instanceof File)) usp.append(k, v); });
      }
      json = new RawBody(usp.toString(), pick.ct);
    } else if (pick?.kind === 'text') {
      const ta = document.getElementById('requestTextBody');
      if (ta && ta.value !== '') json = new RawBody(ta.value, pick.ct);
    } else if (pick?.kind === 'binary') {
      const file = document.getElementById('requestFileBody')?.files?.[0];
      if (file) json = new RawBody(`<${file.name}>`, pick.ct, file);
    } else {
      const ta = document.getElementById('requestBody');
      if (ta?.value) {
        try { json = JSON.parse(ta.value); }
        catch { return { error: 'invalid-json' }; }
      }
      if (json !== null && pick?.ct) headers['Content-Type'] = pick.ct;
    }
  }

  // Build URL
  const qp = new URLSearchParams();
  for (const [k, v] of Object.entries(query)) {
    if (Array.isArray(v)) v.forEach(x => qp.append(k, x));
    else if (v !== '') qp.append(k, v);
  }
  let url = `${env.baseUrl}${currentEndpointKey.split(' ')[1]}`;
  for (const [k, v] of Object.entries(pathParams)) {
    url = url.replace(`{${k}}`, encodeURIComponent(v));
  }
  if (qp.toString()) url += `?${qp.toString()}`;

  const method = currentEndpointKey.split(' ')[0].toUpperCase();

  return {
    method, url,
    headers: json !== null && json !== undefined ? { ...headers, 'Content-Type': headers['Content-Type'] || _bodyCt(json) } : headers,
    json, multipart, form,
  };
}

/**
 * Refreshes the code preview from the current form state, without
 * sending anything — called on endpoint open and on every relevant
 * input change, so the snippet is useful before hitting Execute too.
 * Silently no-ops on invalid JSON (the body's still being typed).
 */
function _updateCodegenPreview() {
  const snapshot = _buildRequestSnapshot(currentEndpointData);
  if (!snapshot || snapshot.error) return;
  _lastRequestSnapshot = snapshot;
  _renderCodegen();
  document.getElementById('codegenBlock')?.classList.remove('hidden');
}

/**
 * Sends the HTTP request for the selected endpoint
 */
async function sendRequest() {
  if (!currentEndpointData) return;

  const ep  = currentEndpointData;
  const btn = document.getElementById('executeRequestBtn');
  const origHTML = btn.innerHTML;

  btn.disabled  = true;
  btn.innerHTML = '<svg class="h-5 w-5 animate-spin" fill="none" viewBox="0 0 24 24" stroke="currentColor"><circle cx="12" cy="12" r="10" stroke-width="4" stroke-opacity=".3"/><path d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 6.627 5.373 12 12 12v-4c-3.314 0-6-2.686-6-6z" fill="currentColor"/></svg>';

  const snapshot = _buildRequestSnapshot(ep);
  if (snapshot?.error === 'invalid-json') {
    showToast('Invalid JSON in request body', 'error');
    btn.innerHTML = origHTML; btn.disabled = false;
    return;
  }
  const { method, url, headers, json, multipart, form } = snapshot;

  // Validate required fields before sending
  const invalid = _validateRequiredFields(ep, json);
  if (invalid.el) {
    showToast(invalid.message, 'error');
    invalid.el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    invalid.el.focus?.();
    btn.innerHTML = origHTML; btn.disabled = false;
    return;
  }

  /* Refresh the code snapshot right before sending — it reflects the
     request itself, not the result, so we show it even on a network error */
  _lastRequestSnapshot = snapshot;
  _renderCodegen();
  document.getElementById('codegenBlock')?.classList.remove('hidden');

  const t0 = performance.now();

  try {
    const opts = { method };

    if (multipart) {
      opts.body = form;
      // Headers for multipart are set automatically by the browser (including boundary)
      if (Object.keys(headers).length) opts.headers = headers;
    } else if (json !== null && json !== undefined) {
      opts.headers = { ...headers, 'Content-Type': headers['Content-Type'] || _bodyCt(json) };
      opts.body = json instanceof RawBody && json.file ? json.file : _bodyStr(json);
    } else {
      opts.headers = headers;
    }

    const res    = await fetch(url, opts);
    const durMs  = Math.round(performance.now() - t0);
    const ct     = res.headers.get('content-type');
    const resHeaders = [...res.headers.entries()];
    const disp     = res.headers.get('content-disposition') || '';
    const fileName = (disp.match(/filename\*?=(?:UTF-8'')?"?([^";]+)"?/i) || [])[1] || null;
    const info     = { status: res.status, text: res.statusText || HTTP_REASON[res.status] || '', ms: durMs, ct: ct || '', error: false, headers: resHeaders, fileName };
    const isJson   = /[/+]json\b/i.test(ct || '');

    if (_isBinaryCt(ct || '') && res.status !== 204) {
      // Images are previewed (as a data URL, so the preview survives a reload); other binaries get a summary
      const blob    = await res.blob();
      const summary = `Binary response · ${(ct || '').split(';')[0]} · ${_fmtBytes(blob.size)}`;
      let html = `<div class="resp-bin">${escapeHtml(summary)}</div>`;
      if ((ct || '').startsWith('image/') && blob.size <= 2 * 1048576) {
        const dataUrl = await new Promise(r => { const fr = new FileReader(); fr.onload = () => r(fr.result); fr.readAsDataURL(blob); });
        html = `<div class="resp-img-wrap"><img class="resp-img" src="${escapeHtml(dataUrl)}" alt="Response image"></div>${html}`;
      }
      _showActualResponse({ ...info, binary: true }, summary, html, blob);
    } else {
      let body = await res.text();
      if (isJson && body) { try { body = safeJsonStringify(JSON.parse(body)); } catch { /* keep the raw text */ } }
      _showActualResponse(info, body, isJson ? highlightJson(body) : escapeHtml(body));
    }

  } catch (err) {
    const durMs = Math.round(performance.now() - t0);
    _showActualResponse({ status: 0, text: '', ms: durMs, ct: '', error: true, headers: [] }, err.message, escapeHtml(err.message));

  } finally {
    btn.innerHTML = origHTML;
    btn.disabled  = false;
  }
}

/* Puts a received response (or a network error) into the Response card */
function _showActualResponse(info, rawBody, bodyHtml, blob = null) {
  const rb = document.getElementById('responseBlock');
  const rc = document.getElementById('responseContent');
  if (!rb || !rc) return;
  const lines = String(rawBody).split('\n').length;
  const metaAttrs = `data-status="${info.status}" data-text="${escapeHtml(info.text)}" data-ms="${info.ms}" data-ct="${escapeHtml(info.ct)}" data-error="${info.error ? 1 : 0}" data-headers="${escapeHtml(JSON.stringify(info.headers))}"`;
  rc.className = 'response-block f-code';
  rc.innerHTML = `
    <span class="resp-meta-data" hidden ${metaAttrs}></span>
    ${!info.binary && !info.error && rawBody === '' ? `<div class="resp-bin">Empty body</div>` : `
    <div class="f-code-actions">${info.binary ? '' : copyPillHtml('copyResponseBtn')}${info.error ? '' : downloadPillHtml('downloadResponseBtn', _extForCt(info.ct))}</div>
    ${info.binary ? bodyHtml : _foldableHtml(`<pre class="code-pre${info.error ? ' resp-error-text' : ''}">${bodyHtml}</pre>`, lines)}`}`;
  rb.classList.remove('hidden');
  _respState.actual = info;
  _respState.selected = 'actual';
  _renderResponseHeaders(info.headers);
  _renderResponseView();
  bindResponseActions(rawBody, { blob, ct: info.ct, fileName: info.fileName });
  saveEndpointState();
  scrollToResponse(document.getElementById('responseSection') || rb);
}

/* ── Wires the Copy / Download buttons to the received response ── */
function bindResponseActions(rawBody, { blob = null, ct = 'application/json', fileName = null } = {}) {
  const copyBtn = document.getElementById('copyResponseBtn');
  const dlBtn   = document.getElementById('downloadResponseBtn');

  if (copyBtn) {
    copyBtn.onclick = () => flashCopied(copyBtn, rawBody);
  }

  if (dlBtn) {
    dlBtn.onclick = () => {
      const parts    = currentEndpointKey.split(' ');
      const method   = parts[0];
      const path     = (parts[1] || '').replace(/\//g, '-').replace(/[{}]/g, '').replace(/^-/, '');
      const filename = fileName || `response-${method}-${path}.${_extForCt(ct)}`;
      const data     = blob || new Blob([rawBody], { type: (ct || 'application/json').split(';')[0] });
      const url      = URL.createObjectURL(data);
      const a        = Object.assign(document.createElement('a'), { href: url, download: filename });
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    };
  }
}

/**
 * Smoothly scrolls to the response block, accounting for the fixed header height
 */
function scrollToResponse(el) {
  setTimeout(() => {
    const headerH = 52 + 16;
    const top = el.getBoundingClientRect().top + window.scrollY - headerH;
    window.scrollTo({ top: Math.max(0, top), behavior: 'smooth' });
  }, 50);
}
