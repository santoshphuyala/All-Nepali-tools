const test = require('node:test');
const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

// Load the pure AI engine into a bare context (no DOM, no storage).
const source = readFileSync(path.join(__dirname, '..', 'dashboard-ai.js'), 'utf8');
const context = vm.createContext({});
vm.runInContext(source, context);
const {summarise, answer} = context.NPAI;

const today = '2026-12-24';
const nowMs = Date.parse('2026-12-24T06:00:00Z');
const DAY = 864e5;
const isoAgo = n => new Date(Date.parse(today + 'T00:00:00Z') + n * DAY).toISOString().slice(0, 10);

function sample(extra = {}) {
  return {
    today, nowMs, lastBackupMs: nowMs - 2 * DAY,
    fds: [
      {source: 'fd', bank: 'NIC Asia', holder: 'Personal', principal: 500000, rate: 8.5, maturity: isoAgo(5)},
      {source: 'fdpro', bank: 'Nabil', holder: 'Sita', principal: 200000, rate: 9, maturity: '2027-06-01'},
      {source: 'fd', bank: 'Old', holder: 'X', principal: 1, rate: 1, maturity: '2025-01-01'}
    ],
    tasks: [
      {title: 'Pay tax', due: isoAgo(-2)},
      {title: 'Call bank', due: isoAgo(0)},
      {title: 'Send form', due: isoAgo(3)}
    ],
    bills: [{name: 'Internet', due: isoAgo(2)}],
    ins: [{holder: 'Ram', expiry: isoAgo(10)}],
    agr: [],
    tx: [
      {type: 'expense', amount: 1000, date: '2026-11-10', category: 'Food'},
      {type: 'expense', amount: 2000, date: '2026-12-02', category: 'Food'},
      {type: 'expense', amount: 1500, date: '2026-12-20', category: 'Transport'},
      {type: 'income', amount: 50000, date: '2026-12-01', category: 'Salary'},
      {type: 'loan_taken', amount: 10000, date: '2026-11-20', settled: false, party: 'Buba'}
    ],
    usage: {[today]: ['calendar', 'emi'], [isoAgo(-1)]: ['calendar'], [isoAgo(-3)]: ['todo']},
    toolTitle: {calendar: 'Nepali Calendar', emi: 'EMI Calculator', todo: 'To-Do Manager'},
    ...extra
  };
}

test('upcoming FD maturity within 14 days is flagged, and past or far-off ones are handled', () => {
  const s = summarise(sample());
  assert.equal(s.fds.length, 2, 'the expired FD is excluded; the one in 2027 stays in the year window only if within 365 days');
  assert.equal(s.fds[0].bank, 'NIC Asia');
  assert.equal(s.fds[0].days, 5);
  assert.ok(s.attention.some(a => a.tool === 'fd' && /NIC Asia .* matures in 5 days/.test(a.text)));
});

test('overdue tasks are counted and the warning names the first one', () => {
  const s = summarise(sample());
  assert.equal(s.tasks.overdue.length, 1);
  assert.equal(s.tasks.dueToday.length, 1);
  assert.equal(s.tasks.dueSoon.length, 1);
  assert.ok(s.attention.some(a => a.text.includes('“Pay tax”')));
});

test('spending rise against last month is flagged with a percentage', () => {
  const s = summarise(sample());
  assert.equal(s.money.expense, 3500);
  assert.equal(s.money.lastExpense, 1000);
  assert.equal(s.money.change, 2.5);
  assert.ok(s.attention.some(a => a.text.includes('250% higher')));
});

test('a stale or missing backup is flagged, and a never-backed-up app is too', () => {
  const stale = summarise(sample({lastBackupMs: nowMs - 30 * DAY}));
  assert.ok(stale.attention.some(a => a.text.includes('30 days ago')));
  const never = summarise(sample({lastBackupMs: 0}));
  assert.ok(never.attention.some(a => a.text.includes('never made a backup')));
  const fresh = summarise(sample());
  assert.ok(!fresh.attention.some(a => /backup/i.test(a.text)));
});

test('unsettled loans are reported as information, not warnings', () => {
  const s = summarise(sample());
  assert.equal(s.money.openLoans, 1);
  const loan = s.attention.find(a => /loan/.test(a.text));
  assert.equal(loan.level, 'info');
});

test('activity counts days and opens in the last seven days', () => {
  const s = summarise(sample());
  assert.equal(s.activity.daysActive, 3);
  assert.equal(s.activity.opens7, 4);
  assert.equal(s.activity.topTools[0], 'Nepali Calendar');
});

test('empty data produces an all-clear summary without crashing', () => {
  const s = summarise({today, nowMs, lastBackupMs: nowMs});
  assert.equal(s.headline, "You're all caught up.");
  assert.equal(s.fds.length, 0);
  assert.equal(s.money.change, null);
});

test('questions are answered from the same data, in English and Nepali keywords', () => {
  const d = sample();
  const s = summarise(d);
  const fd = answer('next FD maturity', d, s);
  assert.equal(fd.title, 'FD maturities');
  assert.match(fd.lines[0], /NIC Asia/);
  const tasks = answer('overdue tasks', d, s);
  assert.match(tasks.lines.join(' '), /Overdue: Pay tax/);
  const spend = answer('how much did I spend this month', d, s);
  assert.match(spend.lines[0], /Spent this month: ₹3,500/);
  const nep = answer('मेरो खर्च कति?', d, s);
  assert.equal(nep.title, 'Spending this month');
  const unknown = answer('what is the weather', d, s);
  assert.equal(unknown.title, "I can't answer that yet");
});

test('an empty question gets usage examples instead of an empty answer', () => {
  const d = sample();
  const a = answer('   ', d, summarise(d));
  assert.match(a.lines[0], /next FD maturity/);
});
