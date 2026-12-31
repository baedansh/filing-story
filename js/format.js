// Display formatting only. No business rules here.

export function formatMoney(rupees) {
  if (rupees == null) return 'Not available';
  const sign = rupees < 0 ? '−' : '';
  const n = Math.abs(rupees);
  const show = (value) => value.toLocaleString('en-IN', { maximumFractionDigits: 2 });
  if (n >= 1e7) return `${sign}₹${show(n / 1e7)} Cr`;
  if (n >= 1e5) return `${sign}₹${show(n / 1e5)} L`;
  return `${sign}₹${show(n)}`;
}

export function formatDate(iso) {
  if (!iso) return 'Date not available';
  return new Date(`${iso}T00:00:00Z`).toLocaleDateString('en-GB', {
    day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC',
  });
}

const shorten = (value) => (String(value).length > 30 ? `${String(value).slice(0, 29)}…` : String(value));

export function formatReported(value, unit) {
  if (value == null || value === '') return 'Not stated';
  if (typeof value !== 'number' && typeof value !== 'string') return 'Unreadable value';
  return `${shorten(value)} ${shorten(unit || '(no unit)')}`;
}

export function formatPercent(value) {
  return value == null ? '' : `${Math.abs(value).toLocaleString('en-IN', { maximumFractionDigits: 0 })}%`;
}
