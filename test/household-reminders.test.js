const test = require('node:test');
const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const vm = require('node:vm');

const html = readFileSync(require.resolve('../Household_Tracker.html'), 'utf8');
const start = html.indexOf('const notificationApi=');
const end = html.indexOf('/* Small, inline icons', start);
assert(start >= 0 && end > start, 'Household notification adapter block exists');
const notificationSource = html.slice(start, end);

function householdHarness(native) {
  const calls = {notify: [], clear: [], save: 0};
  const api = {
    isNative: () => native,
    permission: async () => 'granted',
    ensureChannel: async () => true,
    request: async () => 'granted',
    notify: async item => { calls.notify.push(item); return true; },
    clear: async group => { calls.clear.push(group); return true; }
  };
  function BrowserNotification(title, options) { calls.browser = {title, options}; }
  BrowserNotification.permission = 'granted';
  const context = vm.createContext({
    window: {NepaliTools: {notifications: api}},
    document: {visibilityState: 'visible'},
    Notification: BrowserNotification,
    alerts: () => [{name: 'Electricity bill'}],
    today: () => '2026-12-30',
    S: {noticeDay: ''},
    save: () => { calls.save++; },
    draw() {}, alert() {}, console
  });
  vm.runInContext(notificationSource, context, {filename: 'Household_Tracker.html notifications'});
  return {context, calls};
}

test('Household uses shared immediate notifications once per day without clearing alarms', async () => {
  const {context, calls} = householdHarness(true);
  vm.runInContext('notifGranted=true', context);
  await vm.runInContext('checkNotifications()', context);
  await vm.runInContext('checkNotifications()', context);
  assert.equal(calls.notify.length, 1);
  assert.equal(calls.notify[0].id, 'household|2026-12-30');
  assert.equal(calls.notify[0].title, 'Household Tracker');
  assert.equal(calls.save, 1);
  assert.deepEqual(calls.clear, [], 'startup/notification checks must not release another owner');
});

test('Household browser checks stay in the foreground and use the adapter', async () => {
  const {context, calls} = householdHarness(false);
  vm.runInContext("document.visibilityState='hidden'", context);
  await vm.runInContext('checkNotifications()', context);
  assert.equal(calls.notify.length, 0);
  vm.runInContext("document.visibilityState='visible'", context);
  await vm.runInContext('checkNotifications()', context);
  assert.equal(calls.notify.length, 1);
  assert.equal(calls.notify[0].id, 'household|2026-12-30');
});
