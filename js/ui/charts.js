// Two SVG charts sharing the same year positions, plus a tap/hover readout.
import { formatMoney, formatReported } from '../format.js';
import { esc, source, warnIcon, unitHint } from './dom.js';

const LEFT = 56, TOP = 22, H = 170, BOTTOM = 26;

export function drawCharts(root, years) {
  const box = root.querySelector('#charts');
  if (!box) return;
  const width = Math.max(box.clientWidth, LEFT + years.length * 25);
  const step = (width - LEFT) / years.length;
  const x = (i) => LEFT + step * (i + 0.5);
  const every = Math.ceil(30 / step);

  function chart(field, title) {
    const values = years.map((y) => y[field]).filter((v) => v != null);
    const min = Math.min(0, ...values);
    const max = Math.max(0, ...values) || (min ? 0 : 1);
    const y = (v) => TOP + ((max - v) / (max - min)) * H;
    let svg = '';
    for (const tick of new Set([max, max / 2, 0, min])) {
      svg += `<line x1="${LEFT}" x2="${width}" y1="${y(tick)}" y2="${y(tick)}" stroke="var(--line)"/><text x="0" y="${y(tick) + 4}">${esc(formatMoney(tick))}</text>`;
    }
    years.forEach((d, i) => {
      const cx = x(i), v = d[field], suspect = !!d.warning;
      if (d.state !== 'reported' || v == null) {
        svg += `<rect x="${cx - step * 0.35}" y="${TOP}" width="${step * 0.7}" height="${H}" fill="url(#hatch-${field})"/><text x="${cx}" y="${TOP + H / 2}" text-anchor="middle" fill="var(--text)">${d.state === 'conflict' ? '≠' : 'n/a'}</text>`;
        return;
      }
      if (field === 'revenue') {
        const prev = years[i - 1];
        if (prev?.revenue != null) {
          const doubt = suspect || prev.warning;
          svg += `<line x1="${x(i - 1)}" y1="${y(prev.revenue)}" x2="${cx}" y2="${y(v)}" stroke="var(${doubt ? '--warn' : '--revenue'})" stroke-width="2" ${doubt ? 'stroke-dasharray="4 4"' : ''}/>`;
        }
        svg += suspect
          ? `<path d="M${cx} ${y(v) - 7}l7 7-7 7-7-7z" fill="var(--bg)" stroke="var(--warn)" stroke-width="2"/>`
          : `<circle cx="${cx}" cy="${y(v)}" r="3.5" fill="var(--revenue)"/>`;
      } else {
        const w = Math.min(28, step * 0.55);
        const h = v === 0 ? 2 : Math.max(2, Math.abs(y(v) - y(0)));
        svg += `<rect x="${cx - w / 2}" y="${v >= 0 ? y(0) - h : y(0)}" width="${w}" height="${h}" fill="var(${v < 0 ? '--loss' : '--profit'})" ${suspect ? 'stroke="var(--warn)" stroke-width="2" stroke-dasharray="3 2"' : ''}/>`;
      }
      if (v === 0) svg += `<text x="${cx}" y="${y(0) - 10}" text-anchor="middle">0</text>`;
      if (suspect) svg += `<text x="${cx}" y="${y(v) - 12}" text-anchor="middle" fill="var(--warn)" font-weight="600">!</text>`;
    });
    years.forEach((d, i) => {
      if (i % every === 0) svg += `<text x="${x(i)}" y="${TOP + H + 18}" text-anchor="middle">${d.year.slice(2)}</text>`;
      svg += `<rect class="hit" data-i="${i}" x="${x(i) - step / 2}" y="0" width="${step}" height="${TOP + H + BOTTOM}" ${field === 'revenue' ? `tabindex="0" role="button" aria-label="Show figures for ${d.year}"` : ''}/>`;
    });
    return `<h3>${title}</h3><svg class="chart" width="${width}" height="${TOP + H + BOTTOM}" role="group" aria-label="${title} by financial year"><defs><pattern id="hatch-${field}" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><line y2="6" stroke="var(--muted)" stroke-opacity=".45" stroke-width="2"/></pattern></defs>${svg}</svg>`;
  }

  box.innerHTML = chart('revenue', 'Revenue') + chart('profit', 'Profit and loss');

  const readout = root.querySelector('#readout');
  function select(i) {
    const d = years[i];
    box.querySelectorAll('.hit').forEach((r) => r.classList.toggle('on', Number(r.dataset.i) === i));
    let body;
    if (d.state === 'missing') body = '<p>No accounts for this year in this data. This is not a zero.</p>';
    else if (d.state === 'conflict') body = '<p>Filings disagree, so no figure is shown. See data checks.</p>';
    else
      body = `<div class="values"><span>Revenue ${formatMoney(d.revenue)}</span><span>${d.profit < 0 ? 'Loss' : 'Profit'} ${formatMoney(d.profit == null ? null : Math.abs(d.profit))}</span></div>
        <p class="muted">As filed: ${esc(formatReported(d.reported.revenue, d.reported.unit))}. Source ${source(d.id)}</p>
        ${d.warning ? `<p class="warning-text">${warnIcon} Unusual compared with nearby years. ${unitHint(d)}Verify before use.</p>` : ''}`;
    readout.innerHTML = `<h3>FY ${d.year}</h3>${body}`;
  }
  for (const type of ['pointerover', 'click', 'focusin']) {
    box.addEventListener(type, (e) => e.target.dataset.i != null && select(Number(e.target.dataset.i)));
  }
  box.onkeydown = (e) => {
    if (e.target.dataset.i != null && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); select(Number(e.target.dataset.i)); }
  };
  select(years.length - 1);
  box.scrollLeft = box.scrollWidth; // long histories open at the latest year
}
