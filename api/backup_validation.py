"""Dependency-free validation of Nepali Tools full-suite JSON backups."""
from __future__ import annotations

import json
from typing import Any

MAX_BACKUP_BYTES = 64 * 1024 * 1024
SUPPORTED_TOOLS = {
    "kharcha", "medbox", "trip", "bills", "font", "prefs", "vehicle",
    "agr", "ins", "todo", "units", "calendar", "fd", "fdpro",
    "bankint", "office", "emi", "tds", "lease", "household",
}


def parse_backup(data: bytes) -> dict[str, Any]:
    """Parse a full-suite JSON backup and reject empty, malformed or foreign data."""
    if not data:
        raise ValueError("Backup is empty (zero bytes). The dashboard PIN does not encrypt backups.")
    try:
        payload = json.loads(data.decode("utf-8-sig"))
    except (UnicodeDecodeError, json.JSONDecodeError) as exc:
        raise ValueError("Backup is not complete, valid UTF-8 JSON.") from exc
    if not isinstance(payload, dict) or payload.get("app") != "nepali-tools-all":
        raise ValueError("This is not a Nepali Tools full-suite backup.")
    tools = payload.get("tools")
    if not isinstance(tools, dict):
        raise ValueError("Backup is missing its tools object.")
    if not any(name in SUPPORTED_TOOLS for name in tools):
        raise ValueError("Backup contains no recognized tool data.")
    return payload
