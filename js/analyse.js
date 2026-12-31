// Pure data logic: no DOM, no display formatting. All money is returned in rupees.

const UNITS = { rupee: 1, rupees: 1, lakh: 1e5, lakhs: 1e5, crore: 1e7, crores: 1e7 };

// A year is suspicious when its revenue is this many times away from BOTH
// reference years, in the same direction. It only warns; values are never changed.
const OUTLIER_RATIO = 20;
// A different unit is suggested only if it would bring the value this close.
const UNIT_FIT_RATIO = 5;

export function analyse(data) {
  const input = Array.isArray(data?.filings) ? data.filings : [];
  const flags = [];
  const flag = (level, code, details = {}) => flags.push({ level, code, ...details });

  // Canonical sort first, so input order can never change the result.
  const rows = input
    .map((raw) => ({ raw, key: stable(raw) }))
    .sort((a, b) => compare(a.key, b.key))
    .map(({ raw }) => normalise(raw));

  markDuplicates(rows, flag);

  for (const row of rows) {
    if (row.status === 'duplicate') continue;
    for (const problem of row.problems) flag('check', problem, { ids: [row.id], year: row.year });
    if (row.status) continue;
    if (row.form === 'accounts') row.status = row.year ? 'accounts' : 'unplaced';
    else if (row.form === 'annual return') row.status = 'return';
    else row.status = 'event';
  }

  const years = buildYears(rows, flag);
  findOutliers(years, flag);
  addChanges(years);
  checkLoans(rows, flag);
  noteFormats(rows, flag);

  // Only undisputed records count as events.
  const events = rows
    .filter((r) => r.status === 'event' || r.status === 'return')
    .sort((a, b) => compare(a.date ?? '9999', b.date ?? '9999') || compare(a.id, b.id))
    .map(publicRow);

  const counts = {};
  for (const r of rows) counts[r.status] = (counts[r.status] ?? 0) + 1;

  return {
    company: text(data?.company) || 'Unnamed company',
    note: text(data?.note),
    years,
    events,
    timeline: buildTimeline(years, events),
    undated: events.filter((e) => !e.year),
    disputed: rows.filter((r) => r.status === 'conflict').map(publicRow),
    flags: flags.sort((a, b) => compare(stable(a), stable(b))),
    rows: rows.map(publicRow),
    totalRows: input.length,
    counts,
  };
}

function normalise(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { id: '', form: '', raw, status: 'invalid', year: null, date: null, problems: ['unreadable-row'] };
  }
  const problems = [];
  const id = text(raw.id);
  const form = text(raw.form).toLowerCase();
  if (!id) problems.push('missing-id');
  // Without a form type we cannot tell what the row is.
  if (!form) return { id, form, raw, status: 'invalid', year: null, date: null, problems: ['missing-form'] };

  const date = parseDate(raw.filed);
  if (!date) problems.push('invalid-date');

  let year = parseYear(raw.financial_year);
  let yearSource = year ? 'stated' : null;
  if (!year && (form === 'accounts' || form === 'annual return' || raw.financial_year != null)) {
    problems.push('invalid-financial-year');
  } else if (!year && date) {
    year = yearOfDate(date);
    yearSource = 'filing-date';
  }

  const row = { id, form, raw, date, year, yearSource, problems, status: null };
  if (form === 'accounts') {
    const unit = text(raw.unit).toLowerCase();
    const multiplier = Object.hasOwn(UNITS, unit) ? UNITS[unit] : null;
    if (!multiplier) problems.push('unknown-unit');
    row.unit = unit;
    for (const field of ['revenue', 'profit']) {
      const value = raw[field];
      const valid = typeof value === 'number' && Number.isFinite(value);
      if (!valid) problems.push(value == null || value === '' ? `missing-${field}` : `invalid-${field}`);
      row[field] = null;
      if (!valid || !multiplier) continue;
      const rupees = Math.round(value * multiplier * 100) / 100;
      // Beyond this, JavaScript cannot hold the amount accurately.
      if (Math.abs(rupees) <= Number.MAX_SAFE_INTEGER) row[field] = rupees;
      else problems.push(`out-of-range-${field}`);
    }
    if (row.revenue < 0) problems.push('negative-revenue');
    row.revised = /^revised\b/i.test(text(raw.note));
  }
  return row;
}

// Same id + same content = duplicate. Same id + different content = conflict.
function markDuplicates(rows, flag) {
  const groups = new Map();
  for (const row of rows) {
    if (row.status === 'invalid') continue;
    const content = stable({ ...row.raw, filed: row.date ?? row.raw.filed });
    const groupKey = row.id || content;
    if (!groups.has(groupKey)) groups.set(groupKey, new Map());
    const versions = groups.get(groupKey);
    if (versions.has(content)) {
      row.status = 'duplicate';
      flag('info', 'duplicate', { ids: [row.id], year: row.year });
    } else {
      versions.set(content, row);
    }
  }
  for (const versions of groups.values()) {
    if (versions.size < 2) continue;
    const list = [...versions.values()];
    for (const row of list) row.conflict = true;
    for (const row of list) if (row.form !== 'accounts') row.status = 'conflict';
    flag('check', 'conflicting-duplicate', { ids: [list[0].id], year: list[0].year });
  }
}

function buildYears(rows, flag) {
  const byYear = new Map();
  for (const row of rows) {
    if (row.status !== 'accounts') continue;
    if (!byYear.has(row.year)) byYear.set(row.year, []);
    byYear.get(row.year).push(row);
  }
  if (!byYear.size) return [];

  const starts = [...byYear.keys()].map(startOf);
  const first = Math.min(...starts);
  const last = Math.max(...starts);
  const years = [];
  for (let start = first; start <= last; start++) {
    const year = yearLabel(start);
    const filings = byYear.get(year);
    if (!filings) {
      flag('check', 'missing-accounts', { year });
      years.push(emptyYear(year, 'missing'));
      continue;
    }
    const chosen = choose(filings);
    if (!chosen) {
      for (const f of filings) f.status = 'conflict';
      flag('check', 'conflicting-accounts', { year, ids: filings.map((f) => f.id) });
      years.push(emptyYear(year, 'conflict'));
      continue;
    }
    // Same figures and same revision marker = a repeat, not a revision.
    const others = filings.filter((f) => f !== chosen);
    for (const f of others) {
      const repeat = f.revised === chosen.revised || (f.date && chosen.date && f.date > chosen.date);
      f.status = repeat && signature(f) === signature(chosen) ? 'equivalent' : 'superseded';
    }
    const earlier = others.filter((f) => f.status === 'superseded');
    const equivalent = others.filter((f) => f.status === 'equivalent');
    const ids = (list) => [chosen.id, ...list.map((f) => f.id)];
    if (earlier.length) flag('info', 'revised-accounts', { year, ids: ids(earlier) });
    if (equivalent.length) flag('info', 'equivalent-accounts', { year, ids: ids(equivalent) });
    years.push({
      year,
      state: 'reported',
      id: chosen.id,
      revenue: chosen.revenue,
      profit: chosen.profit,
      reported: { revenue: chosen.raw.revenue ?? null, profit: chosen.raw.profit ?? null, unit: chosen.unit },
      revised: chosen.revised,
      earlier: earlier.map(publicRow),
      equivalent: equivalent.map(publicRow),
      warning: null,
    });
  }
  return years;
}

// Compares each figure separately: converted if possible, otherwise as reported.
function signature(f) {
  return stable(
    ['revenue', 'profit'].map((field) => {
      if (f[field] != null) return f[field];
      const value = f.raw[field];
      return value == null || value === '' ? 'missing' : [value, f.unit];
    }),
  );
}

// Returns the filing to use, or null if the data does not say which one is right.
function choose(filings) {
  if (filings.some((f) => f.conflict)) return null;
  if (filings.length === 1) return filings[0];
  const revised = filings.filter((f) => f.revised);
  const pool = revised.length ? revised : filings;
  const latest = pool.reduce((best, f) => (compare(f.date ?? '', best.date ?? '') > 0 ? f : best));
  // A different, unmarked filing that is newer (or undated) than the revision: we cannot tell which is right.
  const challenged = filings.some(
    (f) => revised.length && !f.revised && signature(f) !== signature(latest) && !(f.date && latest.date && f.date <= latest.date),
  );
  if (challenged) return null;
  if (pool.every((f) => signature(f) === signature(pool[0]))) return latest;
  if (!revised.length || pool.some((f) => !f.date)) return null;
  const tied = pool.filter((f) => f.date === latest.date);
  return tied.every((f) => signature(f) === signature(latest)) ? latest : null;
}

function emptyYear(year, state) {
  return { year, state, id: null, revenue: null, profit: null, reported: null, revised: false, earlier: [], equivalent: [], warning: null };
}

// Every year that has accounts or events, including years outside the accounts range.
// `accounts` is null there: we do not claim that accounts are missing.
function buildTimeline(years, events) {
  const labels = [...new Set([...years.map((y) => y.year), ...events.map((e) => e.year).filter(Boolean)])].sort();
  return labels.map((year) => ({
    year,
    accounts: years.find((y) => y.year === year) ?? null,
    events: events.filter((e) => e.year === year),
  }));
}

// Compares each year with the nearest usable year on each side
// (or the two nearest on one side, for the first and last year).
function findOutliers(years, flag) {
  const usable = years.filter((y) => y.revenue > 0);
  if (usable.length < 3) return;
  usable.forEach((current, i) => {
    let refs;
    if (i === 0) refs = [usable[1], usable[2]];
    else if (i === usable.length - 1) refs = [usable[i - 1], usable[i - 2]];
    else refs = [usable[i - 1], usable[i + 1]];

    const ratios = refs.map((r) => current.revenue / r.revenue);
    const low = ratios.every((x) => x <= 1 / OUTLIER_RATIO);
    const high = ratios.every((x) => x >= OUTLIER_RATIO);
    if (!low && !high) return;

    current.warning = { code: 'unusual-scale', possibleUnit: possibleUnit(current, refs) };
    flag('check', 'unusual-scale', { year: current.year, ids: [current.id], possibleUnit: current.warning.possibleUnit });
  });
}

function possibleUnit(current, refs) {
  const reported = UNITS[current.reported.unit];
  return (
    ['rupees', 'lakhs', 'crores'].find((unit) => {
      const candidate = (current.revenue / reported) * UNITS[unit];
      return refs.every((r) => Math.max(candidate / r.revenue, r.revenue / candidate) <= UNIT_FIT_RATIO);
    }) ?? null
  );
}

// Year-on-year change, only between two adjacent years with no warning.
function addChanges(years) {
  years.forEach((y, i) => {
    const prev = years[i - 1];
    const comparable = prev && !prev.warning && !y.warning;
    y.revenueChangePct =
      comparable && prev.revenue > 0 && y.revenue >= 0 && y.revenue != null ? ((y.revenue - prev.revenue) / prev.revenue) * 100 : null;
    y.profitChange = comparable && prev.profit != null && y.profit != null ? y.profit - prev.profit : null;
  });
}

// Flags a repayment dated before every matching loan registration.
// Records without both a lender and an amount are never matched.
function checkLoans(rows, flag) {
  const active = rows.filter((r) => r.status === 'event' && (r.form === 'loan registered' || r.form === 'loan repaid'));
  for (const r of active) {
    if (!loanKey(r)) flag('check', 'incomplete-loan', { year: r.year, ids: [r.id] });
  }
  // One pass to group registrations by lender and amount, one to check repayments.
  const loans = new Map();
  for (const r of active) {
    const key = loanKey(r);
    if (r.form !== 'loan registered' || !r.date || !key) continue;
    const loan = loans.get(key) ?? { earliest: r.date, ids: [] };
    if (r.date < loan.earliest) loan.earliest = r.date;
    loan.ids.push(r.id);
    loans.set(key, loan);
  }
  for (const r of active) {
    if (r.form !== 'loan repaid' || !r.date) continue;
    const loan = loans.get(loanKey(r));
    if (loan && loan.earliest > r.date) {
      flag('check', 'repaid-before-registered', { year: r.year, ids: [r.id, ...loan.ids] });
    }
  }
}

function loanKey({ raw }) {
  const lender = text(raw.lender).toLowerCase();
  const amount = raw.amount_inr;
  return lender && Number.isFinite(amount) && amount > 0 ? stable([lender, amount]) : null;
}

function noteFormats(rows, flag) {
  const units = [...new Set(rows.map((r) => r.unit).filter((u) => Object.hasOwn(UNITS, u ?? '')))].sort();
  if (units.length > 1) flag('info', 'mixed-units', { units });
  const formats = new Set(rows.filter((r) => r.date).map((r) => (r.raw.filed.includes('/') ? 'slash' : 'iso')));
  if (formats.size > 1) flag('info', 'mixed-date-formats');
}

// Accepts YYYY-MM-DD and DD/MM/YYYY, and rejects impossible dates.
export function parseDate(value) {
  if (typeof value !== 'string') return null;
  let match = value.trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
  let y, m, d;
  if (match) [, y, m, d] = match;
  else if ((match = value.trim().match(/^(\d{2})\/(\d{2})\/(\d{4})$/))) [, d, m, y] = match;
  else return null;
  const iso = `${y}-${m}-${d}`;
  const date = new Date(`${iso}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(iso) ? iso : null;
}

function parseYear(value) {
  const match = text(value).match(/^((?:19|20)\d{2})-(\d{2})$/);
  if (!match || (Number(match[1]) + 1) % 100 !== Number(match[2])) return null;
  return match[0];
}

const startOf = (year) => Number(year.slice(0, 4));
const yearLabel = (start) => `${start}-${String((start + 1) % 100).padStart(2, '0')}`;
// Indian financial year: April to March.
const yearOfDate = (iso) => yearLabel(Number(iso.slice(0, 4)) - (Number(iso.slice(5, 7)) < 4 ? 1 : 0));

const publicRow = ({ id, form, status, year, yearSource, date, raw }) => ({ id, form, status, year, yearSource, date, raw });
const text = (value) => (typeof value === 'string' || typeof value === 'number' ? String(value).trim() : '');
const compare = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

// JSON with sorted keys, so equal content always gives an equal string.
function stable(value) {
  if (Array.isArray(value)) return `[${value.map(stable).join(',')}]`;
  if (value && typeof value === 'object') {
    return `{${Object.keys(value).sort().map((k) => `${JSON.stringify(k)}:${stable(value[k])}`).join(',')}}`;
  }
  return JSON.stringify(value) ?? 'null';
}
