/* ════════════════════════════════════════
   editor.js — JSON editor:
   real-time validation,
   syntax highlighting (overlay),
   prettify / minify
   ════════════════════════════════════════ */

let _jsonErrLine = 0;   // 1-based line of the current JSON error (0 = none)

/**
 * Updates the highlight backdrop and adjusts the textarea height.
 * Each logical line is its own block so the gutter number (::before)
 * sits on the first visual row even when a long line wraps.
 */
function syncHighlight(ta) {
  const bd = document.getElementById('jsonHlBackdrop');
  if (!bd) return;
  const lines = highlightJson(ta.value).split('\n');
  bd.innerHTML = lines.map((l, i) =>
    `<div class="hl-ln${_jsonErrLine === i + 1 ? ' err' : ''}" data-n="${i + 1}">${l || '&#8203;'}</div>`).join('');
  ta.style.height = 'auto';
  ta.style.height = Math.max(160, ta.scrollHeight) + 'px';
  bd.style.height  = ta.style.height;
}

/* Turns a JSON.parse error into { line, text } — V8 reports either
   "(line N column M)" or "at position P". */
function _jsonErrorInfo(e, src) {
  const msg = String(e.message || e);
  let line = 0;
  const lm = msg.match(/line (\d+)/i);
  if (lm) line = Number(lm[1]);
  else {
    const pm = msg.match(/position (\d+)/i);
    if (pm) line = src.slice(0, Number(pm[1])).split('\n').length;
  }
  let text = msg.replace(/\s*in JSON at position \d+.*$/i, '').replace(/\s*\(line \d+ column \d+\)/i, '').trim();
  text = text.charAt(0).toLowerCase() + text.slice(1);
  return { line, text };
}

/**
 * Validates the textarea content and updates the status pill
 */
function validateJson(ta) {
  const wrap   = document.getElementById('jsonEditorWrap');
  const status = document.getElementById('jsonStatus');
  const errMsg = document.getElementById('jsonErrorMsg');
  if (!wrap || !status) return;

  const setValid = () => {
    _jsonErrLine = 0;
    wrap.classList.remove('has-error');
    status.className = 'json-status valid';
    status.querySelector('.json-status-text').textContent = 'Valid JSON';
    if (errMsg) errMsg.textContent = '';
  };
  if (!ta.value.trim()) return setValid();

  try {
    JSON.parse(ta.value);
    setValid();
  } catch (e) {
    const { line, text } = _jsonErrorInfo(e, ta.value);
    _jsonErrLine = line;
    wrap.classList.add('has-error');
    status.className = 'json-status invalid';
    const short = text.length > 34 ? text.slice(0, 32) + '…' : text;
    status.querySelector('.json-status-text').textContent = line ? `Line ${line}: ${short}` : 'Invalid JSON';
    if (errMsg) errMsg.textContent = line ? `Line ${line}: ${text}` : text;
  }
}

/**
 * Attaches all handlers to the JSON editor after the endpoint is rendered.
 * Called from request.js → showEndpoint()
 */
function initJsonEditor(initBody) {
  const ta = document.getElementById('requestBody');
  if (!ta) return;

  validateJson(ta);
  syncHighlight(ta);

  ta.addEventListener('input', () => { validateJson(ta); syncHighlight(ta); });

  document.getElementById('prettifyBtn')?.addEventListener('click', () => {
    try {
      let val = ta.value.trim();
      if (!val) return;
      let obj = JSON.parse(val);
      // "Unwrap" loop: if it's a string, try parsing it deeper
      while (typeof obj === 'string') {
        try { obj = JSON.parse(obj); } catch { break; }
      }
      ta.value = JSON.stringify(obj, null, 2);
      validateJson(ta); syncHighlight(ta);
    } catch {}
    saveEndpointState();
  });

  document.getElementById('minifyBtn')?.addEventListener('click', () => {
    try {
      let val = ta.value.trim();
      if (!val) return;
      let obj = JSON.parse(val);
      while (typeof obj === 'string') {
        try { obj = JSON.parse(obj); } catch { break; }
      }
      ta.value = JSON.stringify(obj);
      validateJson(ta); syncHighlight(ta);
    } catch {}
    saveEndpointState();
  });

  document.getElementById('copyBodyBtn')?.addEventListener('click', e => {
    const val = ta.value.trim();
    if (!val) return;
    flashCopied(e.currentTarget, val);
  });

  document.getElementById('downloadBodyBtn')?.addEventListener('click', () => {
    const val = ta.value.trim();
    if (!val) return;
    downloadJson(val, 'request-body.json');
  });

  document.getElementById('stringifyBtn')?.addEventListener('click', () => {
    try {
      let val = ta.value.trim();
      if (!val) return;
      let parsed = JSON.parse(val);

      // If it's already a string (a stringify result), do nothing
      if (typeof parsed === 'string') return;

      // If it's an object/array — turn it into a string
      ta.value = JSON.stringify(JSON.stringify(parsed));
      validateJson(ta); syncHighlight(ta);
    } catch {
      // If it doesn't parse (raw text), just wrap it in quotes once
      ta.value = JSON.stringify(ta.value.trim());
      validateJson(ta); syncHighlight(ta);
    }
    saveEndpointState();
  });

  const resetBtn = document.getElementById('resetBodyBtn');
  if (resetBtn) {
    resetBtn.addEventListener('click', () => {
      ta.value = initBody;
      validateJson(ta);
      syncHighlight(ta);
      saveEndpointState();
    });
  }
}
