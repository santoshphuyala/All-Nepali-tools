// The web suite has no native dependencies. Exercise the staged bridge at its
// JSON boundary; compilation, signing and platform checks run in native.yml.
const test = require('node:test');
const assert = require('node:assert/strict');
const {execFileSync} = require('node:child_process');
const {readFileSync, readdirSync} = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.resolve(__dirname, '..');
const read = file => readFileSync(path.join(root, file), 'utf8');

test('the embedded UI contains every dashboard tool, without the repository or service worker', () => {
  execFileSync(process.execPath, [path.join(root, 'native/prepare.js')]);
  const ui = path.resolve(root, 'src-tauri', require('../src-tauri/tauri.conf.json').build.frontendDist);
  const mobile = require('../capacitor.config.json');
  assert.equal(path.resolve(root, mobile.webDir), ui);
  assert(!mobile.server?.url, 'offline release must not use a development server');
  const entries = readdirSync(ui);
  const tools = [...read('index.html').matchAll(/^\s*\{id:'\w+'.*?href:'([^']+\.html)'/gm)]
    .map(match => decodeURIComponent(match[1]));
  const registered = [...read('index.html').matchAll(/^\s*\{id:'\w+'/gm)];
  assert.equal(tools.length, registered.length, 'every registered tool needs a page');
  const pages = ['index.html', ...tools];
  assert.deepEqual(entries.filter(name => name.endsWith('.html')).sort(), pages.sort());
  for (const page of pages) {
    const html = readFileSync(path.join(ui, page), 'utf8');
    assert.match(html, /<script src="native\.js"><\/script>\s*<script src="np-shell\.js">/);
  }
  for (const name of ['native.js', 'assets', 'dashboard.js', 'bs_cal_data.js']) assert(entries.includes(name));
  for (const name of ['sw.js', 'NepaliTools-debug.apk', 'src-tauri', 'node_modules', 'package.json', '.git']) {
    assert(!entries.includes(name));
  }
});

function loadBridge(platform) {
  const calls = [];
  const listeners = {};
  let acceptSave = true, startup = false;
  const api = {
    core: {
      invoke: async (name, args) => {
        calls.push([name, args]);
        if (name === 'save_export') return acceptSave;
        if (name === 'start_with_windows') {
          if (args.enabled !== null) startup = args.enabled;
          return startup;
        }
      }
    },
    event: {listen: async (name, handler) => { listeners[name] = handler; }}
  };
  // Use the real Blob bytes and emulate FileReader's data URL result in Node.
  class FileReader {
    async readAsDataURL(blob) {
      const bytes = Buffer.from(await blob.arrayBuffer());
      this.result = 'data:application/octet-stream;base64,' + bytes.toString('base64');
      this.onload();
    }
  }
  const window = platform === 'Android' ? {
    Capacitor: {
      getPlatform: () => 'android', isNativePlatform: () => true,
      Plugins: {
        App: {
          addListener: (name, handler) => { listeners[name] = handler; },
          minimizeApp: () => calls.push(['minimize'])
        },
        NepaliFiles: {
          async open() { calls.push(['NepaliFiles.open']); return {selected: true, filename: 'backup.json', bytes: 2, payload: 'e30='}; },
          async save(args) {
            calls.push(['NepaliFiles.save', args]);
            return {saved: acceptSave};
          }
        }
      }
    }
  } : {__TAURI__: api};
  const document = {
    addEventListener() {}, documentElement: {dataset: {}},
    querySelector: () => null
  };
  vm.runInNewContext(read('native/bridge.js'), {
    window, navigator: {userAgent: platform}, document,
    history: {back: () => calls.push(['back'])},
    location: {replace: path => calls.push(['replace', path])},
    Blob, FileReader, HTMLAnchorElement: class {}
  });
  return {window, calls, listeners, document, cancel: () => { acceptSave = false; }};
}

test('startup is opt-in and the Windows tray controls stay off Android', async () => {
  assert.equal(loadBridge('Android').window.nepaliDesktop, undefined);
  const {window, calls, listeners} = loadBridge('Windows NT 10.0');
  const desktop = window.nepaliDesktop;
  assert.equal(calls.length, 0);
  assert.equal(await desktop.getStartWithWindows(), false);
  assert.equal(calls[0][1].enabled, null);
  assert.equal(await desktop.setStartWithWindows(true), true);
  assert.equal(await desktop.getStartWithWindows(), true);
  assert.equal(await desktop.setStartWithWindows(false), false);
  let checked;
  await desktop.onStartupChange(on => { checked = on; });
  listeners['startup-changed']({payload: true});
  assert.equal(checked, true);
  await desktop.minimizeToTray();
  await desktop.quit();
  assert.deepEqual(calls.slice(-2).map(([name]) => name), ['minimize_to_tray', 'quit_app']);
});

test('Android backup import uses a native document picker and returns bytes with metadata', async () => {
  const {window, calls} = loadBridge('Android');
  assert.deepEqual(await window.nepaliFiles.open(), {
    selected: true, filename: 'backup.json', bytes: 2, payload: 'e30='
  });
  assert.deepEqual(calls, [['NepaliFiles.open']]);
  const java = read('android/app/src/main/java/com/nepalitools/app/NepaliFiles.java');
  assert.match(java, /ACTION_OPEN_DOCUMENT/);
  assert.match(java, /MAX_IMPORT_BYTES/);
  assert.match(java, /\.put\("bytes", total\)/);
  assert.match(read('index.html'), /bytes\.byteLength!==picked\.bytes/);
});

test('native exports preserve Unicode and binary data and never report a cancelled backup as saved', async () => {
  const {window, calls, cancel} = loadBridge('Android');
  const downloads = await window.claude.use('downloads');
  const bytes = [0, 1, 127, 128, 255];
  for (const data of ['खर्च रु. १२०', bytes, new Uint8Array(bytes), new Blob([new Uint8Array(bytes)])]) {
    const result = await downloads.save({filename: '../report:१', data});
    assert.equal(result.status, 'saved');
    const [name, args] = calls.at(-1);
    assert.equal(name, 'NepaliFiles.save');
    assert.equal(args.filename, '.._report_१');
    assert.deepEqual(Buffer.from(args.payload, 'base64'), Buffer.from(typeof data === 'string' ? data : bytes));
  }
  cancel();
  await assert.rejects(downloads.save({filename: 'safety.json', data: '{}'}), {code: 'declined'});
  assert.equal(calls.length, 5);
});

test('Capacitor Back closes a modal, returns from tools and backgrounds the dashboard without bypassing a PIN', () => {
  const {listeners, calls, document} = loadBridge('Android');
  const back = () => listeners.backButton({canGoBack: true});
  back();
  document.documentElement.dataset.tool = 'calendar';
  back();
  listeners.backButton({canGoBack: false});
  document.querySelector = () => ({requestClose: () => calls.push(['close'])});
  back();
  document.querySelector = () => ({id: 'np-lock'});
  back();
  assert.deepEqual(calls, [['minimize'], ['back'], ['replace', 'index.html'], ['close'], ['minimize']]);
});

test('Windows exports still use the Tauri picker', async () => {
  const {window, calls, cancel} = loadBridge('Windows NT 10.0');
  assert.equal(await window.nepaliFiles.save('data.csv', 'abc'), true);
  assert.equal(calls[0][0], 'save_export');
  assert.equal(calls[0][1].payload, 'YWJj');
  cancel();
  assert.equal(await window.nepaliFiles.save('data.csv', 'abc'), false);
});
