"""Dependency-free validation of Nepali Tools full-suite JSON backups."""
from __future__ import annotations

import json
from typing import Any

MAX_BACKUP_BYTES = 64 * 1024 * 1024
# Backup sections, not the 22-page visual registry. Typing, land and rupees are
# stateless converters; `prefs` is the dashboard's saved-settings section.
SUPPORTED_TOOLS = {
    "kharcha", "medbox", "trip", "bills", "font", "prefs", "vehicle",
    "agr", "ins", "todo", "units", "calendar", "fd", "fdpro",
    "bankint", "office", "emi", "tds", "lease", "household",
}

# These fields are collections in every supported snapshot format.  Keeping the
# schema here (rather than only checking that `tools` is an object) prevents a
# truncated or hand-edited backup from being reported as valid by the API.
LIST_FIELDS = {
    "kharcha": {"tx", "shop", "wish", "meta"},
    "medbox": {"people", "meds", "exp", "rx"},
    "trip": {"events"},
    "bills": {"reminders", "expenses"},
    "font": {"rules", "ok"},
    "prefs": {"pins", "recent", "manual"},
    "vehicle": {"vehicles", "renewals", "services", "checklist"},
    "agr": {"agreements"},
    "ins": {"policies"},
    "todo": {"tasks", "templates"},
    "calendar": {"items", "panchang"},
    "fd": {"profiles", "templates"},
    "fdpro": {"deposits", "kv", "attachments"},
    "bankint": {"records", "ledger", "banks", "tpl", "fds"},
    "office": {"items", "people", "hol"},
    "emi": {"loans", "banks", "off"},
    "tds": {"bills", "parties"},
    "lease": {"leases", "notes"},
    "household": {"del"},
}
DICT_FIELDS = {
    "kharcha": {"pro"},
    "trip": {"cur"},
    "bills": set(),
    "font": {"fixes"},
    "prefs": set(),
    "vehicle": set(),
    "agr": {"cal"},
    "ins": {"calendar"},
    "todo": {"presets", "settings"},
    "calendar": {"holidays", "lengths", "srcLengths", "sync"},
    "fd": {"settings"},
    "fdpro": set(),
    "bankint": {"meta", "fyCfg", "last"},
    "office": {"set", "tbl"},
    "emi": {"bs"},
    "tds": {"cfg", "cfg1"},
    "lease": {"dt"},
    "household": {"d", "last", "paid", "stm"},
}
# Row entries are intentionally not schema-checked here. Older backups and
# individual tool exports use different row shapes (including string lists);
# the API checks the outer snapshot structure without rejecting those formats.


def _error(tool: str, detail: str) -> ValueError:
    return ValueError(f"Invalid {tool} backup data: {detail}.")


def _validate_tool(tool: str, value: Any) -> None:
    if not isinstance(value, dict):
        raise _error(tool, "expected an object")

    known_fields = LIST_FIELDS.get(tool, set()) | DICT_FIELDS.get(tool, set())
    # `units` predates the current snapshot writer and has no stable schema.
    # Still require a non-empty object so an accidental `{}` is not accepted.
    if tool == "units":
        if not value:
            raise _error(tool, "expected at least one setting")
        return
    if not known_fields.intersection(value):
        raise _error(tool, "has no recognized fields")

    for field in LIST_FIELDS.get(tool, set()):
        if field not in value:
            continue
        rows = value[field]
        if not isinstance(rows, list):
            raise _error(tool, f"{field} must be a list")

    nullable_objects = {
        ("bankint", "meta"), ("bankint", "fyCfg"), ("bankint", "last"),
        ("tds", "cfg"), ("tds", "cfg1"), ("kharcha", "pro"),
    }
    for field in DICT_FIELDS.get(tool, set()):
        if field not in value:
            continue
        nested = value[field]
        # Optional configuration values are exported as null by older tools.
        if nested is None and (tool, field) in nullable_objects:
            continue
        if not isinstance(nested, dict):
            raise _error(tool, f"{field} must be an object")

    if tool == "bankint" and "pin" in value and value["pin"] is not None and not isinstance(value["pin"], str):
        raise _error(tool, "pin must be a string or null")

    if tool == "kharcha" and isinstance(value.get("pro"), dict):
        pro = value["pro"]
        for field in ("entries", "categories", "accounts", "shopping", "wishlist"):
            if field in pro and not isinstance(pro[field], list):
                raise _error(tool, f"pro.{field} must be a list")
        if "options" in pro and not isinstance(pro["options"], dict):
            raise _error(tool, "pro.options must be an object")

    if tool == "household" and isinstance(value.get("d"), dict):
        for key, rows in value["d"].items():
            if not isinstance(rows, list):
                raise _error(tool, f"d.{key} must be a list")


def parse_backup(data: bytes) -> dict[str, Any]:
    """Parse a full-suite JSON backup and reject empty, malformed or foreign data."""
    if not data:
        raise ValueError("Backup is empty (zero bytes). The dashboard PIN does not encrypt backups.")
    if len(data) > MAX_BACKUP_BYTES:
        raise ValueError("Backup exceeds the 64 MiB limit.")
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
    for name, value in tools.items():
        if name in SUPPORTED_TOOLS:
            _validate_tool(name, value)
    return payload
