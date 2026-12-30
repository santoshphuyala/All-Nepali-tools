const test = require('node:test');
const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..');
const RealDate = Date;
const DAY = 86400000;

function dashboardSource() {
  return readFileSync(path.join(root, 'dashboard-features.js'), 'utf8').replace(
    'readLastBackup, readUsage:',
    'syncNotifications, reminderDate, addIsoDays, readCalendarReminderItems, ' +
    'billOccurrence, billReminderItems, todoAddN, todoOccurrences, todoReminderItems, ' +
    'insuranceReminderItems, fdReminderItems, fdProReminderItems, readLastBackup, readUsage:'
  );
}

function harness({now = RealDate.UTC(2026, 11, 30, 8, 0), values = {}, data = {}} = {}) {
  let currentNow = now;
  const day = RealDate.UTC(2026, 11, 30);
  class FakeDate extends RealDate {
    constructor(...args) { super(...(args.length ? args : [currentNow])); }
    static now() { return currentNow; }
  }
  const stored = new Map();
  Object.entries(values).forEach(([key, value]) => stored.set(key,
    typeof value === 'string' ? value : JSON.stringify(value)));
  const localStorage = {
    getItem: key => stored.has(key) ? stored.get(key) : null,
    setItem: (key, value) => stored.set(key, String(value)),
    removeItem: key => stored.delete(key),
    key: index => [...stored.keys()][index] || null,
    get length() { return stored.size; }
  };
  const indexedDB = {
    open(name) {
      const request = {};
      setTimeout(() => {
        request.result = {
          objectStoreNames: {contains: store => Object.hasOwn(data, `${name}/${store}`)},
          transaction(store) {
            return {objectStore: () => ({getAll() {
              const result = {};
              setTimeout(() => {
                result.result = data[`${name}/${store}`] || [];
                result.onsuccess?.();
              }, 0);
              return result;
            }})};
          },
          close() {}
        };
        request.onsuccess?.();
      }, 0);
      return request;
    }
  };
  const calls = {schedule: [], notify: []};
  const notifications = {
    async schedule(group, items, options) { calls.schedule.push({group, items, options}); return true; },
    async notify(item) { calls.notify.push(item); return true; },
    async request() { return 'granted'; }
  };
  const document = {readyState: 'loading', addEventListener() {}, documentElement: {dataset: {}}};
  const context = vm.createContext({
    console, Date: FakeDate, localStorage, indexedDB, document,
    setTimeout, clearTimeout, setInterval() {}, clearInterval() {},
    TOOLS: [], CATS: [], $ : () => null,
    navigator: {onLine: true},
    NepaliTools: {notifications},
    Capacitor: {getPlatform: () => 'android'}
  });
  context.window = context;
  context.window.NepaliTools = context.NepaliTools;
  context.window.Capacitor = context.Capacitor;
  vm.runInContext(readFileSync(path.join(root, 'bs_cal_data.js'), 'utf8'), context);
  context.bsCalToday = () => day;
  vm.runInContext(dashboardSource(), context, {filename: 'dashboard-features.js'});
  return {
    api: context.NPData, context, calls, data, localStorage,
    now: () => currentNow,
    setNow(value) { currentNow = value; }
  };
}

function bsKey(context, timestamp) {
  const value = context.ad2bsCal(timestamp);
  assert(value, 'test date is inside the BS calendar');
  return `${value.y}-${String(value.m).padStart(2, '0')}-${String(value.d).padStart(2, '0')}`;
}
function numericBsKey(context, timestamp) {
  const value = context.ad2bsCal(timestamp);
  assert(value, 'test date is inside the BS calendar');
  return value.y * 10000 + value.m * 100 + value.d;
}
function ids(items) { return Array.from(items || [], item => item.id); }

test('dashboard synchronizes a lead alarm by alarm time, not by the due-date window', async () => {
  const h = harness({values: {
    'np-notify': '1',
    'billsApp.v1': {reminders: [{id: 'b40', name: 'Internet', due: '2027-02-09', remind: 30, cycle: 'once'}]}
  }});
  const rows = await h.api.collectReminders({forSchedule: true});
  const row = rows.find(item => item.tool === 'bills');
  assert(row, 'the old due date does not hide a future lead alarm');
  assert.equal(row.n, 41);
  assert.deepEqual(ids(row.reminderItems), ['bill|b40|2027-02-09|30']);
  assert.equal(await h.api.syncNotifications(), true);
  const call = h.calls.schedule.find(item => item.group === 'bills');
  assert(call, 'the bills producer group is synchronized');
  assert.deepEqual(ids(call.items), ['bill|b40|2027-02-09|30']);
  assert.equal(call.options.owner, 'dashboard');
});

test('bill recurrence seeks old records and preserves the original month-day anchor', () => {
  const h = harness();
  const monthly = {id: 'month', due: '2026-01-31', cycle: 'monthly', remind: 2};
  assert.equal(h.api.billOccurrence(monthly, 1), '2026-02-28');
  assert.equal(h.api.billOccurrence(monthly, 2), '2026-03-31');
  const items = h.api.billReminderItems({id: 'old', due: '2020-01-31', cycle: 'monthly', remind: 2});
  assert(items.length > 0, 'an old recurring record still has future alarms');
  assert(items.every(item => item.at.getTime() > h.now()));
  assert(ids(items).includes('bill|old|2027-01-31|2'));
  assert(!ids(items).includes('bill|old|2026-12-31|2'), 'a past lead alarm is not scheduled');
});

test('To-Do dashboard alarms distinguish timed minute leads from date leads', () => {
  const h = harness();
  const timed = h.api.todoReminderItems({id: 'timed', title: 'Timed', due: '2027-01-05',
    repeat: 'none', time: '09:00', remind: 30});
  assert.equal(timed.length, 1);
  assert.equal(timed[0].at.getHours(), 8);
  assert.equal(timed[0].at.getMinutes(), 30);
  assert.equal(timed[0].at.getDate(), 5);
  assert.equal(timed[0].exact, true);

  const dated = h.api.todoReminderItems({id: 'dated', title: 'Dated', due: '2027-01-05',
    repeat: 'none', alertDays: 2, time: ''});
  assert.equal(dated.length, 1);
  assert.equal(dated[0].at.getHours(), 9);
  assert.equal(dated[0].at.getDate(), 3);
  assert.equal(dated[0].exact, false);
});

test('To-Do dashboard expansion finds future occurrences of an old monthly series', () => {
  const h = harness();
  const items = h.api.todoReminderItems({id: 'series', title: 'Series', due: '2026-01-31',
    repeat: 'monthly', alertDays: 2, time: ''});
  assert(ids(items).includes('todo|series|2027-01-31|date'));
  assert(items.every(item => item.at.getTime() > h.now()));
  assert.equal(h.api.todoAddN('2026-01-31', 'monthly', 1), '2026-02-28');
  assert.equal(h.api.todoAddN('2026-01-31', 'monthly', 2), '2026-03-31');
});

test('Insurance dashboard scheduling does not truncate ancient premium schedules', () => {
  const h = harness();
  const items = h.api.insuranceReminderItems({id: 'old-policy', holder: 'Alice', expiry: '2027-12-31',
    paymentDue: '1900-01-31', paymentFrequency: 'monthly', premium: 100, status: 'active'});
  const payments = items.filter(item => item.id.startsWith('insurance|pay|'));
  assert(payments.length > 0, 'future premium occurrences survive the old 1,200-month cap');
  assert(payments.every(item => item.at.getTime() > h.now()));
  assert(payments.some(item => item.id === 'insurance|pay|old-policy|2027-01-31'));
});

test('FD Pro dashboard alarms respect the snooze-until date', () => {
  const h = harness();
  const maturity = RealDate.UTC(2027, 1, 1);
  const snooze = RealDate.UTC(2027, 0, 20);
  const deposit = {
    id: 'fd1', maturityDate: bsKey(h.context, maturity), maturity: '2027-02-01',
    reminderSnoozedBs: bsKey(h.context, snooze)
  };
  const items = h.api.fdProReminderItems(deposit);
  assert(!ids(items).some(id => id.includes('|30|')), 'the 30-day alert is still snoozed');
  assert(ids(items).some(id => id.includes('|0|')), 'maturity after the snooze remains eligible');
});

test('dashboard Calendar active and expired snoozes use the snooze key only', async () => {
  const h = harness({values: {'np-notify': '1'}});
  const occurrence = numericBsKey(h.context, RealDate.UTC(2026, 11, 30));
  h.data['npcal/items'] = [{id: 'task1', date: occurrence, type: 'task', text: 'Task', remind: 2, time: '09:00', done: false}];
  const key = `task1@${occurrence}`;
  h.data['npcal/kv'] = [{k: 'npc_snooze', v: {[key]: {at: h.now() + 60000, n: 1}}}];
  let rows = await h.api.collectReminders({forSchedule: true});
  let row = rows.find(item => item.tool === 'calendar');
  assert.deepEqual(ids(row.reminderItems), [`calendar|snooze|task1|${occurrence}|1`]);
  assert(!ids(row.reminderItems).some(id => id.includes('|reminder|') || id.includes('|event|')));

  h.data['npcal/kv'] = [{k: 'npc_snooze', v: {[key]: {at: h.now() - 1000, n: 1}}}];
  h.calls.notify.length = 0;
  rows = await h.api.collectReminders({forSchedule: true});
  row = rows.find(item => item.tool === 'calendar');
  assert.deepEqual(ids(row.reminderItems), []);
  assert.equal(row.catchUpItems[0].dedupeKey, `calendar|snooze|task1|${occurrence}|1`);
  assert.equal(await h.api.syncNotifications(), true);
  assert.equal(h.calls.notify.length, 1);
  assert.equal(h.calls.notify[0].dedupeKey, `calendar|snooze|task1|${occurrence}|1`);
});

test('dashboard Calendar occurrences honor edited lengths over synced corrections', async () => {
  const h = harness();
  const edited = h.context.bsCalLens(2083).slice(), synced = h.context.bsCalLens(2083).slice();
  edited[8] = 31;
  synced[8] = 30;
  h.data['npcal/items'] = [{id: 'corrected', date: 20830931, type: 'bday', text: 'Corrected birthday'}];
  h.data['npcal/kv'] = [
    {k: 'npc_len', v: {2083: edited}},
    {k: 'npc_srclen', v: {2083: synced}}
  ];
  const rows = await h.api.readCalendarReminderItems({forSchedule: true});
  const row = rows.find(item => item.id === 'corrected');
  assert(row, 'the edited-only BS day is not discarded');
  assert.equal(row.occ, 20830931);
});

test('Calendar date conversion falls back safely when length helpers are unavailable', () => {
  const h = harness();
  h.context.bsCalLens = undefined;
  assert.equal(h.api.calendarDateISO('20830931'), null);
  assert.equal(h.context.ad2bsCal(Date.UTC(2026, 11, 30), () => null), null);
});

test('calendar notes remain visible without inventing standalone alarms', async () => {
  const h = harness();
  const occurrence = numericBsKey(h.context, RealDate.UTC(2026, 11, 30));
  h.data['npcal/items'] = [{id: 'note1', date: occurrence, type: 'note', text: 'Private note', remind: 5}];
  const rows = await h.api.collectReminders({forSchedule: true});
  const row = rows.find(item => item.tool === 'calendar');
  assert(row);
  assert.equal(row.reminderItems.length, 0);
});
