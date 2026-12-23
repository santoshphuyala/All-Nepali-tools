/* Update this version whenever a page or its local dependencies change. */
const PREFIX = 'nepali-tools:' + self.registration.scope + ':';
const VERSION = PREFIX + '50';
const CORE = [
  './', 'index.html', 'manifest.webmanifest',
  'base.css', 'dashboard.css', 'tools.css', 'np-shell.js', 'dashboard.js', 'date-converter.js', 'backup-auto.js',
  'bs_cal_data.js', '_qa.js', '_kpost.js', 'assets/land.css',
  'assets/xlsx.full.min.js', 'assets/jspdf.umd.min.js', 'assets/jspdf.plugin.autotable.min.js',
  'assets/logo.svg', 'assets/icon-192.png', 'assets/icon-512.png', 'assets/kathmandu.webp',
  'assets/dm-sans.woff2', 'assets/noto-devanagari.woff2', 'assets/tool-symbols.woff2',
  'Nepali_Font_Converter_v4.html', 'Nepali_Typing_Practice.html', 'rupees-in-words.html', 'Trip_Expense_Splitter.html',
  'Kharcha_Tracker.html', 'Bills_Renewals_Tracker.html', 'MedBox.html', 'vehicle-tracker.html',
  'To-Do%20Manager.html', 'Engineering%20Unit%20Converter.html', 'final%20Nepali%20Calendar%20(BS_AD).html',
  'FD_Manager_Nepal.html', 'Agreement%20Renewal%20Tracker.html', 'Insurance%20Policy%20Reminder.html',
  'Bank_Interest_Calculator.html', 'Nepali_EMI_Loan_Calculator_BS.html', 'TDS_VAT_Calculator.html',
  'Nepali_Land_Measurement_Converter.html', 'Office_Organiser.html', 'NFRS16_Lease_Calculator_BS.html', 'FD_Manager_Pro.html', 'Household_Tracker.html'
];
const local = new Set(CORE.map(path => new URL(path, self.registration.scope).pathname));

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(VERSION);
    // Install a complete, consistent release or leave the last good one active.
    await cache.addAll(CORE.map(path => new Request(path, {cache: 'reload'})));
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
    return await cache.match(request, {ignoreSearch: true}) || fetch(request);
  })());
});
