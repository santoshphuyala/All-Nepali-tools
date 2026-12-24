/* AI tab: summaries and answers about your own saved data.

   This is rule-based and runs entirely on this device. It makes no network
   calls and nothing you enter is sent anywhere.

   summarise() and answer() are pure functions (no DOM, no storage) so they can
   be tested. The browser-only code (gathering data, rendering) is at the end. */
(function (root) {
  'use strict';

  const DAY = 864e5;
  const pad = n => String(n).padStart(2, '0');
  const isISO = s => /^\d{4}-\d{2}-\d{2}$/.test(String(s || ''));
  const dayNum = iso => Date.parse(iso + 'T00:00:00Z') / DAY;
  const diffDays = (today, iso) => Math.round(dayNum(iso) - dayNum(today));
  const monthOf = iso => String(iso || '').slice(0, 7);
  function shiftMonth(ym, delta) {
    const [y, m] = ym.split('-').map(Number);
    const t = m - 1 + delta;
    return (y + Math.floor(t / 12)) + '-' + pad(((t % 12) + 12) % 12 + 1);
  }
  const inr = n => '₹' + Math.round(Number(n) || 0).toLocaleString('en-IN');
  const plural = (n, one, many) => n + ' ' + (n === 1 ? one : many);
  function when(n) {
    if (n === 0) return 'today';
    if (n === 1) return 'tomorrow';
    if (n === -1) return 'yesterday';
    return n < 0 ? (-n) + ' days ago' : 'in ' + n + ' days';
  }
  const byKey = key => (a, b) => (a[key] < b[key] ? -1 : a[key] > b[key] ? 1 : 0);

  /* Expected input (all fields optional):
     today 'YYYY-MM-DD', nowMs, lastBackupMs,
     fds [{source, bank, holder, principal, rate, maturity}],
     tasks [{title, due}], bills [{name, due}], ins [{holder, expiry}], agr [{title, end}],
     tx [{type, amount, date, category, settled, party, notes}],
     usage {'YYYY-MM-DD': [toolId]}, toolTitle {id: title} */
  function summarise(d) {
    const today = d.today;
    const now = d.nowMs || Date.now();
    const attention = [];
    const warn = (text, tool) => attention.push({ level: 'warn', text, tool });
    const info = (text, tool) => attention.push({ level: 'info', text, tool });

    // FDs: upcoming maturities within a year, nearest first.
    const fds = (d.fds || [])
      .filter(f => isISO(f.maturity) && diffDays(today, f.maturity) >= 0 && diffDays(today, f.maturity) <= 365)
      .map(f => ({ ...f, days: diffDays(today, f.maturity) }))
      .sort((a, b) => a.days - b.days);
    fds.filter(f => f.days <= 14).forEach(f => warn(
      `${f.bank || 'FD'}${f.holder ? ' (' + f.holder + ')' : ''} matures ${when(f.days)}: ${inr(f.principal)} at ${f.rate}%`, f.source));

    // Tasks
    const tasks = (d.tasks || []).filter(t => isISO(t.due)).map(t => ({ ...t, days: diffDays(today, t.due) }));
    const overdue = tasks.filter(t => t.days < 0).sort(byKey('due'));
    const dueToday = tasks.filter(t => t.days === 0);
    const dueSoon = tasks.filter(t => t.days > 0 && t.days <= 7).sort(byKey('due'));
    if (overdue.length) warn(`${plural(overdue.length, 'task is', 'tasks are')} overdue, starting with “${overdue[0].title}”.`, 'todo');

    // Bills, insurance and agreements
    const bills = (d.bills || []).filter(b => isISO(b.due)).map(b => ({ ...b, days: diffDays(today, b.due) }))
      .filter(b => b.days >= -30 && b.days <= 60).sort(byKey('due'));
    bills.filter(b => b.days <= 7).forEach(b => warn(`Bill “${b.name}” is due ${when(b.days)}.`, 'bills'));
    (d.ins || []).filter(p => isISO(p.expiry)).forEach(p => {
      const n = diffDays(today, p.expiry);
      if (n >= 0 && n <= 14) warn(`Insurance for ${p.holder || 'a policy'} expires ${when(n)}.`, 'ins');
    });
    (d.agr || []).filter(a => isISO(a.end)).forEach(a => {
      const n = diffDays(today, a.end);
      if (n >= 0 && n <= 14) warn(`Agreement “${a.title || 'untitled'}” ends ${when(n)}.`, 'agr');
    });

    // Money: this month against last month, plus open loans.
    const tx = (d.tx || []).filter(r => r && isISO(r.date));
    const thisM = monthOf(today), lastM = shiftMonth(thisM, -1);
    const sumFor = (ym, type) => tx.filter(r => r.type === type && monthOf(r.date) === ym).reduce((s, r) => s + (Number(r.amount) || 0), 0);
    const expenseNow = sumFor(thisM, 'expense'), expenseLast = sumFor(lastM, 'expense');
    const incomeNow = sumFor(thisM, 'income');
    const change = expenseLast > 0 ? (expenseNow - expenseLast) / expenseLast : null;
    if (change !== null && change >= 0.2) warn(`Spending this month is ${Math.round(change * 100)}% higher than last month.`, 'kharcha');
    const topCats = Object.entries(tx.filter(r => r.type === 'expense' && monthOf(r.date) === thisM)
      .reduce((m, r) => { const k = r.category || 'Other'; m[k] = (m[k] || 0) + (Number(r.amount) || 0); return m; }, {}))
      .sort((a, b) => b[1] - a[1]).slice(0, 5).map(([name, amount]) => ({ name, amount }));
    const openLoans = tx.filter(r => (r.type === 'loan_taken' || r.type === 'loan_given') && !r.settled);
    if (openLoans.length) info(`${plural(openLoans.length, 'loan is', 'loans are')} not settled yet (${inr(openLoans.reduce((s, r) => s + (Number(r.amount) || 0), 0))}).`, 'kharcha');

    // Backup age
    const backupAge = d.lastBackupMs ? Math.floor((now - d.lastBackupMs) / DAY) : null;
    if (backupAge === null) warn('You have never made a backup. Use Backup in the header.', null);
    else if (backupAge > 14) warn(`Your last backup was ${backupAge} days ago.`, null);

    // Activity over the last 7 days, and tool use over 30 days
    const usage = d.usage || {};
    const dayKeys = [...Array(7)].map((_, i) => new Date(dayNum(today) * DAY + 0 - i * DAY).toISOString().slice(0, 10));
    const daysActive = dayKeys.filter(k => Array.isArray(usage[k]) && usage[k].length).length;
    const opens7 = dayKeys.reduce((s, k) => s + (Array.isArray(usage[k]) ? usage[k].length : 0), 0);
    const counts = {};
    [...Array(30)].forEach((_, i) => {
      const k = new Date(dayNum(today) * DAY - i * DAY).toISOString().slice(0, 10);
      (usage[k] || []).forEach(id => { counts[id] = (counts[id] || 0) + 1; });
    });
    const topTools = Object.entries(counts).sort((a, b) => b[1] - a[1]).slice(0, 3)
      .map(([id]) => (d.toolTitle && d.toolTitle[id]) || id);
    const weekExp = tx.filter(r => r.type === 'expense' && diffDays(today, r.date) <= 0 && diffDays(today, r.date) > -7);

    // Headline and briefing
    const warnings = attention.filter(a => a.level === 'warn').length;
    const headline = warnings > 0 ? `${plural(warnings, 'thing needs', 'things need')} your attention.` : "You're all caught up.";
    const briefing = [];
    if (fds.length) briefing.push(`${plural(fds.length, 'FD matures', 'FDs mature')} in the next year. The next is ${when(fds[0].days)} at ${fds[0].bank || 'your bank'} (${inr(fds[0].principal)}).`);
    else briefing.push('No open FDs with a maturity date in the next year.');
    briefing.push(overdue.length || dueToday.length || dueSoon.length
      ? `Tasks: ${overdue.length} overdue, ${dueToday.length} due today, ${dueSoon.length} due this week.`
      : 'No tasks due this week.');
    briefing.push(expenseNow || incomeNow
      ? `This month: spent ${inr(expenseNow)}, earned ${inr(incomeNow)}${topCats.length ? '. Biggest category: ' + topCats[0].name + ' (' + inr(topCats[0].amount) + ')' : ''}.`
      : 'No income or expenses recorded this month yet.');
    briefing.push(daysActive
      ? `You used ${plural(daysActive, 'day', 'days')} out of the last 7, opening ${plural(opens7, 'tool', 'tools')}${topTools.length ? '. Most used: ' + topTools.join(', ') : ''}.`
      : 'No tools opened in the last 7 days.');

    return {
      headline, briefing, attention,
      fds: fds.slice(0, 20),
      tasks: { overdue: overdue.slice(0, 10), dueToday, dueSoon: dueSoon.slice(0, 10) },
      bills: bills.slice(0, 10),
      money: { month: thisM, income: incomeNow, expense: expenseNow, net: incomeNow - expenseNow, lastExpense: expenseLast, change, topCats, openLoans: openLoans.length },
      activity: { daysActive, opens7, topTools, weekExpenses: weekExp.length, weekExpenseTotal: weekExp.reduce((s, r) => s + (Number(r.amount) || 0), 0) },
      backupAge
    };
  }

  /* Answer a plain-language question using the same data.
     Returns {title, lines}. Matching is by keyword, in English and Nepali. */
  function answer(question, d, s) {
    const q = String(question || '').toLowerCase().trim();
    const has = words => words.some(w => q.includes(w));
    const lines = [];
    if (!q) return { title: 'Ask about your data', lines: ['Try: “next FD maturity”, “overdue tasks”, “how much did I spend this month”, “my bills”, “last backup”.'] };

    if (has(['fd', 'मुद्दती', 'matur', 'deposit', 'निक्षेप'])) {
      if (!s.fds.length) lines.push('No open FDs with a maturity date in the next year.');
      s.fds.forEach(f => lines.push(`${f.bank || 'FD'}${f.holder ? ' (' + f.holder + ')' : ''}: ${inr(f.principal)} at ${f.rate}%, matures ${f.maturity} (${when(f.days)}).`));
      return { title: 'FD maturities', lines };
    }
    if (has(['overdue', 'task', 'todo', 'कार्य', 'to-do'])) {
      if (!s.tasks.overdue.length && !s.tasks.dueToday.length && !s.tasks.dueSoon.length) lines.push('No overdue, today or upcoming tasks this week.');
      s.tasks.overdue.forEach(t => lines.push(`Overdue: ${t.title} (was due ${t.due}).`));
      s.tasks.dueToday.forEach(t => lines.push(`Due today: ${t.title}.`));
      s.tasks.dueSoon.forEach(t => lines.push(`Due ${t.due}: ${t.title}.`));
      return { title: 'Tasks', lines };
    }
    if (has(['bill', 'बिल', 'renew'])) {
      if (!s.bills.length) lines.push('No bills due in the next 60 days.');
      s.bills.forEach(b => lines.push(`${b.name}: due ${b.due} (${when(b.days)}).`));
      return { title: 'Bills', lines };
    }
    if (has(['insurance', 'बिमा', 'बीमा', 'policy'])) {
      const soon = s.attention.filter(a => a.tool === 'ins');
      lines.push(soon.length ? soon.map(a => a.text).join(' ') : 'No insurance policies expire in the next 14 days.');
      return { title: 'Insurance', lines };
    }
    if (has(['loan', 'सापटी', 'उधार'])) {
      lines.push(s.money.openLoans ? `${plural(s.money.openLoans, 'loan is', 'loans are')} not settled yet. Open Kharcha Tracker to review them.` : 'No unsettled loans recorded.');
      return { title: 'Loans', lines };
    }
    if (has(['income', 'आम्दानी', 'earned', 'earn'])) {
      lines.push(`Income this month: ${inr(s.money.income)}.`);
      return { title: 'Income', lines };
    }
    if (has(['spend', 'spent', 'expense', 'खर्च', 'kharcha', 'cost'])) {
      lines.push(`Spent this month: ${inr(s.money.expense)}, compared with ${inr(s.money.lastExpense)} last month.`);
      s.money.topCats.forEach(c => lines.push(`${c.name}: ${inr(c.amount)}`));
      if (!s.money.topCats.length) lines.push('No expenses recorded this month yet.');
      return { title: 'Spending this month', lines };
    }
    if (has(['backup', 'ब्याकअप', 'बैकअप', 'save my data'])) {
      lines.push(s.backupAge === null ? 'You have never made a backup.' : `Last backup: ${s.backupAge === 0 ? 'today' : s.backupAge + ' days ago'}.`);
      return { title: 'Backup', lines };
    }
    if (has(['activity', 'week', 'did', 'done', 'performed', 'used', 'गरे', 'गरेको'])) {
      lines.push(`Opened tools on ${s.activity.daysActive} of the last 7 days (${plural(s.activity.opens7, 'tool opened', 'tools opened')} in total).`);
      if (s.activity.topTools.length) lines.push('Most used in the last 30 days: ' + s.activity.topTools.join(', ') + '.');
      lines.push(`Expenses recorded this week: ${plural(s.activity.weekExpenses, 'entry', 'entries')}, ${inr(s.activity.weekExpenseTotal)}.`);
      return { title: 'Your activity', lines };
    }
    return {
      title: "I can't answer that yet",
      lines: ['Try one of these: “next FD maturity”, “overdue tasks”, “bills due”, “insurance”, “how much did I spend”, “income”, “loans”, “last backup”, “what did I do this week”.']
    };
  }

  root.NPAI = { summarise, answer };

  /* ---------------- browser only ---------------- */
  if (typeof document === 'undefined' || !root.NPData) return;

  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  let cache = null, summary = null, rendered = false;

  async function gather() {
    const N = root.NPData;
    const today = new Date(N.todayMs()).toISOString().slice(0, 10);
    const [tasks, fdPro] = await Promise.all([N.readTodo(), N.readFdPro()]);
    const cats = {};
    N.readCats().forEach(c => { cats[c.id] = c.name; });
    const toolTitle = {};
    N.TOOLS().forEach(t => { toolTitle[t.id] = t.title; });
    return {
      today, nowMs: Date.now(), lastBackupMs: N.readLastBackup(),
      fds: [...N.readFd(), ...fdPro],
      tasks: tasks.map(t => ({ title: t.title, due: t.due })),
      bills: N.readBills().map(r => ({ name: r.name, due: r.due })),
      ins: N.readIns().map(p => ({ holder: p.holder, expiry: p.expiry })),
      agr: N.readAgr().map(a => ({ title: a.title, end: a.end })),
      tx: N.readKharcha().map(r => ({
        type: r.type, amount: Number(r.amount) || 0, date: String(r.date || ''),
        category: cats[r.categoryId] || 'Other', settled: !!r.settled, party: r.party || '', notes: r.notes || ''
      })),
      usage: N.readUsage(), toolTitle
    };
  }

  const panel = () => document.getElementById('ai-panel');
  const toolFor = id => root.NPData.TOOLS().find(t => t.id === id);
  const openBtn = tool => tool ? `<button type="button" class="ai-open" data-go="${esc(tool)}">Open</button>` : '';

  function renderSummary() {
    const p = panel();
    if (!p || !summary) return;
    const s = summary;
    const attention = s.attention.length
      ? '<ul class="ai-list">' + s.attention.map(a => `<li class="ai-${a.level}"><span>${esc(a.text)}</span>${openBtn(a.tool && toolFor(a.tool) ? a.tool : null)}</li>`).join('') + '</ul>'
      : '<p class="hp-empty">Nothing needs attention right now.</p>';
    const fdRows = s.fds.length
      ? '<table class="ai-table"><thead><tr><th>Bank</th><th>Holder</th><th>Principal</th><th>Rate</th><th>Matures</th></tr></thead><tbody>' +
        s.fds.map(f => `<tr><td>${esc(f.bank)}</td><td>${esc(f.holder)}</td><td>${esc(inr(f.principal))}</td><td>${esc(f.rate)}%</td><td>${esc(f.maturity)} <small>(${esc(when(f.days))})</small></td></tr>`).join('') + '</tbody></table>'
      : '<p class="hp-empty">No open FDs maturing in the next year. Add deposits in FD Manager to see them here.</p>';
    const taskList = (arr, label) => arr.length ? `<h3>${label}</h3><ul class="ai-list">${arr.map(t => `<li><span>${esc(t.title)}</span><small>${esc(t.due)}</small></li>`).join('')}</ul>` : '';
    const tasksHtml = taskList(s.tasks.overdue, 'Overdue') + taskList(s.tasks.dueToday, 'Today') + taskList(s.tasks.dueSoon, 'This week')
      || '<p class="hp-empty">No tasks overdue or due this week.</p>';
    const m = s.money;
    const changeTxt = m.change === null ? '' : ` · ${m.change >= 0 ? '+' : ''}${Math.round(m.change * 100)}% vs last month`;
    const cats = m.topCats.length ? '<ul class="ai-list">' + m.topCats.map(x => `<li><span>${esc(x.name)}</span><b>${esc(inr(x.amount))}</b></li>`).join('') + '</ul>' : '<p class="hp-empty">No expenses recorded this month.</p>';
    const act = s.activity;
    const topTools = act.topTools.length ? '<p class="bkn">Most used (30 days): ' + esc(act.topTools.join(', ')) + '</p>' : '';

    p.innerHTML = `
      <div class="ai-head">
        <div><h2>AI summary</h2><p class="bkn">Built on this device from your saved data. Nothing is sent anywhere.</p></div>
        <div class="ai-tools"><button type="button" id="ai-refresh">Refresh</button><button type="button" id="ai-copy">Copy summary</button></div>
      </div>
      <div class="ai-grid">
        <section class="hp-card ai-wide"><h2>${esc(s.headline)}</h2><ul class="ai-brief">${s.briefing.map(b => `<li>${esc(b)}</li>`).join('')}</ul></section>
        <section class="hp-card ai-wide"><h2>Needs attention</h2>${attention}</section>
        <section class="hp-card ai-wide"><h2>Upcoming FD maturities</h2>${fdRows}</section>
        <section class="hp-card"><h2>Tasks</h2>${tasksHtml}</section>
        <section class="hp-card"><h2>Bills due (60 days)</h2>${s.bills.length ? '<ul class="ai-list">' + s.bills.map(b => `<li><span>${esc(b.name)}</span><small>${esc(b.due)} · ${esc(when(b.days))}</small></li>`).join('') + '</ul>' : '<p class="hp-empty">No bills due in the next 60 days.</p>'}</section>
        <section class="hp-card"><h2>This month report</h2>
          <div class="hp-stats">
            <div class="hp-stat"><b>${esc(inr(m.income))}</b><span>income</span></div>
            <div class="hp-stat"><b>${esc(inr(m.expense))}</b><span>spent${esc(changeTxt)}</span></div>
            <div class="hp-stat"><b>${esc(inr(m.net))}</b><span>net</span></div>
          </div>
          <h3>Top categories</h3>${cats}</section>
        <section class="hp-card"><h2>Activity (last 7 days)</h2>
          <div class="hp-stats">
            <div class="hp-stat"><b>${act.daysActive}/7</b><span>days used</span></div>
            <div class="hp-stat"><b>${act.opens7}</b><span>tools opened</span></div>
            <div class="hp-stat"><b>${act.weekExpenses}</b><span>expenses logged</span></div>
          </div>
          ${topTools}
          <p class="bkn">${s.backupAge === null ? 'No backup yet.' : 'Last backup ' + (s.backupAge === 0 ? 'today' : s.backupAge + ' days ago') + '.'}</p></section>
        <section class="hp-card ai-wide"><h2>Ask your data</h2>
          <form id="ai-form" class="ai-ask"><input id="ai-q" type="text" placeholder="e.g. next FD maturity, overdue tasks, how much did I spend" aria-label="Ask a question about your data" autocomplete="off"><button type="submit">Ask</button></form>
          <div id="ai-answer" class="ai-answer" aria-live="polite"></div>
          <p class="bkn">Examples: “next FD maturity”, “overdue tasks”, “bills”, “insurance”, “loans”, “income”, “last backup”, “what did I do this week”.</p>
        </section>
      </div>`;
    p.querySelectorAll('[data-go]').forEach(b => b.onclick = () => { const t = toolFor(b.dataset.go); if (t) root.NPData.go(null, t); });
    p.querySelector('#ai-refresh').onclick = () => refresh();
    p.querySelector('#ai-copy').onclick = copySummary;
    p.querySelector('#ai-form').onsubmit = e => { e.preventDefault(); ask(p.querySelector('#ai-q').value); };
  }

  function ask(text) {
    const out = document.getElementById('ai-answer');
    if (!out || !summary) return;
    const a = answer(text, cache, summary);
    out.innerHTML = `<strong>${esc(a.title)}</strong><ul class="ai-list">${a.lines.map(l => `<li><span>${esc(l)}</span></li>`).join('')}</ul>`;
  }

  function copySummary() {
    if (!summary) return;
    const lines = [summary.headline, ...summary.briefing.map(b => '- ' + b)];
    if (summary.attention.length) lines.push('', 'Needs attention:', ...summary.attention.map(a => '- ' + a.text));
    const text = lines.join('\n');
    const done = () => root.toast && root.toast('Summary copied.');
    if (navigator.clipboard) navigator.clipboard.writeText(text).then(done, () => root.toast && root.toast('Could not copy.', 'err'));
  }

  async function refresh() {
    if (!panel()) return;
    panel().innerHTML = '<p class="hp-empty">Reading your data…</p>';
    cache = await gather();
    summary = root.NPAI.summarise(cache);
    renderSummary();
    rendered = true;
  }

  /* Tab integration. Dashboard draw() renders the tool grid; on the AI tab we
     hide the grid and show this panel instead. */
  function applyView() {
    const on = typeof tab !== 'undefined' && tab === 'ai';
    const hideIds = ['grid', 'data-results', 'bulkbar'];
    hideIds.forEach(id => { const n = document.getElementById(id); if (n) n.hidden = on; });
    const rb = document.querySelector('.results-bar'); if (rb) rb.hidden = on;
    const ctr = document.querySelector('.toolbar .controls'); if (ctr) ctr.hidden = on;
    const count = document.getElementById('count'); if (count) count.hidden = on;
    const p = panel(); if (p) p.hidden = !on;
    if (on && !rendered) refresh();
    if (!on) rendered = false;
    return on;
  }
  function wrapDraw() {
    const base = draw;
    draw = function () { base(); if (applyView() && !rendered) refresh(); };
  }
  function init() {
    wrapDraw();
    applyView();
    const q = document.getElementById('q');
    if (q) q.addEventListener('input', () => { if (tab === 'ai') { tab = 'all'; draw(); } });
    window.addEventListener('storage', () => { if (tab === 'ai') refresh(); });
    document.addEventListener('np-calendar-change', () => { if (tab === 'ai') refresh(); });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})(typeof window !== 'undefined' ? window : globalThis);
