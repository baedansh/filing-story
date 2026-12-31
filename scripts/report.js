// Prints the analysis. Usage: node scripts/report.js [path-to-json]
import { readFileSync } from 'node:fs';
import { parseInput } from '../js/load.js';
import { analyse } from '../js/analyse.js';
import { formatMoney, formatReported } from '../js/format.js';

const path = process.argv[2] ?? new URL('../data/filings.json', import.meta.url);
const input = parseInput(readFileSync(path, 'utf8'));
if (!input.ok) {
  console.error(input.error);
  process.exit(1);
}
const result = analyse(input.data);

console.log(result.company);
console.table(
  result.years.map((y) => ({
    year: y.year,
    id: y.id ?? y.state,
    reported: y.reported ? formatReported(y.reported.revenue, y.reported.unit) : '-',
    revenue: formatMoney(y.revenue),
    profit: formatMoney(y.profit),
    warning: y.warning ? `${y.warning.code} (maybe ${y.warning.possibleUnit ?? '?'})` : '',
  })),
);
for (const f of result.flags) {
  console.log(`[${f.level}] ${f.code} ${f.year ?? ''} ${(f.ids ?? []).join(', ')}`);
}
console.log('\nRows:', result.totalRows, result.counts);
