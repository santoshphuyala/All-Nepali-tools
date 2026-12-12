/* KPost — post expenses/income from other tools into Kharcha Tracker (master expense app).
   Kharcha stores tx records in IndexedDB 'kharcha' v1, objectStore 'tx':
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
  return { post: post, on: on, set: set, mount: mount, mountFloat: mountFloat, cat: cat, today: today };
})();
