/* Shared appearance and local screen lock, including directly opened tool pages. */
window.NepaliTools = (() => {
  'use strict';
  const root = document.documentElement;
  const read = key => {
    try { return localStorage.getItem(key); } catch { return null; }
  };
  const systemTheme = matchMedia('(prefers-color-scheme: dark)');
  const preference = () => {
    const value = read('np-theme');
    return ['light', 'dark'].includes(value) ? value : 'auto';
  };
  function applyTheme() {
    const value = preference();
    root.dataset.theme = value === 'auto' ? (systemTheme.matches ? 'dark' : 'light') : value;
    document.dispatchEvent(new Event('np-theme-change'));
  }
  function toggleTheme() {
    const mode = root.dataset.theme === 'dark' ? 'light' : 'dark';
    try {
      localStorage.setItem('np-theme', mode);
      applyTheme();
    } catch { root.dataset.theme = mode; }
  }
  applyTheme();
  systemTheme.addEventListener?.('change', applyTheme);

  // The all-in-one viewer has one lock, managed by its parent dashboard.
  const embedded = location.protocol === 'about:' && window.frameElement?.id === 'vframe';
  const pin = () => read('np-pin');
  const idleLimit = 5 * 60 * 1000;
  let idleTimer, lockDialog;
  if (!embedded && pin()) root.dataset.locked = '';

  const hex = bytes => Array.from(new Uint8Array(bytes), n => n.toString(16).padStart(2, '0')).join('');
  const encode = text => new TextEncoder().encode(text);
  async function hash(value, salt) {
    if (!window.crypto?.subtle) throw new Error('Use HTTPS to set or verify a PIN.');
    const key = await crypto.subtle.importKey('raw', encode(value), 'PBKDF2', false, ['deriveBits']);
    const bits = await crypto.subtle.deriveBits({name: 'PBKDF2', hash: 'SHA-256', iterations: 600000, salt: encode(salt)}, key, 256);
    return 'v2:' + salt + ':' + hex(bits);
  }
  async function verify(value) {
    const saved = pin();
    if (!saved) return true;
    if (saved.startsWith('v2:')) return saved === await hash(value, saved.split(':')[1]);
    // Accept old installations without continuing to write reversible PINs.
    if (saved.startsWith('p')) return saved.slice(1).split('').reverse().join('') === value;
    if (!window.crypto?.subtle) throw new Error('Use HTTPS to verify your PIN.');
    return saved === hex(await crypto.subtle.digest('SHA-256', encode('npdash:' + value)));
  }
  async function setPin(current, next) {
    if (!(await verify(current))) throw new Error('Current PIN is wrong.');
    if (next) {
      if (!/^\d{4,12}$/.test(next)) throw new Error('PIN must be 4–12 digits.');
      const salt = hex(crypto.getRandomValues(new Uint8Array(16)));
      localStorage.setItem('np-pin', await hash(next, salt));
    } else localStorage.removeItem('np-pin');
    activity();
  }
  function activity() {
    clearTimeout(idleTimer);
    if (pin() && !root.hasAttribute('data-locked')) idleTimer = setTimeout(lock, idleLimit);
  }
  function lock() {
    if (!pin()) return;
    clearTimeout(idleTimer);
    root.dataset.locked = '';
    if (!lockDialog) {
      lockDialog = document.createElement('dialog');
      lockDialog.id = 'np-lock';
      lockDialog.setAttribute('aria-label', 'Unlock Nepali Tools');
      lockDialog.innerHTML = `<form>
        <strong>Nepali Tools</strong>
        <label for="np-unlock-pin">Enter your PIN to continue</label>
        <input id="np-unlock-pin" type="password" inputmode="numeric" maxlength="12" autocomplete="off" required>
        <button type="submit">Unlock</button>
        <button type="button" id="np-bio" hidden>Use fingerprint or face</button>
        <small role="alert"></small>
      </form>`;
      lockDialog.addEventListener('cancel', event => event.preventDefault());
      lockDialog.querySelector('form').onsubmit = async event => {
        event.preventDefault();
        const input = lockDialog.querySelector('input');
        const message = lockDialog.querySelector('small');
        try {
          if (await verify(input.value)) {
            input.value = '';
            message.textContent = '';
            unlock();
            return;
          }
          message.textContent = 'Wrong PIN. Please try again.';
        } catch (error) { message.textContent = error.message; }
        input.value = '';
        input.focus();
      };
      lockDialog.querySelector('#np-bio').onclick = tryBiometric;
      document.body.append(lockDialog);
    }
    if (!lockDialog.open) lockDialog.showModal();
    lockDialog.querySelector('input').focus();
    // Offer the device's fingerprint or face when the app provides it. The PIN always remains.
    window.nepaliBiometric?.available().then(ok => {
      if (!ok || !lockDialog?.open || read('np-bio') === '0') return;
      lockDialog.querySelector('#np-bio').hidden = false;
      tryBiometric();
    }).catch(() => {});
  }
  async function tryBiometric() {
    const button = lockDialog?.querySelector('#np-bio');
    if (!button || !window.nepaliBiometric || button.dataset.busy) return;
    button.dataset.busy = '1';
    try {
      await window.nepaliBiometric.unlock('Unlock Nepali Tools');
      unlock();
    } catch { /* Cancelled or rejected: the PIN form stays open. */ } finally {
      delete button.dataset.busy;
    }
  }
  function unlock() {
    delete root.dataset.locked;
    lockDialog?.close();
    activity();
  }
  if (!embedded) {
    document.addEventListener('DOMContentLoaded', () => pin() ? lock() : unlock());
    window.addEventListener('pageshow', event => { if (event.persisted) lock(); });
    window.addEventListener('storage', event => {
      if (!event.key || event.key === 'np-theme') applyTheme();
      if (!event.key || event.key === 'np-pin') {
        if (pin()) lock(); else unlock();
        document.dispatchEvent(new Event('np-pin-change'));
      }
    });
  }
  for (const type of ['pointerdown', 'keydown', 'input', 'wheel']) {
    document.addEventListener(type, embedded ? window.parent.NepaliTools.activity : activity, {capture: true, passive: true});
  }

  function addCredit() {
    if (!document.documentElement.dataset.tool) return;
    if (document.documentElement.innerHTML.includes('Santosh Phuyal')) return;
    if (!document.getElementById('np-credit-css')) {
      const css = document.createElement('style');
      css.id = 'np-credit-css';
      css.textContent = '.np-credit{display:block;box-sizing:border-box;width:100%;margin:0;padding:16px 16px calc(20px + env(safe-area-inset-bottom,0px));border-top:1px solid var(--np-border,#dfe5ef);color:var(--np-muted,#586880);font-family:inherit;font-size:12px;font-weight:500;line-height:1.5;text-align:center}.np-credit:empty{display:none}@media print{.np-credit{display:none}}';
      document.head.append(css);
    }
    if (document.querySelector('.np-credit')) return;
    const foot = document.createElement('footer');
    foot.className = 'np-credit';
    foot.textContent = 'Developed by Santosh Phuyal';
    document.body.append(foot);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', addCredit, {once: true});
  else addCredit();
  /* System reminders shared by the dashboard, standalone tools and the Android
     shell. Browser notifications remain the fallback on the web. On Android,
     Local Notifications delivers them even when the WebView is in the background. */
  const reminderChannel = {
    id: 'reminders',
    name: 'Reminders',
    description: 'Bills, insurance, agreements, tasks and other Nepali Tools reminders. Lockscreen content follows Android settings.',
    importance: 4,
    // Request public channel visibility; Android and the user's notification
    // settings still control what is shown on a locked screen.
    visibility: 1,
    vibration: true
  };
  const reminderRegistryKey = 'np-native-reminders-v1';
  const reminderOwnerKey = 'np-native-reminders-owners-v1';
  const reminderHistoryKey = 'np-reminder-history-v1';
  const nativeNotifications = () => {
    try {
      const capacitor = window.Capacitor;
      const plugin = capacitor?.Plugins?.LocalNotifications;
      if (!plugin) return null;
      const platform = capacitor.getPlatform?.() || (capacitor.isNativePlatform?.() ? 'android' : '');
      return platform === 'android' ? plugin : null;
    } catch { return null; }
  };
  const browserNotifications = () => typeof window.Notification === 'undefined' ? null : window.Notification;
  // Capacitor calls the pre-permission state "prompt"; the rest of the UI uses
  // the Web Notification value "default".
  const permissionState = status => status === 'prompt' ? 'default' : (status || 'default');
  const readReminderRegistry = () => {
    try {
      const value = JSON.parse(localStorage.getItem(reminderRegistryKey) || '{}');
      return value && typeof value === 'object' && !Array.isArray(value) ? value : {};
    } catch { return {}; }
  };
  const writeReminderRegistry = value => {
    try { localStorage.setItem(reminderRegistryKey, JSON.stringify(value)); } catch { /* storage is optional */ }
  };
  const writeReminderGroup = (group, items) => {
    // Do not replace another iframe's group with a stale read/modify/write snapshot.
    const registry = readReminderRegistry();
    registry[group] = items;
    writeReminderRegistry(registry);
  };
  const readReminderOwners = () => {
    try {
      const value = JSON.parse(localStorage.getItem(reminderOwnerKey) || '{}');
      return value && typeof value === 'object' && !Array.isArray(value) ? value : {};
    } catch { return {}; }
  };
  const writeReminderOwners = value => {
    try { localStorage.setItem(reminderOwnerKey, JSON.stringify(value)); } catch { /* storage is optional */ }
  };
  const readReminderHistory = () => {
    try {
      const value = JSON.parse(localStorage.getItem(reminderHistoryKey) || '{}');
      return value && typeof value === 'object' && !Array.isArray(value) ? value : {};
    } catch { return {}; }
  };
  const reminderHistoryHas = (group, key) => {
    if (!key) return false;
    const history = readReminderHistory();
    return Array.isArray(history[group]) && history[group].includes(String(key));
  };
  const markReminderHistory = (group, key) => {
    if (!key) return;
    const history = readReminderHistory();
    const keys = Array.isArray(history[group]) ? history[group].map(String) : [];
    if (!keys.includes(String(key))) keys.push(String(key));
    history[group] = keys.slice(-1000);
    try { localStorage.setItem(reminderHistoryKey, JSON.stringify(history)); } catch { /* storage is optional */ }
  };
  // Web Locks are shared by same-origin iframes, unlike a promise queue local to
  // one JavaScript realm. Older WebViews retain the per-realm queue fallback.
  const withReminderLock = operation => {
    try {
      const locks = window.navigator?.locks;
      if (locks?.request) return locks.request(reminderRegistryKey, {mode: 'exclusive'}, operation);
    } catch { /* use the local queue when Web Locks are unavailable */ }
    return operation();
  };
  // Capacitor notification IDs are signed 32-bit integers. Keep them positive and
  // stable so rescheduling an item updates it instead of creating duplicates.
  const reminderId = value => {
    let hash = 0;
    for (const character of String(value)) hash = (hash * 31 + character.charCodeAt(0)) | 0;
    return (hash & 0x7fffffff) % 2147483000 + 1;
  };
  const reminderPermission = async () => {
    const plugin = nativeNotifications();
    if (plugin) {
      try {
        const status = await plugin.checkPermissions();
        return permissionState(status.display || status.permission);
      } catch { return 'denied'; }
    }
    const browser = browserNotifications();
    if (!browser || browser.permission == null) return 'unsupported';
    return permissionState(browser.permission);
  };
  const ensureReminderChannel = async () => {
    const plugin = nativeNotifications();
    if (!plugin) return false;
    try {
      // The app's small native companion updates an existing channel too.
      // Android cannot change every channel property after creation, so relying
      // only on createChannel() can leave an older private channel in place.
      const companion = window.Capacitor?.Plugins?.NepaliNotifications;
      if (companion?.ensureChannels) {
        // On Android 7/8 there is no notification channel; resolving without
        // creating one is the correct pre-O behavior.
        await companion.ensureChannels();
        return true;
      }
    } catch { /* fall back to the plugin's channel API */ }
    try { await plugin.createChannel(reminderChannel); return true; }
    catch (error) {
      // Local Notifications uses its default channel on pre-O devices.
      return /unavailable|not implemented/i.test(String(error?.message || error));
    }
  };
  const requestReminderPermission = async () => {
    const plugin = nativeNotifications();
    if (plugin) {
      try {
        await ensureReminderChannel();
        const status = await plugin.requestPermissions();
        return permissionState(status.display || status.permission);
      } catch { return 'denied'; }
    }
    const browser = browserNotifications();
    if (!browser?.requestPermission) return 'unsupported';
    try { return permissionState(await browser.requestPermission()); } catch { return 'denied'; }
  };
  // Checking exact-alarm permission is silent. Scheduling with an exact request
  // while it is denied makes Capacitor open Android's settings activity, so
  // routine reminder synchronization must downgrade to an inexact alarm first.
  const exactAlarmPermission = async () => {
    const plugin = nativeNotifications();
    if (!plugin) return 'unsupported';
    if (typeof plugin.checkExactNotificationSetting !== 'function') return 'denied';
    try {
      const status = await plugin.checkExactNotificationSetting();
      return permissionState(status.exact_alarm || status.display || status.permission);
    } catch { return 'denied'; }
  };
  const requestExactAlarmPermission = async () => {
    const plugin = nativeNotifications();
    if (!plugin) return 'unsupported';
    if (typeof plugin.changeExactNotificationSetting !== 'function') return 'denied';
    try {
      const status = await plugin.changeExactNotificationSetting();
      return permissionState(status.exact_alarm || status.display || status.permission);
    } catch { return 'denied'; }
  };
  const withExactAlarmPermission = async items => {
    if (!items.some(item => item.exact)) return items;
    const allowed = await exactAlarmPermission() === 'granted';
    return items.map(item => ({...item, exact: item.exact && allowed}));
  };
  const reminderText = (title, body, options) => typeof title === 'object' && title !== null
    ? title : {...(options || {}), title: String(title || 'Nepali Tools'), body: String(body || '')};
  const reminderKey = item => String(item?.dedupeKey || item?.key || item?.id || '');
  const reminderGroup = (item, key) => String(item?.group || key.split('|')[0] || 'immediate');
  const pendingExtra = item => {
    let extra = item?.extra;
    if (typeof extra === 'string') {
      try { extra = JSON.parse(extra); } catch { return {}; }
    }
    return extra && typeof extra === 'object' ? extra : {};
  };
  const pendingReminderKey = item => String(pendingExtra(item).npKey || '');
  const allReminderItems = async plugin => {
    // Unlike scheduledReminderItems(), this includes delivered one-shots. They
    // are useful for suppressing a foreground repeat after the app is reopened.
    // Keep completeness explicit: a malformed response is not an empty plugin.
    if (typeof plugin.getAll === 'function') {
      try {
        const result = await plugin.getAll();
        if (Array.isArray(result?.notifications)) return {items: result.notifications, complete: true};
      } catch { /* use the legacy query below */ }
    }
    if (typeof plugin.getPending === 'function') {
      try {
        const result = await plugin.getPending();
        if (Array.isArray(result?.notifications)) return {items: result.notifications, complete: true};
      } catch { /* the caller retains the immediate fallback */ }
    }
    return {items: [], complete: false};
  };
  const notifyReminder = async (title, body, options) => {
    const item = reminderText(title, body, options);
    const key = reminderKey(item), group = reminderGroup(item, key);
    const plugin = nativeNotifications();
    if (plugin) {
      if (await reminderPermission() !== 'granted') return false;
      if (reminderHistoryHas(group, key)) return true;
      // A foreground catch-up must not duplicate either a future alarm or an
      // alarm that has already fired. Immediate records have no schedule and
      // are checked separately from the scheduled-only cancellation query.
      try {
        const query = await allReminderItems(plugin);
        const records = query.items;
        const duplicate = records.some(candidate => {
          const candidateGroup = pendingReminderGroup(candidate);
          if (candidateGroup && candidateGroup !== group) return false;
          const sameKey = key && pendingReminderKey(candidate) === key;
          const sameText = !item.id && !item.dedupeKey && !item.key &&
            String(candidate.title || '') === String(item.title || '') &&
            String(candidate.body || '') === String(item.body || '');
          if (!sameKey && !sameText) return false;
          const at = candidate.schedule?.at ?? candidate.at;
          const time = at == null ? null : new Date(at).getTime();
          if (candidate.schedule || at != null) {
            if (Number.isFinite(time) && time <= Date.now()) markReminderHistory(group, key);
            return true;
          }
          return true; // an earlier immediate record with the same key
        });
        if (duplicate) return true;
      } catch { /* if the query is unavailable, retain the immediate fallback */ }
      if (!await ensureReminderChannel()) return false;
      const id = reminderId('now|' + (item.id || item.title + '|' + item.body));
      try {
        // No schedule means an immediate notification; it does not need an exact alarm.
        await plugin.schedule({notifications: [{
          id, title: String(item.title || 'Nepali Tools'), body: String(item.body || ''),
          channelId: reminderChannel.id,
          extra: {npGroup: group, npReminder: true, npKey: key, npImmediate: true},
          // An immediate notification does not need an exact alarm or an
          // exact-alarm settings prompt.
          isExactNotification: false, isExactMandatory: false
        }]});
        markReminderHistory(group, key);
        return true;
      } catch { return false; }
    }
    const browser = browserNotifications();
    if (!browser || browser.permission !== 'granted') return false;
    if (reminderHistoryHas(group, key)) return true;
    const duplicate = [...browserReminderGroups.entries()].some(([candidateGroup, state]) =>
      candidateGroup === group && state.items.some(candidate => candidate.at.getTime() > Date.now() &&
        ((key && candidate.key === key) ||
          (!item.id && !item.dedupeKey && !item.key && candidate.title === item.title && candidate.body === item.body))));
    // Another same-origin viewer may own the timer. The shared registry is the
    // cross-realm fallback; an in-memory-only check would duplicate its alarm.
    const registryDuplicate = key && Object.entries(readReminderRegistry()).some(([candidateGroup, items]) =>
      candidateGroup === group && (Array.isArray(items) ? items : []).some(candidate =>
        String(candidate?.key || '') === key && Number.isFinite(Date.parse(candidate?.at)) &&
        Date.parse(candidate.at) > Date.now()));
    if (duplicate || registryDuplicate) return true;
    try {
      new browser(item.title || 'Nepali Tools', {body: item.body || '', tag: item.tag || item.id});
      markReminderHistory(group, key);
      return true;
    } catch { return false; }
  };
  const normalizeReminders = (group, items) => (Array.isArray(items) ? items : []).map((item, index) => {
    if (!item || typeof item !== 'object') return null;
    const at = item.at == null ? null : new Date(item.at);
    // Scheduled reminders must have a real future/past timestamp. Immediate
    // notifications use notify(), not this scheduler.
    if (!at || !Number.isFinite(at.getTime())) return null;
    const key = item.id == null ? String(item.title || 'reminder') + '|' + at.toISOString() + '|' + index : String(item.id);
    return {
      id: reminderId(group + '|' + key),
      title: String(item.title || 'Nepali Tools'),
      body: String(item.body || ''),
      at,
      key: String(item.dedupeKey || key),
      // Daily date reminders may be inexact on Android. Timed reminders can opt in
      // to exact delivery without forcing every tool through the exact-alarm prompt.
      exact: item.exact === true
    };
  }).filter(Boolean).sort((a, b) => a.at.getTime() - b.at.getTime());
  const reminderISO = value => {
    if (value == null) return '';
    const date = new Date(value);
    return Number.isFinite(date.getTime()) ? date.toISOString() : '';
  };
  const reminderSignature = items => JSON.stringify(items.map(item => [
    item.id, item.key || '', reminderISO(item.at), item.title || '', item.body || '', item.exact === true
  ]));
  const registryReminder = item => ({
    id: item.id, key: item.key || '', at: reminderISO(item.at), title: item.title || '',
    body: item.body || '', exact: item.exact === true
  });
  const reminderIdKey = value => String(value);
  const pendingReminderGroup = item => String(pendingExtra(item).npGroup || '');
  const pendingMatchesRegistry = (pending, item) => {
    if (!pending || reminderIdKey(pending.id) !== reminderIdKey(item.id)) return false;
    const at = pending.schedule?.at ?? pending.at;
    return reminderISO(at) === reminderISO(item.at) &&
      String(pending.title || '') === item.title && String(pending.body || '') === item.body;
  };
  const pendingMatchesReminder = (pending, item) => pendingMatchesRegistry(pending, item) &&
    (!item.key || pendingReminderKey(pending) === item.key) &&
    // Older plugin records predate the exact-alarm flag and are inexact.
    (pending.isExactNotification === true) === item.exact;
  const scheduledReminderItems = async plugin => {
    const onlyScheduled = items => {
      const now = Date.now();
      return items.filter(item => {
        const schedule = item?.schedule;
        const at = schedule?.at ?? item?.at;
        // Immediate notifications have neither a schedule nor an `at` value.
        // They are delivered records, not pending alarms, and must not make a
        // later immediate notification look like a duplicate scheduled one.
        if (!schedule && at == null) return false;
        // Local Notifications treats every/on/repeats as perpetual, even when
        // an `at` value is also present. Do not discard those legacy records as
        // expired one-shots when using the old getPending() API.
        if (schedule?.repeats === true || schedule?.every || schedule?.on) return true;
        if (at == null) return false;
        const time = new Date(at).getTime();
        return !Number.isFinite(time) || time > now;
      });
    };
    // Local Notifications 8.3 stores delivered one-shot records too. getPending()
    // returns those records; getAll({state:'SCHEDULED'}) is the filtered API.
    if (typeof plugin.getAll === 'function') {
      try {
        const result = await plugin.getAll({state: 'SCHEDULED'});
        if (Array.isArray(result?.notifications)) {
          return {items: onlyScheduled(result.notifications), complete: true};
        }
      } catch { /* use the legacy query below */ }
    }
    if (typeof plugin.getPending === 'function') {
      try {
        const result = await plugin.getPending();
        if (Array.isArray(result?.notifications)) {
          const items = result.notifications;
          // Older plugin versions have no state filter. Exclude expired one-shots;
          // perpetual schedules and records without a timestamp remain eligible.
          return {items: onlyScheduled(items), complete: true};
        }
      } catch { /* the registry fallback below is best effort */ }
    }
    return {items: [], complete: false};
  };
  const mergeReminderOwners = (group, owners) => {
    const merged = new Map(), priorities = new Map();
    const priority = owner => owner === 'standalone' ? 3 : owner === group ? 2 : 1;
    Object.entries(owners || {}).forEach(([owner, items]) => {
      (Array.isArray(items) ? items : []).forEach(item => {
        if (!item || item.id == null) return;
        const key = String(item.key || item.id), rank = priority(owner);
        const current = merged.get(key);
        // A standalone page's specific alarm wins a same-key conflict with the
        // dashboard's generic fallback. The legacy group owner remains the
        // highest-priority migration path.
        if (!current || rank >= (priorities.get(key) || 0)) {
          merged.set(key, item); priorities.set(key, rank);
        }
      });
    });
    return [...merged.values()].sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
  };
  const scheduleReminderGroup = async (group, items, options = {}) => {
    const plugin = nativeNotifications();
    if (!plugin) return false;
    const owner = String(options.owner || group);
    const allowed = await reminderPermission() === 'granted';
    const requested = normalizeReminders(group, items).filter(item => item.at.getTime() > Date.now());
    const desired = allowed ? await withExactAlarmPermission(requested) : requested;
    const registry = readReminderRegistry();
    const previous = (Array.isArray(registry[group]) ? registry[group] : []).filter(item => item && item.id != null);
    const owners = readReminderOwners();
    let groupOwners = owners[group] && typeof owners[group] === 'object' && !Array.isArray(owners[group]) ? owners[group] : {};
    groupOwners = Object.fromEntries(Object.entries(groupOwners).map(([name, list]) => [name,
      (Array.isArray(list) ? list : []).filter(item => item && item.id != null)]));
    // Migrate the original single-owner registry without taking ownership away
    // from a standalone tool that wrote it before this option was introduced.
    // A dashboard read preserves that legacy contribution as standalone; a
    // standalone/default writer instead replaces it with its new desired set.
    if (!Object.keys(groupOwners).length && previous.length) {
      const legacyOwner = owner === 'dashboard' ? 'standalone' : owner;
      groupOwners[legacyOwner] = previous;
    }
    const oldMerged = mergeReminderOwners(group, groupOwners);
    const oldSignature = reminderSignature(oldMerged);
    // A denied permission releases only this caller's contribution. Other
    // owners' future alarms remain in the merged set and can be restored when
    // permission is granted again.
    groupOwners[owner] = allowed ? desired.map(registryReminder) : [];
    owners[group] = groupOwners;
    let merged = mergeReminderOwners(group, groupOwners)
      .filter(item => Number.isFinite(Date.parse(item.at)) && Date.parse(item.at) > Date.now());
    if (allowed) merged = await withExactAlarmPermission(merged);
    const signature = reminderSignature(merged);

    const pendingResult = await scheduledReminderItems(plugin);
    const pendingItems = pendingResult.items;
    // Only alarms explicitly tagged by this adapter (or known legacy alarms)
    // are eligible for cancellation. Other tools and other apps are untouched.
    const legacy = pendingItems.filter(item => !pendingReminderGroup(item) &&
      ((group === 'dashboard' && item.title === 'Nepali Tools' && item.body === 'A reminder is due. Open the app for details.') ||
       (group === 'household' && item.title === 'Household Tracker' && /reminder/i.test(item.body || ''))));
    const ownedPending = pendingItems.filter(item => {
      const owner = pendingReminderGroup(item);
      // A tagged alarm belongs to its group even if a hash collision makes its
      // numeric ID match another group's registry entry. For an untagged legacy
      // record, require content as well as an ID: a numeric hash collision alone
      // is not proof that another app's alarm belongs to this group.
      if (owner) return owner === group;
      if (legacy.includes(item)) return true;
      return oldMerged.some(old => pendingMatchesRegistry(item, old)) ||
        merged.some(candidate => pendingMatchesRegistry(item, candidate));
    });
    const desiredKeys = new Set(merged.map(item => String(item.key || item.id)));
    const retained = new Set();
    const cancelItems = new Map();
    const toSchedule = [];
    const cancelPending = pending => cancelItems.set(reminderIdKey(pending.id), pending);

    if (allowed) {
      // Reconcile by the stable logical key, not by cancelling the whole group.
      // In particular, an alarm contributed by another owner remains pending
      // when this owner releases or changes one of its own reminders.
      merged.forEach(item => {
        const key = String(item.key || item.id);
        const candidates = ownedPending.filter(pending => {
          const pendingKey = pendingReminderKey(pending);
          return pendingKey === key || (!pendingKey && oldMerged.some(old =>
            String(old.key || old.id) === key && pendingMatchesRegistry(pending, old)));
        });
        const exact = candidates.find(pending => pendingMatchesReminder(pending, item));
        if (exact) {
          retained.add(exact);
          return;
        }
        candidates.forEach(cancelPending);
        toSchedule.push(item);
      });
      ownedPending.forEach(pending => {
        if (retained.has(pending)) return;
        // A pending record with a key still desired is either an exact match
        // above or a stale/duplicate record. Everything else in this group is
        // obsolete too. Foreign groups were excluded by ownedPending above.
        cancelPending(pending);
      });
    } else {
      // Permission is app-wide. Keep another owner's valid pending alarms, but
      // remove contributions that this caller just released. They can be
      // restored by a later synchronization after permission is granted.
      ownedPending.forEach(pending => {
        const key = pendingReminderKey(pending);
        if (!key || !desiredKeys.has(key)) cancelPending(pending);
      });
    }

    // If the plugin query failed, never infer ownership from a numeric ID in
    // the registry. A hash collision could cancel another app's alarm. The
    // desired alarms are still scheduled/updateable; a later complete query
    // will reconcile stale records safely.
    if (cancelItems.size) {
      try { await plugin.cancel({notifications: [...cancelItems.values()]}); }
      catch { return false; }
    }
    writeReminderOwners(owners);
    if (!allowed) {
      writeReminderGroup(group, merged);
      return false;
    }
    if (!toSchedule.length) {
      writeReminderGroup(group, merged);
      return true;
    }
    if (!await ensureReminderChannel()) {
      writeReminderGroup(group, merged);
      return false;
    }
    try {
      await plugin.schedule({notifications: toSchedule.map(item => ({
        id: item.id, title: item.title, body: item.body, channelId: reminderChannel.id,
        extra: {npGroup: group, npReminder: true, npKey: item.key},
        isExactNotification: item.exact, isExactMandatory: false,
        schedule: {at: item.at, allowWhileIdle: true}
      }))});
      writeReminderGroup(group, merged);
      return true;
    } catch {
      // Keep the desired owner state so the next synchronization retries only
      // the missing alarms rather than treating the registry as delivered.
      writeReminderGroup(group, merged);
      return false;
    }
  };
  // Browser notifications cannot be delivered by a closed page. Keep a
  // best-effort timer fallback for browsers, while Android uses the native
  // plugin's persistent alarms above. Each group owns at most one timer.
  const browserReminderGroups = new Map();
  const maxBrowserTimerDelay = 2147483647;
  const showBrowserReminder = (item, group) => {
    const browser = browserNotifications();
    if (!browser || browser.permission !== 'granted') return false;
    try {
      new browser(item.title || 'Nepali Tools', {body: item.body || '', tag: String(item.id)});
      markReminderHistory(group, item.key);
      return true;
    } catch { return false; }
  };
  const saveBrowserReminderGroup = (group, items) => {
    writeReminderGroup(group, items.map(registryReminder));
  };
  const clearBrowserReminderGroup = group => {
    const state = browserReminderGroups.get(group);
    if (state?.timer) clearTimeout(state.timer);
    browserReminderGroups.delete(group);
  };
  const armBrowserReminders = group => {
    const state = browserReminderGroups.get(group);
    if (!state || state.timer) return;
    const now = Date.now();
    const due = state.items.filter(item => item.at.getTime() <= now);
    if (due.length) {
      const future = state.items.filter(item => item.at.getTime() > now), failed = [];
      due.forEach(item => { if (!showBrowserReminder(item, group)) failed.push(item); });
      state.items = [...failed, ...future].sort((a, b) => a.at - b.at);
      saveBrowserReminderGroup(group, state.items);
      if (failed.length) {
        // Do not discard an alarm merely because permission was revoked or the
        // browser constructor failed. Retry briefly while permission is granted;
        // otherwise wait for the next explicit synchronization.
        if (browserNotifications()?.permission === 'granted') {
          state.timer = setTimeout(() => {
            state.timer = null;
            if (browserReminderGroups.get(group) === state) armBrowserReminders(group);
          }, 1000);
          state.timer?.unref?.();
        }
        return;
      }
    }
    if (!state.items.length) {
      browserReminderGroups.delete(group);
      return;
    }
    const delay = Math.max(0, Math.min(state.items[0].at.getTime() - now, maxBrowserTimerDelay));
    state.timer = setTimeout(() => {
      state.timer = null;
      if (browserReminderGroups.get(group) === state) armBrowserReminders(group);
    }, delay);
    // Node-based tests and non-browser hosts should not be kept alive by a
    // future reminder timer. Browsers simply ignore this optional method.
    state.timer?.unref?.();
  };
  const scheduleBrowserReminderGroup = async (group, items, options = {}) => {
    const owner = String(options.owner || group);
    const desired = normalizeReminders(group, items).filter(item => item.at.getTime() > Date.now());
    const browser = browserNotifications();
    const allowed = browser?.permission === 'granted';
    const owners = readReminderOwners();
    let groupOwners = owners[group] && typeof owners[group] === 'object' && !Array.isArray(owners[group]) ? owners[group] : {};
    groupOwners = Object.fromEntries(Object.entries(groupOwners).map(([name, list]) => [name,
      (Array.isArray(list) ? list : []).filter(item => item && item.id != null)]));
    if (!Object.keys(groupOwners).length) {
      const previous = browserReminderGroups.get(group);
      if (previous?.items.length) groupOwners[group] = previous.items.map(registryReminder);
    }
    groupOwners[owner] = allowed ? desired.map(registryReminder) : [];
    owners[group] = groupOwners;
    const merged = mergeReminderOwners(group, groupOwners)
      .filter(item => Number.isFinite(Date.parse(item.at)) && Date.parse(item.at) > Date.now())
      .map(item => ({...item, at: new Date(item.at)}));
    const previous = browserReminderGroups.get(group);
    const same = previous && reminderSignature(previous.items) === reminderSignature(merged);
    writeReminderOwners(owners);
    if (same && allowed) {
      saveBrowserReminderGroup(group, merged);
      armBrowserReminders(group);
      return true;
    }
    clearBrowserReminderGroup(group);
    if (!merged.length) {
      saveBrowserReminderGroup(group, []);
      return true;
    }
    if (!allowed) {
      saveBrowserReminderGroup(group, []);
      return false;
    }
    const state = {items: merged, timer: null};
    browserReminderGroups.set(group, state);
    saveBrowserReminderGroup(group, merged);
    armBrowserReminders(group);
    return true;
  };
  // All groups share one localStorage registry and one scheduler. Serialize
  // their read/cancel/schedule cycles within this realm and, when supported,
  // across same-origin portable-viewer iframes as well.
  let reminderQueue = Promise.resolve();
  const scheduleReminders = (group, items, options = {}) => {
    const key = String(group || 'default');
    const operation = () => withReminderLock(() => nativeNotifications()
      ? scheduleReminderGroup(key, items, options) : scheduleBrowserReminderGroup(key, items, options));
    // Renderers do not await this method in every app. Convert plugin/lock
    // failures to the documented false result instead of leaking a rejection.
    const run = reminderQueue.then(operation, operation).catch(() => false);
    reminderQueue = run;
    return run;
  };
  const notifyNotifications = (...args) => {
    // Use the same queue and Web Lock as schedule(), so a foreground notify()
    // cannot overtake a synchronization that is still being written.
    const operation = () => withReminderLock(() => notifyReminder(...args));
    const run = reminderQueue.then(operation, operation).catch(() => false);
    reminderQueue = run;
    return run;
  };
  const notifications = {
    channel: reminderChannel,
    isNative: () => !!nativeNotifications(),
    permission: reminderPermission,
    request: requestReminderPermission,
    ensureChannel: ensureReminderChannel,
    exactAlarmPermission,
    requestExactAlarmPermission,
    notify: notifyNotifications,
    schedule: scheduleReminders,
    release: (group, owner) => scheduleReminders(group, [], {owner}),
    clear: group => scheduleReminders(group, []),
    id: reminderId
  };

  return {preference, applyTheme, toggleTheme, activity, lock, hasPin: () => !!pin(), setPin, notifications};
})();
