// Full static audit of all tool HTML files.
const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');
const D = __dirname;
const files = fs.readdirSync(D).filter(f => f.endsWith('.html') && f !== 'Nepali_Tools_All_in_One.html');

let issues = 0;
const rep = (f, kind, msg) => { issues++; console.log(`  [${kind}] ${f}: ${msg}`); };

for (const f of files) {
  const fp = path.join(D, f);
  const s = fs.readFileSync(fp, 'utf8');
  console.log('==', f);

  // 1. Extract script blocks (no src) and syntax-check each
  const scriptRe = /<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/gi;
  let m, bi = 0, tmpFiles = [];
  while ((m = scriptRe.exec(s))) {
    const code = m[1];
    if (!code.trim()) continue;
    const tf = path.join(D, `_audit_tmp_${bi}.js`);
    fs.writeFileSync(tf, code);
    tmpFiles.push(tf);
    try {
      execSync(`node --check "${tf}"`, { stdio: 'pipe' });
    } catch (e) {
      rep(f, 'JS-SYNTAX', 'block ' + bi + ': ' + String(e.stderr).split('\n').slice(0, 4).join(' | '));
    }
    bi++;
  }
  tmpFiles.forEach(t => fs.unlinkSync(t));

  // 2. Dangerous literal closers inside script/style/textarea/title bodies
  const blocks = [
    ['script', /<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/gi],
    ['style', /<style[^>]*>([\s\S]*?)<\/style>/gi],
    ['textarea', /<textarea[^>]*>([\s\S]*?)<\/textarea>/gi],
    ['title', /<title[^>]*>([\s\S]*?)<\/title>/gi],
  ];
  for (const [tag, re] of blocks) {
    let mm;
    while ((mm = re.exec(s))) {
      const body = mm[1];
      const closeRe = new RegExp('</' + tag + '\\b', 'i');
      const idx = body.search(closeRe);
      if (idx >= 0) rep(f, 'EARLY-CLOSE', `<${tag}> body contains literal "</${tag}>" at offset ${mm.index}+${idx}`);
      // Live Server hazard: </body or </html inside JS string
      if (tag === 'script' && /<\/bo['"]?\s*\+?\s*['"]?dy|<\/html/i.test(body)) {
        // crude: literal </body or </html not part of tag
        const lit = body.match(/['"`][^'"`]*<\/(body|html)[^'"`]*['"`]/i);
        if (lit) rep(f, 'LS-INJECT', `script contains "</body|</html" inside string literal: ...${lit[0].slice(0, 60)}...`);
      }
    }
  }

  // 3. Duplicate id attributes in static HTML
  const idRe = /\bid=["']([^"']+)["']/g;
  const seen = {}, dups = {};
  while ((m = idRe.exec(s))) { seen[m[1]] = (seen[m[1]] || 0) + 1; if (seen[m[1]] === 2) dups[m[1]] = true; }
  const dupList = Object.keys(dups);
  if (dupList.length) rep(f, 'DUP-ID', dupList.slice(0, 10).join(', ') + (dupList.length > 10 ? ` (+${dupList.length - 10} more)` : ''));

  // 4. Tag balance for structural tags (rough: count open vs close)
  for (const t of ['div', 'table', 'select', 'form', 'ul', 'ol', 'script', 'style', 'dialog', 'button']) {
    const open = (s.match(new RegExp('<' + t + '(\\s|>)', 'gi')) || []).length;
    const close = (s.match(new RegExp('</' + t + '\\s*>', 'gi')) || []).length;
    const selfClose = (s.match(new RegExp('<' + t + '[^>]*/>', 'gi')) || []).length;
    // void-ish handled: button/div can't self-close meaningfully in HTML but count anyway
    if (open - selfClose !== close) rep(f, 'TAG-BALANCE', `<${t}> open=${open} close=${close} selfclose=${selfClose}`);
  }

  // 5. onclick handlers referencing functions — collect inline handler names and check defined
  const handlerRe = /on(?:click|change|input|submit|keydown|keyup)=["']([a-zA-Z_$][\w$]*)\s*\(/g;
  const calls = new Set();
  while ((m = handlerRe.exec(s))) calls.add(m[1]);
  const defined = new Set();
  const defRe = /(?:function\s+([a-zA-Z_$][\w$]*)|(?:const|let|var)\s+([a-zA-Z_$][\w$]*)\s*=\s*(?:async\s*)?(?:function|\())/g;
  while ((m = defRe.exec(s))) defined.add(m[1] || m[2]);
  const missing = [...calls].filter(c => !defined.has(c) && !['if','for','while','switch','return','alert','confirm','prompt','parseInt','parseFloat','isNaN','Number','String','Boolean','JSON','Math','Date','Array','Object','this','event'].includes(c));
  // window props assigned like window.foo=
  const winRe = /window\.([a-zA-Z_$][\w$]*)\s*=/g;
  while ((m = winRe.exec(s))) defined.add(m[1]);
  const stillMissing = missing.filter(c => !defined.has(c));
  if (stillMissing.length) rep(f, 'HANDLER?', 'handler names not obviously defined: ' + stillMissing.slice(0, 15).join(', '));
}
console.log('\nTotal issues:', issues);
