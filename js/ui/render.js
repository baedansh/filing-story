import { formatDate } from '../format.js';
import { esc, safe, source, warnIcon, uploadIcon, unitHint } from './dom.js';
import { summary, yearRow, eventLine } from './story.js';

const ISSUES = {
  'unusual-scale': ['Figures out of line with nearby years', 'Shown as filed and left out of growth figures. Check the unit and amounts in the filing.'],
  'repaid-before-registered': ['Loan repayment dated before registration', 'Both dates are unchanged. The records share a lender and amount; verify they are the same loan.'],
  'missing-accounts': ['No accounts for this year', 'Shown as a gap, not zero. Check whether accounts exist elsewhere.'],
  'conflicting-duplicate': ['Records with the same id disagree', 'Not treated as confirmed. Verify which version is correct.'],
  'conflicting-accounts': ['Accounts for one year disagree', 'No figure is shown. Verify which filing is current.'],
  'incomplete-loan': ['Loan record is missing details', 'Not matched with any other loan record.'],
  'duplicate': ['Duplicate record', 'Counted once.'],
  'revised-accounts': ['Accounts were revised', 'The revised figures are used. The earlier filing is kept.'],
  'equivalent-accounts': ['Repeated accounts', 'Same figures, so counted once.'],
  'mixed-units': ['Different money units', 'Converted using the unit stated in each filing.'],
  'mixed-date-formats': ['Different date formats', 'Read as year-month-day or day/month/year.'],
};
const STATUS = { accounts: 'Used', event: 'Event', return: 'Annual return', superseded: 'Superseded', equivalent: 'Repeat', duplicate: 'Duplicate', conflict: 'Disputed', unplaced: 'No valid year', invalid: 'Unreadable' };
const PAGE = 12;

function issue(f, years) {
  const [title, what] = ISSUES[f.code] ?? [f.code.replaceAll('-', ' '), 'The value could not be relied on. Check the original record.'];
  const links = (f.ids ?? []).filter(Boolean).slice(0, 12).map(source).join(' ');
  const year = f.year ? `<a class="link" href="#fy-${f.year}" data-year="${f.year}">FY ${f.year}</a>` : '';
  return `<div class="issue ${f.level === 'check' ? 'open' : ''}"><h3>${esc(title)}</h3><p>${what} ${f.code === 'unusual-scale' ? unitHint(years.find((y) => y.year === f.year)) : ''}</p><p>${year} ${links}</p></div>`;
}

// Renders long lists in batches.
function batched(el, items, template, size) {
  el.innerHTML = '';
  const more = document.createElement('button');
  more.className = 'btn ghost';
  let shown = 0;
  const next = () => {
    more.insertAdjacentHTML('beforebegin', items.slice(shown, shown + size).map(template).join(''));
    shown += size;
    more.hidden = shown >= items.length;
    more.textContent = `Show more (${Math.max(0, items.length - shown)} left)`;
  };
  more.onclick = next;
  el.append(more);
  next();
  return { showAll: () => { while (shown < items.length) next(); } };
}

function filingRow(r) {
  let json;
  try { json = JSON.stringify(r.raw, null, 2) ?? String(r.raw); } catch { json = 'Cannot display this record'; }
  return `<details class="filing" data-id="${esc(r.id)}"><summary><code>${safe(r.id || 'no id', 30)}</code><span>${safe(r.form || 'unknown form', 40)}</span><span class="muted">${r.year ? `FY ${r.year}` : 'Undated'}</span><span class="status">${STATUS[r.status] ?? esc(r.status)}</span></summary><pre>${esc(json.slice(0, 3000))}</pre></details>`;
}

export function render(root, data, { custom, intro }) {
  const { years, events, flags, rows, timeline, undated, disputed } = data;
  const open = flags.filter((f) => f.level === 'check');
  const resolved = flags.filter((f) => f.level !== 'check');
  const inc = events.find((e) => e.form === 'incorporation');
  const nowrap = (year) => `<span class="nowrap">${year}</span>`;
  const covered = years.length ? `${nowrap(years[0].year)} to ${nowrap(years.at(-1).year)}` : 'No accounts';

  root.innerHTML = `
  <section id="overview">
    <h1>${safe(data.company, 120)}</h1>
    ${custom ? '<p class="muted">Loaded from your device. Not uploaded anywhere.</p>' : `<p class="intro">${esc(intro)}</p>`}
    <dl class="facts">
      <div><dt>Incorporated</dt><dd>${inc ? formatDate(inc.date) : 'Not in data'}</dd></div>
      <div><dt>Financial years</dt><dd>${covered}</dd></div>
      <div><dt>Records analysed</dt><dd>${data.totalRows}</dd></div>
      <div><dt>To verify</dt><dd><a href="#checks" class="${open.length ? 'warning-text' : ''}">${open.length ? warnIcon : ''} ${open.length} item${open.length === 1 ? '' : 's'}</a></dd></div>
    </dl>
    <p class="summary">${summary(data)}</p>
  </section>
  <section id="financials"><h2>Financial performance</h2>
    ${years.length ? `<div class="legend"><span>Hatched: no usable figure</span><span class="warning-text">Amber “!”: verify</span><span>Tap or hover a year</span></div><div id="charts" class="scroll"></div><div id="readout" class="readout" aria-live="polite"></div>` : '<p>No accounts to chart. Load a file with accounts filings to see figures.</p>'}
  </section>
  <section id="timeline"><h2>Company’s journey</h2><div id="years"></div></section>
  <section id="checks"><h2>Data checks</h2>
    <h3 class="warning-text">Needs verification (${open.length})</h3><div id="open"></div>
    <h3>Handled automatically (${resolved.length})</h3><div id="resolved"></div>
    ${disputed.length ? `<h3>Disputed records</h3>${disputed.slice(0, 20).map((r) => `<p>${safe(r.form)} ${source(r.id)}</p>`).join('')}` : ''}
    ${undated.length ? `<h3>Undated records</h3>${undated.slice(0, 20).map(eventLine).join('')}` : ''}
  </section>
  <section id="filings"><h2>Original filings</h2>
    <details id="all"><summary>All ${data.totalRows} records, including duplicates and superseded ones</summary><div id="list"></div></details>
    <div class="actions"><button class="btn ghost" data-load>${uploadIcon} Load another JSON</button>${custom ? '<button class="btn ghost" data-restore>Restore original data</button>' : ''}</div>
    <p class="muted">Files are read in your browser and are not uploaded.</p>
  </section>
  ${data.note ? `<footer class="muted">${safe(data.note, 200)}</footer>` : ''}`;

  const $ = (s) => root.querySelector(s);
  if (timeline.length) batched($('#years'), [...timeline].reverse(), (t) => yearRow(t, years), PAGE);
  else $('#years').textContent = 'No dated events or accounts.';
  if (open.length) batched($('#open'), open, (f) => issue(f, years), 20);
  else $('#open').innerHTML = '<p>No automated check raised a concern. This is not an audit.</p>';
  batched($('#resolved'), resolved, (f) => issue(f, years), 20);
  return { filings: batched($('#list'), rows, filingRow, 50) };
}
