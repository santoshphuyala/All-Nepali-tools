# -*- coding: utf-8 -*-
"""
Nepali Fonts REST API
=====================

Self-hosted REST endpoint for legacy Nepali font (Preeti family) <-> Unicode conversion,
built from these open-source engines (installed as dependencies — no source vendored):

* ``npttf2utf`` (casualsnek/npttf2utf, GPL-3.0) — multi-font forward conversion for
  Preeti, Kantipur, Sagarmatha, PCS NEPALI and FONTASY_HIMALI_TT, plus a Unicode ->
  Preeti reverse engine (its preetimapper is derived from globalpolicy/UnicodeToPreeti, MIT).
* ``preeti-unicode-converter`` (diwaskunwar, MIT) — alternate Preeti -> Unicode engine.
* Detection heuristics (strong legacy n-grams, bracket-character scoring, direction
  guessing) are independently re-implemented — ideas drawn from
  sobitkarki1/preeti-unicode-pipeline (that repository ships no license file, so no
  code is copied from it).

Run:
    pip install -r api/requirements.txt
    uvicorn server:app --host 127.0.0.1 --port 8099    # from the api/ directory

Endpoints
---------
GET  /health        service + engine status
GET  /fonts         supported legacy font names
POST /detect        {text} -> direction / font / n-gram heuristics
POST /convert       {text, direction: "p2u"|"u2p", font, engine}
POST /convert/file  multipart file (.txt / .docx) -> converted download
"""

from __future__ import annotations

import os
import io
import zipfile
from urllib.parse import quote
import re
import tempfile
from typing import Optional

from fastapi import FastAPI, File, Form, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse, Response
from starlette.concurrency import run_in_threadpool
from pydantic import BaseModel, Field

import npttf2utf
from npttf2utf import DocxHandler, FontMapper, TxtHandler

MAP_JSON = os.path.join(os.path.dirname(npttf2utf.__file__), "map.json")

app = FastAPI(
    title="Nepali Fonts REST API",
    version="1.0.0",
    description="Preeti-family legacy font <-> Unicode conversion service.",
)
# Bound the entire HTTP request before multipart parsing, including chunked uploads.
MAX_REQUEST_BYTES = 5 * 1024 * 1024
MAX_TEXT_CHARS = 500_000
MAX_DOCX_EXPANDED = 20 * 1024 * 1024
MAX_DOCX_ENTRIES = 2000


class RequestSizeLimit:
    def __init__(self, app):
        self.app = app

    async def __call__(self, scope, receive, send):
        if scope["type"] != "http":
            return await self.app(scope, receive, send)
        chunks, size = [], 0
        while True:
            message = await receive()
            if message["type"] != "http.request":
                return
            chunk = message.get("body", b"")
            size += len(chunk)
            if size > MAX_REQUEST_BYTES:
                return await JSONResponse({"detail": "request too large"}, status_code=413)(scope, receive, send)
            chunks.append(chunk)
            if not message.get("more_body", False):
                break
        body = b"".join(chunks)
        delivered = False

        async def replay():
            nonlocal delivered
            if not delivered:
                delivered = True
                return {"type": "http.request", "body": body, "more_body": False}
            return await receive()

        await self.app(scope, replay, send)


app.add_middleware(RequestSizeLimit)
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)

_mapper: Optional[FontMapper] = None
_txt: Optional[TxtHandler] = None
_docx: Optional[DocxHandler] = None


def get_mapper() -> FontMapper:
    global _mapper
    if _mapper is None:
        _mapper = FontMapper(MAP_JSON)
    return _mapper


def get_txt() -> TxtHandler:
    global _txt
    if _txt is None:
        _txt = TxtHandler(MAP_JSON)
    return _txt


def get_docx() -> DocxHandler:
    global _docx
    if _docx is None:
        _docx = DocxHandler(MAP_JSON)
    return _docx


# --------------------------------------------------------------------------- #
# Detection heuristics (independently implemented; no code copied from any
# pipeline repository). Strong n-grams are high-frequency legacy-font words.
# --------------------------------------------------------------------------- #
STRONG_NGRAMS = (
    "g]kfn", "g]kf]", "dfhUd", "s+u", ";DaGwL", "sfof{", "vf]Ng]",
    "k|i6", "lgb{", ";+:yf", "cjl:yt", "k|j4{g", "pmhf{", "l;+rfO",
    "dGqfno", 'nfu"', "lg0f{o", "k|:tfgf", "Joj:yf", "ug]{", "ahf/nfO{",
)
LEGACY_NGRAM_RE = re.compile("|".join(re.escape(v) for v in STRONG_NGRAMS))
# Characters that are structural in Preeti-family encodings (rare in plain English).
LEGACY_STRUCT_CHARS = set("[]{};|`~")
# Characters that only exist in the extended ranges of specific fonts.
KANTIPUR_ONLY = set("¨¬¯µÂÈÏÔøŒœ“†™")
SAGARMATHA_ONLY = set("¬µ·¸ÇÈÉÔÞèøŒœŠƒ’‚“")


class ConvertRequest(BaseModel):
    text: str = Field(..., examples=["g]kfn"])
    direction: str = Field("p2u", pattern="^(p2u|u2p)$")
    font: str = Field("Preeti", description="Legacy font for direction=p2u")
    engine: str = Field(
        "npttf2utf",
        pattern="^(npttf2utf|preeti_unicode)$",
        description="p2u engines: npttf2utf (multi-font) | preeti_unicode (Preeti only). "
                    "u2p is served by npttf2utf only.",
    )


class DetectRequest(BaseModel):
    text: str = Field(..., max_length=500_000)


def _devanagari_ratio(text: str) -> float:
    if not text:
        return 0.0
    dev = sum(1 for ch in text if "\u0900" <= ch <= "\u097f")
    return dev / len(text)


def _legacy_score(text: str) -> dict:
    ngrams = sorted(set(LEGACY_NGRAM_RE.findall(text)))
    struct = sum(1 for ch in text if ch in LEGACY_STRUCT_CHARS)
    return {"ngrams": ngrams, "ngram_hits": len(ngrams), "struct_chars": struct}


def _guess_font(text: str) -> tuple[str, float]:
    """Score text against each legacy char-map; return (font, coverage)."""
    mapper = get_mapper()
    best_font, best_cov = "Preeti", 0.0
    # all_rules holds only the legacy fonts ("Unicode" is appended to
    # supported_maps separately and has no character-map).
    for font, rules in mapper.all_rules.items():
        cmap = rules["rules"]["character-map"]
        non_ascii = [ch for ch in text if ord(ch) > 127]
        if not non_ascii:
            continue
        covered = sum(1 for ch in non_ascii if ch in cmap)
        cov = covered / len(non_ascii)
        if cov > best_cov:
            best_font, best_cov = font, cov
    # Extended-character hints that pure coverage can miss (maps overlap heavily).
    if any(ch in KANTIPUR_ONLY for ch in text):
        return "Kantipur", 0.9
    if any(ch in SAGARMATHA_ONLY for ch in text):
        return "Sagarmatha", 0.9
    return best_font, best_cov


# --------------------------------------------------------------------------- #
# Routes
# --------------------------------------------------------------------------- #
@app.get("/")
def index():
    return {
        "service": "Nepali Fonts REST API",
        "endpoints": ["/health", "/fonts", "/detect", "/convert", "/convert/file"],
        "docs": "/docs",
    }


@app.get("/health")
def health():
    return {
        "status": "ok",
        "engines": {
            "npttf2utf": "available (multi-font p2u + u2p reverse)",
            "preeti_unicode": _preeti_unicode_available(),
        },
        "map": os.path.basename(MAP_JSON),
    }


@app.get("/fonts")
def fonts():
    mapper = get_mapper()
    return {
        "legacy_fonts": mapper.supported_maps,
        "unicode_fonts": mapper.known_devanagari_unicode_fonts,
        "directions": ["p2u", "u2p"],
        "engines": ["npttf2utf", "preeti_unicode"],
    }


def _preeti_unicode_available() -> str:
    try:
        import preeti_unicode  # noqa: F401
        return "available (Preeti -> Unicode only)"
    except Exception:
        return "not installed"


@app.post("/detect")
def detect(req: DetectRequest):
    text = req.text or ""
    ratio = _devanagari_ratio(text)
    score = _legacy_score(text)
    already_unicode = ratio >= 0.3
    looks_legacy = score["ngram_hits"] > 0 or (
        not already_unicode and score["struct_chars"] >= 2 and ratio < 0.3
    )
    font, coverage = (None, 0.0)
    if looks_legacy or not already_unicode:
        font, coverage = _guess_font(text)
    return {
        "direction": "unicode" if already_unicode else ("legacy" if looks_legacy else "unknown"),
        "suggest_u2p": already_unicode,
        "suggest_p2u": looks_legacy,
        "devanagari_ratio": round(ratio, 3),
        "legacy": score,
        "font_guess": font,
        "font_coverage": round(coverage, 3),
    }


def _validate_options(direction: str, font: str, engine: str, docx: bool = False) -> None:
    if direction not in ("p2u", "u2p"):
        raise HTTPException(400, "direction must be p2u or u2p")
    if engine not in ("npttf2utf", "preeti_unicode"):
        raise HTTPException(400, "unknown engine")
    if docx and engine != "npttf2utf":
        raise HTTPException(400, "docx conversion uses engine 'npttf2utf'")
    if direction == "u2p" and engine != "npttf2utf":
        raise HTTPException(400, "direction 'u2p' is served by engine 'npttf2utf' only")
    if direction == "p2u":
        if engine == "preeti_unicode" and font.lower() != "preeti":
            raise HTTPException(400, "engine 'preeti_unicode' supports font 'Preeti' only")
        if engine == "npttf2utf" and font not in get_mapper().all_rules:
            raise HTTPException(400, f"unknown legacy font '{font}'")


def _convert_text(text: str, direction: str, font: str, engine: str) -> str:
    _validate_options(direction, font, engine)
    if direction == "p2u":
        # Never silently skip mixed content or send Devanagari through legacy
        # post-rules. Ambiguous mixed input needs to be separated by the caller.
        if any("\u0900" <= ch <= "\u097f" for ch in text):
            if re.search(r"[A-Za-z\[\]{};|`~]", text):
                raise HTTPException(400, "mixed Unicode and possible legacy text: separate the runs before conversion")
            return text
        if engine == "preeti_unicode":
            if font.lower() != "preeti":
                raise HTTPException(
                    400, "engine 'preeti_unicode' supports font 'Preeti' only"
                )
            try:
                from preeti_unicode import convert_text as pw_convert
            except Exception as exc:  # pragma: no cover
                raise HTTPException(503, "preeti_unicode engine not installed") from exc
            return pw_convert(text)
        mapper = get_mapper()
        if font not in mapper.supported_maps:
            raise HTTPException(
                400,
                f"unknown font '{font}'; supported: {', '.join(mapper.supported_maps)}",
            )
        return mapper.map_to_unicode(text, from_font=font)
    # u2p — reverse engine from npttf2utf's preetimapper (MIT-derived)
    if engine != "npttf2utf":
        raise HTTPException(400, "direction 'u2p' is served by engine 'npttf2utf' only")
    return get_mapper().map_to_preeti(text, from_font="Unicode")


@app.post("/convert")
def convert(req: ConvertRequest):
    if not req.text:
        raise HTTPException(400, "text is empty")
    if len(req.text) > MAX_TEXT_CHARS:
        raise HTTPException(413, "text too large (500k chars max)")
    out = _convert_text(req.text, req.direction, req.font, req.engine)
    return {
        "direction": req.direction,
        "font": req.font if req.direction == "p2u" else "Unicode",
        "engine": req.engine,
        "input": req.text,
        "output": out,
    }


@app.post("/convert/file")
async def convert_file(
    file: UploadFile = File(...),
    direction: str = Form("p2u"),
    font: str = Form("Preeti"),
    engine: str = Form("npttf2utf"),
):
    name = file.filename or "input.txt"
    ext = os.path.splitext(name)[1].lower()
    if ext not in (".txt", ".docx"):
        raise HTTPException(400, "only .txt and .docx files are supported")
    _validate_options(direction, font, engine, docx=ext == ".docx")
    payload = await file.read(MAX_REQUEST_BYTES + 1)
    if len(payload) > MAX_REQUEST_BYTES:
        raise HTTPException(413, "file too large")

    if ext == ".docx":
        return await run_in_threadpool(_convert_docx, payload, name, direction, font)

    # .txt
    try:
        text = payload.decode("utf-8-sig")
    except UnicodeDecodeError as exc:
        raise HTTPException(400, "txt file must be UTF-8 encoded") from exc
    if len(text) > MAX_TEXT_CHARS:
        raise HTTPException(413, "text too large (500k chars max)")
    out = await run_in_threadpool(_convert_text, text, direction, font, engine)
    suffix = "-uni.txt" if direction == "p2u" else "-pre.txt"
    base = os.path.splitext(os.path.basename(name))[0]
    return Response(
        content=out.encode("utf-8"),
        media_type="text/plain; charset=utf-8",
        headers={"Content-Disposition": _attachment(base + suffix)},
    )


def _attachment(name: str) -> str:
    # A fixed ASCII fallback avoids quoting/header injection and supports non-Latin names.
    return "attachment; filename=\"download" + os.path.splitext(name)[1] + "\"; filename*=UTF-8''" + quote(name, safe="")


def _check_docx(payload: bytes) -> None:
    try:
        with zipfile.ZipFile(io.BytesIO(payload)) as archive:
            entries = archive.infolist()
            if len(entries) > MAX_DOCX_ENTRIES or sum(e.file_size for e in entries) > MAX_DOCX_EXPANDED:
                raise HTTPException(413, "expanded docx too large")
            total = 0
            for entry in entries:
                with archive.open(entry) as source:
                    while chunk := source.read(65536):
                        total += len(chunk)
                        if total > MAX_DOCX_EXPANDED:
                            raise HTTPException(413, "expanded docx too large")
    except (zipfile.BadZipFile, RuntimeError, OSError, EOFError) as exc:
        raise HTTPException(422, "invalid docx archive") from exc


def _convert_docx(payload: bytes, name: str, direction: str, font: str) -> Response:
    _check_docx(payload)
    handler = get_docx()
    with tempfile.TemporaryDirectory() as tmp:
        src = os.path.join(tmp, "in.docx")
        dst = os.path.join(tmp, "out.docx")
        with open(src, "wb") as fh:
            fh.write(payload)
        try:
            if direction == "p2u":
                from_font = font
                handler.map_fonts(
                    original_file_path=src,
                    output_file_path=dst,
                    from_font=from_font,
                    to_font="unicode",
                )
            else:
                # Unicode -> Preeti: manual mode with from_font="Unicode" treats the
                # document text as Unicode (auto mode only recognises runs that carry
                # no ascii font attribute, so it would skip ordinary documents).
                handler.map_fonts(
                    original_file_path=src,
                    output_file_path=dst,
                    from_font="Unicode",
                    to_font="Preeti",
                )
        except Exception as exc:
            raise HTTPException(422, "docx conversion failed") from exc
        out = open(dst, "rb").read()
    suffix = "-uni.docx" if direction == "p2u" else "-pre.docx"
    base = os.path.splitext(os.path.basename(name))[0]
    return Response(
        content=out,
        media_type="application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        headers={
            "Content-Disposition": _attachment(base + suffix),
            "Content-Length": str(len(out)),
        },
    )


if __name__ == "__main__":  # pragma: no cover
    import uvicorn

    uvicorn.run(app, host="127.0.0.1", port=8099)
