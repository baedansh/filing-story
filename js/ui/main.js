import { parseInput } from '../load.js';
import { analyse } from '../analyse.js';
import { render } from './render.js';
import { drawCharts } from './charts.js';
import { placeDividers } from './layout.js';

// Belongs to the bundled dataset only; never shown for uploaded files.
const INTRO = "Every product has a story. It begins with how it's packaged.";
const dividers = new ResizeObserver(([entry]) => placeDividers(entry.target));

const app = document.querySelector('#app');
const message = document.querySelector('#message');
const picker = document.querySelector('#file');
let current, view;

function fail(text) {
  message.textContent = text;
  message.hidden = false;
  message.scrollIntoView({ block: 'center' });
}

// Keeps whatever is on screen if the new input is bad.
function show(text, custom = false) {
  const input = parseInput(text);
  if (!input.ok) return fail(input.error);
  try {
    const data = analyse(input.data);
    view = render(app, data, { custom, intro: INTRO });
    const facts = app.querySelector('.facts');
    dividers.disconnect();
    dividers.observe(facts);
    document.fonts.ready.then(() => placeDividers(facts));
    current = data;
    message.hidden = true;
    document.title = `${data.company.slice(0, 60)} | Filing story`;
    drawCharts(app, data.years);
    window.scrollTo(0, 0);
  } catch (error) {
    console.error(error);
    fail('This file could not be processed. Check that it follows the filings format.');
  }
}

async function loadOriginal() {
  try {
    const response = await fetch('data/filings.json');
    if (!response.ok) throw new Error();
    show(await response.text());
  } catch {
    app.innerHTML = '<p>The filings could not be loaded.</p><button class="btn" data-load>Load a JSON file</button>';
  }
}

function openFiling(id) {
  view.filings.showAll();
  document.querySelector('#all').open = true;
  const matches = [...app.querySelectorAll('.filing')].filter((el) => el.dataset.id === id);
  app.querySelectorAll('.filing.target').forEach((el) => el.classList.remove('target'));
  matches.forEach((el) => { el.open = true; el.classList.add('target'); });
  matches[0]?.scrollIntoView();
  matches[0]?.querySelector('summary').focus({ preventScroll: true });
}

document.addEventListener('click', (e) => {
  const t = e.target.closest('[data-filing],[data-load],[data-restore],[data-open-filings],[data-year]');
  if (!t) return;
  if (t.dataset.filing != null) openFiling(t.dataset.filing);
  else if ('load' in t.dataset) picker.click();
  else if ('restore' in t.dataset) loadOriginal();
  else if ('openFilings' in t.dataset) { const all = document.querySelector('#all'); if (all) all.open = true; }
  else if (!document.getElementById(`fy-${t.dataset.year}`)) {
    // The year may be in a later batch of the timeline.
    e.preventDefault();
    const more = document.querySelector('#years > button');
    while (!more.hidden) more.click();
    document.getElementById(`fy-${t.dataset.year}`)?.scrollIntoView();
  }
});

picker.addEventListener('change', async () => {
  const file = picker.files[0];
  picker.value = '';
  if (!file) return;
  if (file.size > 5 * 1024 * 1024) return fail('This file is over 5 MB. Choose a smaller filings file.');
  try { show(await file.text(), true); } catch { fail('This file could not be read.'); }
});

let width = window.innerWidth;
window.addEventListener('resize', () => {
  if (window.innerWidth === width || !current) return;
  width = window.innerWidth;
  drawCharts(app, current.years);
});

loadOriginal();
