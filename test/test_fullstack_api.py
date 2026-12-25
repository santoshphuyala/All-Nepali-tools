"""Tests for the Python-hosted shell (api/fullstack_app.py).

    pip install -r api/requirements-dev.txt
    python -m pytest test/test_fullstack_api.py

The public-file allowlist matters most: it is what keeps api/, test/, .git/ and
generated packages out of reach when the app is hosted.
"""
from __future__ import annotations

import io
import json
import sys
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

pytest.importorskip("fastapi")
from fastapi.testclient import TestClient  # noqa: E402

from api import fullstack_app  # noqa: E402

BACKUP = {
    "app": "nepali-tools-all",
    "v": 11,
    "at": "2026-01-01T00:00:00Z",
    "tools": {"bills": {"reminders": [], "expenses": []}, "prefs": {"pins": [], "recent": []}},
}


@pytest.fixture()
def client():
    with TestClient(fullstack_app.app) as test_client:
        yield test_client


def test_health_tools_and_dashboard(client):
    assert client.get("/api/health").json()["status"] == "ok"
    tools = client.get("/api/tools").json()
    assert "bills" in tools["tools"]
    assert client.get("/").status_code == 200


def test_every_registered_tool_page_is_served(client):
    from urllib.parse import unquote

    registry = fullstack_app.PUBLIC_FILES
    for page in [name for name in registry if name.endswith(".html")]:
        response = client.get("/" + page.replace(" ", "%20"))
        assert response.status_code == 200, unquote(page)


def test_repository_sources_and_generated_packages_are_not_public(client):
    for path in ("api/server.py", "test/test_font_api.py", ".git/config", "package.json", "README.md"):
        assert client.get("/" + path).status_code == 404, path
    # Traversal through the catch-all route must not escape the allowlist either.
    assert client.get("/assets/../package.json").status_code == 404


def test_inspect_accepts_a_full_backup(client):
    body = client.post(
        "/api/backups/inspect",
        files={"file": ("backup.json", json.dumps(BACKUP).encode(), "application/json")},
    )
    assert body.status_code == 200
    payload = body.json()
    assert payload["valid"] is True
    assert payload["tools"] == ["bills", "prefs"]


def test_inspect_rejects_wrong_type_empty_and_foreign_files(client):
    wrong_type = client.post(
        "/api/backups/inspect", files={"file": ("backup.txt", b"{}", "text/plain")}
    )
    assert wrong_type.status_code == 415

    empty = client.post(
        "/api/backups/inspect", files={"file": ("backup.json", b"", "application/json")}
    )
    assert empty.status_code == 422

    foreign = client.post(
        "/api/backups/inspect",
        files={"file": ("x.json", json.dumps({"app": "other"}).encode(), "application/json")},
    )
    assert foreign.status_code == 422


def test_inspect_rejects_backups_over_the_size_limit(client, monkeypatch):
    monkeypatch.setattr(fullstack_app, "MAX_BACKUP_BYTES", 16)
    response = client.post(
        "/api/backups/inspect",
        files={"file": ("big.json", io.BytesIO(b"x" * 64), "application/json")},
    )
    assert response.status_code == 413
