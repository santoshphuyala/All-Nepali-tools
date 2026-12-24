// Only embed the curated app files. Never point a native bundle at the checkout itself.
const fs = require('node:fs');
const path = require('node:path');
const files = require('../_sync.js');
const root = path.resolve(__dirname, '..');
const ui = path.join(root, 'dist', 'native-ui');
const skip = new Set(['Nepali_Tools_All_in_One.html', 'sw.js', 'bs_calendar_2000_2199.json']);
const shell = '<script src="np-shell.js"></script>';

fs.rmSync(ui, {recursive: true, force: true});
for (const name of files) {
  if (skip.has(name)) continue;
  const from = path.join(root, name);
  const to = path.join(ui, name);
  fs.mkdirSync(path.dirname(to), {recursive: true});
  if (name.endsWith('.html')) {
    // Let the host reserve space for status/navigation bars and the keyboard.
    const page = fs.readFileSync(from, 'utf8').replace('viewport-fit=cover', 'viewport-fit=contain');
    if (!page.includes(shell)) throw new Error(`Missing app shell in ${name}`);
    fs.writeFileSync(to, page.replace(shell, '<script src="native.js"></script>\n' + shell));
  } else {
    fs.copyFileSync(from, to);
  }
}
fs.copyFileSync(path.join(__dirname, 'bridge.js'), path.join(ui, 'native.js'));

// Fail the build if the dashboard references a local file that was not staged.
// A missing stylesheet or script otherwise ships silently and breaks the page.
const dashboard = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const missing = [...dashboard.matchAll(/(?:src|href)="([^"#?:]+)"/g)]
  .map(match => decodeURIComponent(match[1]))
  .filter(ref => !fs.existsSync(path.join(ui, ref)));
if (missing.length) throw new Error(`index.html references files missing from the native bundle: ${missing.join(', ')}`);
