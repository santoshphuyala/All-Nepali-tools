/* Update this version whenever a page or its local dependencies change. */
const PREFIX = 'nepali-tools:' + self.registration.scope + ':';
const VERSION = PREFIX + '4c27ec68377d2c91';

// Small essentials that the dashboard needs to open and work offline.
// Keep this list lean so the service worker installs quickly on first visit.
const CORE = [
  './', 'index.html', 'manifest.webmanifest',
  'base.css', 'dashboard.css', 'tools.css', 'features.css', 'plan1.css', 'assets/bootstrap-np.css', 'np-shell.js', 'dashboard.js', 'date-converter.js', 'backup-auto.js', 'dashboard-features.js', 'dashboard-ai.js',
  'bs_cal_data.js', '_qa.js', '_kpost.js', 'assets/land.css',
  'assets/logo.svg', 'assets/icon-192.png', 'assets/icon-512.png', 'assets/kathmandu.webp',
  'assets/dm-sans.woff2', 'assets/noto-devanagari.woff2', 'assets/tool-symbols.woff2'
];
// Larger, rarely edited assets. Precache them best-effort so a single missing
// or oversized file can no longer abort the whole install and leave the app
// with no service worker at all. Tools also fill the cache as they are opened
// (see the fetch handler), so offline still reaches everything eventually.
const EXTRA = [
  'assets/xlsx.full.min.js', 'assets/jspdf.umd.min.js', 'assets/jspdf.plugin.autotable.min.js',
  'Nepali_Font_Converter_v4.html', 'Nepali_Typing_Practice.html', 'rupees-in-words.html', 'Trip_Expense_Splitter.html',
  'Kharcha_Tracker.html', 'Bills_Renewals_Tracker.html', 'MedBox.html', 'vehicle-tracker.html',
  'To-Do%20Manager.html', 'Engineering%20Unit%20Converter.html', 'final%20Nepali%20Calendar%20(BS_AD).html',
  'FD_Manager_Nepal.html', 'Agreement%20Renewal%20Tracker.html', 'Insurance%20Policy%20Reminder.html',
  'Bank_Interest_Calculator.html', 'Nepali_EMI_Loan_Calculator_BS.html', 'TDS_VAT_Calculator.html',
  'Nepali_Land_Measurement_Converter.html', 'Office_Organiser.html', 'NFRS16_Lease_Calculator_BS.html', 'FD_Manager_Pro.html', 'Household_Tracker.html'
];
const local = new Set([...CORE, ...EXTRA].map(path => new URL(path, self.registration.scope).pathname));

// Core files are required for an offline shell: if any of them cannot be
// fetched, fail installation instead of leaving a broken service worker.
// Optional tool/asset failures remain isolated and can be filled at runtime.
async function cacheAll(cache, list, optional = false) {
  await Promise.all(list.map(async path => {
    try { await cache.add(new Request(path, {cache: 'reload'})); }
    catch (error) { if (!optional) throw error; }
  }));
}

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(VERSION);
    await cacheAll(cache, CORE);
    await cacheAll(cache, EXTRA, true);
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const names = await caches.keys();
    await Promise.all(names.filter(name => name !== VERSION &&
      (name.startsWith(PREFIX) || /^np-v\d+$/.test(name))).map(name => caches.delete(name)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin || !local.has(url.pathname)) return;
  event.respondWith((async () => {
    const cache = await caches.open(VERSION);
    // App shell (HTML, CSS, JS) is network-first so updates reach users on the
    // next load. Other assets (fonts, images, tool libraries) stay cache-first.
    const shell = request.mode === 'navigate' || ['document', 'style', 'script'].includes(request.destination);
    if (!shell) {
      const cached = await cache.match(request, {ignoreSearch: true});
      if (cached) return cached;
    }
    try {
      const response = await fetch(request);
      // Populate the cache as tools and assets are used, so offline support
      // builds up progressively without precaching every large file up front.
      if (response && response.ok && response.type === 'basic') {
        cache.put(request, response.clone());
      }
      return response;
    } catch (error) {
      if (shell) {
        const cached = await cache.match(request, {ignoreSearch: true});
        if (cached) return cached;
      }
      // Offline and nothing cached: fall back to the dashboard shell.
      if (request.mode === 'navigate') {
        const fallback = await cache.match('index.html') || await cache.match('./');
        if (fallback) return fallback;
      }
      throw error;
    }
  })());
});
