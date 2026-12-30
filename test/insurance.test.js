const test = require('node:test');
const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const vm = require('node:vm');

const html = readFileSync(require.resolve('../Insurance Policy Reminder.html'), 'utf8');
const script = html.match(/<script>([\s\S]*?)<\/script>/)[1];
const context = vm.createContext({DAY: 86400000});
const paymentStart = script.indexOf('function paymentStep');
const paymentEnd = script.indexOf('function expiryFor', paymentStart);
assert.ok(paymentStart >= 0 && paymentEnd > paymentStart, 'payment occurrence helpers exist');
vm.runInContext(script.slice(paymentStart, paymentEnd), context);
for (const name of ['okD', 'addMonthsISO', 'addDaysISO', 'expiryFor', 'durationFields', 'normalizedStatus', 'policyIsCurrent']) {
  const declaration = script.split('\n').find(line =>
    line.startsWith(`const ${name}=`) || line.startsWith(`function ${name}(`));
  assert.ok(declaration, `${name} helper exists`);
  vm.runInContext(declaration, context);
}

test('custom policy durations calculate expiry inclusive of the final coverage day', () => {
  assert.equal(context.expiryFor('2026-01-01', 12), '2026-12-31');
  assert.equal(context.expiryFor('2026-01-01', 6), '2026-06-30');
  assert.equal(context.expiryFor('2024-02-29', 12), '2025-02-27');
  assert.equal(context.expiryFor('2026-01-31', 1), '2026-02-27');
});

test('new policy form defaults to a one-year term and displays year-sized terms naturally', () => {
  assert.deepEqual({...context.durationFields(undefined)}, {value: 1, unit: 'years'});
  assert.deepEqual({...context.durationFields(12)}, {value: 1, unit: 'years'});
  assert.deepEqual({...context.durationFields(24)}, {value: 2, unit: 'years'});
  assert.deepEqual({...context.durationFields(18)}, {value: 18, unit: 'months'});
  assert.match(html, /const duration=durationFields\(p\.termMonths\)/);
});

test('policies only remain active after an explicit renewal choice; surrender and expiry are terminal', () => {
  assert.equal(context.normalizedStatus('active', false), 'active');
  assert.equal(context.normalizedStatus('renewed', true), 'renewed');
  assert.equal(context.normalizedStatus('surrendered', false), 'surrendered');
  assert.equal(context.normalizedStatus('expired', false), 'expired');
  assert.equal(context.normalizedStatus(undefined, true), 'renewed');
  assert.equal(context.normalizedStatus('active', true), 'renewed');
  assert.equal(vm.runInContext("policyIsCurrent({status:'active'})", context), true);
  assert.equal(vm.runInContext("policyIsCurrent({status:'renewed'})", context), true);
  assert.equal(vm.runInContext("policyIsCurrent({status:'surrendered'})", context), false);
  assert.equal(vm.runInContext("policyIsCurrent({status:'expired'})", context), false);
  assert.match(html, /id="xs"/);
  assert.match(script, /p\.status="surrendered"/);
  assert.match(script, /p\.status="expired"/);
});

test('premium occurrence seek handles ancient records and clamped month ends', () => {
  const policy = {paymentDue: '1900-01-31', paymentFrequency: 'monthly'};
  assert.equal(context.paymentDateAt(policy, 1), '1900-02-28');
  assert.equal(context.paymentDateAt(policy, 2), '1900-03-31');
  const target = new Date('1900-03-01T00:00:00').getTime();
  const first = context.firstPaymentIndex(policy, target, true);
  assert.equal(context.paymentDateAt(policy, first), '1900-03-31');
  assert(context.paymentTimeAt(policy, first - 1) < target);

  const ancient = {paymentDue: '1900-01-31', paymentFrequency: 'monthly'};
  const modernTarget = new Date('2026-12-30T00:00:00').getTime();
  const modern = context.firstPaymentIndex(ancient, modernTarget, true);
  assert(modern > 1200, 'the seek is not truncated by the old 1,200-month cap');
  assert(context.paymentTimeAt(ancient, modern) >= modernTarget);
  assert(context.paymentTimeAt(ancient, modern - 1) < modernTarget);
});

test('standalone Insurance scheduler emits future payments from ancient records', () => {
  const RealDate = Date;
  const now = RealDate.UTC(2026, 11, 30, 8);
  class FakeDate extends RealDate {
    constructor(...args) { super(...(args.length ? args : [now])); }
    static now() { return now; }
  }
  const scheduled = [];
  const window = {NepaliTools: {notifications: {schedule(group, items, options) {
    scheduled.push({group, items, options}); return Promise.resolve(true);
  }}}};
  const context = vm.createContext({DAY: 86400000, Date: FakeDate,
    P: [{id: 'old-policy', holder: 'Alice', pno: 'P1', expiry: '2027-12-31', status: 'active',
      paymentDue: '1900-01-31', paymentFrequency: 'monthly', premium: 100}], window});
  for (const name of ['okD', 'addMonthsISO', 'addDaysISO', 'policyIsCurrent']) {
    const declaration = script.split('\n').find(line => line.startsWith(`const ${name}=`) ||
      line.startsWith(`function ${name}(`));
    assert.ok(declaration, `${name} scheduler helper exists`);
    vm.runInContext(declaration, context);
  }
  const paymentStart = script.indexOf('function paymentStep');
  const paymentEnd = script.indexOf('function expiryFor', paymentStart);
  vm.runInContext(script.slice(paymentStart, paymentEnd), context);
  const syncStart = script.indexOf('function syncInsuranceReminders()');
  const syncEnd = script.indexOf('\nconst alerted=', syncStart);
  assert(syncStart >= 0 && syncEnd > syncStart, 'standalone scheduler extracted');
  vm.runInContext(script.slice(syncStart, syncEnd), context);
  context.syncInsuranceReminders();
  const call = scheduled.at(-1);
  assert(call);
  assert(call.items.some(item => item.id === 'insurance|pay|old-policy|2027-01-31'));
  assert(call.items.every(item => item.at.getTime() > now));
  assert.equal(call.options.owner, 'standalone');
});

test('insurance form exposes recurring premium schedules and legacy data has safe defaults', () => {
  assert.match(html, /value="monthly"/);
  assert.match(html, /value="semiannual"/);
  assert.match(html, /value="annual"/);
  assert.match(script, /paymentFrequency:\["monthly","semiannual","annual"\]/);
  assert.match(script, /premium due \$\{due\.date\}/);
});
