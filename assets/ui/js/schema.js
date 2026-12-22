/* ════════════════════════════════════════
   schema.js — endpoint schema viewer
   in pseudo-JSON format with highlighting
   ════════════════════════════════════════ */

/* ── Recursive $ref resolution ── */
/* Normalises the shapes different generators emit into one form the UI
   understands: OpenAPI 3.1 type arrays (["string","null"]), enums without a
   type or with a null member (ASP.NET nullable enums), → { type, enum, nullable } */
function normalizeSchemaShape(schema) {
  if (!schema || typeof schema !== 'object') return schema;
  const s = { ...schema };
  if (Array.isArray(s.type)) {
    if (s.type.includes('null')) s.nullable = true;
    s.type = s.type.find(t => t !== 'null');
  }
  if (Array.isArray(s.enum)) {
    if (s.enum.some(v => v === null)) { s.nullable = true; s.enum = s.enum.filter(v => v !== null); }
    if (!s.type && s.enum.length) {
      const v = s.enum[0];
      s.type = typeof v === 'boolean' ? 'boolean'
             : typeof v === 'number' ? (s.enum.every(Number.isInteger) ? 'integer' : 'number')
             : 'string';
    }
    if (s.default === null) delete s.default;
  }
  return s;
}

/* OpenAPI 3.1+ (ASP.NET Core 10 and later) writes a nullable object as
   oneOf: [{ type: 'null' }, { $ref }]. Rewrites such unions once, on load, into
   the { $ref, nullable: true } form the rest of the UI already understands. */
function normalizeSpec(spec) {
  const isNull = v => v && typeof v === 'object' && !v.$ref && (v.type === 'null' || (Array.isArray(v.type) && v.type.length === 1 && v.type[0] === 'null'));
  const seen = new WeakSet();
  const walk = node => {
    if (!node || typeof node !== 'object' || seen.has(node)) return node;
    seen.add(node);
    if (Array.isArray(node)) { for (let i = 0; i < node.length; i++) node[i] = walk(node[i]); return node; }
    for (const k of Object.keys(node)) node[k] = walk(node[k]);
    for (const key of ['oneOf', 'anyOf']) {
      const vs = node[key];
      if (!Array.isArray(vs) || !vs.some(isNull)) continue;
      const rest = vs.filter(v => !isNull(v));
      node.nullable = true;
      if (rest.length === 1 && !node.discriminator && !node.properties) {
        delete node[key];
        const { description, ...only } = rest[0];
        for (const [k, v] of Object.entries(only)) if (!(k in node)) node[k] = v;
        if (description && !node.description) node.description = description;
      } else if (rest.length) node[key] = rest;
    }
    return node;
  };
  return walk(spec);
}

/* Keywords written next to a $ref (allowed since OpenAPI 3.1: default, example, description…) */
const _refSiblings = schema => { const { $ref, ...rest } = schema; return rest; };

/* Name of the discriminator value for a variant ($ref) of a oneOf/anyOf */
function _variantKey(schema, variant, idx) {
  const map = schema.discriminator?.mapping || {};
  const hit = Object.entries(map).find(([, ref]) => ref === variant?.$ref);
  if (hit) return hit[0];
  return variant?.$ref ? variant.$ref.split('/').pop() : `Option ${idx + 1}`;
}

function resolveSchema(schema, components, visited = new Set()) {
  if (!schema) return {};
  if (schema.$ref) {
    const name = schema.$ref.replace('#/components/schemas/', '');
    if (visited.has(name)) return { _circular: true, _name: name };
    const ref = components?.schemas?.[name];
    if (!ref) return {};
    const next = new Set(visited);
    next.add(name);
    return Object.assign(resolveSchema(ref, components, next), _refSiblings(schema));
  }
  if (schema.allOf) {
    // Outer properties/required (e.g. ASP.NET multipart forms put "required" next to allOf) are kept too
    const { allOf, ...outer } = schema;
    let merged = { properties: {}, required: [...(outer.required || [])] };
    for (const s of [...allOf, ...(outer.properties ? [{ properties: outer.properties }] : [])]) {
      const r = resolveSchema(s, components, visited);
      Object.assign(merged, r, { properties: merged.properties, required: merged.required });
      if (r.properties) Object.assign(merged.properties, r.properties);
      if (r.required)   merged.required = [...merged.required, ...r.required];
    }
    merged.required = [...new Set(merged.required)];
    if (!Object.keys(merged.properties).length) delete merged.properties;
    else merged.type = 'object';
    if (!merged.required.length) delete merged.required;
    if (outer.description) merged.description = outer.description;
    return merged;
  }
  const variants = schema.oneOf || schema.anyOf;
  if (variants?.length && !schema.properties) {
    // Polymorphic: edit as the first variant; the discriminator lists every variant
    const first = resolveSchema(variants[0], components, visited);
    const prop  = schema.discriminator?.propertyName;
    if (prop) {
      const keys = variants.map((v, i) => _variantKey(schema, v, i));
      first.properties = { [prop]: { type: 'string', enum: keys, description: 'Variant — switch to JSON to fill another variant’s fields' }, ...(first.properties || {}) };
      first.required = [...new Set([prop, ...(first.required || [])])];
    }
    first._variants = variants.map((v, i) => _variantKey(schema, v, i));
    if (schema.description) first.description = schema.description;
    return first;
  }
  const result = normalizeSchemaShape(schema);
  if (schema.properties) {
    result.properties = {};
    for (const [k, v] of Object.entries(schema.properties)) {
      result.properties[k] = resolveSchema(v, components, visited);
    }
  }
  if (schema.items) result.items = resolveSchema(schema.items, components, visited);
  if (schema.additionalProperties && typeof schema.additionalProperties === 'object') {
    result.additionalProperties = resolveSchema(schema.additionalProperties, components, visited);
  }
  return result;
}

/* ── Helpers ── */
function esc(s) {
  return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

const SCHEMA_VIEW_KEY = 'folio_schema_view';
function getSchemaView() { return localStorage.getItem(SCHEMA_VIEW_KEY) === 'table' ? 'table' : 'schema'; }

const PJ_TYPE = { string: 'pj-ts', integer: 'pj-tn', number: 'pj-tn', boolean: 'pj-tb', object: 'pj-to', array: 'pj-ta' };
const PJ_CHEV = '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>';

/* One level of dereferencing: follows $ref / merges allOf, remembers the ref name */
function shallowSchema(schema, depthGuard = 0) {
  if (!schema || depthGuard > 20) return { s: {}, ref: null };
  const comps = apiSpec?.components?.schemas || {};
  if (schema.$ref) {
    const name = schema.$ref.replace('#/components/schemas/', '');
    const inner = shallowSchema(comps[name] || {}, depthGuard + 1);
    return { s: { ...inner.s, ..._refSiblings(schema) }, ref: name };
  }
  if (schema.allOf) {
    const merged = { properties: {}, required: [] };
    let ref = null;
    for (const part of schema.allOf) {
      const r = shallowSchema(part, depthGuard + 1);
      if (r.ref && schema.allOf.length === 1) ref = r.ref;
      Object.assign(merged, { ...r.s, properties: merged.properties, required: merged.required });
      if (r.s.properties) Object.assign(merged.properties, r.s.properties);
      if (r.s.required) merged.required.push(...r.s.required);
    }
    for (const k of ['description', 'nullable', 'default']) if (k in schema) merged[k] = schema[k];
    if (!Object.keys(merged.properties).length) delete merged.properties;
    return { s: merged, ref };
  }
  return { s: normalizeSchemaShape(schema), ref: null };
}

const _variantsOf = s => (!s.properties && (s.oneOf || s.anyOf)) || null;

/* oneOf / anyOf rendered as alternative blocks, tagged with the discriminator value */
function _pjVariants(s, visited) {
  const vs   = _variantsOf(s);
  const prop = s.discriminator?.propertyName;
  return vs.map((v, i) => {
    const r     = shallowSchema(v);
    const tag   = prop ? ` <span class="pj-desc">// ${esc(prop)} = "${esc(_variantKey(s, v, i))}"</span>` : '';
    const label = r.ref ? `${_refLink(r.ref)} ` : '';
    const vis   = r.ref ? new Set([...visited, r.ref]) : visited;
    if (r.s.properties) {
      return `<div class="pj-blk">
        ${_pjLine(0, `${label}<span class="pj-brace">{</span><span class="pj-fold-dots">…}</span>${tag}`, true)}
        <div class="pj-kids">${_pjObjectBody(r.s, vis)}</div>
        ${_pjLine(0, '<span class="pj-brace">}</span>')}
      </div>`;
    }
    return _pjLine(0, `${label || _scalarType(r.s)}${tag}`);
  }).join(_pjLine(0, '<span class="pj-bar">|</span>'));
}

function _variantsInline(s) {
  return _variantsOf(s).map(v => { const r = shallowSchema(v); return r.ref ? _refLink(r.ref) : _scalarType(r.s); })
    .join('<span class="pj-bar"> | </span>');
}

function _schemaKind(s) {
  if (s.type === 'array' || s.items) return 'array';
  if (s.properties || s.type === 'object' || s.additionalProperties) return 'object';
  return 'scalar';
}

function _scalarType(s) {
  const t = s.type || (s.enum ? 'string' : 'any');
  return `<span class="${PJ_TYPE[t] || 'pj-tu'}">${esc(t)}</span>`;
}

function _refLink(name) {
  return `<button type="button" class="pj-link" data-model="${esc(name)}">${esc(name)}</button>`;
}

/* Inline extras for a scalar: (format) = default "enum" | "values" | null  // description */
function _pjExtras(s) {
  let out = '';
  if (s.format) out += ` <span class="pj-fmt">(${esc(s.format)})</span>`;
  if (s.enum?.length) out += ' ' + s.enum.map(v => `<span class="pj-ev">${esc(v === null ? 'null' : JSON.stringify(v))}</span>`).join('<span class="pj-bar"> | </span>');
  if (s.nullable) out += '<span class="pj-bar"> | </span><span class="pj-null">null</span>';
  if ('default' in s) out += ` <span class="pj-bar">=</span> <span class="pj-dflt">${esc(JSON.stringify(s.default))}</span>`;
  return out;
}
const _pjDesc = s => s.description ? `<span class="pj-desc">  // ${esc(String(s.description).split('\n')[0])}</span>` : '';

/* ── Schema (pseudo-JSON) view ── */
function _pjLine(depth, inner, foldable) {
  return `<div class="pj-l">${foldable ? `<button type="button" class="pj-ch" aria-label="Collapse">${PJ_CHEV}</button>` : '<span class="pj-ch0"></span>'}<span class="pj-t">${inner}</span></div>`;
}

function _pjObjectBody(s, visited) {
  const props = s.properties || {};
  const keys = Object.keys(props);
  const req = s.required || [];
  // narrow screens: cap the alignment column so long keys don't push every type off-screen
  const cap = window.matchMedia?.('(max-width: 600px)').matches ? 15 : Infinity;
  const w = Math.min(cap, Math.max(0, ...keys.map(k => k.length + 3)));
  return keys.map(k => _pjNode(k, props[k], req.includes(k), visited, w)).join('')
    + (s.additionalProperties && typeof s.additionalProperties === 'object'
      ? _pjNode('[key: string]', s.additionalProperties, false, visited, w, true) : '');
}

function _pjNode(key, schema, required, visited, w = 0, rawKey = false) {
  const { s, ref } = shallowSchema(schema);
  const keyHtml = key === null ? '' :
    (rawKey ? `<span class="pj-key">${esc(key)}</span>` : `<span class="pj-key">"${esc(key)}"</span>`) +
    `<span class="pj-colon">:</span>${' '.repeat(Math.max(1, w - key.length - (rawKey ? 0 : 2)))}`;
  const star = required ? ' <span class="pj-req">*</span>' : '';
  const kind = _schemaKind(s);

  if (ref && visited.has(ref)) {
    return _pjLine(0, `${keyHtml}${_refLink(ref)}${star} <span class="pj-desc">// circular</span>`);
  }
  const vis = ref ? new Set([...visited, ref]) : visited;

  if (_variantsOf(s)) {
    return _pjLine(0, `${keyHtml}${ref ? _refLink(ref) + ' <span class="pj-desc">=</span> ' : ''}${_variantsInline(s)}${star}${s.nullable ? '<span class="pj-bar"> | </span><span class="pj-null">null</span>' : ''}${_pjDesc(s)}`);
  }

  if (kind === 'array') {
    const it = shallowSchema(s.items || {});
    const itKind = _schemaKind(it.s);
    if (itKind === 'object' && (it.s.properties || it.s.additionalProperties) && !(it.ref && vis.has(it.ref))) {
      const label = it.ref ? `${_refLink(it.ref)}<span class="pj-ta">[ ]</span>` : '';
      const vis2 = it.ref ? new Set([...vis, it.ref]) : vis;
      return `<div class="pj-blk">
        ${_pjLine(0, `${keyHtml}${label}${star}${label || star ? ' ' : ''}<span class="pj-brace">[ {</span><span class="pj-fold-dots">…} ]</span>${_pjDesc(s)}`, true)}
        <div class="pj-kids">${_pjObjectBody(it.s, vis2)}</div>
        ${_pjLine(0, '<span class="pj-brace">} ]</span>')}
      </div>`;
    }
    const itLabel = it.ref ? _refLink(it.ref) : _scalarType(it.s);
    return _pjLine(0, `${keyHtml}${itLabel}<span class="pj-ta">[ ]</span>${star}${it.ref ? '' : _pjExtras({ ...it.s, nullable: s.nullable })}${_pjDesc(s)}`);
  }

  if (kind === 'object' && (s.properties || (s.additionalProperties && typeof s.additionalProperties === 'object'))) {
    const label = ref ? _refLink(ref) : '';
    return `<div class="pj-blk">
      ${_pjLine(0, `${keyHtml}${label}${star}${s.nullable ? `${label ? '' : '<span class="pj-to">object</span>'}<span class="pj-bar"> | </span><span class="pj-null">null</span> ` : (label || star ? ' ' : '')}<span class="pj-brace">{</span><span class="pj-fold-dots">…}</span>${_pjDesc(s)}`, true)}
      <div class="pj-kids">${_pjObjectBody(s, vis)}</div>
      ${_pjLine(0, '<span class="pj-brace">}</span>')}
    </div>`;
  }

  const typeHtml = ref && kind === 'scalar' && s.enum ? `${_refLink(ref)}` : _scalarType(s);
  return _pjLine(0, `${keyHtml}${typeHtml}${star}${_pjExtras(s)}${_pjDesc(s)}`);
}

function renderPjSchema(schema, rootRef) {
  const { s } = shallowSchema(schema);
  const vis = new Set(rootRef ? [rootRef] : []);
  if (_variantsOf(s)) {
    const n = _variantsOf(s).length;
    const word = s.oneOf ? 'one of' : 'any of';
    const disc = s.discriminator?.propertyName ? `, chosen by <span class="pj-key">"${esc(s.discriminator.propertyName)}"</span>` : '';
    return `<div class="pj-tree">
      ${_pjLine(0, `<span class="pj-desc">// ${word} ${n} variants${disc}</span>`)}
      ${_pjVariants(s, vis)}
    </div>`;
  }
  if (_schemaKind(s) === 'object' && (s.properties || s.additionalProperties)) {
    return `<div class="pj-tree"><div class="pj-blk pj-root">
      ${_pjLine(0, '<span class="pj-brace">{</span>')}
      <div class="pj-kids">${_pjObjectBody(s, vis)}</div>
      ${_pjLine(0, '<span class="pj-brace">}</span>')}
    </div></div>`;
  }
  return `<div class="pj-tree">${_pjNode(null, schema, false, vis)}</div>`;
}

/* ── Table view ── */
function _ptChips(s) {
  let out = '';
  if (s.enum?.length) out += s.enum.map(v => `<span class="pt-ch en">${esc(v === null ? 'null' : String(v))}</span>`).join('');
  if ('default' in s) out += `<span class="pt-ch df">default ${esc(JSON.stringify(s.default))}</span>`;
  if (s.nullable) out += '<span class="pt-ch nl">nullable</span>';
  if (s.format) out += `<span class="pt-ch">${esc(s.format)}</span>`;
  for (const [k, l] of [['minLength', 'min length'], ['maxLength', 'max length'], ['minimum', 'min'], ['maximum', 'max'], ['pattern', 'pattern']])
    if (k in s) out += `<span class="pt-ch">${l} ${esc(String(s[k]))}</span>`;
  return out;
}

function _ptRows(s, depth, visited) {
  const props = s.properties || {};
  const req = s.required || [];
  return Object.keys(props).map(k => _ptRow(k, props[k], req.includes(k), depth, visited)).join('');
}

function _ptRow(name, schema, required, depth, visited) {
  const { s, ref } = shallowSchema(schema);
  const kind = _schemaKind(s);
  let typeHtml, child = null, vis = visited;
  if (_variantsOf(s)) {
    typeHtml = _variantsInline(s);
  } else if (kind === 'array') {
    const it = shallowSchema(s.items || {});
    typeHtml = (it.ref ? _refLink(it.ref) : _scalarType(it.s)) + '<span class="pj-ta">[ ]</span>';
    if (_schemaKind(it.s) === 'object' && it.s.properties && !(it.ref && visited.has(it.ref))) {
      vis = it.ref ? new Set([...visited, it.ref]) : visited; child = it.s;
    }
  } else if (kind === 'object') {
    typeHtml = ref ? _refLink(ref) : '<span class="pj-to">object</span>';
    if (s.properties && !(ref && visited.has(ref))) { vis = ref ? new Set([...visited, ref]) : visited; child = s; }
  } else {
    typeHtml = ref && s.enum ? _refLink(ref) : _scalarType(s);
  }
  const d = Math.min(depth, 4);
  const kids = child ? _ptRows(child, depth + 1, vis) : '';
  return `<div class="pt-grp">
    <div class="pt-row${d ? ' d' + d : ''}">
      <div class="pt-fn" style="padding-left:${depth * 18}px">${child ? `<button type="button" class="pj-ch pt-ch-btn" aria-label="Collapse">${PJ_CHEV}</button>` : '<span class="pj-ch0"></span>'}<span>${esc(name)}</span>${required ? '<span class="pj-req">*</span>' : ''}</div>
      <div class="pt-ty">${typeHtml}</div>
      <div class="pt-det">${_ptChips(s)}${s.description ? `<div class="pt-fd">${esc(s.description)}</div>` : ''}</div>
    </div>
    ${kids ? `<div class="pj-kids pt-kids">${kids}</div>` : ''}
  </div>`;
}

function renderPtSchema(schema, rootRef) {
  const { s } = shallowSchema(schema);
  const vis = new Set(rootRef ? [rootRef] : []);
  let body;
  if (_variantsOf(s)) {
    const prop = s.discriminator?.propertyName;
    body = _variantsOf(s).map((v, i) => {
      const r = shallowSchema(v);
      const label = prop ? `${esc(prop)} = "${esc(_variantKey(s, v, i))}"` : `Variant ${i + 1}`;
      return `<div class="pt-row pt-variant"><div class="pt-fn"><span class="pj-ch0"></span><span>${label}</span></div><div class="pt-ty">${r.ref ? _refLink(r.ref) : _scalarType(r.s)}</div><div class="pt-det"><span class="pt-ch">${s.oneOf ? 'one of' : 'any of'}</span></div></div>`
        + (r.s.properties ? _ptRows(r.s, 1, r.ref ? new Set([...vis, r.ref]) : vis) : '');
    }).join('');
  } else if (_schemaKind(s) === 'object' && s.properties) body = _ptRows(s, 0, vis);
  else if (_schemaKind(s) === 'array') body = _ptRow('[ ]', schema, false, 0, vis);
  else body = `<div class="pt-row"><div class="pt-fn"><span class="pj-ch0"></span>value</div><div class="pt-ty">${_scalarType(s)}</div><div class="pt-det">${_ptChips(s)}</div></div>`;
  return `<div class="pt-tbl"><div class="pt-th"><span>Field</span><span>Type</span><span>Details</span></div>${body || '<div class="pt-row"><div class="pt-fd">No properties</div></div>'}</div>`;
}

function renderSchemaView(schema, rootRef) {
  return getSchemaView() === 'table' ? renderPtSchema(schema, rootRef) : renderPjSchema(schema, rootRef);
}

/* Fold/unfold + ref links inside a container (delegated, wired once per container) */
function _wireSchemaContainer(el, onRef) {
  if (el._pjWired) { el._pjOnRef = onRef; return; }
  el._pjWired = true;
  el._pjOnRef = onRef;
  el.addEventListener('click', e => {
    const cp = e.target.closest('.sch-copy');
    if (cp) { flashCopied(cp, cp.dataset.copy); return; }
    const dl = e.target.closest('.sch-dl');
    if (dl) { downloadJson(dl.closest('.sch-box').querySelector('.sch-copy')?.dataset.copy || '{}', dl.dataset.file); return; }
    const ch = e.target.closest('.pj-ch');
    if (ch) {
      const blk = ch.closest('.pj-blk, .pt-grp');
      const c = blk.classList.toggle('collapsed');
      ch.setAttribute('aria-label', c ? 'Expand' : 'Collapse');
      return;
    }
    const link = e.target.closest('.pj-link');
    if (link) el._pjOnRef?.(link.dataset.model);
  });
}

function _setFoldAll(container, collapse) {
  container.querySelectorAll('.pj-blk:not(.pj-root), .pt-grp').forEach(b => {
    if (b.querySelector(':scope > .pj-kids, :scope > .pt-kids')) b.classList.toggle('collapsed', collapse);
  });
}

function _syncViewSegs() {
  const v = getSchemaView();
  document.querySelectorAll('.md-view .f-seg__btn').forEach(b => {
    b.classList.toggle('is-on', b.dataset.view === v);
    b.setAttribute('aria-selected', b.dataset.view === v);
  });
}

/* ── Endpoint schema modal ── */
function _schBox(inner, pill, actions = '') {
  return `<div class="sch-box">${pill ? `<span class="sch-pill">${esc(pill)}</span>` : ''}${actions}${inner}</div>`;
}

/* Copy / .json for a schema block in Schema view: copies a generated example
   (N_Models "Copy JSON", N_Schema "Copy"). Shown on hover like other code blocks. */
function _schActions(schema, fileName, label = 'Copy') {
  if (getSchemaView() === 'table') return '';
  let ex;
  try { ex = generateExampleFromSchema(schema, apiSpec.components); } catch { return ''; }
  if (ex === undefined) return '';
  const txt = JSON.stringify(ex, null, 2);
  return `<div class="f-code-actions sch-actions">`
    + `<button type="button" class="f-copy sch-copy" data-label="${esc(label)}" data-copy="${esc(txt)}">${ICON_COPY}<span>${esc(label)}</span></button>`
    + `<button type="button" class="f-copy sch-dl" data-file="${esc(fileName)}" aria-label="Download .json">${ICON_DOWNLOAD}<span>.json</span></button></div>`;
}

function buildSchemaContent() {
  if (!currentEndpointData) return '';
  const ep = currentEndpointData;
  let html = '';

  const params = (ep.parameters || []).filter(p => ['path', 'query', 'header', 'cookie'].includes(p.in));
  if (params.length) {
    const byLoc = {};
    params.forEach(p => (byLoc[p.in] = byLoc[p.in] || []).push(p));
    html += `<section class="sch-sec"><h4 class="sch-st">Parameters</h4>`;
    for (const [loc, list] of Object.entries(byLoc)) {
      const synth = { type: 'object', properties: {}, required: [] };
      list.forEach(p => {
        const sch = { ...(p.schema || {}) };
        if (p.description && !sch.description) sch.description = p.description;
        synth.properties[p.name] = sch;
        if (p.required) synth.required.push(p.name);
      });
      html += _schBox(renderSchemaView(synth), loc[0].toUpperCase() + loc.slice(1));
    }
    html += '</section>';
  }

  const content = ep.requestBody?.content || {};
  const ct = content['application/json'] ? 'application/json' : Object.keys(content)[0];
  if (ct && content[ct]?.schema) {
    const [km, kp] = String(currentEndpointKey || '').split(' ');
    const fn = `body-${km || ''}-${String(kp || '').replace(/[{}]/g, '').replace(/\//g, '-').replace(/^-/, '')}.json`;
    html += `<section class="sch-sec"><h4 class="sch-st">Request body <span class="sch-ct">${esc(ct)}</span></h4>${_schBox(renderSchemaView(content[ct].schema), '', _schActions(content[ct].schema, fn))}</section>`;
  }

  return html || '<p class="md-empty">No schema defined for this endpoint.</p>';
}

function _renderEndpointSchemaBody() {
  const body = document.getElementById('schemaModalBody');
  body.innerHTML = buildSchemaContent();
  _wireSchemaContainer(body, name => {
    document.getElementById('schemaModal').classList.remove('active');
    showModelsModal(name);
  });
}

function showSchemaModal() {
  if (!currentEndpointData) { showModelsModal(); return; }
  const method = currentEndpointKey.split(' ')[0];
  const path   = currentEndpointKey.split(' ').slice(1).join(' ');
  document.getElementById('schemaModalTitle').innerHTML =
    `<span class="method-badge method-${method.toLowerCase()}">${esc(method)}</span><span class="sch-path">${esc(path)}</span>`;
  _syncViewSegs();
  _renderEndpointSchemaBody();
  document.getElementById('schemaModal').classList.add('active');
}

function initSchemaModal() {
  document.getElementById('schemaViewBtn').addEventListener('click', showSchemaModal);
  const modal = document.getElementById('schemaModal');
  document.getElementById('closeSchemaModal').addEventListener('click', () => modal.classList.remove('active'));
  modal.addEventListener('click', e => { if (e.target === modal) modal.classList.remove('active'); });
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape' && modal.classList.contains('active')) modal.classList.remove('active');
  });
  document.querySelectorAll('.md-view .f-seg__btn').forEach(b => b.addEventListener('click', () => {
    localStorage.setItem(SCHEMA_VIEW_KEY, b.dataset.view);
    _syncViewSegs();
    if (modal.classList.contains('active')) _renderEndpointSchemaBody();
    if (document.getElementById('modelsModal').classList.contains('active') && _selectedModel) selectModel(_selectedModel);
  }));
  initModelsModal();
}

/* ════════════════════════════════════════
   Models browser modal
   ════════════════════════════════════════ */

let _selectedModel = null;
let _modelGroupsOpen = { requests: true, responses: true, entities: true };

/* Requests = used as a request body, Responses = used in a response,
   Entities = everything else (referenced from other models) */
function _classifyModels() {
  const schemas = apiSpec?.components?.schemas || {};
  const req = new Set(), res = new Set();
  const refOf = sch => {
    if (!sch) return null;
    if (sch.$ref) return sch.$ref.replace('#/components/schemas/', '');
    if (sch.items?.$ref) return sch.items.$ref.replace('#/components/schemas/', '');
    if (sch.allOf?.length === 1 && sch.allOf[0].$ref) return sch.allOf[0].$ref.replace('#/components/schemas/', '');
    return null;
  };
  for (const ops of Object.values(apiSpec?.paths || {})) {
    for (const op of Object.values(ops || {})) {
      if (!op || typeof op !== 'object') continue;
      for (const c of Object.values(op.requestBody?.content || {})) { const r = refOf(c.schema); if (r) req.add(r); }
      for (const resp of Object.values(op.responses || {})) for (const c of Object.values(resp?.content || {})) { const r = refOf(c.schema); if (r) res.add(r); }
    }
  }
  const groups = { requests: [], responses: [], entities: [] };
  for (const n of Object.keys(schemas)) {
    if (req.has(n)) groups.requests.push(n);
    else if (res.has(n)) groups.responses.push(n);
    else groups.entities.push(n);
  }
  return groups;
}

function renderModelsList(query) {
  const groups = _classifyModels();
  const q = (query || '').toLowerCase();
  const labels = { requests: 'Requests', responses: 'Responses', entities: 'Entities' };
  let html = '', any = false;
  for (const [g, names] of Object.entries(groups)) {
    const list = names.filter(n => !q || n.toLowerCase().includes(q));
    if (!list.length) continue;
    any = true;
    const open = q ? true : _modelGroupsOpen[g];
    html += `<div class="md-grp${open ? '' : ' collapsed'}" data-group="${g}">
      <button type="button" class="md-gh" aria-expanded="${open}">${PJ_CHEV}<span>${labels[g]}</span><span class="md-gc">${list.length}</span></button>
      <div class="md-gb">${list.map(n => `<button type="button" class="models-item" data-model="${esc(n)}"><span class="models-item-name">${esc(n)}</span></button>`).join('')}</div>
    </div>`;
  }
  return any ? html : `<p class="models-empty">No models match “${esc(query)}”</p>`;
}

function selectModel(name) {
  const schemas = apiSpec?.components?.schemas || {};
  if (!schemas[name]) return;
  _selectedModel = name;
  document.querySelectorAll('#modelsList .models-item').forEach(el => el.classList.toggle('active', el.dataset.model === name));
  const raw = schemas[name];
  const { s } = shallowSchema(raw);
  document.getElementById('modelsSchemaTitle').textContent = name;
  const kind = _variantsOf(s) ? (s.oneOf ? 'one of' : 'any of') : s.enum ? 'enum' : _schemaKind(s) === 'scalar' ? (s.type || 'any') : _schemaKind(s);
  document.getElementById('modelsSchemaKind').textContent = kind;
  const desc = document.getElementById('modelsSchemaDesc');
  desc.textContent = s.description || '';
  desc.hidden = !s.description;
  const body = document.getElementById('modelsSchemaBody');
  body.innerHTML = _schBox(renderSchemaView(raw, name), '', _schActions(raw, `${name}.json`, 'Copy JSON'));
  body.scrollTop = 0;
  _wireSchemaContainer(body, n => { document.getElementById('modelsSearch').value = ''; renderModelsPanel(''); selectModel(n); document.querySelector(`#modelsList .models-item[data-model="${CSS.escape(n)}"]`)?.scrollIntoView({ block: 'nearest' }); });
}

function renderModelsPanel(query = '') {
  const listEl = document.getElementById('modelsList');
  listEl.innerHTML = renderModelsList(query);
  const items = Array.from(listEl.querySelectorAll('.models-item'));
  const toSel = items.find(el => el.dataset.model === _selectedModel) || items[0];
  if (toSel) selectModel(toSel.dataset.model);
  items.forEach(el => el.addEventListener('click', () => { selectModel(el.dataset.model); _setModelsDetail(true); }));
  listEl.querySelectorAll('.md-gh').forEach(h => h.addEventListener('click', () => {
    const grp = h.closest('.md-grp');
    const c = grp.classList.toggle('collapsed');
    h.setAttribute('aria-expanded', !c);
    if (!query) _modelGroupsOpen[grp.dataset.group] = !c;
  }));
}

function showModelsModal(name) {
  const schemas = apiSpec?.components?.schemas || {};
  const count = Object.keys(schemas).length;
  document.getElementById('modelsModalCount').textContent = count ? `${count} model${count === 1 ? '' : 's'}` : '';
  document.getElementById('modelsSearch').value = '';
  if (name) _selectedModel = name;
  _setModelsDetail(!!name);
  _syncViewSegs();
  renderModelsPanel('');
  document.getElementById('modelsModal').classList.add('active');
}

/* Mobile (N_MobileModels / N_MobileModelDetail): list and detail are two steps */
function _setModelsDetail(on) {
  document.querySelector('#modelsModal .models-modal-inner')?.classList.toggle('md-detail', on);
}

function initModelsModal() {
  const modal = document.getElementById('modelsModal');
  document.getElementById('closeModelsModal').addEventListener('click', () => modal.classList.remove('active'));
  document.getElementById('closeModelsModalList').addEventListener('click', () => modal.classList.remove('active'));
  document.getElementById('modelsBackBtn').addEventListener('click', () => _setModelsDetail(false));
  modal.addEventListener('click', e => { if (e.target === modal) modal.classList.remove('active'); });
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape' && modal.classList.contains('active')) modal.classList.remove('active');
  });
  document.getElementById('modelsSearch').addEventListener('input', e => renderModelsPanel(e.target.value.trim()));
  modal.querySelectorAll('.md-gl').forEach(b => b.addEventListener('click', () =>
    _setFoldAll(document.getElementById('modelsSchemaBody'), b.dataset.fold === 'collapse')));
}
