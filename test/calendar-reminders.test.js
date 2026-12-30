const test = require('node:test');
const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..');
const html = readFileSync(path.join(root, 'final Nepali Calendar (BS_AD).html'), 'utf8');
const RealDate = Date;

function sourceBetween(start, end, from = 0) {
  const a = html.indexOf(start, from);
  assert.notEqual(a, -1, `missing source marker ${start}`);
  const b = html.indexOf(end, a + start.length);
  assert.notEqual(b, -1, `missing source marker ${end}`);
  return html.slice(a, b);
}

function calendarHarness(now = Date.UTC(2026, 11, 30, 8, 0)) {
  let currentNow = now;
  class FakeDate extends RealDate {
    constructor(...args) { super(...(args.length ? args : [currentNow])); }
    static now() { return currentNow; }
  }
  const values = new Map();
  const localStorage = {
    getItem: key => values.has(key) ? values.get(key) : null,
    setItem: (key, value) => values.set(key, String(value))
  };
  const scheduled = [], notified = [];
  const window = {NepaliTools: {notifications: {
    notify(item) { notified.push(item); return Promise.resolve(true); },
    schedule(group, items) { scheduled.push({group, items}); return Promise.resolve(true); }
  }}};
  window.window = window;
  const context = vm.createContext({
    console, Date: FakeDate, localStorage, window,
    np: false, dg: false, IT: [], OV: {}, SL: {}, PM: {}, H: {}, AM: [],
    NP: '०१२३४५६७८९', MN: [],
    pad: n => String(n).padStart(2, '0'),
    dk: (y, m, d) => y * 10000 + m * 100 + d,
    bsStr: k => `${Math.floor(k / 10000)}-${String(Math.floor(k / 100) % 100).padStart(2, '0')}-${String(k % 100).padStart(2, '0')}`,
    OCC: {}, SNOOZE: {}, FIRED: new Set(), NOTIF: [],
    renderNotifHist() {}, updateNotifBanner() {}, renderDue() {}
  });
  context.oState = (item, key) => context.OCC[`${item.id}@${key}`] ||
    (key === item.date && item.done ? 'd' : '');
  context.setState = (items, snooze = {}, occ = {}) => {
    context.IT = items;
    context.SNOOZE = snooze;
    context.OCC = occ;
    context.FIRED = new Set();
    context.NOTIF = [];
  };
  context.setNow = value => { currentNow = value; };

  // Evaluate the actual classic-script functions. Only the surrounding DOM,
  // storage and notification shell are mocked.
  const sStart = html.indexOf('const S=(');
  const sEnd = html.indexOf('const Y0=', sStart);
  const coreStart = html.indexOf('/* ---------- calendar core (pure) ---------- */');
  const coreEnd = html.indexOf('/* ---------- privacy', coreStart);
  const nfStart = html.indexOf('const NF=new Set();');
  const nfEnd = html.indexOf('function syncCalendarReminders', nfStart);
  const syncStart = html.indexOf('function syncCalendarReminders', nfEnd);
  const syncEnd = html.indexOf('function remindEntriesToday', syncStart);
  const checkStart = html.indexOf('function calendarReminderKey', syncEnd);
  const checkEnd = html.indexOf('function dueList', checkStart);
  const source = html.slice(sStart, sEnd) +
    '\nconst Y0=2000,Y1=2199,BASE=Date.UTC(1943,3,14),DAY=864e5;\n' +
    html.slice(coreStart, coreEnd) + '\n' +
    html.slice(nfStart, nfEnd) + '\n' +
    html.slice(syncStart, syncEnd) + '\n' +
    html.slice(checkStart, checkEnd);
  vm.runInContext(source, context, {filename: 'calendar-reminders.js'});
  return {context, scheduled, notified, setNow: context.setNow};
}

const currentKey = context => vm.runInContext('dk(...calcToday())', context);
const keys = items => Array.from(items, item => item.id);

test('Calendar recurrence seeks clamped months and does not truncate long daily ranges', () => {
  const {context} = calendarHarness();
  const monthly = vm.runInContext(
    'occList({id:1,date:20800131,type:"task",rec:"monthly"},20810201,20810331)', context);
  assert.deepEqual(Array.from(monthly), [20810231, 20810331]);
  const daily = vm.runInContext(
    'occList({id:2,date:20800101,type:"task",rec:"daily"},20800101,20991231)', context);
  assert.equal(daily.length, 7305);
  assert.equal(daily[0], 20800101);
  // 2099 Chaitra has 30 days; the invalid 31st is correctly excluded.
  assert.equal(daily.at(-1), 20991230);
});

test('Calendar foreground reminder uses the exact scheduled dedupe key', () => {
  const harness = calendarHarness();
  const {context, scheduled, notified, setNow} = harness;
  const today = currentKey(context);
  context.setState([{id: 'task', date: today, type: 'task', text: 'Task', remind: 0, time: '09:00', done: false}]);
  vm.runInContext('syncCalendarReminders()', context);
  const scheduledItem = scheduled.at(-1).items[0];
  assert.equal(scheduledItem.id, `calendar|reminder|task|${today}|${today}`);
  assert.equal(notified.length, 0, 'before the timed alert is due');
  setNow(Date.UTC(2026, 11, 30, 9, 0));
  vm.runInContext('checkReminders(false)', context);
  assert.equal(notified.length, 1);
  assert.equal(notified[0].dedupeKey, scheduledItem.id);
});

test('Calendar snooze replaces original alarms and expires as one snoozed alert', () => {
  const harness = calendarHarness();
  const {context, scheduled, notified, setNow} = harness;
  const today = currentKey(context);
  context.setState(
    [{id: 'task', date: today, type: 'task', text: 'Snooze task', remind: 2, time: '09:00', done: false}],
    {[`task@${today}`]: {at: Date.now() + 60000, n: 1}}
  );
  vm.runInContext('syncCalendarReminders();checkReminders(true)', context);
  assert.deepEqual(keys(scheduled.at(-1).items), [`calendar|snooze|task|${today}|1`]);
  assert.equal(notified.length, 0, 'an active snooze suppresses foreground originals');

  context.SNOOZE[`task@${today}`].at = Date.now() - 1000;
  context.FIRED = new Set();
  context.NOTIF = [];
  setNow(Date.now());
  vm.runInContext('syncCalendarReminders();checkReminders(true)', context);
  assert.equal(notified.length, 1);
  assert.equal(notified[0].dedupeKey, `calendar|snooze|task|${today}|1`);
  assert.equal(notified[0].title, '⏰ Snoozed reminder');
  assert(!keys(scheduled.at(-1).items).some(key => key.includes('|reminder|') || key.includes('|event|')));
});

test('Calendar recurring and future event reminders share scheduled keys', () => {
  const harness = calendarHarness();
  const {context, scheduled, notified} = harness;
  const today = currentKey(context);
  const eventDate = vm.runInContext(`shiftBs(${today},2)`, context);
  context.setState([{id: 'event', date: eventDate, type: 'event', text: 'Event', remind: 2, done: false}]);
  vm.runInContext('syncCalendarReminders();checkReminders(true)', context);
  const reminder = scheduled.at(-1).items.find(item => item.id.includes('|reminder|'));
  assert(reminder, 'the lead-time reminder is scheduled');
  assert.equal(notified.length, 1);
  assert.equal(notified[0].dedupeKey, reminder.id);
});
