const test = require('node:test');
const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const html = readFileSync(require.resolve('../index.html'), 'utf8');
const inline = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(match => match[1]).find(script => script.includes('normInsuranceBackupPolicy'));
assert.ok(inline, 'dashboard backup code is present');
const context = vm.createContext({Date, Math});
const dateValidator = inline.split('\n').find(line => line.startsWith('const okDate='));
assert.ok(dateValidator, 'backup code defines its date validator');
vm.runInContext(dateValidator, context);
const helperStart = inline.indexOf('function normInsuranceBackupPolicy(');
assert.notEqual(helperStart, -1, 'insurance restore normalizer exists');
const helperEnd = inline.indexOf('\n}', helperStart) + 2;
vm.runInContext(inline.slice(helperStart, helperEnd), context);

test('dashboard insurance restore retains custom coverage and premium recurrence fields', () => {
  const incoming = {
    id: 'pol-1', holder: 'Sita', pno: 'L-123', type: 'Life', premium: '24000',
    paymentFrequency: 'monthly', paymentDue: '2027-01-15', coverageStart: '2026-01-15',
    termMonths: 6, expiry: '2026-07-14', status: 'surrendered', resolvedOn: '2026-08-01', renewed: false
  };
  const restored = context.normInsuranceBackupPolicy(incoming);
  for (const field of ['paymentFrequency', 'paymentDue', 'coverageStart', 'termMonths', 'status', 'resolvedOn']) {
    assert.equal(restored[field], incoming[field], `${field} should survive dashboard restore`);
  }
  assert.equal(context.normInsuranceBackupPolicy({...incoming, status: 'renewed'}).status, 'renewed');
  assert.equal(context.normInsuranceBackupPolicy({...incoming, status: 'active', renewed: true}).status, 'renewed');
});

const jsonHelperStart = inline.indexOf('function parseFullBackupJSON(');
assert.notEqual(jsonHelperStart, -1, 'dashboard defines a clear JSON backup parser');
const jsonHelperEnd = inline.indexOf('\n}', jsonHelperStart) + 2;
vm.runInContext(inline.slice(jsonHelperStart, jsonHelperEnd), context);

test('representative older full backup fixture parses and legacy insurance defaults survive', () => {
  const fixture = readFileSync(path.join(__dirname, 'fixtures/full-backup-v7.json'), 'utf8');
  const backup = context.parseFullBackupJSON(fixture, Buffer.byteLength(fixture));
  assert.equal(backup.v, 7);
  assert.equal(backup.tools.bills.reminders[0].name, 'Rent');
  const policy = context.normInsuranceBackupPolicy(backup.tools.ins.policies[0]);
  assert.equal(policy.termMonths, 12);
  assert.equal(policy.paymentFrequency, 'annual');
  assert.equal(policy.coverageStart, '');
});

test('empty and truncated backup files report a useful restore diagnosis', () => {
  assert.throws(() => context.parseFullBackupJSON('', 2468), /0 text bytes.*2468 bytes.*PIN does not encrypt backups/i);
  assert.throws(() => context.parseFullBackupJSON('{"app":"nepali-tools-all"'), /incomplete or is not valid JSON/i);
  const parsed = context.parseFullBackupJSON('{"app":"nepali-tools-all","tools":{}}');
  assert.equal(parsed.app, 'nepali-tools-all');
  assert.equal(Object.keys(parsed.tools).length, 0);
});

test('dashboard replacement uses the normalizer and legacy policy backups remain restorable', () => {
  assert.match(inline, /map\(normInsuranceBackupPolicy\)\.filter\(Boolean\)/);
  const restored = context.normInsuranceBackupPolicy({
    holder: 'Ram', pno: 'P-2', expiry: '2027-04-30'
  });
  assert.equal(restored.termMonths, 12);
  assert.equal(restored.paymentFrequency, 'annual');
  assert.equal(restored.coverageStart, '');
  assert.equal(restored.paymentDue, '');
});
