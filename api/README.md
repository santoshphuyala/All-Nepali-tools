# Nepali Fonts REST API

Self-hosted REST endpoint for converting legacy Nepali font text (Preeti family) to
Unicode and back. Built from open-source conversion engines installed as dependencies —
no third-party source is vendored into this repository.

## Run

```bash
cd api
pip install -r requirements.txt
uvicorn server:app --host 127.0.0.1 --port 8099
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

## Notes

* `.txt` files must be UTF-8 (a UTF-8 BOM is accepted and stripped).
* The specified legacy font (default `Preeti`) is applied to DOCX and TXT input; invalid fonts are rejected.
* P2U input that mixes Devanagari with ASCII letters or legacy structural characters is rejected: separate the runs before conversion. Pure Devanagari passes through unchanged. This conservative rule also rejects Unicode mixed with English.
* Requests are limited to 5 MiB, text to 500,000 characters, and DOCX archives to 2,000 entries and 20 MiB expanded.
* The API has no authentication or built-in rate limiting and currently permits all CORS origins. Bind to localhost for local use; for network deployments use a trusted reverse proxy with authentication, HTTPS, rate and concurrency limits, and appropriate origin restrictions.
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

## Tests

```bash
python -m pip install -r api/requirements.txt pytest httpx
python -m pytest api/test_server.py
```
