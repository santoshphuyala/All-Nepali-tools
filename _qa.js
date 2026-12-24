/* QA — shared quick-entry helpers for Nepali Tools
   window.QA = { recents, remember, datalist, parse, bsChips, todayBS, ad2bs, bs2ad }
   Requires nothing; uses bs_cal_data.js (window.bsCal2ad/ad2bsCal) when present for BS math. */
window.QA = (function () {
  'use strict';
  var P = 'qa-r:';
  var MON = ['January','February','March','April','May','June','July','August','September','October','November','December'];
  var QUICK_HANDOFF_KEY = 'np-quick-add-v1';
  function clearQuickHandoff() {
    try { sessionStorage.removeItem(QUICK_HANDOFF_KEY); } catch (e) {}
  }
  function pendingQuickHandoff() {
    try {
      var raw = sessionStorage.getItem(QUICK_HANDOFF_KEY);
      if (!raw) return null;
      var pending = JSON.parse(raw), tool = document.documentElement.dataset.tool;
      var created = pending && Number(pending.created), now = Date.now();
      if (!pending || pending.tool !== tool || typeof pending.text !== 'string' || !pending.text ||
          !Number.isFinite(created) || created > now + 60000 || now - created > 15 * 60 * 1000) {
        clearQuickHandoff(); return null;
      }
      return pending;
    } catch (e) { clearQuickHandoff(); return null; }
  }

  /* ---------- recent-items store ---------- */
  function recents(key) {
    try { var a = JSON.parse(localStorage.getItem(P + key) || '[]'); return Array.isArray(a) ? a : []; }
    catch (e) { return []; }
  }
  function remember(key, val) {
    val = String(val == null ? '' : val).trim();
    if (!val) return;
    var a = recents(key).filter(function (x) { return x !== val; });
    a.unshift(val);
    try { localStorage.setItem(P + key, JSON.stringify(a.slice(0, 12))); } catch (e) {}
  }
  datalist._n = 0;
  /* attach a <datalist> of remembered values to an input; refreshes on focus.
     opt.map(v) -> option value shown (default identity); opt.label(v) -> tooltip */
  function datalist(input, key, opt) {
    if (!input || input._qaDl || input.tagName !== 'INPUT' || input.hasAttribute('list')) return;
    input._qaDl = 1;
    opt = opt || {};
    var id = 'qa-dl-' + key.replace(/[^A-Za-z0-9_-]/g, '-') + '-' + (++datalist._n);
    var dl = document.createElement('datalist');
    dl.id = id;
    function fill() {
      dl.innerHTML = '';
      recents(key).forEach(function (v) {
        var o = document.createElement('option');
        o.value = opt.map ? opt.map(v) : v;
        if (opt.label) o.label = opt.label(v);
        dl.appendChild(o);
      });
    }
    fill();
    // Keep the datalist in the same form so re-rendering also removes it.
    input.insertAdjacentElement('afterend', dl);
    input.setAttribute('list', id);
    input.addEventListener('focus', fill);
    input.addEventListener('input', fill);
  }

  /* ---------- natural-language quick-add parser ----------
     Dates, relative offsets and times must be consumed before looking for
     prices, otherwise "taxi 150 +2d 09:30" records 30 as the fare. */
  const FREQ = {
    monthly: 'monthly', मासिक: 'monthly', yearly: 'yearly', annual: 'yearly', वार्षिक: 'yearly',
    quarterly: 'quarterly', 'half-yearly': 'half-yearly', weekly: 'weekly', हप्ताको: 'weekly', हप्तै: 'weekly',
    daily: 'daily', दैनिक: 'daily', onetime: 'once', once: 'once', एकपटक: 'once'
  };
  const WHEN = {
    today: 'today', आज: 'today', aaja: 'today', yesterday: 'yesterday', हिजो: 'yesterday', hijo: 'yesterday',
    tomorrow: 'tomorrow', भोलि: 'tomorrow', bholi: 'tomorrow', parso: '-2d'
  };
  function parse(line) {
    const s = String(line || '').trim().replace(/[०-९]/g, n => '०१२३४५६७८९'.indexOf(n));
    const out = { text: '', amount: null, when: '', freq: '', time: '', tags: [], prio: '', mention: '', repeat: '' };
    let text = s
      .replace(/(?:^|\s)@(\d{4}-\d\d-\d\d)(?=\s|$)/g, (_, date) => { out.when = date; return ' '; })
      .replace(/([#@*])([\p{L}\p{M}\p{N}_-]+)/gu, (_, prefix, word) => {
        if (prefix === '#') out.tags.push(word);
        else if (prefix === '@') out.mention = word;
        else out.repeat = word;
        return ' ';
      })
      .replace(/!([hmlu])\b/gi, (_, key) => {
        out.prio = { h: 'high', m: 'med', l: 'low', u: 'high' }[key.toLowerCase()]; return ' ';
      })
      .replace(/\b([01]?\d|2[0-3]):([0-5]\d)\b/g, (_, h, m) => { out.time = h.padStart(2, '0') + ':' + m; return ' '; })
      .replace(/([+-])\s*(\d+)\s*d\b/gi, (_, sign, n) => { out.when = sign + n + 'd'; return ' '; })
      .replace(/\b(\d+)\s*d\s*ago\b/gi, (_, n) => { out.when = '-' + n + 'd'; return ' '; })
      // JS word boundaries (\b) are ASCII-only. Compare whole Unicode words,
      // including combining marks, instead of breaking Devanagari in half.
      .replace(/[\p{L}\p{M}]+(?:-[\p{L}\p{M}]+)*/gu, word => {
        const key = word.toLowerCase();
        if (Object.hasOwn(FREQ, key)) { out.freq = FREQ[key]; return ' '; }
        if (Object.hasOwn(WHEN, key)) { out.when = WHEN[key]; return ' '; }
        return word;
      });
    const price = /(?:\b(?:rs|npr)|र[ूु])\.?\s*(\d[\d,]*(?:\.\d+)?)/i.exec(text);
    const numbers = text.matchAll(/(?:^|\s)(\d[\d,]*(?:\.\d+)?)(?=\s|$)/g);
    const amount = price || [...numbers].pop();
    if (amount) {
      const n = Number(amount[1].replace(/,/g, ''));
      if (Number.isFinite(n)) {
        out.amount = n;
        text = text.slice(0, amount.index) + ' ' + text.slice(amount.index + amount[0].length);
      }
    }
    out.text = text.replace(/\s+/g, ' ').trim() || s;
    return out;
  }

  function whenAD(when) {
    if (!when) return '';
    if (/^\d{4}-\d{2}-\d{2}$/.test(when)) {
      const date = new Date(when + 'T00:00:00Z');
      return Number.isFinite(+date) && date.toISOString().slice(0, 10) === when ? when : '';
    }
    const offsets = {today: 0, yesterday: -1, tomorrow: 1};
    const days = /^[+-]\d{1,5}d$/.test(when) ? parseInt(when, 10) : offsets[when];
    return Number.isInteger(days) ? addDaysAD(todayAD(), days) : '';
  }

  /* ---------- BS / AD date helpers (bs_cal_data.js when present) ---------- */
  function hasCal() { return typeof window.bsCal2ad === 'function' && typeof window.ad2bsCal === 'function'; }
  function todayAD() { var d = new Date(); return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2); }
  function ad2bs(iso) { if (!hasCal()) return null; return window.ad2bsCal(Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10))); }
  function bs2ad(y, m, d) { if (!hasCal()) return null; var t = window.bsCal2ad(y, m, d); return t == null ? null : new Date(t).toISOString().slice(0, 10); }
  function todayBS() { var b = ad2bs(todayAD()); return b ? b.y + '-' + ('0' + b.m).slice(-2) + '-' + ('0' + b.d).slice(-2) : ''; }
  function addDaysAD(iso, n) { var d = new Date(Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10)) + n * 864e5); return d.toISOString().slice(0, 10); }
  /* BS fiscal-year end (Ashadh end) for the FY containing bsY; returns BS 'YYYY-MM-DD' */
  function fyEndBS(bsY) {
    if (!hasCal()) return null;
    // Ashadh = BS month 3; FY Shrawan(bsY-1)..Ashadh(bsY) if bsY is Ashadh-year, else next
    var m = ad2bs(todayAD());
    var y = bsY || (m ? (m.m >= 4 ? m.y : m.y - 1) : 2083);
    // Ashadh of BS year y+1 end: month 3, day = days in Ashadh
    var lens = window.bsCalLens ? window.bsCalLens(y + 1) : null;
    var dim = lens ? lens[2] : 31;
    return bs2ad(y + 1, 3, dim) ? (y + 1) + '-03-' + ('0' + dim).slice(-2) : null;
  }
  /* shift a BS date by whole months keeping day (clamped) */
  function addBsMonthsBS(bsStr, n) {
    if (!hasCal() || !/^\d{4}-\d{2}-\d{2}$/.test(bsStr || '')) return null;
    var p = bsStr.split('-').map(Number), total = (p[0] * 12 + (p[1] - 1)) + n, y = Math.floor(total / 12), m = total % 12 + 1;
    var lens = window.bsCalLens ? window.bsCalLens(y) : null, dim = lens ? lens[m - 1] : 31;
    return y + '-' + ('0' + m).slice(-2) + '-' + ('0' + Math.min(p[2], dim)).slice(-2);
  }

  /* ---------- BS date chips ----------
     bsChips(container, opts): opts = { mode:'bs'|'ad', get:fn()->str, set:fn(str) }
     Renders Today / +7d / +30d / FY end / Next month chips that call set(). */
  function bsChips(container, opts) {
    if (!container || container._qaChips) return;
    container._qaChips = 1;
    opts = opts || {};
    var wrap = document.createElement('div');
    wrap.className = 'qa-chips';
    wrap.style.cssText = 'display:flex;flex-wrap:wrap;gap:4px;margin-top:4px';
    function mk(label, fn) {
      var b = document.createElement('button');
      b.type = 'button'; b.className = 'sm'; b.textContent = label;
      b.style.cssText = 'padding:2px 8px;font-size:11px';
      b.onclick = function (e) { e.preventDefault(); e.stopPropagation(); fn(); };
      wrap.appendChild(b);
    }
    function curAD() {
      var v = opts.get ? opts.get() : '';
      if (!v) return todayAD();
      if (opts.mode === 'bs') { var ad = bs2ad(+v.slice(0, 4), +v.slice(5, 7), +v.slice(8, 10)); return ad || todayAD(); }
      return /^\d{4}-\d{2}-\d{2}/.test(v) ? v.slice(0, 10) : todayAD();
    }
    function toSet(adIso) {
      if (opts.mode === 'bs') { var b = ad2bs(adIso); if (b) opts.set(b.y + '-' + ('0' + b.m).slice(-2) + '-' + ('0' + b.d).slice(-2)); return; }
      opts.set(adIso);
    }
    mk('Today', function () { toSet(todayAD()); });
    mk('+7d', function () { toSet(addDaysAD(curAD(), 7)); });
    mk('+30d', function () { toSet(addDaysAD(curAD(), 30)); });
    mk('+90d', function () { toSet(addDaysAD(curAD(), 90)); });
    if (hasCal()) {
      mk('FY end', function () { var b = ad2bs(curAD()); if (b) { var bs = fyEndBS(b.m >= 4 ? b.y : b.y - 1); if (bs) toSet(bs2ad(+bs.slice(0, 4), +bs.slice(5, 7), +bs.slice(8, 10)) || curAD()); } });
      mk('Next mo', function () { var b = ad2bs(curAD()); if (b) { var nb = addBsMonthsBS(b.y + '-' + ('0' + b.m).slice(-2) + '-' + ('0' + b.d).slice(-2), 1); if (nb) { var ad = bs2ad(+nb.slice(0, 4), +nb.slice(5, 7), +nb.slice(8, 10)); if (ad) toSet(ad); } } });
    }
    container.appendChild(wrap);
  }

  /* One modal picker for both static and dynamically created AD fields.
     A separate dialog keeps it above the current form without clipping it. */
  function addBSPicker(input) {
    if (input.parentElement.querySelector('.bs-btn') || !window.HTMLDialogElement) return;
    input.dataset.bsdp = '1';
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'bsdp-btn';
    button.textContent = 'BS';
    button.title = 'Pick BS date (वि.सं.)';
    button.setAttribute('aria-haspopup', 'dialog');
    button.onclick = () => {
      const initial = (input.value && ad2bs(input.value)) || ad2bs(todayAD()) || {y: BS_CAL_Y0, m: 1, d: 1};
      const dialog = document.createElement('dialog');
      dialog.className = 'bsdp-pop';
      dialog.setAttribute('aria-label', button.title);
      dialog.innerHTML = `<strong>वि.सं. मिति · BS date</strong>
        <div class="bsdp-fields">
          <select aria-label="BS year"></select>
          <select aria-label="BS month"></select>
          <select aria-label="BS day"></select>
        </div>
        <p role="status"></p>
        <div class="bsdp-actions">
          <button type="button">Clear</button>
          <button type="button">Cancel</button>
          <button type="button">Set date</button>
        </div>`;
      const [year, month, day] = dialog.querySelectorAll('select');
      const [clear, cancel, set] = dialog.querySelectorAll('button');
      for (let y = BS_CAL_Y0; y <= BS_CAL_Y1; y++) year.add(new Option(y, y));
      BS_CAL_MONTHS.forEach((label, i) => month.add(new Option(label, i + 1)));
      year.value = initial.y;
      month.value = initial.m;
      let iso;
      function update() {
        const selected = +day.value || initial.d;
        const count = bsCalLens(+year.value)[+month.value - 1];
        if (day.length !== count) day.replaceChildren(...Array.from({length: count}, (_, i) => new Option(i + 1, i + 1)));
        day.value = Math.min(selected, count);
        iso = bs2ad(+year.value, +month.value, +day.value);
        set.disabled = !iso || (input.min && iso < input.min) || (input.max && iso > input.max);
        dialog.querySelector('p').textContent = `${iso} AD${set.disabled ? ' · Out of range' : +year.value > BS_CAL_ATTESTED_END ? ' · Projected' : ''}`;
      }
      function commit(value) {
        dialog.close();
        input.value = value;
        input.dispatchEvent(new Event('input', {bubbles: true}));
        input.dispatchEvent(new Event('change', {bubbles: true}));
      }
      dialog.onchange = update;
      cancel.onclick = () => dialog.close();
      clear.onclick = () => commit('');
      set.onclick = () => commit(iso);
      dialog.onclose = () => dialog.remove();
      update();
      document.body.append(dialog);
      dialog.showModal();
    };
    input.after(button);
  }

  /* ---------- duplicate-last-entry helper ---------- */
  function lastOf(arr) { return arr && arr.length ? arr[arr.length - 1] : null; }

  /* ---------- generic form wirer ----------
     QA.wire(cfg) — call once per page. Handles dynamic dialogs via MutationObserver.
     cfg = {
       bsPicker:  true,                            // add a BS picker to native date inputs
       datalists: {'#f_n':'ns:name', ...},        // selector -> recents key
       remember:  {'#f_n':'ns:name', ...},        // selector -> recents key (last-entered value)
       chips:     [{'#f_d':{mode:'bs',get,set}}]  // date chips (get/set optional; set required)
       quick: {                                  // optional NL quick-add row
         mount: function(root){...},             // where to insert the row (default: top of dialog)
         fill:  function(parsed, root){...},     // map QA.parse output -> set field values
         last:  function(){ return lastRecordOrNull; },
         fillLast: function(rec, root){...},
         label: 'Quick add'
       }
     }
     All selectors are matched whenever they appear (dialogs re-render). */
  function setVal(el, v) {
    if (!el || v == null || v === '') return;
    if (el.tagName === 'SELECT') {
      const label = String(v).toLowerCase();
      const option = Array.from(el.options).find(o => o.value === String(v) || o.text.toLowerCase() === label);
      if (!option) return;
      el.value = option.value;
    } else el.value = v;
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
  }
  function wire(cfg) {
    if (!cfg || window._qaWired) return; window._qaWired = 1;
    var incoming = pendingQuickHandoff();
    // Some tools expose a reusable quick form. Open it before the first scan so
    // the normal MutationObserver path can fill and present it to the user.
    if (incoming && cfg.quick && typeof cfg.quick.open === 'function') {
      try { cfg.quick.open(parse(incoming.text)); } catch (e) {}
    }
    function apply(root) {
      var scope = root || document;
      if (cfg.bsPicker && hasCal()) {
        scope.querySelectorAll('input[type="date"]:not([data-bsdp], :disabled, [readonly], [hidden], .hide)').forEach(addBSPicker);
      }
      if (cfg.datalists) Object.keys(cfg.datalists).forEach(function (sel) {
        scope.querySelectorAll(sel).forEach(function (el) { datalist(el, cfg.datalists[sel]); });
      });
      if (cfg.auto) {
        var inputs = scope.querySelectorAll('input, textarea');
        for (var ai = 0; ai < inputs.length; ai++) {
          var inp2 = inputs[ai];
          var ty = (inp2.getAttribute('type') || 'text').toLowerCase();
          if (['checkbox','radio','file','hidden','password','date','color','range','submit','button','image','time','datetime-local','month','week'].indexOf(ty) >= 0) continue;
          if (inp2.id === 'qaQuickIn' || inp2._qaAuto || inp2._qaDl || inp2.hasAttribute('list')) continue;
          var key = 'auto:' + (cfg.ns || location.pathname) + ':' + (inp2.id || inp2.name || inp2.placeholder || inp2.getAttribute('aria-label') || 'f' + ai);
          inp2._qaAuto = 1;
          datalist(inp2, key);
          (function (el, k) { el.addEventListener('change', function () { remember(k, el.value); }); })(inp2, key);
        }
      }
      if (cfg.remember) Object.keys(cfg.remember).forEach(function (sel) {
        scope.querySelectorAll(sel).forEach(function (el) {
          if (el._qaRm) return; el._qaRm = 1;
          el.addEventListener('change', function () { remember(cfg.remember[sel], el.value); });
        });
      });
      if (cfg.chips) cfg.chips.forEach(function (c) {
        Object.keys(c).forEach(function (sel) {
          var el = scope.querySelector(sel);
          if (el && !el._qaChipDone && typeof c[sel].set === 'function') {
            el._qaChipDone = 1;
            bsChips(el.parentNode && el.parentNode.parentNode ? el.parentNode.parentNode : el.parentNode, c[sel]);
          }
        });
      });
      if (cfg.quick) {
        var hosts = cfg.quick.mount ? cfg.quick.mount(scope) : null;
        if (!hosts) hosts = [];
        if (!hosts.length && !cfg.quick.mount) {
          var d = scope.querySelectorAll('dialog[open]:not(#np-lock, .bsdp-pop)');
          for (var hi = 0; hi < d.length; hi++) hosts.push(d[hi]);
          if (!hosts.length && scope.querySelector('#dlg [id^="f_"], #dlg input, #dlg select')) hosts.push(scope.querySelector('#dlg') || scope);
        }
        hosts = Array.isArray(hosts) ? hosts : [hosts];
        hosts.forEach(function (host) {
          if (!host || host.id === 'np-lock' || host.querySelector('#qaQuickIn')) return;
          if (!host.querySelector('input:not([type=hidden]),select,textarea')) return;
          var row = document.createElement('div'); row.className = 'qa-entry';
          row.style.cssText = 'display:flex;gap:6px;margin:6px 0;align-items:center';
          var inp = document.createElement('input');
          inp.id = 'qaQuickIn'; inp.setAttribute('aria-label', 'Quick add'); inp.placeholder = cfg.quick.label || 'Quick add: name amount monthly…';
          inp.style.cssText = 'flex:1;min-width:0';
          var go = document.createElement('button'); go.type = 'button'; go.className = 'sm'; go.textContent = 'Go';
          var last = document.createElement('button'); last.type = 'button'; last.className = 'sm'; last.textContent = 'Last';
          last.title = 'Fill with last entry';
          row.appendChild(inp); row.appendChild(go); row.appendChild(last);
          host.insertBefore(row, host.firstChild && host.firstChild.nextSibling ? host.firstChild.nextSibling : host.firstChild);
          function rootOf() { return host; }
          function doGo() {
            var p = parse(inp.value); if (!p.text && p.amount == null) return;
            cfg.quick.fill(p, rootOf()); inp.value = ''; inp.focus();
          }
          go.onclick = doGo;
          inp.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); doGo(); } });
          if (typeof cfg.quick.last === 'function') {
            last.onclick = function () { var r = cfg.quick.last(host); if (r) cfg.quick.fillLast(r, rootOf()); else inp.placeholder = 'No previous entry yet'; };
          } else last.style.display = 'none';
          if (incoming && !host._qaIncoming) {
            host._qaIncoming = 1;
            try {
              inp.value = incoming.text;
              doGo();
              clearQuickHandoff();
            } catch (e) {
              host._qaIncoming = 0;
              inp.value = incoming.text;
            }
          }
        });
      }
    }
    apply(document);
    // To-Do Manager has its own visible quick-entry parser; preserve the raw
    // expression there for the user to review instead of discarding it.
    if (incoming && document.documentElement.dataset.tool === 'todo') {
      var todoQuick = document.getElementById('qi');
      if (todoQuick) {
        todoQuick.value = incoming.text;
        todoQuick.focus();
        clearQuickHandoff();
      }
    }
    var mo = new MutationObserver(function () { apply(document); });
    mo.observe(document.body, { childList: true, subtree: true });
    // also re-scan when dialogs open
    document.addEventListener('toggle', function (e) { if (e.target && e.target.open) apply(document); }, true);
  }

  return { recents: recents, remember: remember, datalist: datalist, parse: parse, bsChips: bsChips, lastOf: lastOf,
           whenAD: whenAD, todayAD: todayAD, todayBS: todayBS, ad2bs: ad2bs, bs2ad: bs2ad, hasCal: hasCal, wire: wire, setVal: setVal };
})();
