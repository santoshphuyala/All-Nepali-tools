const test = require('node:test');
const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const vm = require('node:vm');

const html = readFileSync(require.resolve('../Insurance Policy Reminder.html'), 'utf8');
const script = html.match(/<script>([\s\S]*?)<\/script>/)[1];
const context = vm.createContext({DAY: 86400000});
for (const name of ['okD', 'addMonthsISO', 'addDaysISO', 'expiryFor']) {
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

test('insurance form exposes recurring premium schedules and legacy data has safe defaults', () => {
  assert.match(html, /value="monthly"/);
  assert.match(html, /value="semiannual"/);
  assert.match(html, /value="annual"/);
  assert.match(script, /paymentFrequency:\["monthly","semiannual","annual"\]/);
  assert.match(script, /premium due \$\{due\.date\}/);
});
