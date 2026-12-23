// Kharcha is where other tools post to and part of the dashboard backup. Keep it that way.
const test = require('node:test');
const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const read = name => readFileSync(path.join(__dirname, '..', name), 'utf8');

function kharcha() {
  const data = new Map(Object.entries({
    kharcha_pro_tx_v3: [],
    kharcha_pro_cat_v3: [{id: 'cat-health', name: 'Health & Medical', type: 'expense'}],
    kharcha_pro_acc_v3: [{id: 'acc-cash'}]
  }).map(([key, value]) => [key, JSON.stringify(value)]));
  const localStorage = {getItem: key => data.get(key) ?? null, setItem: (key, value) => data.set(key, String(value))};
  const context = vm.createContext({window: {}, document: {querySelector: () => null}, localStorage, setTimeout, clearTimeout});
  vm.runInContext(read('_kpost.js'), context);
  return {KPost: context.window.KPost, get: key => JSON.parse(data.get(key))};
}

test('Post to Kharcha writes where the Kharcha page reads', async () => {
  const {KPost, get} = kharcha();
  assert.ok(await KPost.post({type: 'expense', amount: 150, cat: 'Health', date: '2026-12-22', note: 'MedBox'}));
  const [entry] = get('kharcha_pro_tx_v3');
  assert.deepEqual([entry.amount, entry.categoryId, entry.accountId, entry.notes], [150, 'cat-health', 'acc-cash', 'MedBox']);
});

test('restoring older records adds only what Kharcha lacks', () => {
  const {KPost, get} = kharcha();
  const bill = {type: 'expense', amount: 90, cat: 'Pets', date: '2026-12-01', note: 'vet'};
  const older = {tx: [bill, bill], shop: [{name: 'Rice', price: 1800}]};   // two identical bills are two bills
  assert.equal(KPost.toPro(older, true).length, 3);
  assert.equal(KPost.toPro(older, true).length, 0);
  assert.equal(get('kharcha_pro_cat_v3').filter(c => c.name === 'Pets').length, 1);
});

test('the Kharcha page keeps the back link, the screen lock and its place in the backup', () => {
  const page = read('Kharcha_Tracker.html'), dashboard = read('index.html');
  assert.match(page, /<html[^>]* data-tool="kharcha"/);
  assert.match(page, /<script src="np-shell\.js"><\/script>/);
  assert.match(page, /<a class="np-back" href="index\.html">All tools<\/a>/);
  const keys = new Set(page.match(/kharcha_pro_[a-z]+_v\d+/g));
  assert.equal(keys.size, 6);
  for (const key of keys) assert(dashboard.includes(key), `the dashboard backup does not cover ${key}`);
});
