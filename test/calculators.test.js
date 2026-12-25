// Calculator maths and PIN storage for tools that had no tests.
// Run with node --test. No browser or npm packages required.
const test = require('node:test');
const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const bank = readFileSync(path.join(__dirname, '..', 'Bank_Interest_Calculator.html'), 'utf8');

// The BS calendar tables and the pure date/interest helpers, without the DOM.
function bankMaths() {
  const start = bank.indexOf('var BS_CAL_BAISAKH');
  const end = bank.indexOf('var DB_NAME');
  assert.notEqual(start, -1);
  assert.notEqual(end, -1);
  const context = vm.createContext({Date, Math, Number, String, Object, Array, JSON, RegExp});
  vm.runInContext(bank.slice(start, end), context);
  return context;
}

test('BS and AD dates round-trip through the bank calculator tables', () => {
  const m = bankMaths();
  assert.equal(m.bsToAdIso('2082-01-01'), '2025-04-14');
  assert.equal(m.bsToAdIso('2083-01-01'), '2026-04-14');
  assert.equal(m.adToBsStr('2025-04-14'), '2082-01-01');
  assert.ok(!m.bsToAdIso('1999-01-01'), 'a year outside the table has no AD date');
  assert.equal(m.isValidBs('2082-13-01'), false);
});

test('quarterly interest is a valid, chained schedule at the stated rate', () => {
  const m = bankMaths();
  // R is a fraction: the caller divides the user's percentage by 100 first.
  const schedule = m.buildBsQuarterlySchedule(100000, 0.10, 5, '2082-01-01', '2083-01-01');
  assert.equal(schedule.totalDays, 365);
  assert.equal(schedule.rows.length, 5);

  let open = 100000;
  let net = 0;
  let gross = 0;
  for (const row of schedule.rows) {
    assert.equal(row.openBal, open, 'each quarter starts at the previous closing balance');
    assert.ok(Math.abs(row.gross - row.openBal * 0.10 * (row.days / 365)) < 1e-9);
    assert.ok(Math.abs(row.net - row.gross * 0.95) < 1e-9, '5% tax on each quarter');
    assert.ok(Math.abs(row.closeBal - (row.openBal + row.net)) < 1e-9);
    assert.ok(row.days > 0);
    open = row.closeBal;
    gross += row.gross;
    net += row.net;
  }
  assert.ok(Math.abs(schedule.gross - gross) < 1e-9);
  assert.ok(Math.abs(schedule.net - net) < 1e-9);
  assert.ok(Math.abs(schedule.taxAmt - gross * 0.05) < 1e-9);
  assert.ok(Math.abs(schedule.maturity - (100000 + net)) < 1e-9);
  // A year at 10% with 5% tax is ~9,500 net plus a small compounding lift.
  assert.ok(schedule.net > 9500 && schedule.net < 10000, `net was ${schedule.net}`);
});

test('the quarterly schedule refuses impossible deposits', () => {
  const m = bankMaths();
  assert.equal(m.buildBsQuarterlySchedule(0, 0.1, 5, '2082-01-01', '2083-01-01'), null);
  assert.equal(m.buildBsQuarterlySchedule(100000, 0.1, 5, '2083-01-01', '2082-01-01'), null);
  assert.equal(m.buildBsQuarterlySchedule(100000, 0.1, 5, '1900-01-01', '2083-01-01'), null);
});

test('the bank PIN is never stored in a reversible form', async () => {
  // Only the storage helpers, so no DOM is needed.
  const start = bank.indexOf('function sha(s){');
  const end = bank.indexOf('var idleT;');
  assert.notEqual(start, -1);
  assert.notEqual(end, -1);
  const source = bank.slice(start, end);
  assert.ok(!/Promise\.resolve\('p'/.test(source), 'no reversible fallback hash');

  const context = vm.createContext({pinVal: null, TextEncoder, Promise, window: {}, String, Array, Uint8Array});
  vm.runInContext(source, context);

  // Without WebCrypto (plain HTTP) a PIN must be refused, not stored reversed.
  await assert.rejects(context.sha('1234'), /HTTPS/);

  // A PIN written by an older build is still accepted for unlocking.
  context.pinVal = 'p4321';
  assert.equal(await context.pinCheck('1234'), true);
  assert.equal(await context.pinCheck('1235'), false);
  assert.equal(await context.pinCheck(''), false);
});
