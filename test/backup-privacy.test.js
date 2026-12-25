// What a backup is allowed to contain, and what restore is allowed to change.
// Run with node --test. No browser or npm packages required.
const test = require('node:test');
const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const html = readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');

function objectKeys(source, marker) {
  const lines = source.split('\n');
  const start = lines.findIndex(line => line.startsWith(marker));
  assert.notEqual(start, -1, `${marker} not found`);
  const keys = [];
  for (let index = start + 1; index < lines.length; index += 1) {
    const line = lines[index];
    if (/^\};?$/.test(line.trim())) break;
    const match = /^ (\w+):/.exec(line);
    if (match) keys.push(match[1]);
  }
  return keys;
}

test('the Bank calculator PIN is excluded from the exported settings', () => {
  const lines = html.split('\n').filter(line =>
    line.startsWith('const BANK_TABLES=') || line.startsWith('const BANK_SETTINGS=') ||
    line.startsWith('const BANK_KEYS=') || line.startsWith('const BANK_EXPORT_FIELDS='));
  assert.equal(lines.length, 4, 'the bank settings constants moved: update this test');
  const context = vm.createContext({});
  vm.runInContext(lines.join('\n'), context);
  // `const` declarations are lexical, so read the list back through the context.
  const exported = [...vm.runInContext('BANK_EXPORT_FIELDS', context)];
  assert.ok(!exported.includes('pin'), 'the screen-lock PIN must never be exported');
  for (const field of ['records', 'ledger', 'banks', 'tpl', 'fds', 'meta', 'fyCfg', 'last']) {
    assert.ok(exported.includes(field), `${field} should still be exported`);
  }
});

test('the Excel workbook and a restore both leave the PIN alone', () => {
  // One spreadsheet row per bank setting: the PIN must not be one of the columns.
  const excelRow = /add\('Bankint_kv',kvRows\(\{([^}]*)\}\)/.exec(html);
  assert.ok(excelRow, 'Bankint_kv sheet definition moved: update this test');
  assert.ok(!/pin/.test(excelRow[1]), `Bankint_kv must not export a PIN column: ${excelRow[1]}`);

  // Restore writes only data and settings; the PIN stays as it is on this device.
  const restore = html.slice(html.indexOf("else if(k==='bankint'){"));
  const branch = restore.slice(0, restore.indexOf("else if(k==='office')"));
  assert.ok(branch.includes('writeBank(fields)'));
  assert.ok(!/fields\.pin/.test(branch), 'restore must not overwrite the device PIN');
});

test('every section a restore can apply is also a section a backup can write', () => {
  const rows = objectKeys(html, 'const ROWS={');
  const valid = objectKeys(html, 'const VAL={');
  assert.ok(rows.length >= 18, `expected the full section list, saw ${rows.length}`);
  assert.deepEqual([...rows].sort(), [...valid].sort(),
    'ROWS and VAL disagree: a section could be exported but never restored, or the reverse');
  for (const required of ['bankint', 'kharcha', 'prefs', 'fdpro', 'household']) {
    assert.ok(rows.includes(required), `${required} is missing from ROWS`);
  }
});
