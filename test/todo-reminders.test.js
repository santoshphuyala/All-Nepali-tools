const test = require('node:test');
const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..');
const html = readFileSync(path.join(root, 'To-Do Manager.html'), 'utf8');
const script = html.match(/<script>([\s\S]*?)<\/script>/)[1];
const RealDate = Date;

function between(start, end) {
  const a = script.indexOf(start);
  assert.notEqual(a, -1, `missing ${start}`);
  const b = script.indexOf(end, a + start.length);
  assert.notEqual(b, -1, `missing ${end}`);
  return script.slice(a, b);
}

function todoHarness(now = RealDate.UTC(2026, 11, 30, 8, 0), tasks = []) {
  class FakeDate extends RealDate {
    constructor(...args) { super(...(args.length ? args : [now])); }
    static now() { return now; }
  }
  const scheduled = [];
  const context = vm.createContext({
    Date: FakeDate, DAY: 86400000, console,
    tasks,
    today: () => '2026-12-30',
    uOf: iso => Date.UTC(...iso.split('-').map((part, index) => index === 1 ? Number(part) - 1 : Number(part))),
    isoU: ms => new Date(ms).toISOString().slice(0, 10),
    BSD: {}, ad2bs: () => null, bs2ad: () => null,
    window: {NepaliTools: {notifications: {
      schedule(group, items, options) { scheduled.push({group, items, options}); return Promise.resolve(true); }
    }}}
  });
  vm.runInContext(between('function addN(', 'const addInt='), context);
  const repeatLine = script.split('\n').find(line => line.startsWith('const repeatOf='));
  const alertLine = script.split('\n').find(line => line.startsWith('const ad='));
  assert(repeatLine && alertLine, 'legacy repeat helpers exist');
  vm.runInContext(repeatLine + '\n' + alertLine, context);
  vm.runInContext(between('function occs(', 'const miss='), context);
  vm.runInContext(between('function syncTodoReminders()', 'async function load()'), context);
  return {context, scheduled};
}

test('To-Do recurrence seeks old series and retains clamped month ends', () => {
  const {context} = todoHarness();
  assert.equal(context.addN('2026-01-31', 'monthly', 1), '2026-02-28');
  assert.equal(context.addN('2026-01-31', 'monthly', 2), '2026-03-31');
  const occurrences = context.occs({due: '2020-01-31', repeat: 'monthly'}, '2026-12-30', '2027-02-28');
  assert.deepEqual(Array.from(occurrences), ['2026-12-31', '2027-01-31', '2027-02-28']);
});

test('To-Do scheduler uses 09:00 for date leads and subtracts minute leads from the time', async () => {
  const tasks = [
    {id: 'timed', title: 'Timed', due: '2027-01-05', repeat: 'none', time: '09:00', remind: 30},
    {id: 'dated', title: 'Dated', due: '2027-01-05', repeat: 'none', alertDays: 2, time: ''}
  ];
  const {context, scheduled} = todoHarness(RealDate.UTC(2026, 11, 30, 8), tasks);
  await context.syncTodoReminders();
  const items = scheduled.at(-1).items;
  const timed = items.find(item => item.id === 'todo|timed|2027-01-05|09:00');
  const dated = items.find(item => item.id === 'todo|dated|2027-01-05|date');
  assert.equal(timed.at.getHours(), 8);
  assert.equal(timed.at.getMinutes(), 30);
  assert.equal(timed.at.getDate(), 5);
  assert.equal(timed.exact, true);
  assert.equal(dated.at.getHours(), 9);
  assert.equal(dated.at.getDate(), 3);
  assert.equal(dated.exact, false);
  assert.equal(scheduled.at(-1).options.owner, 'standalone');
});

test('To-Do scheduler includes a later occurrence when its lead alarm is within 90 days', async () => {
  const tasks = [{id: 'horizon', title: 'Horizon', due: '2026-01-31', repeat: 'monthly', alertDays: 32, time: ''}];
  const {context, scheduled} = todoHarness(RealDate.UTC(2026, 11, 30, 8), tasks);
  await context.syncTodoReminders();
  const item = scheduled.at(-1).items.find(entry => entry.id === 'todo|horizon|2027-04-30|date');
  assert(item, 'the occurrence beyond the old 60-day occurrence window is included');
  assert.equal(item.at.toISOString().slice(0, 10), '2027-03-29');
});

test('legacy To-Do records without repeat default to a one-time task', async () => {
  const tasks = [{id: 'legacy', title: 'Legacy', due: '2027-01-05', alertDays: null, time: ''}];
  const {context, scheduled} = todoHarness(RealDate.UTC(2026, 11, 30, 8), tasks);
  await context.syncTodoReminders();
  const items = scheduled.at(-1).items;
  assert.equal(items.length, 1);
  assert.equal(items[0].id, 'todo|legacy|2027-01-05|date');
  assert.equal(items[0].at.toISOString().slice(0, 10), '2027-01-03');
  assert.equal(vm.runInContext("ad({repeat:'none',alertDays:'invalid'})", context), 2);
});
