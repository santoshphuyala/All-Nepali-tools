// Run with node --test. No browser or npm packages required.
const test = require('node:test');
const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const {execFileSync} = require('node:child_process');
const path = require('node:path');
const vm = require('node:vm');
const calendar = require('../bs_calendar_2000_2199.json');
const source = name => path.join(__dirname, '..', name);

const app = vm.createContext({});
app.window = app;
for (const file of ['bs_cal_data.js', '_qa.js']) {
  vm.runInContext(readFileSync(source(file), 'utf8'), app, {filename: file});
}
const {ad2bsCal, bsCal2ad, bsCalLens, bsCalToday, BS_CAL_DAY, QA} = app;

test('each BS day maps to a unique, consecutive AD date and back', () => {
  let time = Date.parse(calendar.meta.anchor_ad);
  assert.equal(ad2bsCal(time - BS_CAL_DAY), null);
  for (const [year, row] of Object.entries(calendar.years)) {
    assert.equal(time, Date.parse(row.first_baishakh_ad));
    assert.equal(+year <= app.BS_CAL_ATTESTED_END, row.tier === 'attested');
    for (const [i, days] of row.month_days.entries()) {
      for (let day = 1; day <= days; day++) {
        const bs = ad2bsCal(time);
        assert.deepEqual([bs.y, bs.m, bs.d], [+year, i + 1, day]);
        assert.equal(bsCal2ad(+year, i + 1, day), time);
        time += BS_CAL_DAY;
      }
      assert.equal(bsCal2ad(+year, i + 1, days + 1), null);
    }
  }
  assert.equal(ad2bsCal(time), null);
});

test('calendar corrections work in both directions without changing the default table', () => {
  const months = [32, ...bsCalLens(2082).slice(1)];
  const lengths = year => year === 2082 ? months : bsCalLens(year);
  const date = Date.parse('2025-05-15');
  assert.equal(bsCal2ad(2082, 1, 32, lengths), date);
  assert.equal(ad2bsCal(date, lengths).d, 32);
  assert.equal(bsCal2ad(2082, 2, 1, lengths), date + BS_CAL_DAY);
  assert.equal(bsCal2ad(2082, 1, 32), null);
  assert.equal(app.bsCalValidMonths([31.5, ...months.slice(1)]), false);
});

test('today follows midnight in Nepal, regardless of the device timezone', () => {
  const midnight = Date.parse('2026-12-11T18:15:00Z');
  assert.equal(bsCalToday(midnight - 1), Date.parse('2026-12-11'));
  assert.equal(bsCalToday(midnight), Date.parse('2026-12-12'));
});

test('quick entry handles Devanagari, currency grouping, tags and times', () => {
  const entry = QA.parse('भाडा रु. १,५०० मासिक भोलि १०:३० @बैंक #घर !h');
  assert.equal(entry.text, 'भाडा');
  assert.equal(entry.amount, 1500);
  assert.equal(entry.freq, 'monthly');
  assert.equal(entry.when, 'tomorrow');
  assert.equal(entry.time, '10:30');
  assert.equal(entry.mention, 'बैंक');
  assert.equal(entry.tags[0], 'घर');
  assert.equal(entry.prio, 'high');
});

test('quick entry keeps dates and times out of the amount', () => {
  assert.equal(QA.parse('taxi 150 +2d 09:30').amount, 150);
  assert.equal(QA.parse('Meeting 09:30 @2027-04-14').amount, null);
  assert.equal(QA.parse('Renew @NLIC @2027-04-14').when, '2027-04-14');
  assert.equal(QA.whenAD('2027-02-29'), '');
  assert.equal(QA.whenAD('2028-02-29'), '2028-02-29');
});

test('land measurement conversion rolls over boundary daam and dhur values cleanly', () => {
  const page = readFileSync(source('Nepali_Land_Measurement_Converter.html'), 'utf8');
  const script = page.match(/<script>([\s\S]*?)<\/script>/)[1];
  const start = script.indexOf('const SQFT_PER_ROPANI');
  const end = script.indexOf('const formatRAPDChain');
  const {sqFtToRAPD, sqFtToBKD} = new Function(script.slice(start, end) + '; return {sqFtToRAPD, sqFtToBKD};')();

  // 3.996 daam (85.4769375 sq.ft) rounds to 4.00 and must roll over to 1 paisa, not 4 daam
  const rapd = sqFtToRAPD(85.4769375);
  assert.equal(rapd.daam, 0);
  assert.equal(rapd.paisa, 1);

  // 19.996 dhur (3644.271 sq.ft) rounds to 20.00 and must roll over to 1 kattha, not 20 dhur
  const bkd = sqFtToBKD(3644.271);
  assert.equal(bkd.dhur, 0);
  assert.equal(bkd.kattha, 1);
});

test('the portable build matches the current dashboard, tools and assets', () => {
  execFileSync(process.execPath, [source('build_all_in_one.js'), '--check']);
});
