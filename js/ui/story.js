// Plain-English text built only from processed data. It never guesses causes.
import { formatMoney, formatDate, formatPercent } from '../format.js';
import { safe, source, unitHint } from './dom.js';

const abs = (v) => formatMoney(Math.abs(v));

export function summary({ years, events }) {
  const clean = years.filter((y) => y.state === 'reported' && !y.warning && y.revenue != null);
  if (!clean.length) return `There are no usable accounts in this data. ${events.length} other records are listed below.`;
  const a = clean[0], b = clean.at(-1);
  let out = a === b
    ? `Revenue was ${formatMoney(a.revenue)} in ${a.year}.`
    : `Revenue was ${formatMoney(a.revenue)} in ${a.year} and ${formatMoney(b.revenue)} in ${b.year}.`;
  if (b.profit != null) out += ` ${b.year} shows a ${b.profit < 0 ? 'loss' : 'profit'} of ${abs(b.profit)}.`;
  const losses = years.filter((y) => y.profit < 0).map((y) => y.year);
  if (losses.length) out += losses.length > 4 ? ` Losses appear in ${losses.length} years.` : ` Losses appear in ${losses.join(', ')}.`;
  return out;
}

function eventText({ form, raw }) {
  const money = (v) => (Number.isFinite(v) ? formatMoney(v) : 'an unstated amount');
  switch (form) {
    case 'incorporation': {
      const names = Array.isArray(raw.directors) ? raw.directors.slice(0, 6).map((n) => safe(n)).join(', ') : '';
      return `The company was incorporated with capital of ${money(raw.capital_inr)}${names ? `. Directors: ${names}` : ''}.`;
    }
    case 'director joined': return `${safe(raw.name)} joined as director.`;
    case 'director left': return `${safe(raw.name)} left as director.`;
    case 'share allotment': return `${safe(raw.shares)} shares were allotted, raising ${money(raw.raised_inr)}.`;
    case 'loan registered': return `A loan of ${money(raw.amount_inr)} from ${safe(raw.lender)} was registered.`;
    case 'loan repaid': return `A loan of ${money(raw.amount_inr)} from ${safe(raw.lender)} was recorded as repaid.`;
    case 'annual return': return `The annual return lists ${safe(raw.shareholders)} shareholders.`;
    default: return `A “${safe(form)}” filing was recorded.`;
  }
}

export function eventLine(e) {
  const when = e.date ? `Filed ${formatDate(e.date)}` : 'Date not available';
  return `<p>${eventText(e)} <span class="event">${when} ${source(e.id)}</span></p>`;
}

function headline({ accounts: a, events }, prev) {
  if (events.some((e) => e.form === 'incorporation')) return 'Company incorporated';
  if (!a) return events.length === 1 ? `${safe(events[0].form[0].toUpperCase() + events[0].form.slice(1))}` : `${events.length} company updates`;
  if (a.state === 'missing') return 'No accounts in this data';
  if (a.state === 'conflict') return 'Filings disagree';
  if (a.warning) return 'Figures need verification';
  if (a.profit < 0) return `Loss of ${abs(a.profit)}`;
  if (prev?.profit < 0 && a.profit > 0) return 'Back to profit';
  if (a.revenueChangePct > 0) return `Revenue up ${formatPercent(a.revenueChangePct)}`;
  if (a.revenueChangePct < 0) return `Revenue down ${formatPercent(a.revenueChangePct)}`;
  if (a.profit > 0) return `Profit of ${abs(a.profit)}`;
  return a.profit === 0 ? 'Broke even' : 'Accounts filed';
}

export function yearRow(entry, years) {
  const a = entry.accounts;
  const prev = years[years.indexOf(a) - 1];
  let money = '';
  if (a?.state === 'reported') {
    const result = a.profit == null ? 'profit not available' : `${a.profit < 0 ? 'loss' : 'profit'} ${abs(a.profit)}`;
    money = `<p>Revenue ${formatMoney(a.revenue)}, ${result}. ${a.revised ? 'Revised figures. ' : ''}${source(a.id)}</p>`;
    if (a.warning) money += `<p class="warning-text">These figures are far out of line with nearby years. They are shown as filed. ${unitHint(a)}Verify the source filing.</p>`;
  } else if (a) {
    money = `<p>${a.state === 'missing' ? 'No accounts were found for this year.' : 'No figure is shown until the conflict is resolved.'}</p>`;
  }
  return `<article class="row" id="fy-${entry.year}"><time>FY ${entry.year}</time><div><h3>${headline(entry, prev)}</h3>${money}${entry.events.map(eventLine).join('')}</div></article>`;
}
