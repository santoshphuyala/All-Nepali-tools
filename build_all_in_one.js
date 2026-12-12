// Regenerate Nepali_Tools_All_in_One.html with Node.js (no npm install).
const fs = require('node:fs');
const path = require('node:path');
// Normalize source newlines so Windows and Unix checkouts produce the same file.
const read = file => fs.readFileSync(path.join(__dirname, file), 'utf8').replace(/\r\n/g, '\n');
const index = read('index.html');
const registry = [...index.matchAll(/^\s*\{id:'(\w+)'[^\n]+?href:'([^']+\.html)'/gm)];
const ids = new Set(registry.map(([, id]) => id));
if (!ids.size || ids.size !== [...index.matchAll(/^\s*\{id:'/gm)].length) {
  throw new Error('Each TOOLS entry needs a unique id and an HTML href.');
}

const mime = {'.woff2': 'font/woff2', '.svg': 'image/svg+xml', '.webp': 'image/webp'};
function dataURI(file) {
  const type = mime[path.extname(file)];
  if (!type) throw new Error('Unknown asset: ' + file);
  const bytes = fs.readFileSync(path.join(__dirname, file));
  return `data:${type};base64,${bytes.toString('base64')}`;
}
function inline(file) {
  if (file.endsWith('.js')) {
    const script = read(file).replace(/<\/script/gi, '<\\/script');
    return `<script>/* ${file} */\n${script}\n</script>`;
  }
  const css = read(file).replace(/url\(['"]?(assets\/[\w.-]+)['"]?\)/g,
    (_, asset) => `url('${dataURI(asset)}')`);
  return `<style>/* ${file} */\n${css}\n</style>`;
}
// Deferred export libraries share one Blob URL per file. Keeping them separate
// also preserves the load order of jsPDF and its AutoTable plugin.
const libraries = {};
function embed(html, include) {
  return html
    .replace(/<link rel="(?:manifest|apple-touch-icon)"[^>]*>/g, '')
    .replace(/(?:href|src)="assets\/logo\.svg"/g, tag => tag.replace('assets/logo.svg', dataURI('assets/logo.svg')))
    .replace(/<link rel="stylesheet" href="([\w./-]+\.css)">/g, (_, file) => include(file))
    .replace(/<script defer src="(assets\/[\w.-]+\.js)"><\/script>/g, (_, file) => {
      libraries[file] ??= read(file);
      return `<!--np:${file}-->`;
    })
    .replace(/<script src="([\w./-]+\.js)"><\/script>/g, (_, file) => include(file));
}

// Store shared resources just once, rather than e.g. embedding both fonts
// another 18 times. Expand these markers before assigning the iframe srcdoc.
const shared = {};
function reference(file) {
  if (!shared[file]) shared[file] = inline(file);
  return `<!--np:${file}-->`;
}
const bundle = {};
for (const [, id, href] of registry) {
  const source = read(decodeURIComponent(href));
  if (!source.includes(`data-tool="${id}"`)) throw new Error('Tool ID mismatch for ' + href);
  // The portable viewer supplies the back button. Keep the empty mount point
  // for tools that append a Post to Kharcha checkbox after initialisation.
  const tool = source.replace(/<div class="np-top">.*?<\/div>/, '<div class="np-top"></div>');
  bundle[id] = embed(tool, reference);
}
const serialize = value => JSON.stringify(value).replace(/</g, '\\u003c');
const notices = fs.readdirSync(path.join(__dirname, 'assets')).filter(name => name.endsWith('-LICENSE.txt')).sort();
const licenses = ['NOTICE.txt', ...notices].map(name => `${name}\n${read('assets/' + name).trim()}`).join('\n\n');
const script = `<script type="text/plain" id="licenses">${licenses.replace(/[ \t]+$/gm, '')}</script>
<script>
window.TOOL_HTML=${serialize(bundle)};
(() => {
  const resources = ${serialize(shared)};
  window.NP_LIBS = {};
  for (const [file, source] of Object.entries(${serialize(libraries)})) {
    const url = URL.createObjectURL(new Blob([source], {type: 'text/javascript;charset=utf-8'}));
    window.NP_LIBS[file] = url;
    resources[file] = '<script defer src="' + url + '"><\\/script>';
  }
  for (const id of Object.keys(window.TOOL_HTML)) {
    window.TOOL_HTML[id] = window.TOOL_HTML[id].replace(/<!--np:(.*?)-->/g, (_, file) => resources[file]);
  }
})();
</script>`;
const marker = '<script>\n/* To add a new tool';
if (!index.includes(marker)) throw new Error('Tool registry not found in index.html');
const output = embed(index, inline).replace(marker, () => script + '\n' + marker);
const filename = 'Nepali_Tools_All_in_One.html';
if (process.argv.includes('--check')) {
  if (!fs.existsSync(path.join(__dirname, filename)) || read(filename) !== output) {
    throw new Error(`${filename} is out of date. Run node build_all_in_one.js to regenerate it.`);
  }
  console.log(`${filename} is up to date.`);
} else {
  fs.writeFileSync(path.join(__dirname, filename), output);
  console.log(`Built ${filename}: ${ids.size} tools, ${Math.round(Buffer.byteLength(output) / 1024)} KB`);
}
