/* ════════════════════════════════════════
   examples.js — saving / loading /
                 applying request body examples
   ════════════════════════════════════════ */

let selectedExample = null;

/* ── localStorage helpers ── */
function _exKey() {
  return `api_request_bodies_${currentEndpointKey}`;
}

function _exWrite(list) { localStorage.setItem(_exKey(), JSON.stringify(list)); }

function saveRequestBody(name, body) {
  if (!currentEndpointKey) return;
  const list = loadRequestBodies();
  const status = (typeof _respState !== 'undefined' && _respState?.actual?.status) || null;
  list.push({ name, body, timestamp: new Date().toISOString(), ...(status ? { status } : {}) });
  _exWrite(list);
}

function loadRequestBodies() {
  if (!currentEndpointKey) return [];
  try { return JSON.parse(localStorage.getItem(_exKey()) || '[]'); } catch { return []; }
}

function deleteExample(i) {
  const list = loadRequestBodies();
  list.splice(i, 1);
  _exWrite(list);
}

let _exUndo = null;       // { item, index, timer }
let _exRenaming = null;   // index being renamed

function _exFmtDate(ts) {
  const d = new Date(ts);
  if (isNaN(d)) return '';
  return d.toLocaleString(undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
}

function _exStatusTag(st) {
  if (!st) return '';
  const fam = String(st)[0];
  return `<span class="ex-tag ex-tag--${fam}xx">${escapeHtml(String(st))}</span>`;
}

/* ── Modal rendering ── */
function renderExamplesModal() {
  const exs   = loadRequestBodies();
  const list  = document.getElementById('examplesList');
  const prev  = document.getElementById('examplePreview');
  const apply = document.getElementById('applyExampleBtn');
  const badge = document.getElementById('exEpBadge');
  if (badge) badge.textContent = currentEndpointKey || '';

  _exRenderUndo();

  if (exs.length === 0) {
    list.innerHTML = `<div class="ex-empty">
      <div class="ex-empty-t">No saved examples yet</div>
      <div class="ex-empty-s">Save a request body from the editor and it will appear here.</div>
    </div>`;
    prev.innerHTML  = '<p class="ex-none">Nothing selected.</p>';
    apply.disabled  = true;
    selectedExample = null;
    return;
  }

  list.innerHTML = exs.map((e, i) => `
    <div class="ex-item example-item" data-index="${i}" role="button" tabindex="0" aria-label="${escapeHtml(e.name)}">
      <div style="min-width:0;flex:1;">
        ${_exRenaming === i
          ? `<input class="ex-rn" aria-label="Example name" value="${escapeHtml(e.name)}">`
          : `<div class="ex-nm"><span class="ex-nm-t">${escapeHtml(e.name)}</span>${_exStatusTag(e.status)}</div>`}
        <div class="ex-dt">${_exFmtDate(e.timestamp)}</div>
      </div>
      <span class="hdr-more ex-acts">
        <button type="button" class="f-ico hdr-more-btn" aria-label="More actions" aria-haspopup="true">${typeof ICON_HDR_MORE !== 'undefined' ? ICON_HDR_MORE : '⋯'}</button>
        <span class="hdr-more-menu gh-row-menu" role="menu">
          <button type="button" class="gh-menu-item" role="menuitem" data-act="rename">Rename</button>
          <button type="button" class="gh-menu-item" role="menuitem" data-act="duplicate">Duplicate</button>
          <button type="button" class="gh-menu-item is-danger" role="menuitem" data-act="delete">Delete</button>
        </span>
      </span>
    </div>`).join('');

  if (!selectedExample || !exs[selectedExample.index]) selectExample(0, exs[0]);
  else selectExample(selectedExample.index, exs[selectedExample.index]);

  list.querySelectorAll('.example-item').forEach(el => {
    const idx = parseInt(el.dataset.index);
    const pick = ev => {
      if (ev.target.closest('.ex-acts') || ev.target.closest('.ex-rn')) return;
      selectExample(idx, exs[idx]);
    };
    el.addEventListener('click', pick);
    el.addEventListener('keydown', ev => { if ((ev.key === 'Enter' || ev.key === ' ') && ev.target === el) { ev.preventDefault(); pick(ev); } });
    el.addEventListener('dblclick', ev => { if (!ev.target.closest('.ex-acts')) { _exRenaming = idx; renderExamplesModal(); } });

    el.querySelectorAll('[data-act]').forEach(btn => btn.addEventListener('click', ev => {
      ev.stopPropagation();
      document.activeElement?.blur();
      const act = btn.dataset.act;
      const all = loadRequestBodies();
      if (act === 'rename') { _exRenaming = idx; renderExamplesModal(); return; }
      if (act === 'duplicate') {
        const copy = { ...all[idx], name: all[idx].name + ' (copy)', timestamp: new Date().toISOString() };
        all.splice(idx + 1, 0, copy);
        _exWrite(all);
        selectedExample = { index: idx + 1 };
        renderExamplesModal();
        return;
      }
      if (act === 'delete') {
        const [item] = all.splice(idx, 1);
        _exWrite(all);
        if (_exUndo?.timer) clearTimeout(_exUndo.timer);
        _exUndo = { item, index: idx, timer: setTimeout(() => { _exUndo = null; _exRenderUndo(); }, 6000) };
        selectedExample = all.length ? { index: Math.min(idx, all.length - 1) } : null;
        renderExamplesModal();
      }
    }));

    const rn = el.querySelector('.ex-rn');
    if (rn) {
      setTimeout(() => { rn.focus(); rn.select(); }, 0);
      const commit = save => {
        if (_exRenaming === null) return;
        const v = rn.value.trim();
        _exRenaming = null;
        if (save && v) { const all = loadRequestBodies(); if (all[idx]) { all[idx].name = v; _exWrite(all); } }
        renderExamplesModal();
      };
      rn.addEventListener('keydown', ev => {
        if (ev.key === 'Enter') { ev.preventDefault(); commit(true); }
        if (ev.key === 'Escape') { ev.preventDefault(); ev.stopPropagation(); commit(false); }
      });
      rn.addEventListener('blur', () => commit(true));
    }
  });

  apply.disabled = !selectedExample;
  apply.onclick  = () => {
    if (selectedExample) {
      applyRequestBody(selectedExample.body);
      _closeExamplesModal();
      showToast('Example applied', 'success');
    }
  };
}

function _exRenderUndo() {
  const box = document.getElementById('exUndo');
  if (!box) return;
  if (!_exUndo) { box.innerHTML = ''; return; }
  box.innerHTML = `<div class="ex-undo" role="status"><span>Example deleted</span><button type="button" id="exUndoBtn">Undo</button></div>`;
  document.getElementById('exUndoBtn').onclick = () => {
    const all = loadRequestBodies();
    all.splice(Math.min(_exUndo.index, all.length), 0, _exUndo.item);
    _exWrite(all);
    clearTimeout(_exUndo.timer);
    selectedExample = { index: _exUndo.index };
    _exUndo = null;
    renderExamplesModal();
  };
}

function selectExample(i, e) {
  selectedExample = { index: i, ...e };
  const prev  = document.getElementById('examplePreview');
  const apply = document.getElementById('applyExampleBtn');

  let formatted = '';
  if (typeof e.body === 'object') {
    try { formatted = safeJsonStringify(e.body); } catch { formatted = JSON.stringify(e.body, null, 2); }
  } else {
    // Stored as a string (as typed in the editor): pretty-print it when it is JSON
    formatted = String(e.body);
    try { formatted = JSON.stringify(JSON.parse(formatted), null, 2); } catch { /* not JSON — show as is */ }
  }

  prev.innerHTML = `
    <div class="f-code-actions">${copyPillHtml('copyExamplePreviewBtn', 'Copy')}${downloadPillHtml('downloadExamplePreviewBtn')}</div>
    <pre class="code-pre">${highlightJson(formatted)}</pre>`;
  apply.disabled = false;

  document.getElementById('copyExamplePreviewBtn').addEventListener('click', ev => flashCopied(ev.currentTarget, formatted));
  document.getElementById('downloadExamplePreviewBtn').addEventListener('click', () => downloadJson(formatted, 'example.json'));

  document.querySelectorAll('.example-item').forEach(el => el.classList.toggle('on', +el.dataset.index === i));
}

function _closeExamplesModal() {
  selectedExample = null;
  _exRenaming = null;
  document.getElementById('examplesModal').classList.remove('active');
}

function applyRequestBody(body) {
  const el = document.getElementById('requestBody');
  if (el) {
    el.value = safeJsonStringify(body);
    validateJson(el);
    syncHighlight(el);
    return;
  }
  // multipart fallback
  if (currentEndpointData?.requestBody) {
    const ms = currentEndpointData.requestBody.content?.['multipart/form-data']?.schema;
    if (ms) {
      for (const pn in ms.properties) {
        if (pn in body) {
          const field = document.getElementById(paramId(pn, 'formData'));
          if (field && field.type !== 'file') field.value = body[pn];
        }
      }
    }
  }
}

/* ── Toolbar buttons (wired in app.js) ── */
function initExamplesListeners() {
  document.getElementById('saveExampleBtn').addEventListener('click', () => {
    if (!currentEndpointKey) { showToast('Select an endpoint first', 'error'); return; }

    const ta = document.getElementById('requestBody');
    let body = null;

    if (ta) {
      try { body = JSON.parse(ta.value); }
      catch { showToast('Invalid JSON in request body', 'error'); return; }
    } else {
      const fd = {};
      const ms = currentEndpointData?.requestBody?.content?.['multipart/form-data']?.schema;
      if (ms) {
        for (const pn in ms.properties) {
          const field = document.getElementById(paramId(pn, 'formData'));
          if (field && field.type !== 'file') fd[pn] = field.value;
        }
      }
      if (Object.keys(fd).length === 0) { showToast('No data to save', 'error'); return; }
      body = fd;
    }

    showPrompt('Save example', 'Example ' + (loadRequestBodies().length + 1), name => {
      saveRequestBody(name, body);
      showToast('Example saved', 'success');
    }, { label: 'Name', placeholder: 'e.g. UK checkout' });
  });

  document.getElementById('showExamplesBtn').addEventListener('click', () => {
    if (!currentEndpointKey) { showToast('Select an endpoint first', 'error'); return; }
    selectedExample = null;
    renderExamplesModal();
    document.getElementById('examplesModal').classList.add('active');
  });

  document.getElementById('closeExamplesModal').addEventListener('click', _closeExamplesModal);
  document.getElementById('cancelExamplesBtn').addEventListener('click', _closeExamplesModal);
  document.getElementById('examplesModal').addEventListener('click', e => {
    if (e.target === document.getElementById('examplesModal')) _closeExamplesModal();
  });
}
