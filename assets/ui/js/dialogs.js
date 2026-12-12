/* ════════════════════════════════════════
   dialogs.js — custom dialogs
   showToast / showConfirm / showPrompt
   ════════════════════════════════════════ */

/**
 * Popup notification — top-right, stacked, disappears after 3 s
 * (6 s when it has an Undo). Text is always escaped.
 * @param {string} message
 * @param {'success'|'error'|'info'} type
 * @param {{undo?: Function, duration?: number}} opts
 */
const _TOAST_ICONS = {
  success: '<path d="M20 6 9 17l-5-5"/>',
  error:   '<path d="M18 6 6 18M6 6l12 12"/>',
  info:    '<circle cx="12" cy="12" r="9"/><path d="M12 16v-4M12 8h.01"/>',
};
const _TOAST_MAX = 4;

function showToast(message, type = 'info', opts = {}) {
  const box = document.getElementById('toastContainer');
  if (!box) return;
  const kind = _TOAST_ICONS[type] ? type : 'info';
  const toast = document.createElement('div');
  toast.className = 'f-toast f-toast--in';
  toast.setAttribute('role', kind === 'error' ? 'alert' : 'status');
  toast.innerHTML = `
    <span class="f-toast__ic f-toast__ic--${kind}"><svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${_TOAST_ICONS[kind]}</svg></span>
    <span class="f-toast__tx">${escapeHtml(String(message ?? ''))}</span>
    ${typeof opts.undo === 'function' ? '<button type="button" class="f-toast__undo">Undo</button>' : ''}
    <button type="button" class="f-toast__close" aria-label="Dismiss"><svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12"/></svg></button>`;

  let timer;
  const dismiss = () => {
    clearTimeout(timer);
    if (toast._gone) return;
    toast._gone = true;
    toast.classList.add('f-toast--out');
    setTimeout(() => toast.remove(), 220);
  };
  const arm = () => { clearTimeout(timer); timer = setTimeout(dismiss, opts.duration || (opts.undo ? 6000 : 3000)); };
  toast.querySelector('.f-toast__close').onclick = dismiss;
  toast.querySelector('.f-toast__undo')?.addEventListener('click', () => { dismiss(); opts.undo(); });
  toast.addEventListener('mouseenter', () => clearTimeout(timer));
  toast.addEventListener('mouseleave', arm);

  box.appendChild(toast);
  while (box.children.length > _TOAST_MAX) box.firstElementChild.remove();
  arm();
  return dismiss;
}

/**
 * Confirm dialog (kept for flows without a list row to confirm in)
 * @param {string} message
 * @param {Function} onOk
 * @param {string} okLabel
 * @param {string} title
 */
function showConfirm(message, onOk, okLabel = 'Confirm', title = 'Are you sure?') {
  const modal = document.getElementById('confirmModal');
  document.getElementById('confirmTitle').textContent = title;
  document.getElementById('confirmMessage').textContent = message;
  const ok     = document.getElementById('confirmOk');
  const cancel = document.getElementById('confirmCancel');
  const newOk     = ok.cloneNode(true);     ok.replaceWith(newOk);
  const newCancel = cancel.cloneNode(true); cancel.replaceWith(newCancel);
  newOk.textContent = okLabel;
  const close = () => { modal.classList.remove('active'); document.removeEventListener('keydown', onKey, true); };
  const onKey = e => { if (e.key === 'Escape') { e.stopPropagation(); close(); } };
  newOk.addEventListener('click', () => { close(); onOk(); });
  newCancel.addEventListener('click', close);
  modal.onclick = e => { if (e.target === modal) close(); };
  document.addEventListener('keydown', onKey, true);
  modal.classList.add('active');
  setTimeout(() => newCancel.focus(), 50);
}

/**
 * Prompt dialog with inline validation: Enter saves, Esc cancels,
 * typing clears the error.
 * @param {string} title
 * @param {string} defaultValue
 * @param {Function} onOk — callback with the entered value
 * @param {{label?: string, placeholder?: string, okLabel?: string}} opts
 */
function showPrompt(title, defaultValue = '', onOk, opts = {}) {
  const modal = document.getElementById('promptModal');
  document.getElementById('promptTitle').textContent = title;
  document.getElementById('promptLabel').textContent = opts.label || 'Name';
  const input = document.getElementById('promptInput');
  const fld   = document.getElementById('promptFld');
  const err   = document.getElementById('promptErr');
  input.value = defaultValue;
  input.placeholder = opts.placeholder || '';
  fld.classList.remove('bad'); err.hidden = true;

  const ok     = document.getElementById('promptOk');
  const cancel = document.getElementById('promptCancel');
  const newOk     = ok.cloneNode(true);     ok.replaceWith(newOk);
  const newCancel = cancel.cloneNode(true); cancel.replaceWith(newCancel);
  newOk.textContent = opts.okLabel || 'Save';

  const close = () => { modal.classList.remove('active'); input.onkeydown = null; input.oninput = null; };
  const submit = () => {
    const v = input.value.trim();
    if (v) { close(); onOk(v); return; }
    fld.classList.add('bad');
    err.hidden = false;
    err.lastChild.textContent = `${opts.label || 'Name'} is required.`;
    input.focus();
  };
  newOk.addEventListener('click', submit);
  newCancel.addEventListener('click', close);
  input.onkeydown = e => {
    if (e.key === 'Enter') { e.preventDefault(); submit(); }
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); }
  };
  input.oninput = () => { fld.classList.remove('bad'); err.hidden = true; };
  modal.onclick = e => { if (e.target === modal) close(); };
  modal.classList.add('active');
  setTimeout(() => { input.focus(); input.select(); }, 60);
}
