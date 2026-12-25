'use strict';
const $ = id => document.getElementById(id);
const el = (tag, className = '', text = '') => {
  const node = document.createElement(tag);
  node.className = className;
  node.textContent = text;
  return node;
};
function icon(name) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  const use = document.createElementNS(svg.namespaceURI, 'use');
  use.setAttribute('href', '#i-' + name);
  svg.setAttribute('aria-hidden', 'true');
  svg.classList.add('icon');
  svg.append(use);
  return svg;
}
const store = {
  get(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      if (raw === null) return fallback;
      // Older restores wrote the layout and sort as unquoted strings.
      try { return JSON.parse(raw); } catch { return raw; }
    } catch { return fallback; }
  },
  set(key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); }
    catch { toast('Preferences could not be saved on this device.', 'err'); }
  }
};
const ids = new Set(TOOLS.map(tool => tool.id));
const arr = key => {
  const value = store.get(key, []);
  return Array.isArray(value) ? [...new Set(value.filter(id => ids.has(id)))] : [];
};
let pins, recent, man, view, sort, hidden;
let tab = 'all', cat = 'all', query = '';

function syncPreferences() {
  pins = arr('np-pins');
  recent = arr('np-recent');
  man = arr('np-manual');
  view = store.get('np-view') === 'list' ? 'list' : 'grid';
  const order = store.get('np-sort');
  sort = ['recent', 'alpha', 'manual'].includes(order) ? order : 'recent';
  hidden = new Set(arr('np-hidden'));
  $('sortsel').value = sort;
  NepaliTools.applyTheme();
  applyView();
  draw();
}

/* Appearance */
function themeUI() {
  const dark = document.documentElement.dataset.theme === 'dark';
  document.querySelector('meta[name="theme-color"]').content = dark ? '#192338' : '#ffffff';
  $('theme').replaceChildren(icon(dark ? 'sun' : 'moon'));
  document.querySelectorAll('[data-mode]').forEach(button => {
    const selected = button.dataset.mode === NepaliTools.preference();
    button.setAttribute('aria-pressed', selected);
    button.querySelector('.check')?.remove();
    if (selected) {
      const check = icon('check');
      check.classList.add('check');
      button.append(check);
    }
  });
  if (openId) $('vframe').contentWindow.NepaliTools?.applyTheme();
}
document.addEventListener('np-theme-change', themeUI);
function themeMenu(show) {
  $('theme-choices').hidden = !show;
  $('theme').setAttribute('aria-expanded', show);
}
$('theme').onclick = () => themeMenu($('theme-choices').hidden);
$('theme-choices').onclick = event => {
  const mode = event.target.closest('button')?.dataset.mode;
  if (!mode) return;
  try {
    if (mode === 'auto') localStorage.removeItem('np-theme');
    else localStorage.setItem('np-theme', mode);
    NepaliTools.applyTheme();
  } catch { toast('Could not save your theme.', 'err'); }
  themeMenu(false);
  $('theme').focus();
};
for (const event of ['click', 'focusin']) {
  document.addEventListener(event, e => { if (!e.target.closest('.theme-wrap')) themeMenu(false); });
}
function applyView() {
  $('grid').classList.toggle('list', view === 'list');
  $('vgrid').setAttribute('aria-pressed', view === 'grid');
  $('vlist').setAttribute('aria-pressed', view === 'list');
}
for (const mode of ['grid', 'list']) {
  $('v' + mode).onclick = () => {
    view = mode;
    store.set('np-view', view);
    applyView();
  };
}
$('sortsel').onchange = event => {
  sort = event.target.value;
  store.set('np-sort', sort);
  draw();
};

/* Use normal links on the web and a full-page viewer in the portable build. */
let openId = null;
function openTool(tool, bs, fromHistory = false) {
  openId = tool.id;
  const frame = $('vframe');
  $('vtitle').textContent = frame.title = tool.title;
  frame.dataset.bs = bs || '';
  frame.srcdoc = window.TOOL_HTML[tool.id];
  $('viewer').hidden = false;
  document.querySelector('main').inert = true;
  document.querySelector('.masthead').inert = true;
  $('vback').focus();
  if (!fromHistory) {
    try { history.pushState({tool: openId, bs}, ''); } catch { /* file viewer */ }
  }
}
function closeTool() {
  if (!openId) return;
  const id = openId;
  openId = null;
  $('viewer').hidden = true;
  $('vframe').srcdoc = '';
  document.querySelector('main').inert = false;
  document.querySelector('.masthead').inert = false;
  draw();
  if (id === 'calendar') document.dispatchEvent(new Event('np-calendar-change'));
  document.querySelector(`[data-tid="${id}"] .open`)?.focus({preventScroll: true});
}
function go(event, tool, bs) {
  recent = [tool.id, ...recent.filter(id => id !== tool.id)];
  store.set('np-recent', recent);
  if (window.TOOL_HTML?.[tool.id]) {
    event?.preventDefault();
    openTool(tool, bs);
  } else if (!event) location.href = tool.href;
}
$('vback').onclick = () => {
  if (history.state?.tool) history.back();
  else closeTool();
};
window.addEventListener('popstate', event => {
  const tool = TOOLS.find(t => t.id === event.state?.tool);
  if (tool && window.TOOL_HTML?.[tool.id]) openTool(tool, event.state.bs, true);
  else closeTool();
});
window.addEventListener('pageshow', event => {
  if (event.persisted) syncPreferences();
});
window.addEventListener('storage', event => {
  if (!event.key || ['np-pins', 'np-recent', 'np-manual', 'np-view', 'np-sort', 'np-hidden'].includes(event.key)) syncPreferences();
});

/* Match every search word, in any order, in English or Nepali. */
const normalize = value => value.normalize('NFC').toLowerCase().replace(/[-/,&.]+/g, ' ').trim();
const searchable = new Map(TOOLS.map(tool => [tool.id, normalize([tool.title, tool.desc, tool.cat, tool.tags].join(' '))]));
function collection() {
  const words = normalize(query).split(/\s+/);
  return TOOLS.filter(tool => {
    if (hidden.has(tool.id)) return false;
    if (tab === 'pinned' && !pins.includes(tool.id)) return false;
    if (tab === 'recent' && !recent.includes(tool.id)) return false;
    return words.every(word => searchable.get(tool.id).includes(word));
  });
}
const manualOrder = () => [...new Set([...man, ...ids])];
function visible(items = collection()) {
  const order = sort === 'manual' ? manualOrder() : recent;
  const rank = id => order.includes(id) ? order.indexOf(id) : order.length;
  return items.filter(tool => cat === 'all' || tool.cat === cat).sort((a, b) => {
    if (sort === 'recent' && tab === 'all') {
      const pinned = Number(pins.includes(b.id)) - Number(pins.includes(a.id));
      if (pinned) return pinned;
    }
    if (sort === 'alpha') return a.title.localeCompare(b.title, 'en');
    return rank(a.id) - rank(b.id);
  });
}
function resetFilters() {
  tab = cat = 'all';
  $('q').value = query = '';
  draw();
}
$('home').onclick = event => {
  event.preventDefault();
  resetFilters();
  window.scrollTo(0, 0);
};
document.querySelectorAll('[data-tab]').forEach(button => {
  button.onclick = () => {
    tab = button.dataset.tab;
    cat = 'all';
    draw();
  };
});
$('clear-recent').onclick = () => {
  if (!confirm('Clear recently opened tools? Your records and pins will not be changed.')) return;
  recent = [];
  store.set('np-recent', recent);
  draw();
};
$('filters').onchange = event => { cat = event.target.value; draw(); };
function drawFilters(items) {
  for (const button of document.querySelectorAll('[data-tab]')) {
    const selected = tab === button.dataset.tab;
    button.setAttribute('aria-pressed', selected);
    if (selected) button.append($('count'));
  }
  const options = ['all', ...CATS].map(value => {
    const all = value === 'all';
    const n = all ? items.length : items.filter(tool => tool.cat === value).length;
    return new Option(`${all ? 'All categories' : value} (${n})`, value, false, cat === value);
  });
  $('filters').replaceChildren(...options);
  $('categories').classList.toggle('filtered', cat !== 'all');
  $('filter-label').textContent = cat === 'all' ? 'All categories' : cat;
  $('sort-label').textContent = $('sortsel').selectedOptions[0].text;
  $('q-clear').hidden = !query;
  $('clear-recent').hidden = tab !== 'recent' || !recent.length;
}
function pinButton(tool) {
  const pinned = pins.includes(tool.id);
  const button = el('button', 'pin');
  button.type = 'button';
  button.append(icon('star'));
  button.setAttribute('aria-pressed', pinned);
  button.setAttribute('aria-label', (pinned ? 'Unpin ' : 'Pin ') + tool.title);
  button.title = pinned ? 'Unpin' : 'Pin tool';
  button.onclick = () => {
    pins = pinned ? pins.filter(id => id !== tool.id) : [...pins, tool.id];
    store.set('np-pins', pins);
    draw();
    const target = document.querySelector(`[data-tid="${tool.id}"] .pin`) || document.querySelector('[data-tab="pinned"]');
    target.focus({preventScroll: true});
    toast(`${tool.title} ${pinned ? 'unpinned' : 'pinned'}.`, '', 1450);
  };
  return button;
}
function card(tool, position, list) {
  const li = el('li', 'card');
  li.dataset.color = tool.color;
  li.dataset.tid = tool.id;
  const link = el('a', 'open');
  link.href = tool.href;
  link.onclick = event => go(event, tool);
  const ic = el('div', 'ic');
  ic.setAttribute('aria-hidden', 'true');
  if (tool.icon === 'अ' || tool.icon === 'रु') {
    ic.lang = 'ne';
    ic.classList.add('glyph');
    ic.textContent = tool.icon;
  } else ic.append(icon(tool.icon));
  const body = el('div', 'body');
  body.append(el('h2', 'tt', tool.title), el('p', 'ds', tool.desc));
  const foot = el('div', 'card-foot');
  const arrow = icon('arrow-up-right');
  arrow.classList.add('go');
  foot.append(el('span', 'cat', tool.cat), arrow);
  link.append(ic, body, foot);
  li.append(link, pinButton(tool));
  if (sort === 'manual') {
    li.classList.add('man');
    li.draggable = true;
    link.draggable = false;
    const controls = el('div', 'mv');
    for (const direction of ['up', 'down']) {
      const target = list[position + (direction === 'up' ? -1 : 1)];
      const button = el('button', direction);
      button.append(icon('arrow-' + direction));
      button.type = 'button';
      button.disabled = !target;
      button.title = 'Move ' + direction;
      button.setAttribute('aria-label', `Move ${tool.title} ${direction}`);
      button.onclick = () => moveTool(tool.id, target.id, direction);
      controls.append(button);
    }
    li.append(controls);
  }
  return li;
}
function emptyMessage() {
  const li = el('li', 'empty');
  let symbol = 'search-x', title = 'No matching tools', detail = 'Try a different keyword or category.';
  if (!query.trim() && cat === 'all') {
    if (TOOLS.every(tool => hidden.has(tool.id))) {
      symbol = 'sliders-horizontal'; title = 'No tools selected'; detail = 'Choose which tools appear from the Tools button above.';
    } else if (tab === 'pinned') {
      symbol = 'star'; title = 'No pinned tools yet'; detail = 'Use the star on a tool to keep it here.';
    } else {
      symbol = 'history'; title = 'No recent tools yet'; detail = 'Tools you open will appear here.';
    }
  }
  const reset = el('button', 'text-btn', 'Show all tools');
  reset.type = 'button';
  reset.onclick = TOOLS.every(tool => hidden.has(tool.id))
    ? () => { renderToolPicker(); $('tools-dlg').showModal(); }
    : resetFilters;
  li.append(icon(symbol), el('h2', '', title), el('p', '', detail), reset);
  return li;
}

/* Per-tool visibility. Data and backups are unaffected; only the grid hides them. */
function renderToolPicker() {
  const box = $('toolslist');
  box.textContent = '';
  for (const catName of CATS) {
    const list = TOOLS.filter(tool => tool.cat === catName);
    if (!list.length) continue;
    box.append(el('h3', '', catName));
    for (const tool of list) {
      const label = el('label'), cb = el('input');
      cb.type = 'checkbox';
      cb.checked = !hidden.has(tool.id);
      cb.dataset.tid = tool.id;
      label.append(cb, document.createTextNode(' ' + tool.title));
      box.append(label);
    }
  }
}
function setHidden(next) {
  hidden = next;
  store.set('np-hidden', [...next]);
  renderToolPicker();
  draw();
}
$('tools-open').onclick = () => { renderToolPicker(); $('tools-dlg').showModal(); };
$('toolslist').onchange = event => {
  const cb = event.target.closest('input[data-tid]');
  if (!cb) return;
  const next = new Set(hidden);
  if (cb.checked) next.delete(cb.dataset.tid); else next.add(cb.dataset.tid);
  setHidden(next);
};
$('tools-all').onclick = () => setHidden(new Set());
$('tools-none').onclick = () => setHidden(new Set(TOOLS.map(tool => tool.id)));
function draw() {
  const items = collection();
  const list = visible(items);
  drawFilters(items);
  $('count').textContent = list.length;
  $('grid').replaceChildren(...(list.length ? list.map(card) : [emptyMessage()]));
  const status = $('status');
  status.className = query.trim() || sort === 'manual' || tab === 'recent' ? '' : 'sr-only';
  status.textContent = `${list.length} tool${list.length === 1 ? '' : 's'}`;
  if (query.trim()) status.textContent += ` for “${query.trim()}”`;
  else if (sort === 'manual' && list.length > 1) status.textContent = 'Drag tools or use the arrows to reorder them.';
}

/* Keep hidden tools in their slots when reordering filtered results. */
function moveTool(id, targetId, direction) {
  const shown = visible().map(tool => tool.id);
  const from = shown.indexOf(id), to = shown.indexOf(targetId);
  if (from < 0 || to < 0 || from === to) return;
  shown.splice(from, 1);
  shown.splice(to, 0, id);
  let i = 0;
  man = manualOrder().map(old => shown.includes(old) ? shown[i++] : old);
  store.set('np-manual', man);
  draw();
  if (direction) {
    const li = document.querySelector(`[data-tid="${id}"]`);
    (li.querySelector('.' + direction + ':enabled') || li.querySelector('.open')).focus();
  }
}
let dragId = null;
function endDrag() {
  dragId = null;
  $('grid').querySelector('.drop')?.classList.remove('drop');
}
$('grid').addEventListener('dragstart', event => {
  const li = event.target.closest('.card');
  if (!li?.draggable) return;
  dragId = li.dataset.tid;
  event.dataTransfer.effectAllowed = 'move';
  event.dataTransfer.setData('text/plain', dragId);
});
$('grid').addEventListener('dragover', event => {
  if (!dragId) return;
  event.preventDefault();
  event.dataTransfer.dropEffect = 'move';
  const li = event.target.closest('.card');
  $('grid').querySelector('.drop')?.classList.remove('drop');
  if (li && li.dataset.tid !== dragId) li.classList.add('drop');
});
$('grid').addEventListener('drop', event => {
  if (!dragId) return;
  event.preventDefault();
  const targetId = event.target.closest('.card')?.dataset.tid;
  if (targetId) moveTool(dragId, targetId);
  endDrag();
});
$('grid').addEventListener('dragend', endDrag);

/* Search and keyboard navigation */
function search(value) {
  query = $('q').value = value;
  draw();
}
$('q').oninput = event => search(event.target.value);
$('q-clear').onclick = () => { search(''); $('q').focus(); };
$('q').onkeydown = event => {
  if (event.isComposing) return;
  if (event.key === 'Enter') {
    const first = visible()[0];
    if (first) go(null, first);
  } else if (event.key === 'Escape') search('');
  else if (event.key === 'ArrowDown') {
    event.preventDefault();
    $('grid').querySelector('.open')?.focus();
  }
};
document.addEventListener('keydown', event => {
  if (openId || document.querySelector('dialog[open]') || event.isComposing) return;
  if (event.key === 'Escape' && !$('theme-choices').hidden) {
    themeMenu(false);
    $('theme').focus();
  }
  const shortcut = event.key === '/' && !event.target.matches('input, select, textarea') && !event.ctrlKey && !event.metaKey && !event.altKey;
  if (shortcut || ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k')) {
    event.preventDefault();
    $('q').focus();
    $('q').select();
  }
  const current = event.target.closest('.card');
  if (!current || !event.key.startsWith('Arrow')) return;
  const cards = [...$('grid').children];
  const columns = getComputedStyle($('grid')).gridTemplateColumns.split(' ').length;
  const offset = {ArrowLeft: -1, ArrowRight: 1, ArrowUp: -columns, ArrowDown: columns}[event.key];
  const index = cards.indexOf(current) + offset;
  const target = index < 0 && event.key === 'ArrowUp' ? $('q') : cards[index]?.querySelector('.open');
  if (target) { event.preventDefault(); target.focus(); }
});

/* Dashboard dialogs and native desktop preference */
for (const button of document.querySelectorAll('[data-close]')) {
  button.onclick = () => button.closest('dialog').close();
}
function syncPinUI() {
  const hasPin = NepaliTools.hasPin();
  $('lkbtn').hidden = $('pcw').hidden = $('prem').hidden = !hasPin;
  $('pinopen').replaceChildren(icon(hasPin ? 'lock-keyhole-open' : 'lock-keyhole'));
  $('pinopen').title = hasPin ? 'Change or remove PIN' : 'Set dashboard PIN';
  $('psave').textContent = hasPin ? 'Change PIN' : 'Save PIN';
  syncBioUI();
}
// Fingerprint or face is an Android option that only works with a PIN set.
function syncBioUI() {
  const bio = window.nepaliBiometric;
  $('biorow').hidden = true;
  if (!bio || !NepaliTools.hasPin()) return;
  bio.available().then(ok => {
    $('biorow').hidden = !ok;
    $('pbio').checked = localStorage.getItem('np-bio') !== '0';
  }).catch(() => {});
}
$('pbio').onchange = async () => {
  const box = $('pbio');
  if (!box.checked) { localStorage.setItem('np-bio', '0'); return; }
  try {
    // Confirm the fingerprint or face works before turning it on.
    await window.nepaliBiometric.unlock('Turn on fingerprint or face unlock');
    localStorage.removeItem('np-bio');
    toast('Fingerprint or face unlock is on.', 'ok');
  } catch {
    box.checked = false;
    localStorage.setItem('np-bio', '0');
    $('pinm').className = 'err';
    $('pinm').textContent = 'Fingerprint or face was not confirmed. Your PIN still works.';
  }
};
document.addEventListener('np-pin-change', syncPinUI);
$('lkbtn').onclick = NepaliTools.lock;
$('pinopen').onclick = () => {
  syncPinUI();
  $('pin-form').reset();
  $('pinm').textContent = '';
  $('pind').showModal();
  $(NepaliTools.hasPin() ? 'pc' : 'pn').focus();
};
$('pind').onclose = () => $('pin-form').reset();
async function savePin(remove) {
  $('prem').disabled = $('psave').disabled = true;
  try {
    if (!remove && $('pn').value !== $('pn2').value) throw new Error('PINs do not match.');
    if (!remove && !$('pn').value) throw new Error('PIN must be 4–12 digits.');
    await NepaliTools.setPin($('pc').value, remove ? null : $('pn').value);
    if (remove) localStorage.removeItem('np-bio');
    syncPinUI();
    $('pind').close();
    toast(remove ? 'PIN removed.' : 'PIN saved.', 'ok');
  } catch (error) {
    $('pinm').className = 'err';
    $('pinm').textContent = error.message;
  } finally { $('prem').disabled = $('psave').disabled = false; }
}
$('pin-form').onsubmit = event => { event.preventDefault(); savePin(false); };
$('prem').onclick = () => savePin(true);
if (window.nepaliDesktop) {
  const desktop = window.nepaliDesktop;
  const dialog = $('desktop-settings');
  const ws = $('wstart');
  const setStartup = value => ws.setAttribute('aria-checked', String(value));
  async function startup(change) {
    ws.disabled = true;
    $('desktop-error').textContent = '';
    try {
      setStartup(change ? await desktop.setStartWithWindows(ws.getAttribute('aria-checked') !== 'true')
                        : await desktop.getStartWithWindows());
      ws.disabled = false;
    } catch {
      $('desktop-error').textContent = 'Could not access the Windows startup setting. Reopen settings to try again.';
    }
  }
  $('desktop-open').hidden = false;
  $('desktop-open').onclick = () => { dialog.showModal(); startup(false); };
  ws.onclick = () => startup(true);
  desktop.onStartupChange?.(setStartup).catch(() => {});
  $('desktop-hide').onclick = () => {
    dialog.close();
    desktop.minimizeToTray().catch(() => toast('Could not minimize to the tray.', 'err'));
  };
  $('desktop-quit').onclick = () => desktop.quit();
}
syncPinUI();
syncPreferences();
if (!window.nepaliFiles && 'serviceWorker' in navigator && /^https?:/.test(location.protocol) && !window.TOOL_HTML) {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}
