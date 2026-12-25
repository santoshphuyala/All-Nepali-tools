# Nepali Fonts REST API

## Python-hosted full application shell

The repository now also includes `api/fullstack_app.py`, a FastAPI host that serves
the current dashboard and all local HTML/CSS/JS assets, plus a JSON-backup inspection
endpoint. The frontend tools remain browser-native so their current offline behavior
and interactive calculations are preserved during a gradual backend migration.

Run it from the repository root:

```bash
pip install -r api/requirements.txt
uvicorn api.fullstack_app:app --host 0.0.0.0 --port 8000
```

Open `/` for the dashboard, `/docs` for API documentation, and `/api/health` for a
health check. The host serves only the explicit browser-file allowlist and `assets/`;
repository source, tests, `.git`, and generated packages are not public static files.
`POST /api/backups/inspect` accepts multipart field `file` and validates
full-suite JSON backups (64 MiB limit), including the shape of recognized tool
sections. It does not apply/restore data server-side; restores stay client-side until a
deliberate persistence and account/security model is designed. The dashboard PIN is
only a local screen lock and does not encrypt backups.


Self-hosted REST endpoint for converting legacy Nepali font text (Preeti family) to
Unicode and back. Built from open-source conversion engines installed as dependencies —
no third-party source is vendored into this repository.

## Run

```bash
cd api
pip install -r requirements.txt
uvicorn server:app --host 0.0.0.0 --port 8099
```

Interactive docs: `http://localhost:8099/docs`

## Endpoints

| Method | Path            | Body / form                                              | Result                          |
|--------|-----------------|----------------------------------------------------------|---------------------------------|
| GET    | `/health`       | —                                                        | service + engine status         |
| GET    | `/fonts`        | —                                                        | supported fonts / engines       |
| POST   | `/detect`       | `{text}`                                                 | direction, font guess, n-grams  |
| POST   | `/convert`      | `{text, direction, font, engine}`                        | converted text (JSON)           |
| POST   | `/convert/file` | multipart `file` + `direction`, `font`, `engine`         | converted `.txt` / `.docx`      |

`direction`: `p2u` (legacy → Unicode) or `u2p` (Unicode → Preeti).
Text input is limited to 500,000 characters; larger requests answer `413` (not the
`422` schema error older builds returned). Downloads carry the original filename in
RFC 5987 `filename*`, so `बिल.docx` keeps its Nepali name instead of failing on the
latin-1 header encoding.
`font` (p2u only): `Preeti` (default), `Kantipur`, `Sagarmatha`, `PCS NEPALI`,
`FONTASY_HIMALI_TT`.
`engine`: `npttf2utf` (default — multi-font forward **and** reverse) or
`preeti_unicode` (alternate Preeti → Unicode engine).

### Examples

```bash
# Legacy Preeti -> Unicode
curl -s localhost:8099/convert -H 'content-type: application/json' \
  -d '{"text":"g]kfn"}'
# -> {"output":"नेपाल", ...}

# Unicode -> Preeti
curl -s localhost:8099/convert -H 'content-type: application/json' \
  -d '{"text":"नेपाल","direction":"u2p"}'
# -> {"output":"g]kfn", ...}

# Alternate engine
curl -s localhost:8099/convert -H 'content-type: application/json' \
  -d '{"text":"g]kfn","engine":"preeti_unicode"}'

# Direction / font detection
curl -s localhost:8099/detect -H 'content-type: application/json' \
  -d '{"text":"g]kfn k|lt sfof{"}'

# File conversion (UTF-8 .txt or .docx)
curl -s localhost:8099/convert/file -F file=@note.txt -F direction=p2u -o note-uni.txt
curl -s localhost:8099/convert/file -F file=@legacy.docx -F direction=p2u -o legacy-uni.docx
```

## Engines & sources

| Source | License | Role here |
|--------|---------|-----------|
| [casualsnek/npttf2utf](https://github.com/casualsnek/npttf2utf) | GPL-3.0 (its `preetimapper` MIT-derived) | Default engine: 5-font forward conversion, Unicode → Preeti reverse, `.txt`/`.docx` handlers with font auto-detection. Installed from PyPI as a dependency. |
| [diwaskunwar/preeti-unicode-converter](https://github.com/diwaskunwar/preeti-unicode-converter) | MIT | Alternate `engine=preeti_unicode` for Preeti → Unicode. |
| [Shuvayatra/preeti](https://github.com/Shuvayatra/preeti) (mirror of mapmeld/preeti) | CC-BY-NC-SA-4.0 | Cross-check reference for mapping tables (web-tool parity). |
| [sobitkarki1/preeti-unicode-pipeline](https://github.com/sobitkarki1/preeti-unicode-pipeline) | *no license file* | Detection heuristics (strong n-grams, line scoring) independently re-implemented from observations — **no code copied**. |
| [yarsa/unicode-preeti-converter](https://github.com/yarsa/unicode-preeti-converter) | GPL-3.0 | Repository contains no source code (README only) — nothing extracted. |
| [lipiconverter/lipiconverter.com](https://github.com/lipiconverter/lipiconverter.com) | — | Repository contains no source code (README + images only) — nothing extracted. |

Because `npttf2utf` is GPL-3.0, it is consumed as an **installed dependency** (PyPI);
its source is deliberately not copied into this repository.

## Tests

```bash
pip install -r api/requirements-dev.txt   # pinned fastapi/uvicorn + pytest/httpx
python -m pytest -q                       # from the repository root
```

`test/test_font_api.py` covers conversion, the size limits, the non-ASCII filename
download, the DOCX package checks and the CORS guard; `test/test_fullstack_api.py`
covers the shell and the backup inspector. Both run in CI on every pull request
(`.github/workflows/test.yml`).

Dependencies are pinned exactly: a conversion result, a size limit and a status code
must not change under a rebuild. Bump them deliberately and re-run the tests.

`NEPALI_FONT_DOCX_CONCURRENCY` (default `2`) caps how many documents are converted
at once. DOCX work runs off the event loop, so a large upload cannot stall other
requests.

## Optional automatic backup

`backup.py` zips this directory into `backups/` (or `NEPALI_BACKUP_DIR`) and keeps
the newest `NEPALI_BACKUP_KEEP` copies (default 30). Set `NEPALI_CLOUD_DIR` to a
Dropbox or Google Drive for desktop sync folder and each run also drops a copy
there — the cloud client uploads it automatically, no OAuth needed. Schedule it
with Task Scheduler or cron for unattended backups:

```bash
python backup.py
```

## Notes

* `.txt` files must be UTF-8 (a UTF-8 BOM is accepted and stripped).
* Cross-origin browser access is disabled by default. To allow specific dashboards,
  set `NEPALI_FONT_ALLOWED_ORIGINS` to a comma-separated list of exact origins (for
  example `https://tools.example.com`); `*` is rejected rather than silently opening
  the API to every website. JSON text inputs are limited to 500,000 characters.
* File uploads are limited to 10 MiB. DOCX packages are also checked before conversion:
  at most 10,000 members, 25 MiB per expanded member, 100 MiB total expanded size,
  and a maximum 200:1 expansion ratio for members larger than 1 MiB. Encrypted and
  malformed DOCX files are rejected.
* `.docx` font detection (`auto`) reads the fonts used inside the document; plain text
  defaults to `Preeti` unless `font` is given (text files carry no font metadata).
## Live cross-check vs the bundled web converter

Measured against `Nepali_Font_Converter_v4.html` (the repo's reference implementation,
117/117 on its own ground-truth suite) through this API:

| Direction | Agreement | Notes |
|-----------|-----------|-------|
| Preeti → Unicode (122 inputs) | **117/122** | 3 known `npttf2utf` gaps (`cltlly`, `¥`, `»`), 1 bare-`m` table gap, 1 leading-`:` case (the API's already-Unicode guard returns the input as-is while the web tool converts `:` as the स् key) |
| Unicode → Preeti (121 inputs) | **96/121** | Differences are mostly *dual-key* renderings that are all valid in the Preeti font (`B` vs `b\`, `em` vs `´`, `wd{` vs `w/\d`, `km` vs `m`, `«` vs `|`); plus 2 real gaps on the API side (literal `ः`, leading-`:`) where the web tool is authoritative |

The web converter remains the reference for Preeti; this API adds what it does not:
**Kantipur / Sagarmatha / PCS NEPALI / FONTASY_HIMALI_TT** input fonts, `.docx`
conversion with font auto-detection, direction/font detection, and a REST surface.
