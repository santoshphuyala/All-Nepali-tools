const test = require('node:test');
const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.join(__dirname, '..');
const read = name => readFileSync(path.join(root, name), 'utf8');

function backupHarness(snapshot, {desktop = false} = {}) {
  const storage = new Map();
  const deliveries = [];
  const snapshotCalls = [];
  const window = {};
  // A desktop build writes into the chosen sync folder; a plain browser has no
  // native bridge, so its only destination is a download.
  if (desktop) {
    window.nepaliAutoBackup = {
      dir: async () => '/backups',
      write: async (name, text) => { deliveries.push({name, text}); },
      pickDir: async () => null,
      clearDir: async () => {},
    };
  }
  const context = vm.createContext({
    window,
    localStorage: {
      getItem: key => storage.get(key) ?? null,
      setItem: (key, value) => storage.set(key, String(value)),
    },
    document: {readyState: 'loading', getElementById: () => null, addEventListener: () => {}},
    setInterval: () => 0,
    setTimeout: () => 0,
    clearTimeout: () => {},
    Date,
    Math,
    JSON,
    Blob: class Blob {},
    makeSnapshot: async (...args) => {
      snapshotCalls.push(args);
      return typeof snapshot === 'function' ? snapshot() : snapshot;
    },
    saveFile: async (name, blob) => { deliveries.push({name, blob}); return true; },
    markBk: () => {},
    toast: () => {},
  });
  vm.runInContext(read('backup-auto.js'), context, {filename: 'backup-auto.js'});
  return {api: window.NepaliAutoBackup, deliveries, snapshotCalls};
}

test('automatic backup fingerprint covers edits between former sampling positions', async () => {
  const snapshot = {
    app: 'nepali-tools-all', tools: {bills: {reminders: [{name: 'a'.repeat(120)}], expenses: []}},
  };
  const {api, deliveries, snapshotCalls} = backupHarness(() => snapshot, {desktop: true});
  assert.equal(await api.run(false), true);
  assert.equal(deliveries.length, 1);
  snapshot.tools.bills.reminders[0].name = 'a'.repeat(98) + 'X' + 'a'.repeat(21);
  assert.equal(snapshot.tools.bills.reminders[0].name.length, 120);
  assert.equal(await api.run(false), true);
  assert.equal(deliveries.length, 2, 'changed data must not be deduplicated');
  assert.equal(await api.run(false), true);
  assert.equal(deliveries.length, 2, 'unchanged data should still be deduplicated');
  assert.ok(snapshotCalls.every(args => args.length === 0), 'full snapshots must not request the attachment fallback');
});

test('an unattended backup is never reported as saved in a plain browser', async () => {
  const snapshot = {app: 'nepali-tools-all', tools: {bills: {reminders: [], expenses: []}}};
  const {api, deliveries} = backupHarness(() => snapshot);
  // No native bridge: a timer-triggered backup would be an unverifiable download.
  assert.equal(await api.run(false), false, 'automatic backup must not claim success');
  assert.equal(deliveries.length, 0, 'no unattended download may be started');
  // The user's own tap still downloads a copy.
  assert.equal(await api.run(true), true);
  assert.equal(deliveries.length, 1);
});

function dashboardHelpers() {
  const source = read('dashboard-features.js');
  const start = source.indexOf('  function isoDate(value)');
  const end = source.indexOf('  function whenText(n)', start);
  assert.notEqual(start, -1);
  assert.notEqual(end, -1);
  const context = vm.createContext({
    Date,
    Math,
    bsCal2ad: (y, m, d) => y === 2083 && m === 9 && d === 1 ? Date.UTC(2026, 11, 16) : null,
  });
  vm.runInContext(source.slice(start, end), context);
  return context;
}

test('dashboard accepts numeric BS calendar dates and rejects invalid ISO dates', () => {
  const context = dashboardHelpers();
  assert.equal(context.calendarDateISO(20830901), '2026-12-16');
  assert.equal(context.calendarDateISO('2026-12-16'), '2026-12-16');
  assert.equal(context.calendarDateISO('2026-02-30'), null);
  assert.equal(context.calendarDateISO(20831340), null);
});

test('usage history is bounded without changing valid recent days', () => {
  const source = read('dashboard-features.js');
  const start = source.indexOf('  const USAGE_DAYS = 400;');
  const end = source.indexOf('  function recordUse(id)', start);
  assert.notEqual(start, -1);
  assert.notEqual(end, -1);
  const context = vm.createContext({Date, Math, DAY: 864e5, DAYKEY: d => d.toISOString().slice(0, 10)});
  vm.runInContext(source.slice(start, end) + '\nthis.prune = pruneUsage;', context);
  const now = new Date('2026-12-24T00:00:00Z');
  const old = new Date(now.getTime() - 400 * 864e5).toISOString().slice(0, 10);
  const recent = new Date(now.getTime() - 399 * 864e5).toISOString().slice(0, 10);
  const result = context.prune({[old]: ['old'], [recent]: ['recent'], invalid: ['bad']}, now);
  assert.deepEqual({...result}, {[recent]: ['recent']});
});

test('TDS fiscal year keeps zero-based Ashadh in the previous year and starts Shrawan in the next', () => {
  const source = read('TDS_VAT_Calculator.html');
  const declaration = source.split('\n').find(line => line.startsWith('const fyOf='));
  assert.ok(declaration);
  const context = vm.createContext({});
  vm.runInContext(declaration + '\nthis.fyOf = fyOf;', context);
  // The form maps MN to option values 0..11; Shrawan is index 3.
  assert.equal(context.fyOf(2083, 2), '2082/83'); // Ashadh
  assert.equal(context.fyOf(2083, 3), '2083/84'); // Shrawan
  assert.equal(context.fyOf(2083, 11), '2083/84'); // Chaitra
});

test('Agreement and Insurance accept the active calendar anchor and reject a different one', () => {
  for (const file of ['Agreement Renewal Tracker.html', 'Insurance Policy Reminder.html']) {
    const source = read(file);
    const declaration = source.split('\n').find(line => line.startsWith('const okCal='));
    assert.ok(declaration, file + ' has a calendar validator');
    const context = vm.createContext({KY0: 2080});
    vm.runInContext(declaration + '\nthis.okCal = okCal;', context);
    const fallback = {2080: Array(12).fill(30), 2081: Array(12).fill(30)};
    assert.equal(context.okCal(fallback), true, file + ' accepts its fallback years');
    assert.equal(context.okCal({2000: Array(12).fill(30)}), false, file + ' rejects the wrong anchor');
    context.KY0 = 2000;
    assert.equal(context.okCal({2000: Array(12).fill(30), 2001: Array(12).fill(30)}), true);
  }
});

function dashboardQuickAddHarness({blocked = false} = {}) {
  const source = read('dashboard-features.js');
  const start = source.indexOf('  const QUICK_HANDOFF_KEY =');
  const end = source.indexOf('  /* ---------- compare split view', start);
  assert.notEqual(start, -1);
  assert.notEqual(end, -1);
  const values = new Map();
  const opened = [];
  const messages = [];
  const context = vm.createContext({
    QUICK: [['bills', ['bill', 'netflix']]],
    toolById: id => ({id, title: id}),
    QA: {parse: text => ({text, amount: 1290})},
    sessionStorage: {
      setItem: (key, value) => {
        if (blocked) throw new Error('blocked');
        values.set(key, value);
      },
      getItem: key => values.get(key) ?? null,
    },
    go: (event, tool) => opened.push(tool.id),
    toast: message => messages.push(message),
    $: () => ({value: '', dispatchEvent: () => {}}),
    Event: class Event {},
    Date,
    JSON,
    Set,
  });
  vm.runInContext(source.slice(start, end) + '\nthis.quickAdd = quickAdd;', context);
  context.quickAdd('Netflix 1290 monthly +7d');
  return {values, opened, messages};
}

test('dashboard quick add hands off raw input and does not promise it when storage is blocked', () => {
  const current = dashboardQuickAddHarness();
  assert.deepEqual(current.opened, ['bills']);
  const handoff = JSON.parse(current.values.get('np-quick-add-v1'));
  assert.equal(handoff.tool, 'bills');
  assert.equal(handoff.text, 'Netflix 1290 monthly +7d');
  assert.equal(handoff.parsed.amount, 1290);
  assert.match(current.messages[0], /review the entry before saving/);

  const blocked = dashboardQuickAddHarness({blocked: true});
  assert.deepEqual(blocked.opened, ['bills']);
  assert.equal(blocked.values.size, 0);
  assert.match(blocked.messages[0], /enter your details there/);
});

function quickHandoffHarness({tool = 'bills', stored = null, withHost = true, formFields = [], configFactory = null} = {}) {
  const values = new Map(stored == null ? [] : [['np-quick-add-v1', stored]]);
  const opened = [];
  const fills = [];
  const saves = [];
  const element = tag => ({
    tagName: tag.toUpperCase(), style: {}, value: '', children: [],
    setAttribute() {}, addEventListener() {}, focus() {},
    appendChild(child) { this.children.push(child); }, insertBefore() {},
  });
  const field = element('input');
  const fields = {};
  for (const selector of formFields) fields[selector] = element('input');
  const host = element('dialog');
  host.id = 'dlg';
  host.querySelector = selector => selector === '#qaQuickIn' ? null :
    selector.includes('input') ? field : fields[selector] || null;
  const document = {
    documentElement: {dataset: {tool}}, body: element('body'),
    createElement: element, getElementById: () => null,
    querySelector: () => null, querySelectorAll: () => [], addEventListener() {},
  };
  const context = {
    document,
    sessionStorage: {
      getItem: key => values.get(key) ?? null,
      setItem: (key, value) => values.set(key, String(value)),
      removeItem: key => values.delete(key),
    },
    localStorage: {getItem: () => null, setItem() {}},
    MutationObserver: class { observe() {} },
    Date, JSON, Math, Number, Object, Array, String, RegExp,
    Event: class Event {}, location: {pathname: '/' + tool},
    save: () => saves.push(true),
  };
  context.window = context;
  vm.createContext(context);
  vm.runInContext(read('_qa.js'), context, {filename: '_qa.js'});
  const config = configFactory ? configFactory(context, host, field, {opened, fills}) : {quick: {
    mount: () => withHost ? [host] : [],
    open: parsed => opened.push(parsed),
    fill: (parsed, root) => fills.push({parsed, root}),
  }};
  context.QA.wire(config);
  return {context, values, opened, fills, saves, host, field, fields};
}

test('quick handoff fills a review draft without calling save and rejects stale or wrong-tool data', () => {
  const now = Date.now();
  const pending = JSON.stringify({tool: 'bills', text: 'Netflix 1290 monthly +7d', created: now});
  const current = quickHandoffHarness({stored: pending});
  assert.equal(current.opened.length, 1);
  assert.equal(current.fills.length, 1);
  assert.equal(current.fills[0].parsed.amount, 1290);
  assert.equal(current.fills[0].parsed.text, 'Netflix');
  assert.equal(current.saves.length, 0, 'opening a draft must not save it');
  assert.equal(current.values.has('np-quick-add-v1'), false);

  const wrongTool = quickHandoffHarness({tool: 'ins', stored: pending});
  assert.equal(wrongTool.opened.length, 0);
  assert.equal(wrongTool.fills.length, 0);
  assert.equal(wrongTool.values.has('np-quick-add-v1'), false);

  const expired = quickHandoffHarness({stored: JSON.stringify({...JSON.parse(pending), created: now - 16 * 60 * 1000})});
  assert.equal(expired.opened.length, 0);
  assert.equal(expired.fills.length, 0);
  assert.equal(expired.values.has('np-quick-add-v1'), false);
});

test('Bills quick handoff uses the parsed reminder fields and leaves Save to the user', () => {
  const source = read('Bills_Renewals_Tracker.html');
  const openStart = source.indexOf('open:function(p){') + 'open:'.length;
  const openEnd = source.indexOf('\n  label:', openStart);
  const fillStart = source.indexOf('fill:function(p,host){') + 'fill:'.length;
  const fillEnd = source.indexOf('\n  last:', fillStart);
  assert.ok(openStart >= 'open:'.length && openEnd > openStart && fillStart >= 'fill:'.length && fillEnd > fillStart);
  const open = source.slice(openStart, openEnd).trim().replace(/,$/, '');
  const fill = source.slice(fillStart, fillEnd).trim().replace(/,$/, '');
  const pending = JSON.stringify({tool: 'bills', text: 'Netflix 1290 monthly +7d', created: Date.now()});
  const harness = quickHandoffHarness({
    stored: pending,
    formFields: ['#f_n', '#f_a', '#f_y', '#f_c', '#f_d', '#f_r'],
    configFactory: (context, host, field, spies) => {
      context.D = {reminders: [], expenses: []};
      context.editR = () => spies.opened.push('reminder');
      context.editE = () => spies.opened.push('expense');
      context.saveR = context.save;
      context.QA.setVal = (element, value) => { element.value = String(value); };
      return {quick: {
        mount: () => [host],
        open: vm.runInContext('(' + open + ')', context),
        fill: vm.runInContext('(' + fill + ')', context),
      }};
    },
  });
  assert.deepEqual(harness.opened, ['reminder']);
  assert.equal(harness.fields['#f_n'].value, 'Netflix');
  assert.equal(harness.fields['#f_a'].value, '1290');
  assert.equal(harness.fields['#f_y'].value, 'monthly');
  assert.equal(harness.saves.length, 0, 'the Bills save handler must not run during handoff');
});

test('spreadsheet exports neutralize formula-leading text but preserve signed numbers', () => {
  const font = read('Nepali_Font_Converter_v4.html');
  const csv = font.split('\n').find(line => line.startsWith('const csvCell='));
  assert.ok(csv, 'CSV helper exists');
  // The helper is a multi-line function; extract through its closing brace.
  const start = font.indexOf('const csvCell=');
  const end = font.indexOf('\n};', start) + 3;
  const context = vm.createContext({});
  vm.runInContext(font.slice(start, end) + '\nthis.csvCell = csvCell;', context);
  assert.equal(context.csvCell('=1+1'), "'=1+1");
  assert.equal(context.csvCell('@SUM(A1:A2)'), "'@SUM(A1:A2)");
  assert.equal(context.csvCell('\n=1+1'), "\"'\n=1+1\"");
  assert.equal(context.csvCell(' \t@SUM(A1:A2)'), "' \t@SUM(A1:A2)");
  assert.equal(context.csvCell('-12.5'), '-12.5');
  assert.equal(context.csvCell('plain, text'), '"plain, text"');

  const tds = read('TDS_VAT_Calculator.html');
  const tsvStart = tds.indexOf('const tsvCell=');
  const tsvEnd = tds.indexOf('\n', tsvStart);
  const tsvContext = vm.createContext({});
  vm.runInContext(tds.slice(tsvStart, tsvEnd) + '\nthis.tsvCell = tsvCell;', tsvContext);
  assert.equal(tsvContext.tsvCell('=2+2'), "'=2+2");
  assert.equal(tsvContext.tsvCell('a\tb'), 'a b');
  assert.equal(tsvContext.tsvCell('\n=2+2'), "' =2+2");
  assert.equal(tsvContext.tsvCell('-4'), '-4');
});
