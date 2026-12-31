// Small shared helpers. All data is escaped before it reaches innerHTML.
export const esc = (v) =>
  String(v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
export const safe = (v, max = 80) => {
  if (typeof v !== 'string' && typeof v !== 'number') return 'not stated';
  const s = String(v);
  return esc(s.length > max ? `${s.slice(0, max)}…` : s);
};
export const warnIcon = '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3 2 21h20zM12 10v5M12 18v.5"/></svg>';
export const uploadIcon = '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 16V4M7 9l5-5 5 5M4 20h16"/></svg>';
export const unitHint = (year) =>
  year?.warning?.possibleUnit ? `Possibly meant ${year.warning.possibleUnit}. ` : '';
export const source = (id) => (id ? `<button class="link" data-filing="${esc(id)}">${safe(id, 30)}</button>` : '<span class="muted">no filing id</span>');
