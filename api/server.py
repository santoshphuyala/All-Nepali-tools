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
    uvicorn server:app --host 0.0.0.0 --port 8099      # from the api/ directory

Endpoints
---------
GET  /health        service + engine status
GET  /fonts         supported legacy font names
POST /detect        {text} -> direction / font / n-gram heuristics
POST /convert       {text, direction: "p2u"|"u2p", font, engine}
POST /convert/file  multipart file (.txt / .docx) -> converted download
"""

from __future__ import annotations

import asyncio
import io
import os
import re
import tempfile
import zipfile
from contextlib import asynccontextmanager
from typing import Optional
from urllib.parse import quote

from fastapi import FastAPI, File, Form, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse, Response
from pydantic import BaseModel, Field
from starlette.concurrency import run_in_threadpool

import npttf2utf
from npttf2utf import DocxHandler, FontMapper, TxtHandler

MAP_JSON = os.path.join(os.path.dirname(npttf2utf.__file__), "map.json")

# Bound both the request body and the expanded OOXML package before handing it
# to the DOCX conversion dependency. Compressed DOCX uploads can expand greatly.
MAX_UPLOAD_BYTES = 10 * 1024 * 1024
MAX_TEXT_CHARS = 500_000
# Cross-origin access is opt-in. Same-origin deployments need no CORS headers;
# wildcard origins would expose this conversion service to every website.
ALLOWED_ORIGINS = tuple(
    origin.strip()
    for origin in os.environ.get("NEPALI_FONT_ALLOWED_ORIGINS", "").split(",")
    if origin.strip()
)
if "*" in ALLOWED_ORIGINS:
    raise RuntimeError("NEPALI_FONT_ALLOWED_ORIGINS must list explicit origins, not '*'")
MAX_DOCX_UNCOMPRESSED_BYTES = 100 * 1024 * 1024
MAX_DOCX_MEMBER_BYTES = 25 * 1024 * 1024
MAX_DOCX_MEMBERS = 10_000
# DOCX conversion is CPU- and disk-heavy, so it runs off the event loop and only a
# few packages are converted at once.
MAX_DOCX_CONCURRENT = int(os.environ.get("NEPALI_FONT_DOCX_CONCURRENCY", "2"))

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


@asynccontextmanager
async def lifespan(application: FastAPI):
    # Build the engines before the first request. The lazy getters below stay as a
    # fallback, but creating them here removes the startup race where two threads
    # could each construct a handler.
    get_mapper()
    get_txt()
    get_docx()
    application.state.docx_slots = asyncio.Semaphore(MAX_DOCX_CONCURRENT)
    yield


app = FastAPI(
    title="Nepali Fonts REST API",
    version="1.0.0",
    description="Preeti-family legacy font <-> Unicode conversion service.",
    lifespan=lifespan,
)
if ALLOWED_ORIGINS:
    app.add_middleware(
        CORSMiddleware,
        allow_origins=list(ALLOWED_ORIGINS),
        allow_methods=["GET", "POST"],
        allow_headers=["Content-Type"],
    )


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
    # No Field max_length: an oversized body must reach the explicit 413 below,
    # not be rejected earlier as a 422 by schema validation.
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
    text: str = Field(...)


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
    non_ascii = [ch for ch in text if ord(ch) > 127]
    if not non_ascii:
        return best_font, best_cov
    # all_rules holds only the legacy fonts ("Unicode" is appended to
    # supported_maps separately and has no character-map). The table layout comes
    # from the dependency, so an unexpected shape degrades to the default guess
    # instead of turning /detect into a 500.
    try:
        rules_by_font = mapper.all_rules.items()
        for font, rules in rules_by_font:
            cmap = rules["rules"]["character-map"]
            covered = sum(1 for ch in non_ascii if ch in cmap)
            cov = covered / len(non_ascii)
            if cov > best_cov:
                best_font, best_cov = font, cov
    except (AttributeError, KeyError, TypeError):
        return "Preeti", 0.0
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
    if len(text) > MAX_TEXT_CHARS:
        raise HTTPException(413, f"text too large ({MAX_TEXT_CHARS} chars max)")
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


def _attachment(filename: str) -> str:
    """Build a Content-Disposition header for a possibly non-ASCII filename.

    Starlette encodes headers as latin-1, so a Devanagari name (for example
    "बिल.docx") cannot go in the plain ``filename`` parameter. It goes in the
    RFC 5987 ``filename*`` parameter, with an ASCII-only fallback for old clients.
    """
    name = str(filename).replace('"', "_").replace("\\", "_")
    ascii_name = "".join(ch if ch.isascii() and ch.isprintable() else "_" for ch in name)
    return f'attachment; filename="{ascii_name}"; filename*=UTF-8\'\'{quote(name, safe="")}'


def _convert_text(text: str, direction: str, font: str, engine: str) -> str:
    if len(text) > MAX_TEXT_CHARS:
        raise HTTPException(413, f"text too large ({MAX_TEXT_CHARS} chars max)")
    if direction == "p2u":
        # Already-Unicode input: pass through untouched (the npttf2utf table would
        # otherwise garble Devanagari through its legacy post-rules).
        if _devanagari_ratio(text) >= 0.3:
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
        raise HTTPException(413, f"text too large ({MAX_TEXT_CHARS} chars max)")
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
    if direction not in ("p2u", "u2p"):
        raise HTTPException(400, "direction must be p2u or u2p")
    name = file.filename or "input.txt"
    ext = os.path.splitext(name)[1].lower()
    if ext not in (".txt", ".docx"):
        raise HTTPException(400, "only .txt and .docx files are supported")
    payload = await file.read(MAX_UPLOAD_BYTES + 1)
    if len(payload) > MAX_UPLOAD_BYTES:
        raise HTTPException(413, "file too large (10 MiB max)")

    if ext == ".docx":
        _validate_docx(payload)
        if engine != "npttf2utf":
            raise HTTPException(400, "docx conversion uses engine 'npttf2utf'")
        # Keep the event loop free while the (synchronous, disk-heavy) dependency
        # works, and cap how many documents are converted at the same time.
        async with app.state.docx_slots:
            return await run_in_threadpool(_convert_docx, payload, name, direction, font)

    # .txt
    try:
        text = payload.decode("utf-8-sig")
    except UnicodeDecodeError as exc:
        raise HTTPException(400, "txt file must be UTF-8 encoded") from exc
    out = _convert_text(text, direction, font, engine)
    suffix = "-uni.txt" if direction == "p2u" else "-pre.txt"
    base = os.path.splitext(os.path.basename(name))[0]
    return Response(
        content=out.encode("utf-8"),
        media_type="text/plain; charset=utf-8",
        headers={"Content-Disposition": _attachment(base + suffix)},
    )


def _validate_docx(payload: bytes) -> None:
    """Reject malformed or expansion-heavy OOXML packages before conversion."""
    try:
        with zipfile.ZipFile(io.BytesIO(payload)) as archive:
            members = archive.infolist()
            if len(members) > MAX_DOCX_MEMBERS:
                raise HTTPException(413, "docx contains too many files")
            names = {member.filename for member in members}
            if "[Content_Types].xml" not in names or "word/document.xml" not in names:
                raise HTTPException(400, "invalid docx package")
            expanded = 0
            for member in members:
                if member.flag_bits & 0x1:
                    raise HTTPException(400, "encrypted docx files are not supported")
                if member.file_size > MAX_DOCX_MEMBER_BYTES:
                    raise HTTPException(413, "docx member exceeds the 25 MiB limit")
                expanded += member.file_size
                if expanded > MAX_DOCX_UNCOMPRESSED_BYTES:
                    raise HTTPException(413, "docx expands beyond the 100 MiB limit")
                if member.file_size > 1024 * 1024 and member.compress_size == 0:
                    raise HTTPException(413, "suspiciously compressed docx member")
                if (member.file_size > 1024 * 1024 and member.compress_size
                        and member.file_size / member.compress_size > 200):
                    raise HTTPException(413, "docx compression ratio exceeds the safe limit")
    except zipfile.BadZipFile as exc:
        raise HTTPException(400, "invalid docx archive") from exc


def _convert_docx(payload: bytes, name: str, direction: str, font: str) -> Response:
    handler = get_docx()
    with tempfile.TemporaryDirectory() as tmp:
        src = os.path.join(tmp, "in.docx")
        dst = os.path.join(tmp, "out.docx")
        with open(src, "wb") as fh:
            fh.write(payload)
        try:
            if direction == "p2u":
                from_font = font if font in get_mapper().supported_maps else "auto"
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
            raise HTTPException(422, f"docx conversion failed: {exc}") from exc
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

    uvicorn.run(app, host="0.0.0.0", port=8099)
