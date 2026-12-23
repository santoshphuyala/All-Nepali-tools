// Nepali/English Typing Practice: registry wiring, offline safety, layout
// tables, Preeti drift-guard against the converter, and content coverage.
// Run with node --test; no browser required.
const test = require('node:test');
const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const {execFileSync} = require('node:child_process');
const path = require('node:path');
const source = name => path.join(__dirname, '..', name);
const read = name => readFileSync(source(name), 'utf8').replace(/\r\n?/g, '\n');

const page = read('Nepali_Typing_Practice.html');
const script = [...page.matchAll(/<script>([\s\S]*?)<\/script>/g)].pop()[1];
const converter = read('Nepali_Font_Converter_v4.html');

function parseConst(text, name, opener, closer) {
  const decl = text.indexOf('const ' + name);
  assert.notEqual(decl, -1, name + ' not found');
  const at = text.indexOf(opener, decl);
  assert.notEqual(at, -1, name + ' opener not found');
  const end = text.indexOf(closer, at);
  assert.notEqual(end, -1, name + ' terminator not found');
  const literal = text.slice(at, end + closer.length);
  return eval('(' + literal.replace(/;$/, '') + ')');
}
const pageConst = (name, opener, closer) => parseConst(script, name, opener, closer);

// The English layout is derived at runtime from ROWS + SHIFTS; rebuild it here
// exactly as the page does so the checks see the same map.
function layoutsWithEnglish() {
  const KEYMAP = pageConst('KEYMAP', '{', '};');
  const ROWS = pageConst('ROWS', '[', '];');
  const SHIFTS = pageConst('SHIFTS', '{', '};');
  const m = {};
  for (const row of ROWS) for (const k of row) if (k !== ' ') m[k] = k;
  for (const [base, shifted] of Object.entries(SHIFTS)) if (m[base]) m[shifted] = shifted;
  for (const l of 'abcdefghijklmnopqrstuvwxyz') m[l.toUpperCase()] = l.toUpperCase();
  KEYMAP.english = m;
  // Preeti map: built by the page's own engine block.
  const {P: PREETI, preeti} = pagePreetiEngine();
  KEYMAP.preeti = preeti;
  return {KEYMAP, ROWS, SHIFTS, PREETI};
}

// Evaluate the page's embedded Preeti engine, its aliases and its keycap map.
function pagePreetiEngine() {
  const start = script.indexOf('const ENGINE = (() => {');
  assert.notEqual(start, -1, 'Preeti engine block missing');
  const end = script.indexOf('const rev =', start);
  assert.notEqual(end, -1, 'Preeti engine terminator missing');
  return new Function('KEYMAP', script.slice(start, end) +
    '; return {p2u: preetiP2u, u2p: preetiU2p, P: PREETI, preeti: KEYMAP.preeti};')({});
}

// The stretch of the converter that the typing page copies.
function engineSource(text, endmark) {
  const leg = text.match(/^const LEG=.*$/m);
  assert.ok(leg, 'LEG line missing');
  const start = text.indexOf('/* Preeti -> Unicode.');
  assert.notEqual(start, -1, 'engine start missing');
  const end = text.indexOf(endmark, start);
  assert.notEqual(end, -1, 'engine end missing');
  return leg[0] + '\n' + text.slice(start, end);
}

test('the dashboard registers the typing practice page and the build can inline it', () => {
  const index = read('index.html');
  const entry = index.match(/\{id:'typing',[^\n]*href:'([^']+\.html)'/);
  assert.ok(entry, 'typing entry missing from TOOLS');
  assert.equal(decodeURIComponent(entry[1]), 'Nepali_Typing_Practice.html');
  assert.match(page, /data-tool="typing"/);
  assert.match(page, /<script src="np-shell\.js"><\/script>/);
  assert.match(index, /<symbol id="i-keyboard"/, 'dashboard icon symbol missing');
  execFileSync(process.execPath, [source('build_all_in_one.js'), '--check']);
});

test('the typing page loads no external resources', () => {
  const refs = [...page.matchAll(/(?:src|href)="([^"]+)"/g)].map(m => m[1]);
  const external = refs.filter(ref => /^(https?:)?\/\//.test(ref));
  assert.deepEqual(external, []);
  for (const ref of refs) {
    if (/^(index\.html|#)/.test(ref)) continue;
    assert.ok(!ref.startsWith('http'), ref);
  }
});

test('all four keyboard layouts are complete, conflict-free key maps', () => {
  const {KEYMAP, SHIFTS} = layoutsWithEnglish();
  for (const name of ['romanized', 'traditional', 'english']) {
    const map = KEYMAP[name];
    assert.ok(map, name + ' layout missing');
    const keys = Object.keys(map);
    assert.ok(keys.length >= 75, name + ' has only ' + keys.length + ' keys');
    const outputs = Object.values(map);
    assert.equal(new Set(outputs).size, outputs.length, name + ' has duplicate outputs (ambiguous hints)');
    for (const [k, v] of Object.entries(map)) {
      assert.equal(typeof v, 'string');
      assert.ok(v.length > 0, name + ' key ' + k + ' is empty');
    }
  }
  // Preeti carries the converter's full table (incl. non-ASCII glyph keys);
  // the printable-ASCII subset backs the keycaps and must stay unambiguous.
  const preeti = KEYMAP.preeti;
  assert.ok(Object.keys(preeti).length >= 100, 'preeti has only ' + Object.keys(preeti).length + ' keys');
  const ascii = Object.entries(preeti).filter(([k]) => k.length === 1 && k.charCodeAt(0) >= 0x20 && k.charCodeAt(0) <= 0x7e);
  assert.ok(ascii.length >= 85, 'preeti ascii keys: ' + ascii.length);
  const asciiOut = ascii.map(([, v]) => v);
  assert.equal(new Set(asciiOut).size, asciiOut.length, 'preeti ascii keys have duplicate outputs');
  assert.equal(Object.keys(SHIFTS).length, 21);
  assert.doesNotMatch(Object.values(preeti).join(''), /[\uE000-\uF8FF]/, 'preeti keycap shows an internal marker');
});

test('every practice character is typable in its layout', () => {
  const {KEYMAP} = layoutsWithEnglish();
  const LESSONS = pageConst('LESSONS', '[', '];');
  const WORDS = pageConst('WORDS', '[', '];');
  const LINES = pageConst('LINES', '[', '];');
  const EN_LESSONS = pageConst('EN_LESSONS', '[', '];');
  const EN_WORDS = pageConst('EN_WORDS', '[', '];');
  const EN_LINES = pageConst('EN_LINES', '[', '];');

  assert.ok(LESSONS.length >= 10, 'expected at least 10 Nepali lessons');
  assert.equal(new Set(WORDS).size, WORDS.length, 'duplicate Nepali practice words');
  assert.ok(WORDS.length >= 100, 'expected at least 100 Nepali words');
  assert.ok(LINES.length >= 16, 'expected at least 16 Nepali lines');
  assert.ok(EN_LESSONS.length >= 8, 'expected at least 8 English lessons');
  assert.equal(new Set(EN_WORDS).size, EN_WORDS.length, 'duplicate English practice words');
  assert.ok(EN_WORDS.length >= 100, 'expected at least 100 English words');
  assert.ok(EN_LINES.length >= 16, 'expected at least 16 English lines');
  for (const lesson of [...LESSONS, ...EN_LESSONS]) {
    assert.ok(lesson.title && lesson.lines.length >= 4, 'lesson needs a title and 4+ lines');
  }

  const neContent = [...LESSONS.flatMap(l => l.lines), ...WORDS, ...LINES].join('');
  const enContent = [...EN_LESSONS.flatMap(l => l.lines), ...EN_WORDS, ...EN_LINES].join('');
  const coverage = (content, map, name) => {
    const produced = new Set(Object.values(map));
    const missing = [...new Set(Array.from(content))].filter(ch =>
      !produced.has(ch) && !/^[\x20-\x7E]$/.test(ch));
    assert.deepEqual(missing, [], name + ' cannot type: ' + missing.join(' '));
  };
  coverage(neContent, KEYMAP.romanized, 'romanized');
  coverage(neContent, KEYMAP.traditional, 'traditional');
  coverage(enContent, KEYMAP.english, 'english');

  // Preeti coverage is behavioural: every grapheme must round-trip through the
  // embedded u2p (unicode -> keys) and p2u (keys -> unicode).
  const engine = pagePreetiEngine();
  const segmenter = new Intl.Segmenter('ne', {granularity: 'grapheme'});
  let graphemes = 0;
  for (const line of LESSONS.flatMap(l => l.lines).concat(WORDS, LINES)) {
    for (const {segment: g} of segmenter.segment(line)) {
      graphemes++;
      const keys = engine.u2p(g);
      assert.ok(keys, 'u2p produced no keys for ' + g);
      assert.equal(engine.p2u(keys), g, 'preeti round-trip failed for ' + g + ' via ' + JSON.stringify(keys));
    }
  }
  assert.ok(graphemes > 1000, 'expected 1000+ Nepali graphemes, got ' + graphemes);

  // ASCII that a layout rebinds (e.g. Traditional's ':' -> ट्ठ) must not
  // appear in content practised with that layout.
  const rebindCheck = (content, names) => {
    const ascii = [...new Set(Array.from(content).filter(ch => /^[\x20-\x7E]$/.test(ch)))];
    for (const ch of ascii) {
      for (const name of names) {
        const map = KEYMAP[name];
        if (map[ch] && map[ch] !== ch) {
          assert.fail(name + ' rebinds ASCII ' + JSON.stringify(ch) + ' to ' + map[ch] +
            '; it cannot be typed in that layout');
        }
      }
    }
  };
  rebindCheck(neContent, ['romanized', 'traditional']);
  rebindCheck(enContent, ['english']);
});

test('the embedded Preeti engine matches the converter exactly (drift guard)', () => {
  const copy = engineSource(converter, '\n/* pipeline + fixes */');
  assert.equal(engineSource(script, '\n/* end of the converter engine */'), copy,
    'the typing page engine drifted from the converter');
  const {p2u, u2p} = pagePreetiEngine();
  // An i-kar typed before or after the last consonant stays on it.
  assert.equal(p2u('kl'), 'पि');
  assert.equal(p2u('lk'), 'पि');
  assert.equal(p2u(u2p('किताब')), 'किताब');
});

test('the converter typing guide embeds the Preeti keyboard map', () => {
  assert.match(converter, /kbdHTML\(P,'Preeti keyboard map'\)/, 'converter guide lacks the keycap map');
  assert.match(converter, /function kbdHTML\(/, 'converter lacks kbdHTML');
  const convShifts = parseConst(converter, 'SHIFTS', '{', '};');
  const pageShifts = pageConst('SHIFTS', '{', '};');
  assert.deepEqual(convShifts, pageShifts, 'converter SHIFTS drifted from typing SHIFTS');
});

test('the converter guide has a Preeti/Unicode dropdown with the Traditional table', () => {
  assert.match(converter, /id="gmode"/, 'guide lacks the mode dropdown');
  assert.match(converter, /value="uni"/, 'dropdown lacks the Unicode option');
  assert.match(converter, /id="guni"/, 'guide lacks the Unicode panel');
  const convTrad = parseConst(converter, 'UTRAD', '{', '};');
  const pageTrad = pageConst('KEYMAP', '{', '};').traditional;
  assert.deepEqual(convTrad, pageTrad, 'converter UTRAD drifted from typing KEYMAP.traditional');
  assert.match(converter, /function tkey\(/, 'converter lacks tkey');
});

test('the practice script is valid JavaScript', () => {
  assert.doesNotThrow(() => new Function(script));
});
