// _qa.js smart entry: the last saved entry comes back, a repeat asks first, and
// secrets, ids and dates are never replayed.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const {JSDOM} = require('jsdom');

const qa = fs.readFileSync(path.join(__dirname, '..', '_qa.js'), 'utf8');
const tick = () => new Promise((r) => setTimeout(r, 0));

const form = (extra) => '<div class="box"><input id="f_n"><input id="f_a" type="number">' +
  '<input id="f_d" type="date"><input id="f_pin" type="password">' + (extra || '') +
  '<button id="sv">Save</button></div>';

function page(html) {
  const dom = new JSDOM('<!doctype html><html lang="en" data-tool="bills"><body>' + html + '</body></html>',
    {url: 'https://example.test/', runScripts: 'outside-only', pretendToBeVisual: true});
  dom.window.eval(qa);
  dom.window.QA.wire({});
  return dom;
}

// What the page's own save handler does: record that it was called.
function wireSave(dom, log) {
  dom.window.document.getElementById('sv').addEventListener('click', () => {
    log.push(dom.window.document.getElementById('f_n').value);
  });
}

function fill(w, values) {
  Object.keys(values).forEach((id) => { w.document.getElementById(id).value = values[id]; });
}

const SAVED = {f_n: 'Netflix', f_a: '500', f_d: '2026-12-25', f_pin: '1234'};

test('an entry form gets the remembered values back, but not its date or pin', async () => {
  const log = [];
  const dom = page(form());
  const w = dom.window;
  wireSave(dom, log);

  fill(w, SAVED);
  w.document.getElementById('sv').click();
  assert.deepEqual(log, ['Netflix'], 'the page saved the entry');

  w.document.body.innerHTML = form();          // the dialog closes and reopens
  wireSave(dom, log);
  await tick();

  assert.equal(w.document.getElementById('f_n').value, 'Netflix', 'name is offered again');
  assert.equal(w.document.getElementById('f_a').value, '500', 'amount is offered again');
  assert.equal(w.document.getElementById('f_d').value, '', 'the date is never replayed');
  assert.equal(w.document.getElementById('f_pin').value, '', 'the pin is never replayed');
  assert.ok(w.document.querySelector('#qaLast'), 'a Last button is added to the form');
});

test('the remembered values are stored without the pin', () => {
  const dom = page(form());
  const w = dom.window;
  fill(w, SAVED);
  w.document.getElementById('sv').click();
  const keys = Object.keys(w.localStorage).filter((k) => k.indexOf('np-smart:') === 0);
  assert.equal(keys.length, 1, 'one memory per form');
  const stored = w.localStorage.getItem(keys[0]);
  assert.doesNotMatch(stored, /1234/, 'the pin must never reach storage');
  assert.match(stored, /Netflix/);
});

test('editing an existing record never inherits the remembered values', async () => {
  const dom = page(form());
  const w = dom.window;
  fill(w, SAVED);
  w.document.getElementById('sv').click();

  w.document.body.innerHTML = '<div class="box"><input id="f_n" value="Insurance">' +
    '<input id="f_a" type="number"><input id="f_d" type="date"><input id="f_pin" type="password">' +
    '<button id="sv">Save</button></div>';
  await tick();

  assert.equal(w.document.getElementById('f_n').value, 'Insurance', 'the record keeps its own name');
  assert.equal(w.document.getElementById('f_a').value, '', 'and is not padded with the last amount');
});

test('saving the same entry twice asks first', () => {
  const log = [];
  const dom = page(form());
  const w = dom.window;
  wireSave(dom, log);
  fill(w, SAVED);

  w.confirm = () => true;
  w.document.getElementById('sv').click();
  assert.deepEqual(log, ['Netflix'], 'the first save goes through');

  w.confirm = () => false;
  w.document.getElementById('sv').click();
  assert.deepEqual(log, ['Netflix'], 'declining the duplicate prompt blocks the second save');

  w.confirm = () => true;
  w.document.getElementById('sv').click();
  assert.deepEqual(log, ['Netflix', 'Netflix'], 'accepting it saves again');
});

test('a different entry is not treated as a duplicate', () => {
  const log = [];
  const dom = page(form());
  const w = dom.window;
  wireSave(dom, log);
  let asked = 0;
  w.confirm = () => { asked++; return true; };

  fill(w, SAVED);
  w.document.getElementById('sv').click();
  fill(w, {f_n: 'Netflix', f_a: '900'});
  w.document.getElementById('sv').click();

  assert.equal(asked, 0, 'a changed amount is a new entry');
  assert.deepEqual(log, ['Netflix', 'Netflix']);
});

test('a page with no entry form is left alone', () => {
  const dom = page('<div><input id="q" type="search"><button id="go">Search</button></div>');
  const w = dom.window;
  assert.equal(w.document.querySelector('#qaLast'), null, 'no Last button on a search box');
  assert.deepEqual(Object.keys(w.localStorage), [], 'and nothing is stored');
});
