import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { analyse, parseDate } from '../js/analyse.js';
import { parseInput } from '../js/load.js';
import { formatReported } from '../js/format.js';

const accounts = (id, start, revenue, extra = {}) => ({
  id, form: 'Accounts', filed: `${start + 1}-10-30`,
  financial_year: `${start}-${String(start + 1).slice(2)}`,
  unit: 'lakhs', revenue, profit: 1, ...extra,
});
const run = (...filings) => analyse({ company: 'Test Co', filings });
const codes = (result) => result.flags.map((f) => f.code);

test('exact duplicate is counted once, even with another date format', () => {
  const r = run(accounts('A', 2020, 10), accounts('A', 2020, 10, { filed: '30/10/2021' }));
  assert.deepEqual(r.counts, { accounts: 1, duplicate: 1 });
});

test('conflicting duplicate is not silently resolved', () => {
  const r = run(accounts('A', 2020, 10), accounts('A', 2020, 12));
  assert.equal(r.years[0].state, 'conflict');
  assert.equal(r.years[0].revenue, null);
  assert.ok(codes(r).includes('conflicting-duplicate'));
});

test('revised filing replaces the earlier one', () => {
  const r = run(accounts('A', 2020, 10), accounts('B', 2020, 12, { filed: '2021-12-01', note: 'Revised' }));
  assert.equal(r.years[0].id, 'B');
  assert.equal(r.counts.superseded, 1);
});

test('two different filings for a year with no revision note is a conflict', () => {
  const r = run(accounts('A', 2020, 10), accounts('B', 2020, 12));
  assert.equal(r.years[0].state, 'conflict');
});

test('invalid dates are flagged and the figures are still used', () => {
  assert.equal(parseDate('2021-02-30'), null);
  assert.equal(parseDate('31/04/2021'), null);
  assert.equal(parseDate('29/10/2019'), '2019-10-29');
  const r = run(accounts('A', 2020, 10, { filed: 'soon' }));
  assert.ok(codes(r).includes('invalid-date'));
  assert.equal(r.years[0].revenue, 1_000_000);
});

test('unknown unit is not converted', () => {
  const r = run(accounts('A', 2020, 10, { unit: 'dollars' }));
  assert.equal(r.years[0].revenue, null);
  assert.equal(r.years[0].reported.revenue, 10);
  assert.ok(codes(r).includes('unknown-unit'));
});

test('missing stays null and zero stays zero', () => {
  const r = run(accounts('A', 2020, 0, { profit: null }));
  assert.equal(r.years[0].revenue, 0);
  assert.equal(r.years[0].profit, null);
  assert.ok(codes(r).includes('missing-profit'));
  assert.ok(!codes(r).includes('missing-revenue'));
});

test('a year with no accounts is a gap, not a zero', () => {
  const r = run(accounts('A', 2019, 10), accounts('B', 2021, 12));
  assert.equal(r.years[1].state, 'missing');
  assert.equal(r.years[1].revenue, null);
});

test('flags an outlier under 100x on one side, without changing it', () => {
  const r = run(accounts('A', 2020, 638), accounts('B', 2021, 8.91), accounts('C', 2022, 1124.6));
  assert.equal(r.years[1].warning.possibleUnit, 'crores');
  assert.equal(r.years[1].revenue, 891_000);
  assert.equal(r.years[0].warning, null);
  assert.equal(r.years[2].warning, null);
  assert.equal(r.years[2].revenueChangePct, null);
});

test('outlier in the latest year is flagged', () => {
  const r = run(accounts('A', 2020, 500), accounts('B', 2021, 600), accounts('C', 2022, 7));
  assert.ok(r.years[2].warning);
  assert.equal(r.years[1].warning, null);
});

test('steady fast growth is not flagged', () => {
  const r = run(accounts('A', 2020, 1), accounts('B', 2021, 10), accounts('C', 2022, 100));
  assert.ok(!codes(r).includes('unusual-scale'));
});

test('repayment dated before registration is flagged', () => {
  const loan = { lender: 'X', amount_inr: 5 };
  const r = run(
    { id: 'L', form: 'Loan registered', filed: '2020-01-01', ...loan },
    { id: 'R', form: 'Loan repaid', filed: '2019-01-01', ...loan },
  );
  assert.ok(codes(r).includes('repaid-before-registered'));
});

test('bad input does not crash', () => {
  for (const text of ['', '{', '[]', '{"filings":[]}']) assert.equal(parseInput(text).ok, false);
  const r = run(null, 5, {});
  assert.equal(r.totalRows, 3);
  assert.equal(r.counts.invalid, 3);
});

test('supplied data: every row accounted for, and order does not matter', () => {
  const data = JSON.parse(readFileSync(new URL('../data/filings.json', import.meta.url), 'utf8'));
  const before = JSON.stringify(data);
  const r = analyse(data);

  assert.deepEqual(r.counts, { accounts: 8, superseded: 1, duplicate: 1, return: 3, event: 6 });
  assert.equal(r.totalRows, 19);
  assert.deepEqual(
    r.flags.filter((f) => f.level === 'check').map((f) => f.code).sort(),
    ['missing-accounts', 'repaid-before-registered', 'unusual-scale'],
  );
  assert.equal(JSON.stringify(data), before, 'input must not be modified');

  const n = data.filings.length;
  const shuffles = [
    [...data.filings].reverse(),
    data.filings.map((_, i) => data.filings[(i * 7) % n]),
    data.filings.map((_, i) => data.filings[(i + 9) % n]),
  ];
  for (const filings of shuffles) assert.deepEqual(analyse({ ...data, filings }), r);
});

const event = (id, form, filed, extra = {}) => ({ id, form, filed, ...extra });

test('timeline works with events and no accounts', () => {
  const r = run(event('I', 'Incorporation', '2016-07-11'), event('D', 'Director left', '2020-01-01'));
  assert.deepEqual(r.years, []);
  assert.deepEqual(r.timeline.map((t) => [t.year, t.accounts, t.events.length]), [
    ['2016-17', null, 1],
    ['2019-20', null, 1],
  ]);
});

test('timeline keeps events before and after the accounts, and undated ones', () => {
  const r = run(
    accounts('A', 2020, 10),
    event('I', 'Incorporation', '2016-07-11'),
    event('D', 'Director left', '2024-05-01'),
    event('U', 'Director joined', 'unknown'),
  );
  assert.deepEqual(r.timeline.map((t) => t.year), ['2016-17', '2020-21', '2024-25']);
  assert.deepEqual(r.years.map((y) => y.year), ['2020-21']);
  assert.deepEqual(r.undated.map((e) => e.id), ['U']);
});

test('loans without both lender and amount are never matched', () => {
  for (const loan of [{}, { lender: 'X' }, { amount_inr: 5 }]) {
    const r = run(
      event('L', 'Loan registered', '2020-01-01', loan),
      event('R', 'Loan repaid', '2019-01-01', loan),
    );
    assert.ok(!codes(r).includes('repaid-before-registered'));
    assert.equal(codes(r).filter((c) => c === 'incomplete-loan').length, 2);
  }
});

test('conflicting records stay out of events and the timeline', () => {
  for (const form of ['Director left', 'Annual return']) {
    const extra = { financial_year: form === 'Annual return' ? '2019-20' : null };
    const r = run(
      event('D', form, '2020-01-01', { ...extra, name: 'A' }),
      event('D', form, '2020-01-01', { ...extra, name: 'B' }),
    );
    assert.deepEqual(r.events, []);
    assert.deepEqual(r.timeline, []);
    assert.equal(r.disputed.length, 2);
    assert.ok(codes(r).includes('conflicting-duplicate'));
  }
});

test('same figures without a revision marker are equivalent, not revised', () => {
  const r = run(accounts('A', 2020, 100), accounts('B', 2020, 1, { unit: 'crores', profit: 0.01 }));
  assert.deepEqual(r.counts, { accounts: 1, equivalent: 1 });
  assert.equal(r.years[0].earlier.length, 0);
  assert.ok(codes(r).includes('equivalent-accounts'));
  assert.ok(!codes(r).includes('revised-accounts'));
});

test('a marked revision with the same figures is still a revision', () => {
  const r = run(accounts('A', 2020, 10), accounts('B', 2020, 10, { note: 'Revised' }));
  assert.deepEqual(r.counts, { accounts: 1, superseded: 1 });
});

test('different figures in an unknown unit are not treated as equal', () => {
  const r = run(accounts('A', 2020, 10, { unit: 'dollars' }), accounts('B', 2020, 99, { unit: 'dollars' }));
  assert.equal(r.years[0].state, 'conflict');
});

test('only a note starting with "Revised" marks a revision', () => {
  const r = run(accounts('A', 2020, 10), accounts('B', 2020, 20, { note: 'Not revised' }));
  assert.equal(r.years[0].state, 'conflict');
});

test('a newer or undated unmarked filing with different figures is a conflict', () => {
  for (const filed of ['2022-01-01', 'unknown']) {
    const r = run(accounts('A', 2020, 10, { note: 'Revised' }), accounts('B', 2020, 20, { filed }));
    assert.equal(r.years[0].state, 'conflict');
  }
});

test('a newer unmarked repeat of a revision is equivalent', () => {
  const r = run(accounts('A', 2020, 10, { note: 'Revised' }), accounts('B', 2020, 10, { filed: '2022-01-01' }));
  assert.deepEqual(r.counts, { accounts: 1, equivalent: 1 });
});

test('same revenue in different units matches when profit is missing', () => {
  const r = run(
    accounts('A', 2020, 100000, { unit: 'rupees', profit: null }),
    accounts('B', 2020, 1, { profit: null }),
  );
  assert.deepEqual(r.counts, { accounts: 1, equivalent: 1 });
});

test('no growth percentage to or from negative revenue', () => {
  const r = run(accounts('A', 2020, 10), accounts('B', 2021, -5), accounts('C', 2022, 10));
  assert.equal(r.years[1].revenue, -500_000);
  assert.equal(r.years[1].revenueChangePct, null);
  assert.equal(r.years[2].revenueChangePct, null);
});

test('out-of-range amounts never become Infinity', () => {
  const r = run(accounts('A', 2020, 1e308, { unit: 'crores' }));
  assert.equal(r.years[0].revenue, null);
  assert.ok(codes(r).includes('out-of-range-revenue'));
});

test('malformed values can be displayed without crashing', () => {
  const r = run(accounts('A', 2020, { toString: 1 }));
  assert.equal(formatReported(r.years[0].reported.revenue, 'lakhs'), 'Unreadable value');
});

test('date format warning needs two formats', () => {
  const r = run(accounts('A', 2020, 10, { filed: '30/10/2021' }));
  assert.ok(!codes(r).includes('mixed-date-formats'));
});

test('one registration after the repayment is fine if another came before', () => {
  const loan = { lender: 'X', amount_inr: 5 };
  const r = run(
    event('L1', 'Loan registered', '2018-01-01', loan),
    event('R', 'Loan repaid', '2019-01-01', loan),
    event('L2', 'Loan registered', '2020-01-01', loan),
  );
  assert.ok(!codes(r).includes('repaid-before-registered'));
});
