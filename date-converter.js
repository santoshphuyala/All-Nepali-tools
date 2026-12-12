/* Quick BS ↔ AD conversion without leaving the dashboard. */
(() => {
  'use strict';
  const calendar = TOOLS.find(tool => tool.id === 'calendar');
  const dialog = $('date-converter');
  const nepaliMonths = ['वैशाख', 'जेठ', 'असार', 'साउन', 'भदौ', 'असोज', 'कात्तिक', 'मंसिर', 'पुस', 'माघ', 'फागुन', 'चैत'];
  const weekdays = ['आइतबार', 'सोमबार', 'मंगलबार', 'बुधबार', 'बिहीबार', 'शुक्रबार', 'शनिबार'];
  const adMonths = Array.from({length: 12}, (_, i) => new Date(2000, i, 1).toLocaleString('en', {month: 'long'}));
  const formatAD = new Intl.DateTimeFormat('en-US', {weekday: 'long', month: 'long', day: 'numeric', year: 'numeric', timeZone: 'UTC'});
  const compact = matchMedia('(max-width: 530px)');
  const shortAD = new Intl.DateTimeFormat('en-US', {weekday: 'short', month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC'});
  const formatBS = ({y, m, d}) => `${d} ${nepaliMonths[m - 1]} ${y}`.replace(/\d/g, n => '०१२३४५६७८९'[n]);
  const iso = (y, m, d) => [y, m, d].map(n => String(n).padStart(2, '0')).join('-');
  const today = bsCalToday;
  let midnightTimer;
  let overrides = {};
  const lengths = y => overrides[y] || bsCalLens(y);
  const lastDay = () => bsCal2ad(BS_CAL_Y1, 12, lengths(BS_CAL_Y1)[11], lengths);

  // Only read the two relevant settings, never create a database just to show today.
  async function loadLengths() {
    let edited = lsGet('npc_len'), synced = lsGet('npc_srclen');
    const db = await idbOpenExisting('npcal');
    if (db) {
      try {
        if (db.objectStoreNames.contains('kv')) {
          const kv = db.transaction('kv').objectStore('kv');
          const rows = await Promise.all([rq(kv.get('npc_len')), rq(kv.get('npc_srclen'))]);
          edited = rows[0]?.v ?? edited;
          synced = rows[1]?.v ?? synced;
        }
      } catch { /* the built-in calendar still works without storage */ }
      finally { db.close(); }
    }
    overrides = {};
    for (const source of [synced, edited]) {
      for (const [year, days] of Object.entries(source || {})) {
        if (+year >= BS_CAL_Y0 && +year <= BS_CAL_Y1 && bsCalValidMonths(days)) overrides[year] = days;
      }
    }
    updateToday();
  }
  function updateToday() {
    const day = today();
    const bs = ad2bsCal(day, lengths);
    $('today-bs').textContent = bs ? formatBS(bs) : '';
    $('today-ad').dateTime = new Date(day).toISOString().slice(0, 10);
    $('today-ad').textContent = (compact.matches ? shortAD : formatAD).format(day);
    if (bs && window.nepaliDesktop?.trayDate) {
      window.nepaliDesktop.trayDate(`${formatBS(bs)} BS · ${$('today-ad').dateTime} AD`).catch(() => {});
    }
    clearTimeout(midnightTimer);
    midnightTimer = setTimeout(updateToday, day + BS_CAL_DAY - BS_NPT_OFFSET - Date.now() + 1000);
  }

  function options(id, min, max, current, labels) {
    const select = $(id);
    if (select.options.length !== max - min + 1 || +select.options[0]?.value !== min) {
      select.replaceChildren(...Array.from({length: max - min + 1}, (_, i) => {
        const value = min + i;
        return new Option(labels ? labels[value - 1] : String(value), value);
      }));
    }
    select.value = current;
  }
  function showDate(day) {
    const start = new Date(BS_CAL_BASE), end = new Date(lastDay());
    const bounded = Math.max(+start, Math.min(+end, day));
    const ad = new Date(bounded);
    const y = ad.getUTCFullYear(), m = ad.getUTCMonth() + 1, d = ad.getUTCDate();
    const bs = ad2bsCal(bounded, lengths);
    const firstYear = y === start.getUTCFullYear(), lastYear = y === end.getUTCFullYear();
    const firstMonth = firstYear ? start.getUTCMonth() + 1 : 1;
    const lastMonth = lastYear ? end.getUTCMonth() + 1 : 12;
    options('ad-year', start.getUTCFullYear(), end.getUTCFullYear(), y);
    options('ad-month', firstMonth, lastMonth, m, adMonths);
    options('ad-day', firstYear && m === firstMonth ? start.getUTCDate() : 1,
      lastYear && m === lastMonth ? end.getUTCDate() : new Date(Date.UTC(y, m, 0)).getUTCDate(), d);
    options('bs-year', BS_CAL_Y0, BS_CAL_Y1, bs.y);
    options('bs-month', 1, 12, bs.m, BS_CAL_MONTHS);
    options('bs-day', 1, lengths(bs.y)[bs.m - 1], bs.d);
    const bsISO = iso(bs.y, bs.m, bs.d);
    $('copy-bs').querySelector('span').textContent = bsISO;
    $('copy-ad').querySelector('span').textContent = iso(y, m, d);
    $('result-bs').textContent = `${weekdays[ad.getUTCDay()]}, ${formatBS(bs)}`;
    $('result-ad').textContent = formatAD.format(bounded);
    $('date-estimate').hidden = bs.y <= BS_CAL_ATTESTED_END;
    $('date-message').textContent = '';
    $('date-calendar').href = calendar.href + '#bs=' + bsISO;
    $('date-calendar').onclick = event => {
      dialog.close();
      go(event, calendar, bsISO);
    };
  }
  dialog.onchange = event => {
    const side = event.target.id.split('-')[0];
    const [year, month, day] = ['year', 'month', 'day'].map(field => +$(side + '-' + field).value);
    if (side === 'bs') {
      showDate(bsCal2ad(year, month, Math.min(day, lengths(year)[month - 1]), lengths));
    } else {
      const monthEnd = new Date(Date.UTC(year, month, 0)).getUTCDate();
      showDate(Date.UTC(year, month - 1, Math.min(day, monthEnd)));
    }
  };
  for (const side of ['bs', 'ad']) {
    const button = $('copy-' + side);
    button.onclick = async () => {
      const value = button.querySelector('span').textContent;
      try {
        await navigator.clipboard.writeText(value);
        $('date-message').textContent = `Copied ${value} ${side.toUpperCase()}.`;
      } catch {
        const selection = window.getSelection();
        selection.selectAllChildren(button.querySelector('span'));
        $('date-message').textContent = 'Copy the selected date using your device’s Copy command.';
      }
    };
  }
  $('date-open').onclick = $('today').onclick = () => {
    showDate(today());
    dialog.showModal();
  };
  $('date-today').onclick = () => showDate(today());
  compact.addEventListener?.('change', updateToday);
  updateToday();
  loadLengths();
  window.addEventListener('pageshow', event => { if (event.persisted) loadLengths(); });
  document.addEventListener('np-calendar-change', loadLengths);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) loadLengths(); });
})();
