/* KPost — post expenses/income from other tools into Kharcha Tracker (master expense app).
   Kharcha keeps its records in localStorage (kharcha_pro_*). Until it has been opened
   once, records go to its older database, which it imports on first launch:
   IndexedDB 'kharcha' v1, objectStore 'tx':
   {type:'expense'|'income', amount, cat, date:'YYYY-MM-DD', note, party:'', settled:false}
   Usage: <script src="_kpost.js"></script> then KPost.post({type,amount,cat,date,note}) and/or KPost.mount(el). */
window.KPost = (function () {
  'use strict';
  var K = 'kpost:master';
  function on() { try { return localStorage.getItem(K) !== '0'; } catch (e) { return true; } }
  function set(v) { try { localStorage.setItem(K, v ? '1' : '0'); } catch (e) {} }
  function flash(ok) {
    const label = document.querySelector('.kpost-tgl');
    if (!label) return;
    label.dataset.status = ok ? 'posted' : 'failed';
    clearTimeout(flash.timer);
    flash.timer = setTimeout(() => delete label.dataset.status, 1800);
    if (!ok) window.ntoast?.('Unable to copy the expense or income to Kharcha.', 'err');
  }

  var _dbp = null;
  function db() {
    if (_dbp) return _dbp;
    _dbp = new Promise(function (res, rej) {
      var r;
      try { r = indexedDB.open('kharcha', 1); }
      catch (e) { rej(e); return; }
      r.onupgradeneeded = function () {
        var d = r.result;
        // replicate Kharcha's exact schema so either app can create the DB first
        if (!d.objectStoreNames.contains('tx')) { var t = d.createObjectStore('tx', { keyPath: 'id', autoIncrement: true }); t.createIndex('date', 'date'); t.createIndex('type', 'type'); t.createIndex('cat', 'cat'); }
        if (!d.objectStoreNames.contains('shop')) d.createObjectStore('shop', { keyPath: 'id', autoIncrement: true }).createIndex('done', 'done');
        if (!d.objectStoreNames.contains('wish')) d.createObjectStore('wish', { keyPath: 'id', autoIncrement: true }).createIndex('prio', 'prio');
        if (!d.objectStoreNames.contains('meta')) d.createObjectStore('meta', { keyPath: 'k' });
      };
      r.onsuccess = function () { res(r.result); };
      r.onerror = function () { rej(r.error); };
      r.onblocked = function () { rej(new Error('idb blocked')); };
    });
    return _dbp;
  }
  function today() { var d = new Date(); return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2); }

  /* Category names used by the tools and the older Kharcha -> its built-in categories. */
  var SAME = {
    expense: { food: 'cat-food', groceries: 'cat-groceries', transport: 'cat-transport', fuel: 'cat-transport', rent: 'cat-rent', 'bills & utilities': 'cat-bills', 'mobile & internet': 'cat-mobile', health: 'cat-health', education: 'cat-education', shopping: 'cat-shopping', entertainment: 'cat-entertainment', other: 'cat-other-exp' },
    income: { salary: 'cat-salary', business: 'cat-business', interest: 'cat-interest', gift: 'cat-gift-inc', other: 'cat-other-inc' },
    loan_given: { 'loan given': 'cat-loan-given' },
    loan_taken: { 'loan taken': 'cat-loan-taken' }
  };
  function list(key) { try { var v = JSON.parse(localStorage.getItem(key)); return Array.isArray(v) ? v : null; } catch (e) { return null; } }
  function uid(prefix) { return prefix + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 7); }

  /* Add {tx, shop, wish} records in the shared format to Kharcha and return the new ids.
     With skipExisting, records Kharcha already has are left out (restore and recovery).
     Returns null if Kharcha has not been opened yet. */
  function toPro(data, skipExisting) {
    var tx = list('kharcha_pro_tx_v3'), cats = list('kharcha_pro_cat_v3');
    if (!tx || !cats) return null;
    var account = ((list('kharcha_pro_acc_v3') || [])[0] || {}).id || 'acc-cash';
    var shop = list('kharcha_pro_shop_v3') || [], wish = list('kharcha_pro_wish_v3') || [];
    var ids = [], have = {}, before = [cats.length, shop.length, wish.length];
    function sig(r, note) { return [r.type, +r.amount, r.date, String(note || '').trim()].join('|'); }
    function has(items, name, price) { return skipExisting && items.some(function (x) { return x.name === name && +x.price === price; }); }
    if (skipExisting) tx.forEach(function (r) { var k = sig(r, r.notes); have[k] = (have[k] || 0) + 1; });
    (data.tx || []).forEach(function (r) {
      if (!r || !SAME[r.type] || !(+r.amount > 0) || !/^\d{4}-\d{2}-\d{2}$/.test(String(r.date))) return;
      var k = sig(r, r.note);
      if (have[k] > 0) { have[k]--; return; }
      var name = String(r.cat || '').trim() || 'Other', low = name.toLowerCase();
      var found = cats.find(function (c) { return c.type === r.type && c.id === SAME[r.type][low]; }) ||
        cats.find(function (c) { return c.type === r.type && (String(c.name).toLowerCase() === low || c.nameNe === name); });
      if (!found) {
        found = { id: uid('legacy-cat-'), name: name, type: r.type, icon: r.type === 'income' ? 'PlusCircle' : r.type === 'expense' ? 'Tag' : 'HandCoins', color: '#64748b' };
        cats.push(found);
      }
      ids.push(uid('kpost-'));
      tx.unshift({ id: ids[ids.length - 1], type: r.type, amount: +r.amount, categoryId: found.id, accountId: account, date: String(r.date), notes: String(r.note || ''), repeat: 'none', createdAt: Date.now() + ids.length, party: String(r.party || ''), settled: !!r.settled });
    });
    (data.shop || []).forEach(function (r) {
      if (!r || !r.name) return;
      var price = Math.max(0, Number(r.price != null ? r.price : r.est_price) || 0);
      if (has(shop, String(r.name), price)) return;
      ids.push(uid('sh-'));
      shop.push({ id: ids[ids.length - 1], name: String(r.name), qty: Math.max(1, Number(r.qty) || 1), price: price, done: !!r.done, actual: Number(r.actual) || 0, txId: null, createdAt: Date.now() });
    });
    (data.wish || []).forEach(function (r) {
      if (!r || !r.name) return;
      var price = Math.max(0, Number(r.price) || 0), prio = String(r.prio || r.priority || 'Medium').toLowerCase();
      if (has(wish, String(r.name), price)) return;
      ids.push(uid('w-'));
      wish.push({ id: ids[ids.length - 1], name: String(r.name), price: price, prio: prio[0] === 'h' ? 'High' : prio[0] === 'l' ? 'Low' : 'Medium', note: String(r.note || ''), createdAt: Date.now() });
    });
    // categories first, so a page reloading on the change never sees an entry without one
    if (cats.length !== before[0]) localStorage.setItem('kharcha_pro_cat_v3', JSON.stringify(cats));
    if (shop.length !== before[1]) localStorage.setItem('kharcha_pro_shop_v3', JSON.stringify(shop));
    if (wish.length !== before[2]) localStorage.setItem('kharcha_pro_wish_v3', JSON.stringify(wish));
    if (ids.length) localStorage.setItem('kharcha_pro_tx_v3', JSON.stringify(tx));
    return ids;
  }

  /* Once: bring in what the tools posted to the older database after the current Kharcha
     replaced it, so it showed nowhere. Resolves true if anything was added; never rejects. */
  function recover() {
    var done = 'kharcha_pro_recovered';
    function finish(added) { localStorage.setItem(done, '1'); return added; }
    try {
      if (localStorage.getItem(done)) return Promise.resolve(false);
      // never opened: Kharcha imports the older database itself on first launch
      if (localStorage.getItem('kharcha_pro_tx_v3') === null) return Promise.resolve(finish(false));
    } catch (e) { return Promise.resolve(false); }
    return new Promise(function (resolve) {
      var open = indexedDB.open('kharcha');
      open.onupgradeneeded = function () { open.transaction.abort(); };   // don't create it
      open.onerror = function (event) { event.preventDefault(); resolve(finish(false)); };
      open.onsuccess = function () {
        var d = open.result;
        if (!d.objectStoreNames.contains('tx')) { d.close(); resolve(finish(false)); return; }
        var all = d.transaction('tx').objectStore('tx').getAll();
        all.onerror = function () { d.close(); resolve(false); };
        all.onsuccess = function () {
          d.close();
          try {
            // ids only grow, so anything above the highest one Kharcha imported was posted afterwards
            var imported = (list('kharcha_pro_tx_v3') || []).reduce(function (max, r) { var m = /^legacy-tx-(\d+)$/.exec(r.id); return m ? Math.max(max, +m[1]) : max; }, 0);
            var added = toPro({ tx: all.result.filter(function (r) { return r.id > imported; }) }, true);
            resolve(finish(!!(added && added.length)));
          } catch (e) { resolve(false); }
        };
      };
    });
  }

  /* post one tx record; resolves record id or null. Safe no-op when toggle off. */
  function post(o) {
    if (!on() || !o) return Promise.resolve(null);
    o = o || {};
    var rec = {
      type: o.type === 'income' ? 'income' : 'expense',
      amount: +o.amount || 0,
      cat: String(o.cat || 'Other'),
      date: /^\d{4}-\d{2}-\d{2}$/.test(String(o.date || '')) ? String(o.date) : today(),
      note: String(o.note || ''),
      party: String(o.party || ''),
      settled: false
    };
    if (!Number.isFinite(rec.amount) || !(rec.amount > 0)) return Promise.resolve(null);
    try {
      var added = toPro({ tx: [rec] });
      if (added) { flash(true); return Promise.resolve(added[0] || null); }
    } catch (e) { flash(false); return Promise.resolve(null); }
    return db().then(function (d) {
      return new Promise(function (res, rej) {
        var t = d.transaction('tx', 'readwrite');
        var q = t.objectStore('tx').add(rec);
        t.oncomplete = function () { flash(true); res(q.result); };
        t.onabort = function () { rej(t.error); };
      });
    }).catch(function () { flash(false); return null; });
  }

  /* category maps for common sources */
  var CATS = {
    expense: ['Food', 'Groceries', 'Transport', 'Fuel', 'Rent', 'Bills & Utilities', 'Mobile & Internet', 'Health', 'Education', 'Shopping', 'Entertainment', 'Social & Gifts', 'Other'],
    income: ['Salary', 'Business', 'Interest', 'Gift', 'Other']
  };
  function cat(type, guess) {
    var list = CATS[type === 'income' ? 'income' : 'expense'];
    return list.indexOf(guess) >= 0 ? guess : 'Other';
  }

  /* mount a master toggle checkbox into a container element (or selector).
     Persisted globally — one switch controls posting from every tool. */
  function mount(sel) {
    var el = typeof sel === 'string' ? document.querySelector(sel) : sel;
    if (!el || el.querySelector('.kpost-tgl')) return;
    var lab = document.createElement('label');
    lab.className = 'kpost-tgl';
    lab.style.cssText = 'display:inline-flex;align-items:center;gap:5px;font-size:12px;cursor:pointer;user-select:none;color:var(--mu,#777)';
    var cb = document.createElement('input');
    cb.type = 'checkbox'; cb.checked = on();
    cb.onchange = function () { set(cb.checked); };
    lab.appendChild(cb);
    lab.appendChild(document.createTextNode(' Post to Kharcha'));
    lab.title = 'Copy new payments and income to Kharcha. Later edits stay in this tool.';
    window.addEventListener('storage', event => { if (!event.key || event.key === K) cb.checked = on(); });
    window.addEventListener('pageshow', () => { cb.checked = on(); });
    el.appendChild(lab);
  }
  /* floating toggle fixed at bottom-right (for tools without a natural spot) */
  function mountFloat() {
    if (document.getElementById('kpostFloat')) return;
    var lab = document.createElement('label');
    lab.id = 'kpostFloat';
    lab.className = 'kpost-tgl';
    lab.style.cssText = 'position:fixed;right:10px;bottom:calc(10px + env(safe-area-inset-bottom,0px));z-index:9998;background:var(--card,#fff);border:1px solid var(--bd,#ccc);border-radius:20px;padding:5px 10px;font-size:12px;cursor:pointer;box-shadow:0 2px 10px rgba(0,0,0,.15)';
    var cb = document.createElement('input');
    cb.type = 'checkbox'; cb.checked = on();
    cb.onchange = function () { set(cb.checked); };
    lab.appendChild(cb);
    lab.appendChild(document.createTextNode(' 📒 Kharcha'));
    lab.title = 'Auto-post expenses & income to Kharcha Tracker';
    document.body.appendChild(lab);
  }
  return { post: post, on: on, set: set, mount: mount, mountFloat: mountFloat, cat: cat, today: today, toPro: toPro, recover: recover };
})();
