# Contributing

The tools are plain HTML, CSS and JavaScript. There is no bundler, no framework
build step and no runtime dependency install: open `index.html` in a browser and
it works. Please keep it that way.

## Before you start

```sh
npm ci --ignore-scripts   # dev tooling only (Tauri/Capacitor CLIs), never used at runtime
npm test                  # 52+ Node tests, no browser needed
```

Python API tests need their own environment:

```sh
pip install -r api/requirements-dev.txt
python -m pytest -q
```

Every push to `main` and every pull request runs both suites (`.github/workflows/test.yml`).
Native installer builds are separate and manual for web-only changes - see `NATIVE.md`.

## Adding a tool

A tool is one self-contained `.html` file plus four registrations. The packaging
test (`test/packaging.test.js`) fails if you miss one, so run `npm test` before
opening a pull request.

1. **Create the page.** Put `<html data-tool="myid">` on the root element - the
   all-in-one build matches tools by that attribute. Load shared helpers the same
   way the other pages do:

   ```html
   <script src="np-shell.js"></script>          <!-- theme, PIN lock, credit line -->
   ```

2. **Register it in the dashboard**, in the `TOOLS` array in `index.html`:

   ```js
   {id:'myid',title:'My Tool',cat:'Money',icon:'calculator',color:'green',href:'My_Tool.html',
    desc:'One sentence.',tags:'search keywords खोज्ने शब्द'},
   ```

   `id` must be unique and `href` must be the real filename. Title Case filenames
   with underscores are the convention; spaces in a filename force `%20` encoding
   through the service worker, the native allowlist and the API, so avoid them in
   new files.

3. **Add it to the offline cache**, `EXTRA` in `sw.js`, URL-encoded the same way
   as the existing entries.

4. **Add it to the native allowlist**, `native/files.js`. Without this the page is
   missing from the Android APK and the Windows app.

5. **Rebuild the portable single file** if you touched any shared file
   (`index.html`, `np-shell.js`, `_qa.js`, `_kpost.js`, a CSS file or any tool page
   that the bundle inlines):

   ```sh
   node build_all_in_one.js
   ```

   `npm test` runs the same build with `--check` and fails if the committed
   `Nepali_Tools_All_in_One.html` is stale. That file is generated: never edit it
   by hand, and expect it to show a large diff when shared UI changes.

The service-worker cache version is generated, not typed. After changing `sw.js`
or any file in its `CORE` list, run:

```sh
node cache-version.js          # rewrites the VERSION line from a hash of the shell
```

`npm test` runs the same script with `--check` and fails if it is stale. Tool pages
are network-first, so they refresh on the next online visit without a version bump.

## Smart entry

`_qa.js` gives every tool that calls `QA.wire()` two behaviours for free, so do
not hand-roll them in a page:

- **Last entry:** a form is remembered by the ids of its fields after a save, and
  the next blank form of the same shape is filled from it, with a `Last` button to
  fill on demand. Dates, times, PINs, passwords, file pickers and record ids are
  never replayed — never move one of those into the remembered set.
- **Duplicate prompt:** saving the same values twice asks before the second save.
  When the answer is no, the page's own handler is never reached.

A page that genuinely needs neither passes `smart: false` to `QA.wire()`.

## House rules

- **No external URLs at runtime.** Fonts, icons, PDF and Excel libraries are
  bundled in `assets/`. A page that fetches from a CDN breaks the offline promise
  and the typing-page test fails on it.
- **Escape user text before it reaches `innerHTML`.** Each page has a local `esc()`
  helper; keep it next to the markup that uses it. Prefer `textContent`.
- **Store dates as AD ISO strings** (`YYYY-MM-DD`) and convert for BS at the edges.
  The BS helpers in `bs_cal_data.js` cover 2000-2199 BS; the attested range ends at
  `BS_CAL_ATTESTED_END` and later years are projections.
- **Never put a credential in a backup.** Kharcha's passcode and the Bank
  calculator's PIN are device-local screen locks; JSON and Excel exports exclude
  them (see `khOptions()` and `BANK_EXPORT_FIELDS` in `index.html`) and a restore
  never overwrites them. `test/backup-privacy.test.js` enforces this.
- **Keep dependencies at zero for the web app.** A new npm package needs a real
  justification; the tests must keep running with `node --test` and no install.
- **Version numbers come from `package.json`.** `src-tauri/Cargo.toml`,
  `src-tauri/tauri.conf.json` and the Android `versionName`/`versionCode` follow it,
  and `test/packaging.test.js` fails if they drift. Bump only `package.json`.

## Data and privacy changes

Anything that stores user records must be reachable from the dashboard backup
(`makeSnapshot` in `index.html`) and restorable (`applyTool`), with a matching
`ROWS` entry, `VAL` entry and `DESC` summary. `test/backup-privacy.test.js` checks
that `ROWS` and `VAL` list the same sections. If you add a section, also extend
`LIST_FIELDS`/`DICT_FIELDS` in `api/backup_validation.py` so the upload inspector
accepts it.

## Reporting security issues

See `SECURITY.md`. Please do not open a public issue for a data-exposure problem.
