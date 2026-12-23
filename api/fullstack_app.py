"""Python-hosted Nepali Tools application shell and backup inspection API.

The existing browser tools remain static frontend assets (they are deliberately
offline-capable); this FastAPI app serves them and provides backend validation
for uploaded full-suite backups. Run from the repository root with:

    uvicorn api.fullstack_app:app --host 0.0.0.0 --port 8000
"""
from __future__ import annotations

import json
from pathlib import Path
from typing import Any
from fastapi import FastAPI, File, HTTPException, UploadFile
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles

from api.backup_validation import MAX_BACKUP_BYTES, SUPPORTED_TOOLS, parse_backup

ROOT = Path(__file__).resolve().parent.parent

app = FastAPI(
    title="Nepali Tools",
    version="1.0.0",
    description="Python-hosted shell and backup validation API for Nepali Tools.",
)

@app.get("/api/health")
def health() -> dict[str, str]:
    return {"status": "ok", "service": "nepali-tools-fullstack"}


@app.get("/api/tools")
def list_tools() -> dict[str, Any]:
    return {"tools": sorted(SUPPORTED_TOOLS), "count": len(SUPPORTED_TOOLS)}


@app.post("/api/backups/inspect")
async def inspect_backup(file: UploadFile = File(...)) -> dict[str, Any]:
    if not file.filename or Path(file.filename).suffix.lower() != ".json":
        raise HTTPException(status_code=415, detail="Choose a .json full-suite backup.")
    contents = await file.read(MAX_BACKUP_BYTES + 1)
    if len(contents) > MAX_BACKUP_BYTES:
        raise HTTPException(status_code=413, detail="Backup exceeds the 64 MiB limit.")
    try:
        backup = parse_backup(contents)
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    tools = backup["tools"]
    return {
        "valid": True,
        "version": backup.get("v"),
        "created": backup.get("at"),
        "tools": [name for name in tools if name in SUPPORTED_TOOLS],
        "unknownTools": [name for name in tools if name not in SUPPORTED_TOOLS],
        "bytes": len(contents),
    }


@app.get("/", include_in_schema=False)
def dashboard() -> FileResponse:
    return FileResponse(ROOT / "index.html")


# Static tool pages and local assets retain relative URLs and offline behavior.
app.mount("/", StaticFiles(directory=ROOT, html=True), name="web")
