/* Dashboard feature layer (loaded after dashboard.js and bs_cal_data.js).
   Uses globals declared by the other dashboard scripts: $, el, icon, TOOLS,
   CATS, go, draw, pins, hidden, sort, man, visible, setHidden, store,
   syncPreferences, openId, dragId, bsCalToday, ad2bsCal, QA, toast. */
(function () {
  'use strict';

  const MONTHS_BS = ['Baisakh', 'Jestha', 'Ashadh', 'Shrawan', 'Bhadra', 'Ashwin',
    'Kartik', 'Mangsir', 'Poush', 'Magh', 'Falgun', 'Chaitra'];
  const DAY = 864e5;

  /* ---------- helpers ---------- */
  const lsGet = k => { try { const v = localStorage.getItem(k); return v == null ? null : JSON.parse(v); } catch (e) { return null; } };
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const toolById = id => TOOLS.find(t => t.id === id);
  const money = n => '₹' + Math.round(Number(n) || 0).toLocaleString('en-IN');
  const isNe = () => document.documentElement.dataset.lang === 'ne';
  const todayMs = () => bsCalToday(); // midnight UTC of today's date in Nepal
  function isoDate(value) {
    const text = String(value || '');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) return null;
    const date = new Date(text + 'T00:00:00Z');
    return Number.isFinite(+date) && date.toISOString().slice(0, 10) === text ? text : null;
  }
  // Calendar items use numeric BS yyyymmdd dates; other tools use ISO AD dates.
  // Normalize once here so reminders, search and native calendar export all see
  // the same AD date instead of silently dropping BS-only entries.
  function calendarDateISO(value, lengths) {
    const text = String(value || '');
    const iso = isoDate(text);
    if (iso) return iso;
    const match = /^(\d{4})(\d{2})(\d{2})$/.exec(text);
    if (!match || typeof bsCal2ad !== 'function') return null;
    const provider = lengths || (typeof bsCalLens === 'function' ? bsCalLens : undefined);
    const ad = bsCal2ad(Number(match[1]), Number(match[2]), Number(match[3]), provider);
    return ad == null ? null : new Date(ad).toISOString().slice(0, 10);
  }
  // FD Manager Pro stores canonical BS keys (yyyy-mm-dd), not AD dates. Keep
  // this conversion separate from calendarDateISO(), which accepts AD first.
  function bsDateISO(value, lengths) {
    const match = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(String(value || '').trim());
    if (!match || typeof bsCal2ad !== 'function') return null;
    const provider = lengths || (typeof bsCalLens === 'function' ? bsCalLens : undefined);
    const ad = bsCal2ad(Number(match[1]), Number(match[2]), Number(match[3]), provider);
    return ad == null ? null : new Date(ad).toISOString().slice(0, 10);
  }
  // Days from today (Nepal) to an ISO yyyy-mm-dd date. Negative = past.
  function daysFromToday(iso) {
    const valid = isoDate(iso);
    if (!valid) return null;
    return Math.round((Date.parse(valid + 'T00:00:00Z') - todayMs()) / DAY);
  }
  function whenText(n) {
    if (n === 0) return 'today';
    if (n === 1) return 'tomorrow';
    if (n === -1) return 'yesterday';
    return n < 0 ? (-n) + ' days ago' : 'in ' + n + ' days';
  }
  function openIdb(name) {
    // Open without a version so we read whatever version exists. Never upgrade.
    return new Promise(res => {
      try {
        const r = indexedDB.open(name);
        r.onupgradeneeded = () => { try { r.transaction.abort(); } catch (e) {} };
        r.onsuccess = () => res(r.result);
        r.onerror = () => res(null);
        r.onblocked = () => res(null);
      } catch (e) { res(null); }
    });
  }
  async function idbGetAll(name, store) {
    const db = await openIdb(name);
    if (!db) return [];
    try {
      if (!db.objectStoreNames.contains(store)) return [];
      return await new Promise(res => {
        const t = db.transaction(store, 'readonly').objectStore(store).getAll();
        t.onsuccess = () => res(t.result || []);
        t.onerror = () => res([]);
      });
    } catch (e) { return []; }
    finally { db.close(); }
  }

  /* ---------- verified data readers (keys from the tool pages) ---------- */
  const readBills = () => { const v = lsGet('billsApp.v1'); return v && Array.isArray(v.reminders) ? v.reminders : []; }; // name, due
  const readIns = () => { const v = lsGet('pr_pol'); return Array.isArray(v) ? v : []; };                              // holder, expiry
  const readAgr = () => { const v = lsGet('agr_tracker_v1'); return v && Array.isArray(v.agreements) ? v.agreements : []; }; // title, end
  const readKharcha = () => { const v = lsGet('kharcha_pro_tx_v3'); return Array.isArray(v) ? v.filter(Boolean) : []; };
  const txDate = r => String(r.date || r.d || '');
  async function readTodo() {
    return (await idbGetAll('todo-db', 'tasks')).filter(t => t && !t.done && !t.trashed && t.due); // title, due
  }
  async function readCalNotes() {
    // The calendar stores items in IDB 'npcal' (store 'items'). Accept both
    // its native numeric BS dates and ISO dates from older/imported backups.
    // Use the same edited/synced month lengths as reminder occurrence expansion.
    const {items, lengths} = await readCalendarStore();
    return items
      .filter(i => i && !i.done)
      .map(item => {
        const date = calendarDateISO(item.date, lengths);
        if (!date) return null;
        return {...item, date, bsDate: /^\d{8}$/.test(String(item.date || '')) ? String(item.date) : item.bsDate || null};
      })
      .filter(Boolean);
  }

  // Calendar completion and snooze are occurrence-scoped. Read the same IDB
  // metadata as the Calendar page, with localStorage as a legacy fallback.
  const objectValue = value => value && typeof value === 'object' && !Array.isArray(value) ? value : {};
  const validBsLengths = value => Array.isArray(value) && value.length === 12 &&
    value.every(n => Number.isInteger(n) && n >= 28 && n <= 32);
  async function readCalendarStore() {
    const [items, rows] = await Promise.all([
      idbGetAll('npcal', 'items'), idbGetAll('npcal', 'kv')
    ]);
    const local = key => {
      try { return JSON.parse(localStorage.getItem(key) || 'null'); } catch { return null; }
    };
    const meta = {};
    (Array.isArray(rows) ? rows : []).forEach(row => {
      if (row && typeof row.k === 'string') meta[row.k] = row.v;
    });
    const occ = Object.assign({}, objectValue(local('npc_occ')), objectValue(meta.npc_occ));
    const snooze = Object.assign({}, objectValue(local('npc_snooze')), objectValue(meta.npc_snooze));
    // Match date-converter.js: synced corrections are the base and explicit
    // Calendar edits take precedence. IDB values replace legacy localStorage
    // values only when they are present.
    const edited = meta.npc_len ?? local('npc_len'), synced = meta.npc_srclen ?? local('npc_srclen');
    const corrected = {};
    for (const source of [objectValue(synced), objectValue(edited)]) {
      Object.entries(source).forEach(([year, days]) => {
        if (validBsLengths(days)) corrected[year] = days;
      });
    }
    const lengths = year => {
      const custom = corrected[year];
      if (validBsLengths(custom)) return custom;
      // Explicit fallback for older/partial calendar data and test/embedded
      // viewers that do not expose the shared bsCalLens helper.
      return typeof bsCalLens === 'function' ? bsCalLens(year) : null;
    };
    return {items: Array.isArray(items) ? items : [], occ, snooze, lengths};
  }
  function calendarBsISO(key, lengths) {
    const y = Math.floor(key / 10000), m = Math.floor(key / 100) % 100, d = key % 100;
    return bsDateISO(`${y}-${m}-${d}`, lengths);
  }
  function calendarBsKey(item, lengths) {
    if (!item) return null;
    const candidates = [item.bsDate, item.date];
    for (const candidate of candidates) {
      if (/^\d{8}$/.test(String(candidate || ''))) {
        const key = Number(candidate);
        if (calendarBsISO(key, lengths)) return key;
      }
    }
    const iso = isoDate(item.date);
    if (!iso || typeof ad2bsCal !== 'function') return null;
    const bs = ad2bsCal(Date.parse(iso + 'T00:00:00Z'), lengths);
    return bs ? bs.y * 10000 + bs.m * 100 + bs.d : null;
  }
  function calendarShiftBs(key, days, lengths) {
    if (typeof bsCal2ad !== 'function' || typeof ad2bsCal !== 'function') return null;
    const y = Math.floor(key / 10000), m = Math.floor(key / 100) % 100, d = key % 100;
    const ad = bsCal2ad(y, m, d, lengths);
    if (ad == null) return null;
    const bs = ad2bsCal(ad + days * DAY, lengths);
    return bs ? bs.y * 10000 + bs.m * 100 + bs.d : null;
  }
  function calendarMonthlyBs(original, months, lengths) {
    const y0 = Math.floor(original / 10000), m0 = Math.floor(original / 100) % 100, d0 = original % 100;
    const total = y0 * 12 + m0 - 1 + months;
    const y = Math.floor(total / 12), m = ((total % 12) + 12) % 12 + 1;
    const yearLengths = lengths(y);
    if (!yearLengths) return null;
    const key = y * 10000 + m * 100 + Math.min(d0, yearLengths[m - 1]);
    return calendarBsISO(key, lengths) ? key : null;
  }
  function calendarOccurrenceKeys(item, from, to, lengths) {
    const original = calendarBsKey(item, lengths);
    if (original == null || original > to) return [];
    const recurrence = item.type === 'bday' ? 'yearly' :
      ['daily', 'weekly', 'monthly', 'yearly'].includes(item.rec) ? item.rec : null;
    if (!recurrence) return original >= from ? [original] : [];
    const until = item.recUntil && calendarBsISO(Number(item.recUntil), lengths) ? Number(item.recUntil) : to;
    const end = Math.min(to, until);
    if (end < original || from > end) return [];
    const y0 = Math.floor(original / 10000), m0 = Math.floor(original / 100) % 100;
    const at = n => recurrence === 'daily' ? calendarShiftBs(original, n, lengths) :
      recurrence === 'weekly' ? calendarShiftBs(original, n * 7, lengths) :
      calendarMonthlyBs(original, recurrence === 'yearly' ? n * 12 : n, lengths);
    let n;
    if (recurrence === 'daily' || recurrence === 'weekly') {
      const step = recurrence === 'daily' ? 1 : 7;
      const originalAd = bsCal2ad(y0, m0, original % 100, lengths);
      const fromAd = bsCal2ad(Math.floor(from / 10000), Math.floor(from / 100) % 100, from % 100, lengths);
      n = originalAd != null && fromAd != null ? Math.max(0, Math.ceil((fromAd - originalAd) / (DAY * step))) : 0;
    } else {
      n = recurrence === 'monthly' ?
        Math.max(0, (Math.floor(from / 10000) - y0) * 12 + Math.floor(from / 100) % 100 - m0) :
        Math.max(0, Math.floor(from / 10000) - y0);
    }
    let key = at(n), guard = 0;
    // The estimate is usually exact; adjust in either direction for clamped
    // month ends and legacy records whose original day is not the current day.
    while (key != null && key < from && guard++ < 30) { n++; key = at(n); }
    while (key != null && n > 0 && guard++ < 60) {
      const previous = at(n - 1);
      if (previous == null || previous < from) break;
      n--; key = previous;
    }
    if (key == null || key < from) return [];
    const out = [], skipped = new Set((Array.isArray(item.skip) ? item.skip : []).map(Number));
    guard = 0;
    while (key != null && key <= end && guard++ < 1000) {
      if (!skipped.has(key)) out.push(key);
      const next = at(n + 1);
      if (next == null || next <= key) break;
      n++; key = next;
    }
    return out;
  }
  async function readCalendarReminderItems(options = {}) {
    const {items, occ, snooze, lengths} = await readCalendarStore();
    if (typeof ad2bsCal !== 'function') return [];
    const current = ad2bsCal(todayMs(), lengths);
    if (!current) return [];
    const currentKey = current.y * 10000 + current.m * 100 + current.d;
    const from = calendarShiftBs(currentKey, -30, lengths),
      to = calendarShiftBs(currentKey, options.forSchedule ? 120 : 60, lengths);
    if (from == null || to == null) return [];
    const out = [], seen = new Set();
    const addEntry = (item, key, entry) => {
      const original = calendarBsKey(item, lengths);
      const state = occ[`${item.id}@${key}`] || (key === original && item.done ? 'd' : '');
      if (state === 'd' || state === 's') return;
      const date = calendarBsISO(key, lengths);
      if (!date) return;
      const lead = Math.max(0, +item.remind || 0);
      out.push({...item, date, bsDate: String(key), occ: key, occState: state || '',
        reminderDay: item.type === 'bday' ? key : calendarShiftBs(key, -lead, lengths), snooze: entry || null});
      seen.add(`${item.id}@${key}`);
    };
    items.forEach(item => {
      if (!item || calendarBsKey(item, lengths) == null) return;
      calendarOccurrenceKeys(item, from, to, lengths).forEach(key => addEntry(item, key, snooze[`${item.id}@${key}`]));
    });
    // A stored snooze remains relevant even when its original occurrence is
    // older than the ordinary catch-up window. Include it exactly once.
    Object.entries(snooze).forEach(([key, entry]) => {
      const split = key.lastIndexOf('@');
      if (split <= 0 || seen.has(key) || !entry) return;
      const id = key.slice(0, split), occurrence = Number(key.slice(split + 1));
      if (!Number.isInteger(occurrence)) return;
      const item = items.find(candidate => candidate && String(candidate.id) === id);
      if (item) addEntry(item, occurrence, entry);
    });
    return out;
  }

  /* ---------- FD deposits (classic FD Manager and FD Manager Pro) ---------- */
  const isOpenStatus = s => !['matured', 'renewed', 'closed', 'resolved', 'settled', 'cancelled']
    .includes(String(s || '').toLowerCase());
  const isISO = s => /^\d{4}-\d{2}-\d{2}$/.test(String(s || ''));
  // Classic FD Manager stores start date and term; maturity = start + months.
  function addMonthsISO(iso, months) {
    const [y, mo, d] = iso.split('-').map(Number);
    const total = mo - 1 + months;
    const ny = y + Math.floor(total / 12), nm = ((total % 12) + 12) % 12;
    const last = new Date(Date.UTC(ny, nm + 1, 0)).getUTCDate();
    return new Date(Date.UTC(ny, nm, Math.min(d, last))).toISOString().slice(0, 10);
  }
  function classicLengths() {
    const overrides = lsGet('fd-bsov');
    return year => {
      const custom = overrides && overrides[year];
      if (Array.isArray(custom) && custom.length === 12 && custom.every(n => Number.isInteger(n) && n >= 28 && n <= 32)) return custom;
      return typeof bsCalLens === 'function' ? bsCalLens(year) : null;
    };
  }
  function addClassicBsMonths(iso, months) {
    if (typeof ad2bsCal !== 'function' || typeof bsCal2ad !== 'function') return null;
    const lengths = classicLengths();
    const start = ad2bsCal(Date.parse(iso + 'T00:00:00Z'), lengths);
    if (!start) return null;
    const total = start.y * 12 + start.m - 1 + months;
    const year = Math.floor(total / 12), month = ((total % 12) + 12) % 12 + 1;
    const yearLengths = lengths(year);
    if (!yearLengths) return null;
    const day = Math.min(start.d, yearLengths[month - 1]);
    return bsDateISO(`${year}-${month}-${day}`, lengths);
  }
  function classicMaturity(deposit) {
    // A bank-supplied BS maturity can differ from start + term. Legacy BS
    // deposits without endBs use the classic app's BS-month anchor, not AD
    // month arithmetic (which can differ by a day at month/year boundaries).
    if (deposit.basis === 'bs') {
      if (deposit.endBs) return bsDateISO(deposit.endBs, classicLengths());
      return addClassicBsMonths(deposit.start, Number(deposit.months) || 0) || addMonthsISO(deposit.start, Number(deposit.months) || 0);
    }
    return addMonthsISO(deposit.start, Number(deposit.months) || 0);
  }
  function readFd() {
    const out = [];
    const addProfile = (list, holder) => (Array.isArray(list) ? list : []).forEach(d => {
      if (!d || d.renewalToId || d.closed || d.renewed || d.settled || !isOpenStatus(d.status) || !isISO(d.start)) return;
      const maturity = classicMaturity(d);
      if (!isISO(maturity)) return;
      out.push({ source: 'fd', id: String(d.id ?? ''), bank: String(d.bank || ''), holder: String(d.holder || holder || ''),
        principal: Number(d.P) || 0, rate: Number(d.r) || 0, maturity, remind: d.remind });
    });
    addProfile(lsGet('fd-nepal-v1'), 'Personal');
    const profs = lsGet('fd-profs');
    if (Array.isArray(profs)) profs.forEach(p => { if (p && p.id && p.id !== 'p1') addProfile(lsGet('fd-nepal-v1:' + p.id), p.name); });
    return out;
  }
  async function readFdPro() {
    return (await idbGetAll('fdmanager', 'deposits'))
      .filter(d => d && !d.resolution && !d.renewalToId && isOpenStatus(d.status))
      .map(d => ({ source: 'fdpro', id: String(d.id ?? ''), bank: String(d.bank || ''), holder: String(d.holder || ''),
        principal: Number(d.principal) || 0, rate: Number(d.rate) || 0, maturityDate: d.maturityDate || '',
        reminderSnoozedBs: d.reminderSnoozedBs || '',
        // Current records use maturityDate as a BS key. The fallback keeps
        // older AD `maturity` backups readable without guessing the format.
        maturity: bsDateISO(d.maturityDate) || (isISO(d.maturity) ? d.maturity : null) }))
      .filter(d => isISO(d.maturity));
  }
  const readCats = () => { const v = lsGet('kharcha_pro_cat_v3'); return Array.isArray(v) ? v.filter(Boolean) : []; };
  // Latest backup across all tools (each tool writes np-bk-<tool> on backup).
  function readLastBackup() {
    let max = 0;
    try {
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (k && k.startsWith('np-bk-')) { const n = Number(localStorage.getItem(k)); if (n > max) max = n; }
      }
    } catch (e) {}
    return max;
  }

  /* ---------- unified reminders (11) ---------- */
  const reminderGroupFor = tool => ({bills: 'bills', ins: 'insurance', agr: 'agreement',
    todo: 'todo', calendar: 'calendar', fd: 'fd', fdpro: 'fdpro'}[tool] || 'dashboard');
  const addIsoDays = (iso, days) => {
    if (!isoDate(iso)) return '';
    const date = new Date(iso + 'T00:00:00');
    date.setDate(date.getDate() + days);
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
  };
  const reminderDate = (iso, days = 0, time = '09:00') => {
    if (!isoDate(iso)) return null;
    const date = new Date(iso + 'T00:00:00');
    const [hour, minute] = String(time || '09:00').split(':').map(Number);
    date.setDate(date.getDate() + days);
    date.setHours(Number.isFinite(hour) ? hour : 9, Number.isFinite(minute) ? minute : 0, 0, 0);
    return Number.isFinite(+date) ? date : null;
  };
  const localISODate = date => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
  function billOccurrence(bill, index) {
    const due = isoDate(bill?.due);
    if (!due || !Number.isInteger(index) || index < 0) return '';
    if (index === 0) return due;
    if (!bill.cycle || bill.cycle === 'once') return '';
    const date = new Date(due + 'T00:00:00');
    if (Number.isNaN(+date)) return '';
    if (bill.cycle === 'weekly') {
      date.setDate(date.getDate() + 7 * index);
      return localISODate(date);
    }
    const months = {monthly: 1, quarterly: 3, 'half-yearly': 6, yearly: 12}[bill.cycle];
    if (!months) return '';
    // Keep the original day anchor when a short month clamps the occurrence.
    const day = Number(bill.day) || Number(due.slice(8));
    date.setDate(1);
    date.setMonth(date.getMonth() + months * index);
    const last = new Date(date.getFullYear(), date.getMonth() + 1, 0).getDate();
    date.setDate(Math.min(day, last));
    return localISODate(date);
  }
  function billReminderAt(bill, index) {
    const date = billOccurrence(bill, index);
    if (!date) return null;
    return {date, at: reminderDate(date, -(Math.max(0, +bill.remind || 0)))};
  }
  function billReminderItems(bill) {
    const items = [], now = Date.now(), horizon = 90 * DAY, maxK = 100000;
    const cutoff = new Date(); cutoff.setHours(0, 0, 0, 0);
    const atFor = index => billReminderAt(bill, index);
    const atOrAfterCutoff = index => {
      const value = atFor(index);
      return value?.at && value.at.getTime() >= +cutoff;
    };
    let lo = 0, hi = 0;
    if (!atOrAfterCutoff(0)) {
      lo = 1; hi = 1;
      while (hi < maxK && !atOrAfterCutoff(hi)) {
        lo = hi + 1; hi = Math.min(maxK, hi * 2);
      }
      if (!atOrAfterCutoff(hi)) return items;
      while (lo < hi) {
        const mid = Math.floor((lo + hi) / 2);
        if (atOrAfterCutoff(mid)) hi = mid; else lo = mid + 1;
      }
    }
    for (let index = lo, guard = 0; index <= maxK && guard++ < 1200; index++) {
      const value = atFor(index);
      if (!value?.at) break;
      const offset = value.at.getTime() - now;
      if (offset > horizon) break;
      if (offset > 0) items.push(dashboardReminder(
        `bill|${bill.id ?? bill.name}|${value.date}|${Math.max(0, +bill.remind || 0)}`, value.at));
    }
    return items;
  }
  const todoRepeat = task => String(task?.repeat || 'none');
  const todoLeadDays = task => {
    const fallback = todoRepeat(task) !== 'none' ? 7 : 2;
    const value = task.alertDays != null ? +task.alertDays : fallback;
    return Number.isFinite(value) ? value : fallback;
  };
  const utcISODate = date => date.toISOString().slice(0, 10);
  function todoAddN(iso, repeat, index) {
    if (!isoDate(iso) || !Number.isInteger(index) || index < 0) return '';
    const r = String(repeat || 'none');
    if (r.startsWith('bs')) {
      if (typeof ad2bsCal !== 'function' || typeof bsCal2ad !== 'function') return '';
      const q = r.split(':'), bs = ad2bsCal(Date.parse(iso + 'T00:00:00Z'));
      if (!bs) return '';
      const total = bs.m - 1 + index * (+q[1] || 1) * (q[0] === 'bsy' ? 12 : 1);
      const y = bs.y + Math.floor(total / 12), m = ((total % 12) + 12) % 12 + 1;
      const lengths = typeof bsCalLens === 'function' ? bsCalLens(y) : null;
      if (!lengths) return '';
      const ad = bsCal2ad(y, m, Math.min(bs.d, lengths[m - 1]));
      return ad == null ? '' : utcISODate(new Date(ad));
    }
    let n = 1, unit = 'm';
    if (r === 'weekly') { n = 7; unit = 'd'; }
    else if (r.startsWith('custom:')) {
      const q = r.split(':'); n = Math.max(1, +q[1] || 1); unit = q[2] || 'd';
    } else n = {monthly: 1, quarterly: 3, yearly: 12}[r] || 1;
    const start = Date.parse(iso + 'T00:00:00Z');
    if (unit === 'd' || unit === 'w') return utcISODate(new Date(start + index * n * (unit === 'w' ? 7 : 1) * DAY));
    const months = index * n * (unit === 'y' ? 12 : 1), date = new Date(start), day = date.getUTCDate();
    date.setUTCDate(1); date.setUTCMonth(date.getUTCMonth() + months);
    const last = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 0)).getUTCDate();
    date.setUTCDate(Math.min(day, last));
    return utcISODate(date);
  }
  function todoOccurrences(task, from, to) {
    const out = [], repeat = todoRepeat(task);
    if (repeat === 'none' || !isoDate(task?.due) || !isoDate(from) || !isoDate(to)) return out;
    const at = index => todoAddN(task.due, repeat, index);
    let lo = 1, hi = 1, date = at(hi);
    if (date && date < from) {
      while (hi < 100000 && date && date < from) { lo = hi + 1; hi *= 2; date = at(hi); }
      if (!date || date < from) return out;
      while (lo < hi) {
        const mid = Math.floor((lo + hi) / 2), value = at(mid);
        if (value && value >= from) hi = mid; else lo = mid + 1;
      }
    }
    for (let index = lo, guard = 0; index < 100000 && guard++ < 100000; index++) {
      const value = at(index);
      if (!value || value > to) break;
      if (value >= from) out.push(value);
    }
    return out;
  }
  function todoReminderItems(task) {
    const items = [], now = Date.now(), timed = !!task.time;
    const lead = timed ? Math.max(0, +task.remind || 0) : Math.max(0, todoLeadDays(task));
    const today = localISODate(new Date()), last = addIsoDays(today, 90 + (timed ? 1 : lead));
    const repeat = todoRepeat(task);
    const dates = repeat === 'none' ? [task.due] :
      [...new Set([task.due, ...todoOccurrences(task, today, last)])].sort();
    dates.forEach(date => {
      if (!isoDate(date)) return;
      const at = new Date(date + 'T00:00:00');
      if (timed) {
        const [hour, minute] = String(task.time || '09:00').split(':').map(Number);
        at.setHours(hour || 0, minute || 0, 0, 0);
        at.setMinutes(at.getMinutes() - lead);
      } else {
        at.setHours(9, 0, 0, 0); at.setDate(at.getDate() - lead);
      }
      if (!Number.isFinite(+at) || at.getTime() <= now || at.getTime() - now > 90 * DAY) return;
      const id = `todo|${task.id}|${date}|${task.time || 'date'}`;
      items.push({...dashboardReminder(id, at, timed), exact: timed});
    });
    return items;
  }
  const insuranceIsCurrent = policy => !policy.status || policy.status === 'active' || policy.status === 'renewed';
  const insurancePaymentStep = policy => policy.paymentFrequency === 'monthly' ? 1 :
    policy.paymentFrequency === 'semiannual' ? 6 : 12;
  function insurancePaymentDateAt(policy, index) {
    if (!isoDate(policy?.paymentDue) || !Number.isInteger(index) || index < 0) return '';
    const [year, month, day] = policy.paymentDue.split('-').map(Number);
    const first = new Date(Date.UTC(year, month - 1 + index * insurancePaymentStep(policy), 1));
    const last = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();
    return utcISODate(new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth(), Math.min(day, last))));
  }
  function insurancePaymentTimeAt(policy, index) {
    const date = insurancePaymentDateAt(policy, index);
    return date ? new Date(date + 'T09:00:00').getTime() : NaN;
  }
  function firstInsurancePaymentIndex(policy, target, includeTarget = true) {
    if (!Number.isFinite(insurancePaymentTimeAt(policy, 0))) return -1;
    const eligible = index => {
      const time = insurancePaymentTimeAt(policy, index);
      return Number.isFinite(time) && (includeTarget ? time >= target : time > target);
    };
    let lo = 0, hi = 1;
    while (hi < 100000 && !eligible(hi)) { lo = hi + 1; hi *= 2; }
    if (!eligible(hi)) return -1;
    while (lo < hi) {
      const mid = Math.floor((lo + hi) / 2);
      if (eligible(mid)) hi = mid; else lo = mid + 1;
    }
    return lo;
  }
  function insuranceReminderItems(policy) {
    const items = [], now = Date.now(), horizon = 90 * DAY;
    if (insuranceIsCurrent(policy)) {
      [30, 15, 7, 0].forEach(days => {
        const at = reminderDate(policy.expiry, -days);
        if (at && at.getTime() > now && at.getTime() - now <= horizon) {
          items.push(dashboardReminder(`insurance|expiry|${policy.id}|${days}`, at));
        }
      });
      if (Number(policy.premium) > 0 && isoDate(policy.paymentDue)) {
        const first = firstInsurancePaymentIndex(policy, now, false);
        if (first >= 0) for (let index = first, guard = 0; index < 100000 && guard++ < 1000; index++) {
          const date = insurancePaymentDateAt(policy, index), at = new Date(date + 'T09:00:00');
          const offset = at.getTime() - now;
          if (offset > horizon) break;
          if (offset > 0) items.push(dashboardReminder(`insurance|pay|${policy.id}|${date}`, at));
        }
      }
    }
    return items;
  }
  function fdReminderItems(deposit) {
    const items = [], now = Date.now(), horizon = 90 * DAY;
    const add = (id, at) => {
      if (at && at.getTime() > now && at.getTime() - now <= horizon) items.push(dashboardReminder(id, at));
    };
    if (deposit.remind !== false) [30, 15, 10].forEach(days => {
      add(`fd|maturity|${deposit.id}|${days}|${deposit.maturity}`, reminderDate(deposit.maturity, -days));
    });
    add(`fd|maturity|${deposit.id}|0|${deposit.maturity}`, reminderDate(deposit.maturity));
    return items;
  }
  function fdProReminderItems(deposit) {
    const items = [], now = Date.now(), horizon = 90 * DAY;
    const snoozeUntil = deposit.reminderSnoozedBs ? bsDateISO(deposit.reminderSnoozedBs) : null;
    [30, 15, 10, 0].forEach(days => {
      const day = addIsoDays(deposit.maturity, -days);
      if (!day || (snoozeUntil && day < snoozeUntil)) return;
      const at = reminderDate(day);
      if (!at || at.getTime() <= now || at.getTime() - now > horizon) return;
      items.push(dashboardReminder(`fdpro|maturity|${deposit.id}|${days}|${deposit.maturityDate || deposit.maturity}`, at));
    });
    return items;
  }
  const dashboardReminder = (id, at, exact = false) => ({
    id, title: 'Nepali Tools', body: 'A reminder is due. Open the app for details.', at, exact
  });
  async function collectReminders(options = {}) {
    const out = [], forSchedule = options.forSchedule === true;
    const push = (tool, title, iso, details = {}) => {
      const n = daysFromToday(iso);
      // The home/dialog list keeps its compact date window. Notification
      // synchronization instead uses the actual alarm timestamps, which can
      // belong to an older record or a later recurring occurrence.
      if (n === null || (!forSchedule && (n > 60 || n < -30))) return;
      out.push({ tool, title: title || 'Untitled', n, text: whenText(n), soon: n <= 7, iso,
        group: details.group || reminderGroupFor(tool), reminderItems: details.reminderItems ?? null,
        catchUpItems: details.catchUpItems || [] });
    };
    readBills().forEach(r => {
      if (r.done) return;
      const lead = Math.max(0, +r.remind || 0), at = reminderDate(r.due, -lead);
      const id = `bill|${r.id ?? r.name}|${r.due}|${lead}`;
      push('bills', r.name, r.due, {group: 'bills', reminderItems: forSchedule ? billReminderItems(r) :
        (at ? [dashboardReminder(id, at)] : [])});
    });
    readIns().forEach(p => {
      // A legacy policy can have a valid premium schedule but no expiry yet.
      // Keep that schedule visible to the scheduler without changing the home
      // row's normal expiry-based date.
      const date = forSchedule && !isoDate(p.expiry) ? p.paymentDue : p.expiry;
      push('ins', p.holder, date, {group: 'insurance', reminderItems: insuranceReminderItems(p)});
    });
    readAgr().forEach(a => {
      const items = a.status === 'expired' ? [] : [30, 15, 7, 0].map(days => {
        const at = reminderDate(a.end, -days);
        return at ? dashboardReminder(`agreement|${a.id}|${a.end}|${days}`, at) : null;
      }).filter(Boolean);
      push('agr', a.title, a.end, {group: 'agreement', reminderItems: items});
    });
    (await readTodo()).forEach(t => {
      const timed = !!t.time;
      const lead = timed ? Math.max(0, +t.remind || 0) : Math.max(0, todoLeadDays(t));
      const at = reminderDate(t.due, 0, timed ? t.time : '09:00');
      if (at) {
        if (timed) at.setMinutes(at.getMinutes() - lead);
        else at.setDate(at.getDate() - lead);
      }
      const id = `todo|${t.id}|${t.due}|${t.time || 'date'}`;
      push('todo', t.title, t.due, {group: 'todo', reminderItems: forSchedule ? todoReminderItems(t) :
        (at ? [{...dashboardReminder(id, at, timed), exact: timed}] : [])});
    });
    (await readCalendarReminderItems({forSchedule})).forEach(i => {
      const items = [], lead = Math.max(0, +i.remind || 0);
      const eligible = ['task', 'event', 'bday'].includes(i.type);
      if (!eligible) {
        // Notes and other calendar entries remain visible on the dashboard but
        // do not invent alarms that the standalone Calendar does not create.
        push('calendar', i.text || i.type || 'Event', i.date, {group: 'calendar', reminderItems: []});
        return;
      }
      if (i.snooze) {
        const at = new Date(i.snooze.at), number = Number(i.snooze.n) || 0;
        const id = `calendar|snooze|${i.id}|${i.occ}|${number}`;
        const catchUpItems = [];
        if (Number.isFinite(+at)) {
          if (at.getTime() > Date.now()) items.push({...dashboardReminder(id, at, true), exact: true});
          else if (forSchedule) catchUpItems.push({id, dedupeKey: id, group: 'calendar',
            title: '⏰ Snoozed reminder', body: 'A reminder is due. Open the app for details.'});
        }
        // The snooze replaces every original alarm for this occurrence. An
        // expired snooze is caught up once through notify(), not duplicated as
        // a past scheduled alarm and an original reminder.
        push('calendar', i.text || i.type || 'Event', i.date, {group: 'calendar', reminderItems: items, catchUpItems});
        return;
      }
      if (i.type === 'bday') {
        const at = reminderDate(i.date);
        if (at) items.push(dashboardReminder(`calendar|bday|${i.id}|${i.occ}`, at));
      } else {
        const hasReminder = i.type === 'task' ? (!!i.time || lead > 0) : lead > 0;
        const lengths = typeof bsCalLens === 'function' ? bsCalLens : undefined;
        const reminderDay = i.reminderDay ?? calendarShiftBs(Number(i.bsDate), -lead, lengths);
        const at = reminderDate(i.date, -lead, i.time || '09:00');
        if (hasReminder && at && reminderDay != null) items.push({
          ...dashboardReminder(`calendar|reminder|${i.id}|${i.occ}|${reminderDay}`, at, !!i.time), exact: !!i.time
        });
        if (i.type === 'task' && lead) {
          const todayAt = reminderDate(i.date, 0, i.time || '09:00');
          if (todayAt) items.push({...dashboardReminder(`calendar|event|${i.id}|${i.occ}`, todayAt, !!i.time), exact: !!i.time});
        }
      }
      push('calendar', i.text || i.type || 'Event', i.date, {group: 'calendar', reminderItems: items});
    });
    [...readFd(), ...(await readFdPro())].forEach(f => {
      const pro = f.source === 'fdpro';
      push(f.source, (f.bank || 'FD') + ' matures' + (f.holder ? ' · ' + f.holder : ''), f.maturity,
        {group: f.source, reminderItems: pro ? fdProReminderItems(f) : fdReminderItems(f)});
    });
    return out.sort((a, b) => a.n - b.n);
  }

  /* ---------- usage streaks (10) ---------- */
  const DAYKEY = d => d.toISOString().slice(0, 10);
  const USAGE_DAYS = 400;
  function usageMap() {
    const value = lsGet('np-usage');
    return value && typeof value === 'object' && !Array.isArray(value) ? value : {};
  }
  function pruneUsage(map, now = new Date()) {
    const today = Date.parse(DAYKEY(now) + 'T00:00:00Z');
    const cutoff = today - (USAGE_DAYS - 1) * DAY;
    for (const key of Object.keys(map)) {
      const stamp = /^\d{4}-\d{2}-\d{2}$/.test(key) ? Date.parse(key + 'T00:00:00Z') : NaN;
      if (!Number.isFinite(stamp) || stamp < cutoff) delete map[key];
    }
    return map;
  }
  function recordUse(id) {
    const map = pruneUsage(usageMap());
    const k = DAYKEY(new Date());
    map[k] = [...new Set([...(map[k] || []), id])];
    try { localStorage.setItem('np-usage', JSON.stringify(map)); } catch (e) {}
  }
  function streak() {
    const map = pruneUsage(usageMap());
    const d = new Date();
    let n = 0;
    for (let i = 0; i < 400; i++) {
      if (map[DAYKEY(d)] && map[DAYKEY(d)].length) n++;
      else if (i > 0) break;
      d.setDate(d.getDate() - 1);
    }
    return n;
  }
  function expenseNudge(tx) {
    if (!tx.length) return 'Start logging expenses in Kharcha Tracker to see your monthly totals here.';
    const latest = tx.map(txDate).filter(Boolean).sort().pop();
    if (!latest) return '';
    const days = Math.round((Date.now() - Date.parse(latest + 'T00:00:00')) / DAY);
    return days >= 3 ? `You haven't logged an expense in ${days} days.` : '';
  }

  /* ---------- home panel (6, 7, 10, 18) ---------- */
  async function renderHome() {
    const panel = $('home-panel');
    if (!panel) return;
    const b = ad2bsCal(todayMs());
    const bsStr = b ? `${b.d} ${MONTHS_BS[b.m - 1]} ${b.y}` : '';
    const adStr = new Date(todayMs()).toISOString().slice(0, 10);
    const rem = await collectReminders();
    const tx = readKharcha();
    const ym = adStr.slice(0, 7);
    const spent = tx.filter(r => r.type === 'expense' && txDate(r).startsWith(ym)).reduce((s, r) => s + (Number(r.amount) || 0), 0);
    const pinned = (pins || []).map(toolById).filter(Boolean).slice(0, 6);
    const nudge = expenseNudge(tx);
    const lastMs = readLastBackup();
    const lastBk = lastMs ? new Date(lastMs).toLocaleDateString('en-GB') : '';
    const dueWeek = rem.filter(r => r.n <= 7 && r.n >= 0).length;
    const upNext = rem.slice(0, 5);

    panel.innerHTML = `
      <section class="hp-card">
        <div class="hp-greet"><h2>${isNe() ? 'आजको सारांश' : 'Today'}</h2><span class="hp-date">${esc(bsStr)} BS · ${esc(adStr)} AD</span></div>
        <div class="np-bs"><div class="row row-cols-3 g-2 mb-2">
          <div class="col"><div class="hp-stat"><b>${dueWeek}</b><span>due this week</span></div></div>
          <div class="col"><div class="hp-stat"><b>${money(spent)}</b><span>spent this month</span></div></div>
          <div class="col"><div class="hp-stat"><b>${streak()}</b><span>day streak</span></div></div>
        </div></div>
        ${nudge ? `<p class="hp-streak">${esc(nudge)}</p>` : ''}
        <p class="hp-streak">${navigator.onLine ? 'Online' : 'Offline — everything still works on this device'}${lastBk ? ' · last backup ' + esc(lastBk) : ' · no backup yet'}</p>
        <div class="hp-actions">
          <button type="button" data-act="reminders">Reminders</button>
          <button type="button" data-act="digest">This month</button>
          <button type="button" data-act="backup">Back up${lastBk ? ' · last ' + esc(lastBk) : ''}</button>
          <button type="button" data-act="palette">Find anything ⌘K</button>
        </div>
      </section>
      <section class="hp-card">
        <h2>${isNe() ? 'अब के छ' : 'Up next'}</h2>
        ${rem.length ? '<ul class="hp-list">' + upNext.map((r, i) => {
          const t = toolById(r.tool);
          return `<li><span>${esc(t ? t.title : r.tool)}</span><span>${esc(r.title)}</span><span class="hp-when${r.soon ? ' soon' : ''}">${esc(r.text)}</span>${native() && r.iso ? `<button type="button" class="text-btn" data-cal="${i}">Add to calendar</button>` : ''}</li>`;
        }).join('') + '</ul>' : '<p class="hp-empty">Nothing due in the next two months. Bills, insurance, agreements, tasks and calendar notes appear here.</p>'}
        <h2 style="margin-top:14px">${isNe() ? 'पिन गरिएका' : 'Pinned'}</h2>
        ${pinned.length ? '<div class="hp-widgets">' + pinned.map(t => `<a class="hp-widget" href="#" data-go="${t.id}"><b>${esc(t.title)}</b><span>${esc(t.desc)}</span></a>`).join('') + '</div>'
          : '<p class="hp-empty">Pin a tool with the star and it appears here as a quick link.</p>'}
      </section>`;
    syncNotifications().catch(() => {});
    checkDesktopReminders().catch(() => {});
    panel.onclick = event => { const b = event.target.closest?.('[data-cal]'); if (b) addToCalendar(upNext[Number(b.dataset.cal)]); };
    panel.querySelectorAll('[data-go]').forEach(a => a.onclick = e => { e.preventDefault(); const t = toolById(a.dataset.go); if (t) go(null, t); });
    panel.querySelectorAll('[data-act]').forEach(btn => btn.onclick = () => ({
      reminders: openReminders, digest: openDigest, palette: openPalette,
      backup: () => $('bkopen').click()
    })[btn.dataset.act]());
  }

  /* ---------- reminders & digest dialogs (11, 14) ---------- */
  const row = r => `<li><span>${esc((toolById(r.tool) || {}).title || r.tool)}</span><span>${esc(r.title)}</span><span class="r-when${r.soon ? ' soon' : ''}">${esc(r.text)}</span></li>`;
  let remindersNow = [];
  const remRow = (r, i) => row(r).replace('</li>', (native() && r.iso ? `<button type="button" class="text-btn" data-cal="${i}">Add to calendar</button>` : '') + '</li>');
  async function openReminders() {
    const list = $('reminders-list');
    list.innerHTML = '<li class="hp-empty">Loading…</li>';
    $('reminders-dlg').showModal();
    reminderControls();
    remindersNow = await collectReminders();
    list.innerHTML = remindersNow.length ? remindersNow.slice(0, 80).map(remRow).join('') : '<li class="hp-empty">Nothing due in the next two months.</li>';
    list.onclick = event => {
      const button = event.target.closest?.('[data-cal]');
      if (button) addToCalendar(remindersNow[Number(button.dataset.cal)]);
    };
  }

  /* ---------- Shared reminders and calendar entries ----------
     Dashboard notifications use generic text so record names and amounts stay
     inside the app. Android uses native alarms; the web uses the adapter's
     best-effort browser timer fallback. Windows tray alerts remain separate. */
  const native = () => window.Capacitor?.getPlatform?.() === 'android';
  const nativePlugin = name => window.Capacitor?.Plugins?.[name];
  const NOTIFY_KEY = 'np-notify';
  const REMINDER_HOUR = 9;
  const notifyOn = () => { try { return localStorage.getItem(NOTIFY_KEY) === '1'; } catch (e) { return false; } };
  const notificationApi = () => window.NepaliTools?.notifications;
  const browserReminders = () => !native() && !window.nepaliDesktop && typeof window.Notification !== 'undefined';
  const reminderKind = () => native() ? 'Android' : 'Browser';
  // Keeps one notification per upcoming reminder (next 30 days, 09:00 local time).
  // The shared API cancels only this group, leaving Household and standalone-tool
  // schedules untouched.
  async function syncNotifications() {
    const api = notificationApi();
    if (!api || (!native() && !browserReminders())) return false;
    const due = notifyOn() ? await collectReminders({forSchedule: true}) : [];
    const now = Date.now(), groups = new Map();
    ['dashboard', 'bills', 'insurance', 'agreement', 'todo', 'calendar', 'fd', 'fdpro'].forEach(group => groups.set(group, new Map()));
    due.forEach(r => {
      const mapped = Array.isArray(r.reminderItems);
      const group = mapped ? r.group : 'dashboard';
      if (!groups.has(group)) groups.set(group, new Map());
      const items = mapped ? r.reminderItems : [{
        id: r.tool + '|' + r.title + '|' + r.iso,
        title: 'Nepali Tools',
        body: 'A reminder is due. Open the app for details.',
        at: new Date(r.iso + 'T' + String(REMINDER_HOUR).padStart(2, '0') + ':00:00')
      }];
      items.forEach(item => {
        if (!item || !(item.at instanceof Date) || !Number.isFinite(item.at.getTime()) || item.at.getTime() <= now) return;
        // A record can be reached through more than one dashboard view. Keep
        // one native alarm per logical ID within each producer group.
        groups.get(group).set(String(item.id), item);
      });
    });
    const results = [];
    for (const [group, items] of groups) {
      const desired = [...items.values()].sort((a, b) => a.at - b.at).slice(0, group === 'dashboard' ? 50 : 200);
      results.push(await api.schedule(group, desired, {owner: 'dashboard'}));
    }
    const catchUps = due.flatMap(r => r.catchUpItems || []), caught = [];
    for (const item of catchUps) caught.push(await api.notify(item));
    return results.every(Boolean) && caught.every(Boolean);
  }
  async function toggleNotifications() {
    const api = notificationApi();
    if (!api || (!native() && !browserReminders())) {
      return toast('Reminder notifications are not supported in this app.', 'err');
    }
    const kind = reminderKind();
    if (notifyOn()) {
      localStorage.removeItem(NOTIFY_KEY);
      const cleared = await syncNotifications();
      toast(cleared === false ? `Could not clear ${kind.toLowerCase()} reminders.` : `${kind} reminders are off.`, cleared === false ? 'err' : '');
    } else {
      const status = await api.request();
      if (status !== 'granted') return toast(`Allow ${kind.toLowerCase()} notifications for Nepali Tools in settings.`, 'err');
      localStorage.setItem(NOTIFY_KEY, '1');
      const scheduled = await syncNotifications();
      if (!scheduled) {
        localStorage.removeItem(NOTIFY_KEY);
        return toast(`Could not enable ${kind.toLowerCase()} reminders.`, 'err');
      }
      toast(`${kind} reminders are on.`, 'ok');
    }
    reminderControls();
  }
  function reminderControls() {
    const list = $('reminders-list');
    let bar = $('rem-native');
    const browser = browserReminders();
    if (!native() && !browser && !isDesktop()) { bar?.remove(); return; }
    if (!bar) {
      bar = document.createElement('div');
      bar.id = 'rem-native';
      bar.className = 'bkrow';
      list.before(bar);
    }
    bar.innerHTML = '';
    if (native() || browser) {
      const kind = reminderKind();
      const button = document.createElement('button');
      button.type = 'button';
      button.id = 'rem-notify';
      button.textContent = notifyOn() ? `${kind} reminders: on` : `Turn on ${kind.toLowerCase()} reminders`;
      button.onclick = toggleNotifications;
      bar.append(button);
    }
    if (isDesktop()) {
      const button = document.createElement('button');
      button.type = 'button';
      button.id = 'rem-desktop';
      button.textContent = desktopOn() ? 'Desktop alerts: on' : 'Turn on desktop alerts';
      button.onclick = toggleDesktop;
      bar.append(button);
    }
  }
  /* ---------- Windows: desktop alerts while the tray app runs ---------- */
  const DESK_KEY = 'np-desk-notify';
  const DESK_SENT = 'np-desk-sent';
  const desktopOn = () => { try { return localStorage.getItem(DESK_KEY) === '1'; } catch (e) { return false; } };
  const isDesktop = () => !!window.nepaliDesktop && !!window.__TAURI__?.core;
  const tauriInvoke = (command, args) => window.__TAURI__.core.invoke(command, args);
  function sentRecord() {
    try { return JSON.parse(localStorage.getItem(DESK_SENT) || '{}'); } catch (e) { return {}; }
  }
  // Alerts for items due today or tomorrow, once each. Records older than today are dropped.
  async function checkDesktopReminders() {
    if (!isDesktop() || !desktopOn()) return;
    const today = new Date(todayMs()).toISOString().slice(0, 10);
    const sent = sentRecord();
    for (const key of Object.keys(sent)) if (key.slice(0, 10) < today) delete sent[key];
    const fresh = (await collectReminders()).filter(r => r.iso && r.n >= 0 && r.n <= 1 && !sent[r.iso + '|' + r.tool + '|' + r.title]);
    if (fresh.length) {
      if (!(await tauriInvoke('plugin:notification|is_permission_granted'))) return;
      const body = fresh.length === 1
        ? `${((toolById(fresh[0].tool) || {}).title || fresh[0].tool)}: ${fresh[0].title} · ${fresh[0].text}`
        : `${fresh.length} reminders are due soon. Open the app for details.`;
      await tauriInvoke('plugin:notification|notify', { options: { title: 'Nepali Tools', body } });
      for (const r of fresh) sent[r.iso + '|' + r.tool + '|' + r.title] = 1;
    }
    try { localStorage.setItem(DESK_SENT, JSON.stringify(sent)); } catch (e) {}
  }
  async function toggleDesktop() {
    if (desktopOn()) {
      localStorage.removeItem(DESK_KEY);
      toast('Desktop reminder alerts are off.', '');
    } else {
      const status = await tauriInvoke('plugin:notification|request_permission');
      if (status !== 'granted') return toast('Allow notifications for Nepali Tools in Windows settings.', 'err');
      localStorage.setItem(DESK_KEY, '1');
      toast('Desktop reminder alerts are on.', 'ok');
      await checkDesktopReminders();
    }
    reminderControls();
  }
  setInterval(() => checkDesktopReminders().catch(() => {}), 15 * 60 * 1000);

  async function addToCalendar(r) {
    const NC = nativePlugin('NepaliCalendar');
    if (!r || !NC) return;
    try {
      await NC.addEvent({ title: ((toolById(r.tool) || {}).title || r.tool) + ': ' + r.title, date: r.iso, notes: 'Added from Nepali Tools' });
    } catch (e) { toast('Could not open the calendar app.', 'err'); }
  }
  document.addEventListener('visibilitychange', () => { if (!document.hidden) syncNotifications().catch(() => {}); });
  async function openDigest() {
    const body = $('digest-body');
    body.innerHTML = '<p class="hp-empty">Loading…</p>';
    $('digest-dlg').showModal();
    const rem = (await collectReminders()).filter(r => r.n >= 0 && r.n <= 31);
    const ym = new Date(todayMs()).toISOString().slice(0, 7);
    const tx = readKharcha().filter(r => txDate(r).startsWith(ym));
    const sum = t => tx.filter(r => r.type === t).reduce((s, r) => s + (Number(r.amount) || 0), 0);
    const shown = rem.slice(0, 25);
    body.innerHTML = `
      <div class="hp-stats">
        <div class="hp-stat"><b>${money(sum('expense'))}</b><span>spent this month</span></div>
        <div class="hp-stat"><b>${money(sum('income'))}</b><span>income this month</span></div>
        <div class="hp-stat"><b>${rem.length}</b><span>due within 31 days</span></div>
      </div>
      <h2 style="margin-top:14px">Coming up</h2>
      ${rem.length ? '<ul class="bkrem">' + shown.map(remRow).join('') + '</ul>' : '<p class="hp-empty">Nothing due soon.</p>'}
      <p class="bkn">A read-only summary. Open a tool to change its records.</p>`;
    body.onclick = event => { const b = event.target.closest?.('[data-cal]'); if (b) addToCalendar(shown[Number(b.dataset.cal)]); };
  }

  /* ---------- command palette (1) & shortcuts (3) ---------- */
  function paletteItems() {
    const items = TOOLS.map(t => ({ label: t.title, desc: t.desc, glyph: (t.icon === 'अ' || t.icon === 'रु') ? t.icon : null, icon: (t.icon === 'अ' || t.icon === 'रु') ? null : t.icon, run: () => go(null, t) }));
    const dark = document.documentElement.dataset.theme === 'dark';
    return items.concat([
      { label: 'Back up & restore', icon: 'database', run: () => $('bkopen').click() },
      { label: 'Unified reminders', icon: 'bell-ring', run: openReminders },
      { label: 'This month', icon: 'chart-no-axes-combined', run: openDigest },
      { label: 'Compare two tools', icon: 'layout-grid', run: openCompare },
      { label: 'Keyboard shortcuts', icon: 'keyboard', run: () => $('shortcuts').showModal() },
      { label: dark ? 'Switch to light theme' : 'Switch to dark theme', icon: 'moon', run: () => { try { localStorage.setItem('np-theme', dark ? 'light' : 'dark'); } catch (e) {} window.NepaliTools && NepaliTools.applyTheme(); } },
      { label: nightOn() ? 'Turn off night schedule' : 'Turn on night schedule (dark 6pm–6am Nepal)', icon: 'moon', run: () => setNight(!nightOn()) },
      { label: 'Set dashboard PIN', icon: 'lock-keyhole', run: () => $('pinopen').click() },
      { label: 'Date converter', icon: 'calendar-sync', run: () => $('date-open').click() },
      { label: isNe() ? 'English' : 'नेपाली', icon: 'languages', run: toggleLang },
      { label: 'Install app', icon: 'download', run: promptInstall }
    ]);
  }
  function openPalette() {
    const dlg = $('palette'), input = $('pal-input'), list = $('pal-list');
    const items = paletteItems();
    let shown = [], active = 0;
    const draw2 = () => {
      const f = input.value.toLowerCase().trim();
      shown = items.filter(it => !f || (it.label + ' ' + (it.desc || '')).toLowerCase().includes(f)).slice(0, 50);
      active = 0;
      list.innerHTML = shown.map((it, i) => {
        const ic = it.glyph ? `<span class="pi">${esc(it.glyph)}</span>` : it.icon ? `<span class="pi"><svg class="icon" aria-hidden="true"><use href="#i-${esc(it.icon)}"/></svg></span>` : '';
        return `<li data-i="${i}" class="${i === 0 ? 'active' : ''}" role="option">${ic}<span class="pt">${esc(it.label)}</span><span class="pd">${esc(it.desc || '')}</span></li>`;
      }).join('') || '<li class="hp-empty">No matches</li>';
      list.querySelectorAll('li[data-i]').forEach(li => li.onclick = () => { dlg.close(); shown[li.dataset.i].run(); });
    };
    input.value = '';
    draw2();
    input.oninput = draw2;
    input.onkeydown = e => {
      const lis = [...list.querySelectorAll('li[data-i]')];
      if (!lis.length) return;
      if (e.key === 'ArrowDown') active = Math.min(active + 1, lis.length - 1);
      else if (e.key === 'ArrowUp') active = Math.max(active - 1, 0);
      else if (e.key === 'Enter') { e.preventDefault(); lis[active].click(); return; }
      else return;
      e.preventDefault();
      lis.forEach((l, i) => l.classList.toggle('active', i === active));
      lis[active].scrollIntoView({ block: 'nearest' });
    };
    dlg.showModal();
    input.focus();
  }

  /* ---------- quick add (2) ---------- */
  const QUICK = [
    ['bills', ['bill', 'renew', 'electric', 'internet', 'netflix', 'बिल']],
    ['ins', ['insurance', 'बिमा', 'policy']],
    ['agr', ['agreement', 'contract', 'सम्झौता']],
    ['todo', ['task', 'todo', 'remind', 'कार्य']],
    ['calendar', ['calendar', 'holiday', 'birthday', 'बिदा', 'मिति']],
    ['fdpro', ['fd', 'deposit', 'मुद्दती']],
    ['medbox', ['medicine', 'dose', 'औषधि']],
    ['kharcha', ['expense', 'spent', 'खर्च', 'भाडा', 'rent', 'paid']]
  ];
  const QUICK_HANDOFF_KEY = 'np-quick-add-v1';
  const QUICK_HANDOFF_TOOLS = new Set(['bills', 'ins', 'agr', 'todo']);
  function quickAdd(text) {
    const raw = String(text || '').trim();
    if (!raw) return;
    const t = raw.toLowerCase();
    const parsed = typeof QA !== 'undefined' && QA.parse ? QA.parse(raw) : {text: raw};
    const hit = QUICK.find(([, keys]) => keys.some(k => t.includes(k)));
    const tool = hit ? toolById(hit[0]) : (parsed.amount != null ? toolById('kharcha') : null);
    if (tool) {
      let handoff = false;
      if (QUICK_HANDOFF_TOOLS.has(tool.id)) {
        try {
          sessionStorage.setItem(QUICK_HANDOFF_KEY, JSON.stringify({tool: tool.id, text: raw, parsed, created: Date.now()}));
          handoff = true;
        } catch (e) { /* Storage can be blocked; do not promise a prepared draft. */ }
      }
      go(null, tool);
      toast(handoff ? 'Opening ' + tool.title + ' — review the entry before saving.' : 'Opening ' + tool.title + ' — enter your details there.');
    } else { $('q').value = raw; $('q').dispatchEvent(new Event('input')); toast('No matching tool — searched instead.'); }
  }

  /* ---------- compare split view (13) ---------- */
  function openCompare() {
    const opts = TOOLS.map(t => `<option value="${t.id}">${esc(t.title)}</option>`).join('');
    $('cmp-a').innerHTML = opts;
    $('cmp-b').innerHTML = opts;
    $('cmp-b').selectedIndex = Math.min(1, TOOLS.length - 1);
    $('compare-dlg').showModal();
  }
  function runCompare() {
    const a = toolById($('cmp-a').value), b = toolById($('cmp-b').value);
    if (!a || !b) return;
    $('compare-dlg').close();
    $('compare-view').querySelector('.cv-split').innerHTML =
      `<iframe title="${esc(a.title)}" src="${esc(a.href)}"></iframe><iframe title="${esc(b.title)}" src="${esc(b.href)}"></iframe>`;
    $('compare-view').classList.add('open');
  }

  /* ---------- multi-select (5) ---------- */
  let selecting = false;
  const selected = new Set();
  function setSelecting(on) {
    selecting = on;
    selected.clear();
    document.body.classList.toggle('selecting', on);
    $('bulkbar').classList.toggle('show', on);
    $('selbtn').setAttribute('aria-pressed', String(on));
    $('selbtn').querySelector('span').textContent = on ? 'Done' : 'Select';
    stampCards();
  }
  function stampCards() {
    document.querySelectorAll('#grid .card').forEach(card => {
      const id = card.dataset.tid;
      card.classList.toggle('sel', selecting && selected.has(id));
      if (!selecting) return;
    });
    $('bulk-count').textContent = selected.size + ' selected';
    ['bulk-hide', 'bulk-pin', 'bulk-unpin'].forEach(id => $(id).disabled = !selected.size);
  }
  function gridCapture(e) {
    if (!selecting) return;
    const card = e.target.closest('.card');
    if (!card) return;
    e.preventDefault();
    e.stopPropagation();
    const id = card.dataset.tid;
    selected.has(id) ? selected.delete(id) : selected.add(id);
    stampCards();
  }

  /* ---------- undo (17) ---------- */
  let undoTimer = null;
  function watchAction(sel, key, label) {
    const btn = $(sel);
    if (!btn) return;
    let before = null;
    btn.addEventListener('pointerdown', () => { before = localStorage.getItem(key); }, true);
    btn.addEventListener('click', () => setTimeout(() => {
      const after = localStorage.getItem(key);
      if (before === null || after === before) return;
      const prev = before;
      showUndo(label + ' changed', () => {
        if (prev === null) localStorage.removeItem(key); else localStorage.setItem(key, prev);
        syncPreferences(); draw();
      });
    }, 0));
  }
  function showUndo(message, restore) {
    const bar = $('np-undo');
    bar.querySelector('.np-undo-label').textContent = message;
    bar.classList.add('show');
    const btn = bar.querySelector('button');
    btn.onclick = () => { bar.classList.remove('show'); restore(); toast('Undone.'); };
    clearTimeout(undoTimer);
    undoTimer = setTimeout(() => bar.classList.remove('show'), 7000);
  }

  /* ---------- share (19) ---------- */
  function addShare() {
    const bar = document.querySelector('#viewer .vbar');
    if (!bar || $('vshare')) return;
    const btn = document.createElement('button');
    btn.id = 'vshare';
    btn.type = 'button';
    btn.className = 'text-btn';
    btn.textContent = 'Share link';
    btn.onclick = () => {
      const tool = toolById(openId);
      if (!tool) return;
      const url = new URL(tool.href, location.href).href;
      const text = tool.title + ' — ' + tool.desc;
      if (navigator.share) navigator.share({ title: tool.title, text, url }).catch(() => {});
      else navigator.clipboard.writeText(url).then(() => toast('Link copied.'), () => toast('Could not copy the link.', 'err'));
    };
    bar.appendChild(btn);
  }

  /* ---------- install (20) ---------- */
  let installEvt = null;
  function promptInstall() {
    if (!installEvt) { toast('Install is not offered by this browser. Use the browser menu → Install app.'); return; }
    installEvt.prompt();
    installEvt.userChoice.finally(() => { installEvt = null; $('install-btn').classList.add('hidden'); });
  }

  /* ---------- night schedule (8) ---------- */
  const nightOn = () => { try { return localStorage.getItem('np-night') === '1'; } catch (e) { return false; } };
  function nepalHour() {
    return Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kathmandu', hour: '2-digit', hour12: false }).format(new Date())) % 24;
  }
  function applyNight() {
    if (!nightOn()) return;
    const h = nepalHour();
    const dark = h >= 18 || h < 6;
    try { localStorage.setItem('np-theme', dark ? 'dark' : 'light'); } catch (e) {}
    window.NepaliTools && NepaliTools.applyTheme();
  }
  function setNight(on) {
    try { localStorage.setItem('np-night', on ? '1' : '0'); } catch (e) {}
    if (on) applyNight();
    toast(on ? 'Night schedule on: dark 6pm–6am Nepal time.' : 'Night schedule off.');
  }

  /* ---------- Devanagari UI (9) ---------- */
  function toggleLang() {
    const next = isNe() ? 'en' : 'ne';
    try { localStorage.setItem('np-lang', next); } catch (e) {}
    applyLang(next);
  }
  function applyLang(lang) {
    document.documentElement.lang = lang;
    document.documentElement.dataset.lang = lang;
    document.querySelectorAll('[data-ne]').forEach(node => {
      if (!node.dataset.en) node.dataset.en = node.textContent.trim();
      node.textContent = lang === 'ne' ? node.dataset.ne : node.dataset.en;
    });
    const q = $('q');
    if (q) q.placeholder = lang === 'ne' ? 'नाम वा कीवर्डले उपकरण खोज्नुहोस्…' : 'Search tools by name or keyword…';
    renderHome();
  }

  /* ---------- search across your data (12) ---------- */
  async function searchData(term) {
    const box = $('data-results');
    const q = term.toLowerCase().trim();
    if (!q) { box.innerHTML = ''; return; }
    const hits = [];
    const hit = (tool, title, sub) => { if (String(title || '').toLowerCase().includes(q)) hits.push({ tool, title: title || '', sub }); };
    readBills().forEach(r => hit('bills', r.name, 'Bill · due ' + (r.due || '—')));
    readIns().forEach(p => hit('ins', p.holder, 'Insurance · expires ' + (p.expiry || '—')));
    readAgr().forEach(a => hit('agr', a.title, 'Agreement · ends ' + (a.end || '—')));
    readKharcha().forEach(r => hit('kharcha', r.notes || r.party, 'Kharcha · ' + txDate(r)));
    (await readCalNotes()).forEach(i => hit('calendar', i.text, 'Calendar · ' + i.date));
    if (!hits.length) { box.innerHTML = ''; return; }
    box.innerHTML = '<h2>In your data</h2><ul>' + hits.slice(0, 12).map(h => {
      const t = toolById(h.tool);
      return `<li><a href="#" data-go="${h.tool}"><span>${esc(h.title)}</span><small>${esc((t ? t.title : h.tool) + ' · ' + h.sub)}</small></a></li>`;
    }).join('') + '</ul>';
    box.querySelectorAll('[data-go]').forEach(a => a.onclick = e => { e.preventDefault(); const t = toolById(a.dataset.go); if (t) go(null, t); });
  }

  /* ---------- drag to reorder in any sort (4) ---------- */
  // Cards are always draggable. Dropping in a non-manual sort first switches to
  // Manual order, seeded from what is on screen, then performs the move.
  function makeDraggable() {
    document.querySelectorAll('#grid .card').forEach(c => c.draggable = true);
  }
  function dropCapture(e) {
    if (sort === 'manual' || !dragId) return;
    const target = e.target.closest('.card');
    if (!target || target.dataset.tid === dragId) return;
    sort = 'manual';
    store.set('np-sort', 'manual');
    $('sortsel').value = 'manual';
    man = visible().map(t => t.id);
    store.set('np-manual', man);
    // Let dashboard.js handle the drop in manual order (it runs in bubble phase).
  }

  /* ---------- wiring ---------- */
  function wrapDraw() {
    const base = draw;
    draw = function () { base(); makeDraggable(); if (selecting) stampCards(); };
  }
  function wrapGo() {
    const base = go;
    go = function (event, tool, bs) { try { recordUse(tool.id); } catch (e) {} return base.apply(this, arguments); };
  }
  function init() {
    wrapDraw();
    wrapGo();
    // Only pinned tools and pinned state are read live from dashboard.js.
    const on = (id, fn) => { const n = $(id); if (n) n.addEventListener('click', fn); };
    on('qabtn', () => quickAdd($('qa').value));
    $('qa').addEventListener('keydown', e => { if (e.key === 'Enter') quickAdd($('qa').value); });
    on('palette-btn', openPalette);
    on('rem-btn', openReminders);
    on('cmp-btn', openCompare);
    on('cmp-run', runCompare);
    on('cmp-close', () => $('compare-view').classList.remove('open'));
    on('selbtn', () => setSelecting(!selecting));
    on('bulk-cancel', () => setSelecting(false));
    on('bulk-hide', () => { setHidden(new Set([...hidden, ...selected])); setSelecting(false); });
    on('bulk-pin', () => { pins = [...new Set([...pins, ...selected])]; store.set('np-pins', pins); draw(); setSelecting(false); });
    on('bulk-unpin', () => { pins = pins.filter(id => !selected.has(id)); store.set('np-pins', pins); draw(); setSelecting(false); });
    on('lang-btn', toggleLang);
    // Bottom navigation (phones): reuse the existing controls.
    on('nav-home', () => { tab = 'all'; cat = 'all'; query = ''; $('q').value = ''; draw(); window.scrollTo({ top: 0, behavior: 'smooth' }); });
    on('nav-search', () => { if (tab === 'ai') { tab = 'all'; draw(); } window.scrollTo({ top: 0, behavior: 'smooth' }); setTimeout(() => $('q').focus(), 250); });
    on('nav-ai', () => { tab = 'ai'; draw(); window.scrollTo({ top: 0, behavior: 'smooth' }); });
    on('nav-rem', () => $('rem-btn').click());
    on('nav-backup', () => $('bkopen').click());
    const syncNav = () => ['nav-home', 'nav-ai'].forEach(id => $(id) && $(id).classList.toggle('on', id === 'nav-ai' ? tab === 'ai' : tab !== 'ai'));
    document.addEventListener('click', () => setTimeout(syncNav, 0));
    syncNav();
    on('install-btn', promptInstall);
    $('grid').addEventListener('click', gridCapture, true);
    $('grid').addEventListener('drop', dropCapture, true);
    $('q').addEventListener('input', e => searchData(e.target.value));
    document.addEventListener('keydown', e => {
      if (e.isComposing) return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); openPalette(); return; }
      if (e.target.matches('input, select, textarea, [contenteditable]')) return;
      if (e.key === '?') { e.preventDefault(); $('shortcuts').showModal(); }
    });
    // Refresh the pinned quick links when a pin is toggled.
    document.addEventListener('click', e => { if (e.target.closest && e.target.closest('.pin')) setTimeout(renderHome, 0); });
    watchAction('clear-recent', 'np-recent', 'Recent list');
    watchAction('tools-none', 'np-hidden', 'Hidden tools');
    addShare();
    document.addEventListener('np-calendar-change', renderHome);
    window.addEventListener('storage', renderHome);
    window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); installEvt = e; $('install-btn').classList.remove('hidden'); });
    window.addEventListener('appinstalled', () => $('install-btn').classList.add('hidden'));
    setInterval(applyNight, 10 * 60 * 1000);
    applyNight();

    let lang = 'en';
    try { lang = localStorage.getItem('np-lang') || 'en'; } catch (e) {}
    if (lang === 'ne') applyLang('ne'); else renderHome();
    makeDraggable();
  }

  // Shortcut to the parent viewer's helpers is unnecessary: this file only runs on the dashboard.
  window.NPData = {
    TOOLS: () => TOOLS, toolById, todayMs, daysFromToday, whenText, calendarDateISO, pruneUsage,
    readBills, readIns, readAgr, readKharcha, readCats, readTodo, readFd, readFdPro,
    readLastBackup, readUsage: () => usageMap(), collectReminders, go: (...a) => go(...a)
  };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
