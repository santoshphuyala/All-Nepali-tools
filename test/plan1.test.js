const test = require('node:test');
const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const read = file => readFileSync(path.join(root, file), 'utf8');

test('bootstrap is scoped under .np-bs so it cannot restyle the existing dashboard', () => {
  const css = read('assets/bootstrap-np.css').replace(/\/\*[\s\S]*?\*\//g, '');
  // Every selector list must start inside the wrapper, including inside @media blocks.
  const selectors = [...css.matchAll(/(?:^|[{};])\s*([^{}@][^{}]*)\{/g)].map(m => m[1].trim());
  assert.ok(selectors.length > 100, 'bootstrap grid and utilities are present');
  const outside = selectors.filter(s => !s.startsWith('.np-bs'));
  assert.deepEqual(outside, [], 'no Bootstrap rule may apply outside .np-bs');
});

test('the phone bottom bar keeps its five controls and their dashboard hooks', () => {
  const html = read('index.html');
  for (const id of ['nav-home', 'nav-search', 'nav-ai', 'nav-rem', 'nav-backup']) {
    assert.ok(html.includes(`id="${id}"`), `${id} exists`);
  }
  assert.ok(html.includes('href="plan1.css"'), 'plan 1 stylesheet is linked');
  assert.ok(html.includes('href="assets/bootstrap-np.css"'), 'bootstrap stylesheet is linked');
  const features = read('dashboard-features.js');
  assert.ok(features.includes("on('nav-rem', () => $('rem-btn').click())"), 'reminders button is wired');
  assert.ok(features.includes("on('nav-backup', () => $('bkopen').click())"), 'backup button is wired');
});
