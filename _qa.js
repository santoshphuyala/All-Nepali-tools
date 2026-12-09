/* QA — shared quick-entry helpers for Nepali Tools
   window.QA = { recents, remember, datalist, parse, bsChips, todayBS, ad2bs, bs2ad }
   Requires nothing; uses bs_cal_data.js (window.bsCal2ad/ad2bsCal) when present for BS math. */
window.QA = (function () {
  'use strict';
  var P = 'qa-r:';
  var MON = ['January','February','March','April','May','June','July','August','September','October','November','December'];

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
    if (!input || input._qaDl) return;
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
    document.body.appendChild(dl);
    input.setAttribute('list', id);
    input.addEventListener('focus', fill);
    input.addEventListener('input', fill);
  }

  /* ---------- natural-language quick-add parser ----------
     parse('momo 150 yesterday #food !h') ->
     { text:'momo', amount:150, when:'yesterday', tags:['food'], prio:'h', freq:'', time:'' }
     Recognises: amounts (150, rs150, रू.15०), freq words, when words, +Nd, !h/!m/!l/!u,
     #tag, @mention, *repeat, HH:MM / HHmm time. */
  var FREQ = { monthly: 'monthly', monthly: 'monthly', 'मासिक': 'monthly', yearly: 'yearly', annual: 'yearly', 'वार्षिक': 'yearly', weekly: 'weekly', 'हप्ताको': 'weekly', 'हप्तै': 'weekly', daily: 'daily', 'दैनिक': 'daily', onetime: 'once', once: 'once', 'एकपटक': 'once' };
  var PRIO = { h: 'high', high: 'high', urgent: 'high', '!h': 'high', m: 'med', med: 'med', medium: 'med', '!m': 'med', l: 'low', low: 'low', '!l': 'low', u: 'high' };
  function parse(line) {
    var s = String(line || '').trim();
    var out = { text: '', amount: null, when: '', freq: '', time: '', tags: [], prio: '', mention: '', repeat: '' };
    if (!s) return out;
    var rest = ' ' + s + ' ';
    // time HH:MM or HHmm
    var tm = rest.match(/\s(\d{1,2}):(\d{2})\s/) || rest.match(/\s(\d{3,4})\s+(?=\S)/);
    // freq words (longest first)
    Object.keys(FREQ).sort(function (a, b) { return b.length - a.length; }).forEach(function (w) {
      if (!out.freq && new RegExp('\\b' + w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\b', 'i').test(rest)) out.freq = FREQ[w];
    });
    // when words
    var WHEN = { today: 'today', 'आज': 'today', yesterday: 'yesterday', 'हिजो': 'yesterday', tomorrow: 'tomorrow', 'भोलि': 'tomorrow', 'parso': 'day before yesterday' };
    Object.keys(WHEN).forEach(function (w) {
      if (!out.when && new RegExp('\\b' + w + '\\b', 'i').test(rest)) out.when = WHEN[w];
    });
    var rel = rest.match(/\+(\d+)\s*d\b/i); if (rel && !out.when) out.when = '+' + rel[1] + 'd';
    var ago = rest.match(/(\d+)\s*d\s*ago/i); if (ago && !out.when) out.when = '-' + ago[1] + 'd';
    // priority !x
    var pr = rest.match(/!([hmlu])/i); if (pr) out.prio = PRIO['!' + pr[1].toLowerCase()] || PRIO[pr[1].toLowerCase()] || 'med';
    // tags #x, mentions @x, repeat *x
    var tags = rest.match(/#([\p{L}\p{N}_-]+)/gu) || []; tags.forEach(function (t) { out.tags.push(t.slice(1)); });
    var men = rest.match(/@([\p{L}\p{N}_-]+)/u); if (men) out.mention = men[1];
    var rep = rest.match(/\*([\p{L}\p{N}_-]+)/u); if (rep) out.repeat = rep[1];
    // amount: prefer "rs 1,500" / "रू./net" explicit, else last standalone number with comma/decimal
    var amt = null;
    var m1 = s.match(/(?:rs\.?|रू\.?)\s*([\d,]+(?:\.\d+)?)/i);
    if (m1) amt = parseFloat(m1[1].replace(/,/g, ''));
    if (amt == null) {
      var nums = s.match(/(?<![\w.])-?[\d,]+(?:\.\d+)?(?![\w.])/g) || [];
      // pick the last plausible amount (>0, not a year 1900-2199 alone unless with decimals/commas)
      for (var i = nums.length - 1; i >= 0; i--) {
        var v = parseFloat(nums[i].replace(/,/g, ''));
        if (v > 0 && (nums[i].indexOf(',') >= 0 || nums[i].indexOf('.') >= 0 || v < 100000)) { amt = v; break; }
      }
    }
    out.amount = amt;
    // time
    var t2 = s.match(/\b(\d{1,2}):(\d{2})\b/); if (t2) out.time = ('0' + t2[1]).slice(-2) + ':' + t2[2];
    // clean text: strip consumed tokens
    var txt = s
      .replace(/(?:rs\.?|रू\.?)\s*[\d,]+(?:\.\d+)?/gi, ' ')
      .replace(/(?<![\w.])-?[\d,]+(?:\.\d+)?(?![\w.])/g, function (m) { return amt != null && parseFloat(m.replace(/,/g, '')) === amt ? ' ' : m; })
      .replace(/!([hmlu])/gi, ' ')
      .replace(/#[\p{L}\p{N}_-]+/gu, ' ')
      .replace(/@[\p{L}\p{N}_-]+/u, ' ')
      .replace(/\*[\p{L}\p{N}_-]+/u, ' ')
      .replace(/\b(today|yesterday|tomorrow|आज|हिजो|भोलि|daily|weekly|monthly|yearly|once|मासिक|वार्षिक|हप्ताको|हप्तै|दैनिक|एकपटक|\+\d+\s*d|\d+\s*d\s*ago)\b/gi, ' ')
      .replace(/\s+/g, ' ').trim();
    out.text = txt || s;
    return out;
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
      if (opts.mode === 'bs') { var b = ad2bs(adIso); if (b) { opts.set(b.y + '-' + ('0' + b.m).slice(-2) + '-' + ('0' + b.d).slice(-2)); return; } }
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

  /* ---------- duplicate-last-entry helper ---------- */
  function lastOf(arr) { return arr && arr.length ? arr[arr.length - 1] : null; }

  /* ---------- generic form wirer ----------
     QA.wire(cfg) — call once per page. Handles dynamic dialogs via MutationObserver.
     cfg = {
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
      var ok = Array.prototype.some.call(el.options, function (o) { return o.value === String(v) || o.text === String(v); });
      if (ok) { el.value = String(v); }
      else { // try case-insensitive text match
        for (var i = 0; i < el.options.length; i++) if (el.options[i].text.toLowerCase() === String(v).toLowerCase()) { el.value = el.options[i].value; break; }
      }
    } else el.value = v;
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
  }
  function wire(cfg) {
    if (!cfg || window._qaWired) return; window._qaWired = 1;
    var seen = {};
    function apply(root) {
      var scope = root || document;
      if (cfg.auto) {
        var inputs = scope.querySelectorAll('input, textarea');
        for (var ai = 0; ai < inputs.length; ai++) {
          var inp2 = inputs[ai];
          var ty = (inp2.getAttribute('type') || 'text').toLowerCase();
          if (['checkbox','radio','file','hidden','password','date','color','range','submit','button','image','time','datetime-local','month','week'].indexOf(ty) >= 0) continue;
          if (inp2.id === 'qaQuickIn' || inp2._qaAuto) continue;
          var key = 'auto:' + (cfg.ns || location.pathname) + ':' + (inp2.id || inp2.name || inp2.placeholder || inp2.getAttribute('aria-label') || 'f' + ai);
          inp2._qaAuto = 1;
          datalist(inp2, key);
          (function (el, k) { el.addEventListener('change', function () { remember(k, el.value); }); })(inp2, key);
        }
      }
      if (cfg.datalists) Object.keys(cfg.datalists).forEach(function (sel) {
        scope.querySelectorAll(sel).forEach(function (el) {
          if (el._qaDl) return; el._qaDl = 1;
          datalist(el, cfg.datalists[sel]);
        });
      });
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
          var d = scope.querySelectorAll('dialog[open]');
          for (var hi = 0; hi < d.length; hi++) hosts.push(d[hi]);
          if (!hosts.length && scope.querySelector('#dlg [id^="f_"], #dlg input, #dlg select')) hosts.push(scope.querySelector('#dlg') || scope);
        }
        hosts = Array.isArray(hosts) ? hosts : [hosts];
        hosts.forEach(function (host) {
          if (!host || host.querySelector('#qaQuickIn')) return;
          if (!host.querySelector('input:not([type=hidden]),select,textarea')) return;
          var row = document.createElement('div');
          row.style.cssText = 'display:flex;gap:6px;margin:6px 0;align-items:center';
          var inp = document.createElement('input');
          inp.id = 'qaQuickIn'; inp.placeholder = cfg.quick.label || 'Quick add: name amount monthly…';
          inp.style.cssText = 'flex:1;min-width:0';
          var go = document.createElement('button'); go.type = 'button'; go.className = 'sm'; go.textContent = 'Go';
          var last = document.createElement('button'); last.type = 'button'; last.className = 'sm'; last.textContent = '⧉ Last';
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
            last.onclick = function () { var r = cfg.quick.last(); if (r) cfg.quick.fillLast(r, rootOf()); else inp.placeholder = 'No previous entry yet'; };
          } else last.style.display = 'none';
        });
      }
    }
    apply(document);
    var mo = new MutationObserver(function () { apply(document); });
    mo.observe(document.body, { childList: true, subtree: true });
    // also re-scan when dialogs open
    document.addEventListener('toggle', function (e) { if (e.target && e.target.open) apply(document); }, true);
  }

  return { recents: recents, remember: remember, datalist: datalist, parse: parse, bsChips: bsChips, lastOf: lastOf,
           todayAD: todayAD, todayBS: todayBS, ad2bs: ad2bs, bs2ad: bs2ad, hasCal: hasCal, wire: wire, setVal: setVal };
})();
