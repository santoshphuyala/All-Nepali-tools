const test = require('node:test');
const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..');
const shell = readFileSync(path.join(root, 'np-shell.js'), 'utf8');

function storage() {
  const values = new Map();
  return {
    getItem: key => values.has(key) ? values.get(key) : null,
    setItem: (key, value) => values.set(key, String(value)),
    removeItem: key => values.delete(key),
    key: index => [...values.keys()][index] || null,
    get length() { return values.size; }
  };
}

function notificationPlugin(initialPermission = 'granted', options = {}) {
  let permission = initialPermission;
  let exactPermission = options.exactPermission || 'denied';
  let pending = [];
  const delivered = options.delivered || [];
  const calls = [];
  const plugin = {
    calls,
    delivered,
    get pending() { return pending; },
    setPermission(value) { permission = value; },
    setExactPermission(value) { exactPermission = value; },
    async checkPermissions() { calls.push(['checkPermissions']); return {display: permission}; },
    async requestPermissions() {
      calls.push(['requestPermissions']);
      if (permission === 'default' || permission === 'prompt') permission = 'granted';
      return {display: permission};
    },
    async checkExactNotificationSetting() {
      calls.push(['checkExactNotificationSetting']);
      return {exact_alarm: exactPermission};
    },
    async changeExactNotificationSetting() {
      calls.push(['changeExactNotificationSetting']);
      exactPermission = 'granted';
      return {exact_alarm: exactPermission};
    },
    async createChannel(channel) { calls.push(['createChannel', channel]); },
    async getPending() {
      calls.push(['getPending']);
      return {notifications: [...pending, ...delivered].map(item => ({...item}))};
    },
    async cancel({notifications}) {
      calls.push(['cancel', notifications.map(item => item.id)]);
      const ids = new Set(notifications.map(item => item.id));
      pending = pending.filter(item => !ids.has(item.id));
    },
    async schedule({notifications}) {
      calls.push(['schedule', notifications]);
      for (const item of notifications) {
        if (item.schedule) pending.push({...item});
      }
      return {notifications: notifications.map(item => ({id: item.id}))};
    },
    deliver(id) {
      const index = pending.findIndex(item => item.id === id);
      if (index < 0) return;
      const [item] = pending.splice(index, 1);
      item.schedule = {...item.schedule, at: new Date(Date.now() - 1000), repeats: false};
      delivered.push(item);
    }
  };
  if (options.modern) {
    plugin.getAll = async ({state} = {}) => {
      calls.push(['getAll', state]);
      const source = state === 'SCHEDULED' ? pending : [...pending, ...delivered];
      return {notifications: source.map(item => ({...item}))};
    };
  }
  return plugin;
}

function loadShell(platform = 'android', initialPermission = 'granted', options = {}) {
  const localStorage = options.storage || storage();
  const plugin = platform === 'android' ? (options.plugin || notificationPlugin(initialPermission, options)) : null;
  const browserCalls = [];
  function BrowserNotification(title, options) {
    browserCalls.push({title, options});
  }
  BrowserNotification.permission = platform === 'web' ? initialPermission : 'denied';
  BrowserNotification.requestPermission = async () => {
    BrowserNotification.permission = 'granted';
    return 'granted';
  };
  const document = {
    documentElement: {dataset: {}, innerHTML: ''},
    readyState: 'complete',
    addEventListener() {}, dispatchEvent() {}, getElementById() { return null; },
    querySelector() { return null; }, createElement() { return {}; },
    head: {append() {}}, body: {append() {}}
  };
  const window = {
    document,
    localStorage,
    Capacitor: plugin ? {
      getPlatform: () => 'android', isNativePlatform: () => true,
      Plugins: {LocalNotifications: plugin}
    } : undefined,
    Notification: BrowserNotification,
    navigator: {locks: options.locks},
    addEventListener() {}
  };
  window.window = window;
  window.parent = window;
  const context = vm.createContext({
    window, document, localStorage, location: {protocol: 'https:'},
    matchMedia: () => ({matches: false, addEventListener() {}}),
    Event: class Event {}, TextEncoder, Uint8Array,
    setTimeout, clearTimeout, console
  });
  vm.runInContext(shell, context, {filename: 'np-shell.js'});
  return {api: window.NepaliTools.notifications, plugin, browserCalls, localStorage, window};
}

const future = days => new Date(Date.now() + days * 86400000);

test('Android immediate reminders use the public channel and never request an exact alarm', async () => {
  const {api, plugin} = loadShell();
  assert.equal(await api.notify({id: 'todo|one', title: 'Task', body: 'Due now'}), true);
  const call = plugin.calls.find(([name]) => name === 'schedule');
  assert(call, 'the native plugin should receive the immediate notification');
  const item = call[1][0];
  assert.equal(item.channelId, 'reminders');
  assert.equal(item.isExactNotification, false);
  assert.equal(item.isExactMandatory, false);
  assert.equal(item.schedule, undefined);
  assert.equal(api.channel.visibility, 1);
  assert.equal(api.channel.importance, 4);
  const firstId = item.id;
  assert.equal(firstId, api.id('now|todo|one'), 'the same reminder keeps a stable native ID');
  await api.notify({id: 'todo|one', title: 'Task', body: 'Due now'});
  assert.equal(plugin.calls.filter(([name]) => name === 'schedule').length, 1,
    'the same logical immediate alert is not repeated after a reload');
});

test('Capacitor prompt state is normalized and permission requests use the adapter', async () => {
  const {api, plugin} = loadShell('android', 'prompt');
  assert.equal(await api.permission(), 'default');
  assert.equal(await api.request(), 'granted');
  assert(plugin.calls.some(([name]) => name === 'requestPermissions'));
});

test('rescheduling one group preserves other groups and updates changed content', async () => {
  const {api, plugin} = loadShell();
  const at = future(2);
  assert.equal(await api.schedule('bills', [{id: 'bill|1', title: 'Bill', body: 'old', at}]), true);
  assert.equal(await api.schedule('vehicle', [{id: 'vehicle|1', title: 'Vehicle', body: 'keep', at: future(3)}]), true);
  const vehicleId = plugin.pending.find(item => item.title === 'Vehicle').id;
  assert.equal(await api.schedule('bills', [{id: 'bill|1', title: 'Bill', body: 'new', at}]), true);
  assert(plugin.pending.some(item => item.id === vehicleId && item.body === 'keep'));
  assert.equal(plugin.pending.filter(item => item.title === 'Bill').length, 1);
  assert.equal(plugin.pending.find(item => item.title === 'Bill').body, 'new');
  assert(!plugin.calls.some(([name]) => name === 'cancelAll'));
});

test('revoking permission removes that group’s pending alarms without cancelling others', async () => {
  const {api, plugin} = loadShell();
  const item = {id: 'bill|1', title: 'Bill', body: 'due', at: future(2)};
  await api.schedule('bills', [item]);
  await api.schedule('vehicle', [{id: 'vehicle|1', title: 'Vehicle', body: 'keep', at: future(3)}]);
  const vehicleId = plugin.pending.find(item => item.title === 'Vehicle').id;
  plugin.setPermission('denied');
  assert.equal(await api.schedule('bills', [item]), false);
  assert(!plugin.pending.some(item => item.title === 'Bill'));
  assert(plugin.pending.some(item => item.id === vehicleId));
});

test('invalid and past dates are ignored and browser immediate notifications still work', async () => {
  const native = loadShell();
  assert.equal(await native.api.schedule('bills', [
    {id: 'bad', title: 'Bad', at: 'not-a-date'},
    {id: 'past', title: 'Past', at: future(-1)},
    {id: 'future', title: 'Future', at: future(2)}
  ]), true);
  assert.deepEqual(native.plugin.pending.map(item => item.title), ['Future']);

  const web = loadShell('web');
  assert.equal(web.api.isNative(), false);
  assert.equal(await web.api.notify({id: 'web|1', title: 'Browser', body: 'Visible'}), true);
  assert.equal(web.browserCalls.length, 1);
  assert.equal(await web.api.schedule('bills', [{id: 'future', title: 'Future', at: future(2)}]), true);
  await web.api.clear('bills');
});

test('browser future reminders are delivered once and clearing one group preserves another', async () => {
  const web = loadShell('web');
  const at = new Date(Date.now() + 30);
  assert.equal(await web.api.schedule('bills', [{id: 'bill|1', title: 'Bill', body: 'due', at}]), true);
  assert.equal(await web.api.schedule('vehicle', [{id: 'vehicle|1', title: 'Vehicle', body: 'keep', at}]), true);
  assert.equal(await web.api.clear('bills'), true);
  await new Promise(resolve => setTimeout(resolve, 80));
  assert.deepEqual(web.browserCalls.map(call => call.title), ['Vehicle']);
  assert.equal(await web.api.clear('vehicle'), true);
});

test('scheduled-only queries leave delivered one-shot records alone in modern and legacy plugins', async () => {
  for (const modern of [true, false]) {
    const {api, plugin} = loadShell('android', 'granted', {modern});
    const item = {id: 'bill|delivered', title: 'Bill', body: 'due', at: future(2)};
    assert.equal(await api.schedule('bills', [item]), true);
    const id = plugin.pending[0].id;
    plugin.deliver(id);
    assert.equal(await api.clear('bills'), true);
    assert.equal(plugin.delivered.length, 1, `delivered record survived (modern=${modern})`);
    assert(!plugin.calls.some(([name, ids]) => name === 'cancel' && ids.includes(id)),
      `delivered ID was not cancelled (modern=${modern})`);
    if (modern) assert(plugin.calls.some(([name, state]) => name === 'getAll' && state === 'SCHEDULED'));
  }
});

test('timed reminders preflight exact alarms and fall back without opening settings', async () => {
  const {api, plugin} = loadShell('android', 'granted', {exactPermission: 'denied'});
  const item = {id: 'calendar|timed', title: 'Timed task', body: 'due', at: future(1), exact: true};
  assert.equal(await api.schedule('calendar', [item]), true);
  let scheduled = plugin.calls.filter(([name]) => name === 'schedule').at(-1)[1][0];
  assert.equal(scheduled.isExactNotification, false);
  assert.equal(scheduled.isExactMandatory, false);
  assert(!plugin.calls.some(([name]) => name === 'changeExactNotificationSetting'));

  plugin.setExactPermission('granted');
  assert.equal(await api.schedule('calendar', [item]), true);
  scheduled = plugin.calls.filter(([name]) => name === 'schedule').at(-1)[1][0];
  assert.equal(scheduled.isExactNotification, true);
  assert.equal(await api.requestExactAlarmPermission(), 'granted');
  assert(plugin.calls.some(([name]) => name === 'changeExactNotificationSetting'));
});

test('same-origin realms serialize registry updates through Web Locks', async () => {
  const sharedStorage = storage();
  const sharedPlugin = notificationPlugin('granted', {modern: true});
  let queue = Promise.resolve();
  const lockCalls = [];
  const locks = {
    request(name, options, operation) {
      lockCalls.push([name, options.mode]);
      const run = queue.then(operation, operation);
      queue = run.catch(() => {});
      return run;
    }
  };
  const options = {storage: sharedStorage, plugin: sharedPlugin, locks, modern: true};
  const first = loadShell('android', 'granted', options);
  const second = loadShell('android', 'granted', options);
  await Promise.all([
    first.api.schedule('bills', [{id: 'bill|1', title: 'Bill', body: 'one', at: future(2)}]),
    second.api.schedule('vehicle', [{id: 'vehicle|1', title: 'Vehicle', body: 'two', at: future(3)}])
  ]);
  const registry = JSON.parse(sharedStorage.getItem('np-native-reminders-v1'));
  assert.equal(registry.bills.length, 1);
  assert.equal(registry.vehicle.length, 1);
  assert.equal(sharedPlugin.pending.length, 2);
  assert.equal(lockCalls.length, 2);
  assert(lockCalls.every(([, mode]) => mode === 'exclusive'));
});

test('a matching future alarm suppresses a duplicate immediate catch-up', async () => {
  const {api, plugin} = loadShell();
  const key = 'todo|1|2026-12-30|09:00';
  await api.schedule('todo', [{id: key, title: 'To-Do reminder', body: 'Task at 09:00', at: future(1)}]);
  assert.equal(await api.notify({id: 'todo|time|catch-up', dedupeKey: key,
    title: 'To-Do reminder', body: '⏰ Task at 09:00'}), true);
  assert.equal(plugin.calls.filter(([name]) => name === 'schedule').length, 1,
    'the immediate path must not schedule a second notification');
});

test('immediate records are not mistaken for perpetual pending alarms', async () => {
  const {api, plugin} = loadShell();
  const item = {id: 'household|today', title: 'Household Tracker', body: 'One reminder'};
  assert.equal(await api.notify(item), true);
  assert.equal(await api.notify(item), true);
  assert.equal(plugin.calls.filter(([name]) => name === 'schedule').length, 1,
    'a repeated logical summary is deduplicated, not treated as a perpetual alarm');
  assert.equal(await api.notify({...item, id: 'household|tomorrow'}), true);
  assert.equal(plugin.calls.filter(([name]) => name === 'schedule').length, 2,
    'a new day has a new logical key and is still delivered');
});

test('legacy perpetual alarms are cancellable while delivered one-shots survive', async () => {
  for (const modern of [true, false]) {
    const {api, plugin} = loadShell('android', 'granted', {modern});
    const perpetual = {id: 424242, title: 'Legacy repeat', body: 'repeat',
      schedule: {at: new Date(Date.now() - 1000), every: 'day'},
      extra: {npGroup: 'bills', npReminder: true, npKey: 'legacy-repeat'}};
    const delivered = {id: 424243, title: 'Delivered', body: 'done',
      schedule: {at: new Date(Date.now() - 1000)}, extra: {npGroup: 'bills'}};
    plugin.pending.push(perpetual);
    plugin.delivered.push(delivered);
    assert.equal(await api.clear('bills'), true);
    assert(!plugin.pending.some(item => item.id === perpetual.id));
    assert(plugin.delivered.some(item => item.id === delivered.id));
    assert(plugin.calls.some(([name, ids]) => name === 'cancel' && ids.includes(perpetual.id)));
  }
});

test('dashboard and standalone owners share an alarm without cancelling each other', async () => {
  const {api, plugin} = loadShell();
  const item = {id: 'bill|shared', title: 'Bill', body: 'due', at: future(2)};
  assert.equal(await api.schedule('bills', [item], {owner: 'dashboard'}), true);
  assert.equal(await api.schedule('bills', [item]), true);
  assert.equal(plugin.pending.length, 1, 'the same logical key is merged');
  assert.equal(await api.release('bills', 'dashboard'), true);
  assert.equal(plugin.pending.length, 1, 'releasing the dashboard keeps the standalone alarm');
  assert.equal(await api.clear('bills'), true);
  assert.equal(plugin.pending.length, 0);
});

test('standalone ownership replaces dashboard content and release restores the fallback', async () => {
  const {api, plugin} = loadShell();
  const dashboard = {id: 'bill|shared', title: 'Nepali Tools', body: 'generic', at: future(2)};
  const standalone = {...dashboard, title: 'Bills & renewals', body: 'detailed'};
  await api.schedule('bills', [dashboard], {owner: 'dashboard'});
  await api.schedule('bills', [standalone], {owner: 'standalone'});
  assert.equal(plugin.pending.length, 1);
  assert.equal(plugin.pending[0].body, 'detailed');
  assert.equal(await api.release('bills', 'standalone'), true);
  assert.equal(plugin.pending.length, 1);
  assert.equal(plugin.pending[0].body, 'generic');
});

test('releasing one owner key leaves a different retained alarm pending', async () => {
  const {api, plugin} = loadShell();
  await api.schedule('bills', [{id: 'bill|dashboard', title: 'Dashboard', body: 'fallback', at: future(2)}], {owner: 'dashboard'});
  await api.schedule('bills', [{id: 'bill|standalone', title: 'Standalone', body: 'keep', at: future(3)}], {owner: 'standalone'});
  const retained = plugin.pending.find(item => item.extra.npKey === 'bill|standalone');
  const cancelCalls = () => plugin.calls.filter(([name]) => name === 'cancel').flatMap(([, ids]) => ids);
  assert.equal(await api.release('bills', 'dashboard'), true);
  assert(plugin.pending.some(item => item.id === retained.id));
  assert(!cancelCalls().includes(retained.id), 'the retained standalone alarm is not cancelled');
});

test('a delivered scheduled alarm suppresses foreground repetition but a cancelled one can catch up', async () => {
  const {api, plugin} = loadShell('android', 'granted', {modern: true});
  const item = {id: 'todo|1|2026-12-30|09:00', title: 'To-Do reminder', body: 'Task', at: future(1)};
  await api.schedule('todo', [item]);
  const id = plugin.pending[0].id;
  plugin.deliver(id);
  assert.equal(await api.notify({id: item.id, dedupeKey: item.id,
    title: 'To-Do reminder', body: '⏰ Task'}), true);
  assert.equal(plugin.calls.filter(([name]) => name === 'schedule').length, 1);

  const cancelled = loadShell('android', 'granted', {modern: true});
  await cancelled.api.schedule('todo', [item]);
  await cancelled.api.clear('todo');
  assert.equal(await cancelled.api.notify({id: item.id, dedupeKey: item.id,
    title: 'To-Do reminder', body: '⏰ Task'}), true);
  assert.equal(cancelled.plugin.calls.filter(([name]) => name === 'schedule').length, 2,
    'a cancelled alarm must not be mistaken for a delivered one');
});

test('legacy pending records without an exact flag are retained as inexact alarms', async () => {
  const {api, plugin} = loadShell();
  const item = {id: 'bill|legacy', title: 'Bill', body: 'due', at: future(2)};
  await api.schedule('bills', [item]);
  delete plugin.pending[0].isExactNotification;
  const schedules = plugin.calls.filter(([name]) => name === 'schedule').length;
  assert.equal(await api.schedule('bills', [item]), true);
  assert.equal(plugin.calls.filter(([name]) => name === 'schedule').length, schedules);
  assert.equal(plugin.pending.length, 1);
});

test('an incomplete native query never cancels by registry ID alone', async () => {
  const {api, plugin} = loadShell();
  const item = {id: 'bills|one', title: 'Bill', body: 'old', at: future(2)};
  await api.schedule('bills', [item]);
  const id = plugin.pending[0].id;
  plugin.pending.push({id, title: 'Foreign app', body: 'keep', schedule: {at: future(4)}, extra: {}});
  plugin.getPending = async () => ({unexpected: true});
  const before = plugin.calls.filter(([name]) => name === 'cancel').length;
  assert.equal(await api.clear('bills'), true);
  assert.equal(plugin.calls.filter(([name]) => name === 'cancel').length, before,
    'an incomplete query must not turn a registry entry into a cancellation');
  assert(plugin.pending.some(pending => pending.id === id && pending.title === 'Foreign app'));
});

test('denied permission with an incomplete query preserves another owner alarm', async () => {
  const {api, plugin} = loadShell();
  const dashboard = {id: 'bill|dashboard', title: 'Dashboard', body: 'fallback', at: future(2)};
  const standalone = {id: 'bill|standalone', title: 'Standalone', body: 'keep', at: future(3)};
  await api.schedule('bills', [dashboard], {owner: 'dashboard'});
  await api.schedule('bills', [standalone], {owner: 'standalone'});
  const retained = plugin.pending.find(item => item.extra.npKey === 'bill|standalone');
  plugin.setPermission('denied');
  plugin.getPending = async () => { throw new Error('query unavailable'); };
  const before = plugin.calls.filter(([name]) => name === 'cancel').length;
  assert.equal(await api.schedule('bills', [dashboard], {owner: 'dashboard'}), false);
  assert.equal(plugin.calls.filter(([name]) => name === 'cancel').length, before);
  assert(plugin.pending.some(item => item.id === retained.id));
});

test('browser immediate deduplication sees another viewer registry', async () => {
  const shared = storage();
  const first = loadShell('web', 'granted', {storage: shared});
  const second = loadShell('web', 'granted', {storage: shared});
  const key = 'bills|shared';
  assert.equal(await first.api.schedule('bills', [{id: key, title: 'Bill', body: 'due', at: future(2)}],
    {owner: 'dashboard'}), true);
  assert.equal(await second.api.notify({id: 'catch-up', dedupeKey: key, title: 'Bill', body: 'due'}), true);
  assert.equal(second.browserCalls.length, 0, 'the other viewer future alarm suppresses a duplicate');
  await first.api.clear('bills');
  await second.api.clear('bills');
});

test('an untagged foreign record with a colliding ID is not cancelled', async () => {
  for (const modern of [true, false]) {
    const {api, plugin} = loadShell('android', 'granted', {modern});
    const item = {id: 'bills|one', title: 'Bill', body: 'old', at: future(2)};
    await api.schedule('bills', [item]);
    const id = plugin.pending[0].id;
    plugin.deliver(id);
    const foreign = {id, title: 'Foreign app', body: 'keep',
      schedule: {at: future(4)}, extra: {}};
    plugin.pending.push(foreign);
    assert.equal(await api.clear('bills'), true);
    assert(plugin.pending.some(item => item.id === id && item.title === 'Foreign app'));
    assert(!plugin.calls.some(([name]) => name === 'cancel'),
      `no registry-only cancellation should be issued (modern=${modern})`);
  }
});
