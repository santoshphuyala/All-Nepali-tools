const test = require('node:test');
const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const vm = require('node:vm');

const html = readFileSync(require.resolve('../Insurance Policy Reminder.html'), 'utf8');
const script = html.match(/<script>([\s\S]*?)<\/script>/)[1];
const context = vm.createContext({DAY: 86400000});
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

test('insurance form exposes recurring premium schedules and legacy data has safe defaults', () => {
  assert.match(html, /value="monthly"/);
  assert.match(html, /value="semiannual"/);
  assert.match(html, /value="annual"/);
  assert.match(script, /paymentFrequency:\["monthly","semiannual","annual"\]/);
  assert.match(script, /premium due \$\{due\.date\}/);
});
