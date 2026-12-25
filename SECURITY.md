# Security

## What this app does and does not protect

Nepali Tools is an offline-first, browser-stored application. Understanding the
storage model is the whole of its security model:

- **Records are not encrypted.** Tool data lives in `localStorage` and `IndexedDB`
  on the device, in plain text. Anyone with access to the unlocked device, the
  browser profile, or a synced browser account can read it.
- **The dashboard PIN and the per-tool PINs are screen locks, not encryption.**
  They hide the interface. They do not encrypt data, and they do not protect
  against someone who opens the page source, the browser dev tools, or the
  underlying storage. The dashboard PIN is stored as a PBKDF2-SHA-256 hash
  (600,000 iterations); the Bank calculator stores a salted-in-name-only SHA-256 of
  its 4-12 digit PIN for its own screen lock.
- **PINs are never part of a backup.** JSON and Excel exports exclude Kharcha's
  passcode and the Bank calculator's PIN, and restoring a backup leaves the PIN
  already set on that device untouched (`test/backup-privacy.test.js`).
- **Backups are plain files.** A JSON or Excel backup contains your records
  unencrypted. Store it somewhere you trust; treat it like a bank statement.
- **Nothing leaves the device by default.** No tool calls a network service at
  runtime. The Python API (`api/`) is optional and self-hosted.

## Reporting a vulnerability

Open a private report through GitHub's **Security → Report a vulnerability** form
on this repository rather than a public issue, especially for anything involving
data exposure, backup contents, the file-handling API, or the PIN screens. Please
include the tool or file, the steps, and what you expected to happen.

There is no formal SLA. This is a personal project maintained in spare time;
expect an acknowledgement within a couple of weeks.

## Scope notes

- The bundled third-party files in `assets/` (fonts, SheetJS, jsPDF, Lucide) are
  upstream builds; report issues there as well as here. Licences are listed in
  `assets/NOTICE.txt`.
- The font-conversion API installs `npttf2utf` (GPL-3.0) as a dependency rather
  than vendoring it. Its upload limits, DOCX package checks and CORS allowlist live
  in `api/server.py` and are covered by `test/test_font_api.py`.
