const test = require('node:test');
const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..');
const RealDate = Date;
const DAY = 86400000;
const iso = date => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
const isoUTC = date => date.toISOString().slice(0, 10);

function classicHarness() {
  const html = readFileSync(path.join(root, 'FD_Manager_Nepal.html'), 'utf8');
  const start = html.indexOf('function syncFdReminders()');
  const end = html.indexOf('function askFdNotifications()', start);
  assert(start >= 0 && end > start);
  const scheduled = [];
  const context = vm.createContext({
    Date: RealDate, iso, console, fds: [],
    window: {NepaliTools: {notifications: {schedule(group, items, options) {
      scheduled.push({group, items, options}); return Promise.resolve(true);
    }}}}
  });
  vm.runInContext(html.slice(start, end), context);
  return {context, scheduled};
}

test('classic FD keeps one final payout with the maturity key and honors receipts', () => {
  const {context, scheduled} = classicHarness();
  const maturity = new RealDate(2027, 0, 20, 9);
  context.fds = [{id: 'one', bank: 'Bank', remind: true, rcv: []}];
  context.calc = () => ({end: maturity, rows: [{d: maturity}, {d: maturity}]});
  context.syncFdReminders();
  let items = scheduled.at(-1).items;
  assert.equal(items.filter(item => item.id.startsWith('fd|payout|')).length, 0,
    'duplicate rows are represented by the final maturity alert');
  assert(items.some(item => item.id === 'fd|maturity|one|0|2027-01-20'));

  context.fds[0].rcv = [{k: '1|2027-01-20'}];
  context.calc = () => ({end: maturity, rows: [{d: maturity}, {d: new RealDate(2027, 0, 25, 9)}]});
  context.syncFdReminders();
  items = scheduled.at(-1).items;
  assert(!items.some(item => item.id.startsWith('fd|payout|')), 'a received final payout is not scheduled');

  context.fds[0].rcv = [];
  context.calc = () => ({end: maturity, rows: []});
  context.syncFdReminders();
  items = scheduled.at(-1).items;
  assert(items.some(item => item.id === 'fd|maturity|one|0|2027-01-20'),
    'a deposit without installment rows still has a maturity alert');
});

function proHarness() {
  const html = readFileSync(path.join(root, 'FD_Manager_Pro.html'), 'utf8');
  const snoozeStart = html.indexOf('function isReminderSnoozed(');
  const snoozeEnd = html.indexOf('/** what the user should be nagged about', snoozeStart);
  const syncStart = html.indexOf('function syncFdProReminders()');
  const syncEnd = html.indexOf('function askFdProNotifications()', syncStart);
  assert(snoozeStart >= 0 && snoozeEnd > snoozeStart && syncStart >= 0 && syncEnd > syncStart);
  const scheduled = [];
  const parse = key => {
    const match = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(String(key || ''));
    return match ? {y: +match[1], m: +match[2], d: +match[3]} : null;
  };
  const toAd = day => day ? new RealDate(Date.UTC(day.y, day.m - 1, day.d)) : null;
  const context = vm.createContext({
    Date: RealDate, console, S: {deps: []}, receipts: [], rows: [],
    parseBsKey: parse,
    bsToAd: (y, m, d) => toAd({y, m, d}),
    formatAd: date => isoUTC(date),
    addDaysBs(day, amount) {
      const date = new RealDate(toAd(day).getTime() + amount * DAY);
      return {y: date.getUTCFullYear(), m: date.getUTCMonth() + 1, d: date.getUTCDate()};
    },
    diffDaysBs: (a, b) => Math.round((toAd(b) - toAd(a)) / DAY),
    todayBs: () => parse('2026-12-30'),
    Receipts() { return context.receipts; },
    reconcileDep() { return {rows: context.rows}; },
    window: {NepaliTools: {notifications: {schedule(group, items, options) {
      scheduled.push({group, items, options}); return Promise.resolve(true);
    }}}}
  });
  vm.runInContext(html.slice(snoozeStart, snoozeEnd) + '\n' + html.slice(syncStart, syncEnd), context);
  return {context, scheduled};
}

test('FD Pro scheduler suppresses snoozed leads and paid installments', () => {
  const {context, scheduled} = proHarness();
  context.S.deps = [{id: 'fdpro1', status: 'active', bank: 'Bank', maturityDate: '2027-01-31',
    reminderSnoozedBs: '2027-01-20'}];
  context.rows = [
    {key: '2027-01-25', idx: 1, due: parseForTest('2027-01-25'), status: 'future'},
    {key: '2027-01-26', idx: 2, due: parseForTest('2027-01-26'), status: 'paid'}
  ];
  context.syncFdProReminders();
  const items = scheduled.at(-1).items;
  assert(!items.some(item => item.id.includes('|30|')), '30-day lead remains snoozed');
  assert(!items.some(item => item.id.includes('|15|')), '15-day lead remains snoozed');
  assert(items.some(item => item.id.includes('|10|')), '10-day lead is after the snooze');
  assert(items.some(item => item.id === 'fdpro|payout|fdpro1|2027-01-25|1'));
  assert(!items.some(item => item.id.includes('2027-01-26')), 'paid installment is not scheduled');
  assert.equal(scheduled.at(-1).options.owner, 'standalone');
});

function parseForTest(key) {
  const [y, m, d] = key.split('-').map(Number);
  return {y, m, d};
}
