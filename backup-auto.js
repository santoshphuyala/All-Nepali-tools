/* Automatic backups for the whole suite.
  
   A full JSON snapshot (same data as "Back up as JSON") is written on a
   schedule to one of three destinations:

   - "Sync folder" (desktop app): a folder the user picks once — point it at
     the Dropbox or Google Drive for desktop sync folder and the cloud client
     uploads each file automatically. No OAuth or internet access needed.
   - Documents/Backups (Android app): written through the Capacitor
     Filesystem plugin, then synced by whatever cloud app the user has.
   - "Download" (plain browser): saves a file through the normal download
     path each interval.

   Configuration lives in localStorage under "np-abk". */
(() => {
'use strict';
const KEY = 'np-abk';
const ANDROID_DIR = 'Backups';
const KEEP = 30;
const TICK_MS = 60000;
const INTERVALS = [30, 60, 360, 1440];
const DEFAULTS = {on: false, every: 60, dest: 'auto', last: 0};

let cfg = {...DEFAULTS};
try { Object.assign(cfg, JSON.parse(localStorage.getItem(KEY)) || {}); } catch (e) {}
if (!INTERVALS.includes(cfg.every)) cfg.every = 60;
if (!['auto', 'folder', 'download'].includes(cfg.dest)) cfg.dest = 'auto';
const persist = () => {
  try { localStorage.setItem(KEY, JSON.stringify(cfg)); } catch (e) {}
};

const $ = id => document.getElementById(id);
const hasDesktop = () => !!window.nepaliAutoBackup;
const isAndroid = () => !!(window.Capacitor && window.Capacitor.isNativePlatform
  && window.Capacitor.isNativePlatform()
  && window.Capacitor.getPlatform && window.Capacitor.getPlatform() === 'android');
const canFolder = () => hasDesktop();

function fileName() {
  // Local time, sortable: nepali-tools-backup-auto-2026-12-17-14-30-00.json
  const d = new Date(Date.now() - new Date().getTimezoneOffset() * 6e4);
  return 'nepali-tools-backup-auto-' + d.toISOString().slice(0, 19).replace(/[:T]/g, '-') + '.json';
}

function status(msg) {
  if ($('abm')) $('abm').textContent = msg;
}

function b64(blob) {
  return new Promise((res, rej) => {
    const r = new FileReader();
    r.onload = () => res(String(r.result).split(',')[1] || '');
    r.onerror = () => rej(r.error);
    r.readAsDataURL(blob);
  });
}

async function writeAndroid(name, text) {
  const FS = window.Capacitor.Plugins.Filesystem;
  if (!FS || !FS.writeFile) throw new Error('The Android file plugin is not available in this build.');
  const data = await b64(new Blob([text], {type: 'application/json'}));
  await FS.writeFile({path: ANDROID_DIR + '/' + name, data, directory: 'DOCUMENTS', recursive: true});
  try {
    const {files = []} = await FS.readdir({path: ANDROID_DIR, directory: 'DOCUMENTS'});
    const old = files.map(f => f.name || f)
      .filter(n => typeof n === 'string' && n.startsWith('nepali-tools-backup-auto-') && n.endsWith('.json'))
      .sort();
    for (const n of old.slice(0, Math.max(0, old.length - KEEP))) {
      await FS.deleteFile({path: ANDROID_DIR + '/' + n, directory: 'DOCUMENTS'}).catch(() => {});
    }
  } catch (e) { /* pruning is best-effort */ }
}

// Returns 'ok', 'nofolder' or throws with a message.
async function deliver(kind, name, text) {
  if (kind === 'folder') {
    if (!hasDesktop()) throw new Error('Sync folder backups need the desktop app.');
    const dir = await window.nepaliAutoBackup.dir();
    if (!dir) return 'nofolder';
    await window.nepaliAutoBackup.write(name, text);
    return 'ok';
  }
  if (kind === 'documents') {
    if (!isAndroid()) throw new Error('Documents backups need the Android app.');
    await writeAndroid(name, text);
    return 'ok';
  }
  // 'download'
  const saved = await saveFile(name, new Blob([text], {type: 'application/json'}));
  return saved ? 'ok' : 'cancelled';
}

function kind() {
  if (cfg.dest === 'folder') return 'folder';
  if (cfg.dest === 'download') return 'download';
  // auto: prefer the sync folder on desktop, Documents on Android, else download.
  if (hasDesktop()) return 'folder';
  if (isAndroid()) return 'documents';
  return 'download';
}

// Hash the complete stable payload, not a sample. The timestamp is deliberately
// excluded by the caller; every character in the actual backup data must affect
// the fingerprint or a changed snapshot can be mistaken for an unchanged one.
async function fingerprint(text) {
  if (window.crypto?.subtle && typeof TextEncoder === 'function') {
    const bytes = new TextEncoder().encode(text);
    const digest = await window.crypto.subtle.digest('SHA-256', bytes);
    const hex = [...new Uint8Array(digest)].map(byte => byte.toString(16).padStart(2, '0')).join('');
    return 'sha256:' + hex + ':' + text.length;
  }
  // Older WebViews may not expose WebCrypto. FNV-1a over every UTF-16 code
  // unit is a deterministic fallback; unlike the old sampler it cannot miss
  // an edit made between sampled characters.
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h = Math.imul(h ^ text.charCodeAt(i), 0x01000193) >>> 0;
  }
  return 'fnv1a:' + h.toString(36) + ':' + text.length;
}

let busy = false;
async function run(manual) {
  if (busy || typeof makeSnapshot !== 'function') return false;
  busy = true;
  const name = fileName();
  try {
    const snap = await makeSnapshot();
    const text = JSON.stringify(snap);
    // Never retry with makeSnapshot(false): that omits prescription files and
    // FD attachments and would incorrectly mark an incomplete snapshot as a
    // full backup. If a destination cannot handle the complete file, the
    // delivery error is reported and no success marker is written.
    // The snapshot stamps `at` with the current time, so fingerprinting the
    // whole text would change every run and defeat the dedupe. Compare the
    // stable data only, so unchanged data skips a redundant backup.
    const fp = await fingerprint(JSON.stringify(snap.tools));
    if (fp === cfg.lastHash && !manual) {
      cfg.last = Date.now();
      persist();
      return true;
    }
    const destination = kind();
    if (!manual && destination === 'download') {
      // A programmatic download gives no confirmation that the browser kept the
      // file, and Chrome/Edge drop repeated unattended downloads. Do not write a
      // success marker for a copy that may not exist: ask for one tap instead.
      status('Automatic backup needs the desktop or Android app. In a browser, press "Back up now" to download a copy.');
      return false;
    }
    const result = await deliver(destination, name, text);
    if (result === 'nofolder') {
      status('Automatic backup is on, but no sync folder is chosen. Press "Choose sync folder" and pick your Dropbox or Google Drive folder.');
      return false;
    }
    if (result === 'cancelled') {
      if (manual) status('Backup download was cancelled.');
      return false;
    }
    cfg.last = Date.now();
    cfg.lastHash = fp;
    persist();
    try { markBk(snap, snap.tools || {}); } catch (e) {}
    const where = destination === 'folder' ? 'sync folder' : destination === 'documents' ? 'Documents/Backups' : 'downloads';
    status('Backed up ' + name + ' to ' + where + (manual ? '' : ' (automatic).'));
    if (manual) toast('Backup saved: ' + name, 'ok');
    return true;
  } catch (e) {
    const msg = 'Automatic backup failed: ' + (e && e.message || e);
    status(msg);
    if (manual) toast(msg, 'err');
    return false;
  } finally {
    busy = false;
  }
}

/* ---- settings UI inside the Backup & restore dialog ---- */
async function refreshDir() {
  const label = $('abdir'), pick = $('abpick'), clear = $('abclear');
  if (!label) return;
  if (!hasDesktop()) {
    label.textContent = isAndroid()
      ? 'On Android, backups go to Documents/Backups automatically.'
      : 'In a browser, press "Back up now" to download a backup. Automatic backups need the desktop or Android app.';
    if (pick) pick.hidden = true;
    if (clear) clear.hidden = true;
    return;
  }
  try {
    const dir = await window.nepaliAutoBackup.dir();
    label.textContent = dir
      ? 'Sync folder: ' + dir + ' — keep this inside Dropbox or Google Drive and the cloud app uploads it.'
      : 'No sync folder chosen. Pick your Dropbox or Google Drive folder.';
  } catch (e) {
    label.textContent = 'Could not read the backup folder setting.';
  }
  if (pick) pick.hidden = false;
  if (clear) clear.hidden = false;
}

function initUI() {
  const on = $('abkon'), every = $('abevery'), dest = $('abdest');
  if (!on || !every || !dest) return;
  on.checked = !!cfg.on;
  every.value = String(INTERVALS.includes(cfg.every) ? cfg.every : 60);
  dest.value = ['auto', 'folder', 'download'].includes(cfg.dest) ? cfg.dest : 'auto';
  if (!canFolder()) dest.querySelector('option[value="folder"]').hidden = true;

  on.addEventListener('change', () => {
    cfg.on = on.checked;
    persist();
    if (cfg.on && kind() === 'folder') {
      window.nepaliAutoBackup.dir().then(dir => {
        if (!dir) status('Automatic backup is on. Choose your Dropbox or Google Drive sync folder to start.');
        refreshDir();
      }).catch(() => {});
    } else {
      status(cfg.on ? 'Automatic backup is on.' : 'Automatic backup is off.');
    }
  });
  every.addEventListener('change', () => { cfg.every = +every.value || 60; persist(); });
  dest.addEventListener('change', () => {
    cfg.dest = dest.value;
    persist();
    if (cfg.dest === 'folder') refreshDir();
  });
  const pick = $('abpick');
  if (pick) pick.addEventListener('click', async () => {
    pick.disabled = true;
    try {
      const dir = await window.nepaliAutoBackup.pickDir();
      status(dir ? 'Backups will be written to ' + dir : 'No folder chosen.');
    } catch (e) {
      status('Could not open the folder picker: ' + (e && e.message || e));
    } finally {
      pick.disabled = false;
      refreshDir();
    }
  });
  const clear = $('abclear');
  if (clear) clear.addEventListener('click', async () => {
    clear.disabled = true;
    try { await window.nepaliAutoBackup.clearDir(); status('Sync folder cleared.'); }
    catch (e) { status('Could not clear the folder: ' + (e && e.message || e)); }
    finally { clear.disabled = false; refreshDir(); }
  });
  const now = $('abnow');
  if (now) now.addEventListener('click', () => { now.disabled = true; run(true).finally(() => { now.disabled = false; }); });
  const open = $('bkopen');
  if (open) open.addEventListener('click', () => { refreshDir(); status(''); });
  refreshDir();
  if (cfg.on) status('Automatic backup is on every ' + (cfg.every >= 60 ? cfg.every / 60 + ' hour(s)' : cfg.every + ' min') + '.');
}

function tick() {
  // Nothing to do unattended in a plain browser: see the download guard in run().
  if (!cfg.on || busy || kind() === 'download') return;
  const every = INTERVALS.includes(cfg.every) ? cfg.every : 60;
  if (Date.now() - (cfg.last || 0) >= every * 60000) run(false);
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initUI);
} else {
  initUI();
}
setInterval(tick, TICK_MS);
setTimeout(tick, 15000); // first check shortly after load, not instantly
window.NepaliAutoBackup = {run, config: () => ({...cfg})};
})();
