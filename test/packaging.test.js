// Consistency guards: the tool registry, the service worker, the native file
// allowlist and the version numbers must agree, and every page must parse.
// Run with node --test. No browser or npm packages required.
const test = require('node:test');
const assert = require('node:assert/strict');
const {readFileSync, existsSync, readdirSync} = require('node:fs');
const {execFileSync} = require('node:child_process');
const path = require('node:path');
const vm = require('node:vm');

const root = path.join(__dirname, '..');
const read = file => readFileSync(path.join(root, file), 'utf8');

const registry = [...read('index.html').matchAll(/^\s*\{id:'(\w+)'[^']*'[^\n]*?href:'([^']+\.html)'/gm)]
  .map(match => decodeURIComponent(match[2]));
const registryIds = [...read('index.html').matchAll(/^\s*\{id:'(\w+)'/gm)].map(match => match[1]);

function serviceWorkerLists() {
  const source = read('sw.js');
  const core = source.slice(source.indexOf('const CORE'), source.indexOf('const EXTRA'));
  const extra = source.slice(source.indexOf('const EXTRA'), source.indexOf('const local'));
  const paths = block => [...block.matchAll(/'([^']+)'/g)]
    .map(match => decodeURIComponent(match[1]))
    .filter(value => !value.startsWith('nepali-tools:'));
  return {core: paths(core), extra: paths(extra)};
}

test('the dashboard registry has one page per tool and no duplicates', () => {
  assert.ok(registry.length > 20, `expected the full tool list, saw ${registry.length}`);
  assert.equal(new Set(registry).size, registry.length);
  assert.equal(new Set(registryIds).size, registryIds.length);
  for (const page of registry) assert.ok(existsSync(path.join(root, page)), `${page} is missing`);
});

test('every registry page is precached and shipped in the native bundle', () => {
  const {core, extra} = serviceWorkerLists();
  const allowlist = require('../native/files.js');
  for (const page of registry) {
    assert.ok([...core, ...extra].includes(page), `${page} is not in sw.js CORE/EXTRA`);
    assert.ok(allowlist.includes(page), `${page} is not in native/files.js`);
  }
});

test('the service worker list only names real files and never overlaps', () => {
  const {core, extra} = serviceWorkerLists();
  assert.deepEqual(core.filter(name => extra.includes(name)), []);
  for (const name of [...core, ...extra]) {
    if (name === './') continue;
    assert.ok(existsSync(path.join(root, name)), `sw.js lists missing file ${name}`);
  }
});

test('the native allowlist has no stale or missing entries', () => {
  const allowlist = require('../native/files.js');
  assert.equal(new Set(allowlist).size, allowlist.length);
  for (const name of allowlist) assert.ok(existsSync(path.join(root, name)), `${name} is missing`);
  // The old _sync.js copy step wrote into these directories; nothing may bring them back.
  for (const legacy of ['android-build', 'desktop-tauri', '_backup']) {
    assert.ok(!read('native/files.js').includes(legacy), `${legacy} output paths are dead`);
  }
});

test('the version has a single source and both bundles follow it', () => {
  const pkg = require('../package.json');
  const tauri = require('../src-tauri/tauri.conf.json');
  const cargo = read('src-tauri/Cargo.toml');
  // Normalise line endings: a Windows checkout rewrites this file to CRLF.
  const cargoLock = read('src-tauri/Cargo.lock').replace(/\r\n/g, '\n');
  const gradle = read('android/app/build.gradle');

  assert.equal(tauri.version, pkg.version, 'tauri.conf.json version must match package.json');
  assert.equal(cargo.match(/^version = "([^"]+)"/m)[1], pkg.version, 'Cargo.toml version must match');
  assert.ok(cargoLock.includes(`name = "nepali-tools"\nversion = "${pkg.version}"`),
    'Cargo.lock entry must match package.json');
  assert.match(gradle, /versionName pkg\.version/);
  assert.match(gradle, /versionCode appVersionCode/, 'versionCode must be derived, not hand-written');
  assert.ok(!/versionCode \d+/.test(gradle), 'no literal versionCode may survive in build.gradle');
});

test('every page and shared script parses as JavaScript', () => {
  const shared = ['np-shell.js', 'dashboard.js', 'dashboard-features.js', 'dashboard-ai.js',
    'backup-auto.js', 'date-converter.js', 'bs_cal_data.js', '_qa.js', '_kpost.js', 'np-toast.js',
    'sw.js', 'build_all_in_one.js', 'cache-version.js', 'native/files.js', 'native/prepare.js'];
  for (const file of shared) {
    assert.doesNotThrow(() => new vm.Script(read(file), {filename: file}), `${file} does not parse`);
  }
  // The portable bundle inlines everything, so it is checked by its own build test.
  const pages = ['index.html', ...registry];
  for (const page of pages) {
    const html = read(page);
    const scripts = [...html.matchAll(/<script([^>]*)>([\s\S]*?)<\/script>/g)];
    scripts.forEach(([, attributes, body], index) => {
      if (/\bsrc=/.test(attributes) || /type="(text\/plain|application\/json|text\/template)"/.test(attributes)) return;
      assert.doesNotThrow(() => new vm.Script(body, {filename: `${page}#${index}`}),
        `${page} inline script ${index} does not parse`);
    });
  }
});

test('the service worker cache version matches the precached shell', () => {
  // Regenerated by `node cache-version.js`; this fails if a CORE file or sw.js
  // changed without it, so a stale offline shell can never ship.
  assert.doesNotThrow(() => execFileSync(process.execPath,
    [path.join(root, 'cache-version.js'), '--check'], {stdio: 'pipe'}));
});

test('generated and vendored files are marked so they are not diffed by hand', () => {
  const attributes = read('.gitattributes');
  assert.match(attributes, /Nepali_Tools_All_in_One\.html\s+-diff/);
});

test('the repository root keeps only expected stray directories', () => {
  // A leftover build directory at the root would be served by GitHub Pages.
  const stray = readdirSync(root).filter(name =>
    ['android-build', 'desktop-tauri', '_backup'].includes(name));
  assert.deepEqual(stray, []);
});
