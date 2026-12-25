"""Tests for the font conversion API (api/server.py).

Run from the repository root:

    pip install -r api/requirements-dev.txt
    python -m pytest test/test_font_api.py

The upload limits, DOCX package checks and the download filename rules are the
parts that must never regress: they are the only code here exposed to the network.
"""
from __future__ import annotations

import io
import sys
import zipfile
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

pytest.importorskip("fastapi")
from fastapi.testclient import TestClient  # noqa: E402

from api import server  # noqa: E402


@pytest.fixture()
def client():
    with TestClient(server.app) as test_client:
        yield test_client


def _docx(members: dict[str, bytes]) -> bytes:
    buffer = io.BytesIO()
    with zipfile.ZipFile(buffer, "w", zipfile.ZIP_DEFLATED) as archive:
        for name, payload in members.items():
            archive.writestr(name, payload)
    return buffer.getvalue()


def _valid_docx() -> bytes:
    return _docx(
        {
            "[Content_Types].xml": b"<Types/>",
            "word/document.xml": (
                b'<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">'
                b"<w:body><w:p><w:r><w:t>g]kfn</w:t></w:r></w:p></w:body></w:document>"
            ),
        }
    )


def test_health_and_engine_endpoints_answer(client):
    assert client.get("/health").json()["status"] == "ok"
    fonts = client.get("/fonts").json()
    assert "Preeti" in fonts["legacy_fonts"]
    assert client.get("/").status_code == 200


def test_preeti_to_unicode_and_back(client):
    converted = client.post("/convert", json={"text": "g]kfn"})
    assert converted.status_code == 200
    assert converted.json()["output"] == "नेपाल"

    reversed_text = client.post("/convert", json={"text": "नेपाल", "direction": "u2p"})
    assert reversed_text.status_code == 200
    assert reversed_text.json()["output"] == "g]kfn"


def test_oversized_text_is_413_not_422(client):
    """One size rule, one status code: schema validation must not answer first."""
    too_long = "g" * (server.MAX_TEXT_CHARS + 1)
    assert client.post("/convert", json={"text": too_long}).status_code == 413
    assert client.post("/detect", json={"text": too_long}).status_code == 413
    assert client.post("/convert", json={"text": "g" * 10}).status_code == 200


def test_empty_text_and_unknown_font_are_400(client):
    assert client.post("/convert", json={"text": ""}).status_code == 400
    assert client.post("/convert", json={"text": "g]kfn", "font": "Nope"}).status_code == 400


def test_non_ascii_upload_filename_downloads_instead_of_failing(client):
    """A Devanagari filename must not 500 the download (latin-1 headers)."""
    response = client.post(
        "/convert/file",
        files={"file": ("बिल-फोटो.txt", "g]kfn".encode(), "text/plain")},
        data={"direction": "p2u"},
    )
    assert response.status_code == 200
    assert response.text == "नेपाल"
    disposition = response.headers["content-disposition"]
    assert "filename*=UTF-8''" in disposition
    # The plain fallback stays ASCII-only so latin-1 header encoding cannot fail.
    assert disposition.split('filename="')[1].split('"')[0].isascii()


def test_attachment_header_neutralises_quotes_and_newlines():
    header = server._attachment('a"b\\c\r\nd.txt')
    assert "\r" not in header and "\n" not in header
    assert header.count('"') == 2
    assert "filename*=UTF-8''" in header


def test_txt_upload_limits_and_types(client):
    assert client.post(
        "/convert/file", files={"file": ("a.pdf", b"%PDF", "application/pdf")}
    ).status_code == 400
    big = b"g" * (server.MAX_UPLOAD_BYTES + 1)
    assert client.post(
        "/convert/file", files={"file": ("big.txt", big, "text/plain")}
    ).status_code == 413
    assert client.post(
        "/convert/file", files={"file": ("bad.txt", b"\xff\xfe\x00bad", "text/plain")}
    ).status_code == 400


def test_docx_package_checks_reject_bombs_and_junk(client):
    junk = _docx({"[Content_Types].xml": b"<Types/>"})
    assert client.post(
        "/convert/file", files={"file": ("junk.docx", junk, "application/octet-stream")}
    ).status_code == 400

    # 1 MiB of zeroes compresses to a few hundred bytes: over the 200:1 limit.
    bomb = _docx(
        {
            "[Content_Types].xml": b"<Types/>",
            "word/document.xml": b"<w:document/>",
            "word/media/bomb.bin": b"\0" * (2 * 1024 * 1024),
        }
    )
    response = client.post(
        "/convert/file", files={"file": ("bomb.docx", bomb, "application/octet-stream")}
    )
    assert response.status_code == 413
    assert "compression ratio" in response.json()["detail"]


def test_docx_conversion_never_returns_500(client):
    """The DOCX dependency may refuse a minimal package, but that is a 422, not a crash."""
    response = client.post(
        "/convert/file",
        files={"file": ("doc.docx", _valid_docx(), "application/octet-stream")},
        data={"direction": "p2u"},
    )
    assert response.status_code in (200, 422)
    if response.status_code == 200:
        assert "filename*=UTF-8''" in response.headers["content-disposition"]


def test_detect_reports_legacy_and_unicode_text(client):
    legacy = client.post("/detect", json={"text": "g]kfn k|lt sfof{"}).json()
    assert legacy["suggest_p2u"] is True
    unicode_text = client.post("/detect", json={"text": "नेपाल सरकार"}).json()
    assert unicode_text["suggest_u2p"] is True


def test_font_guess_degrades_when_the_dependency_table_changes(monkeypatch):
    """A dependency whose rule layout changes must not break /detect."""

    class DriftedMapper:
        all_rules = {"Preeti": {}}  # no ["rules"]["character-map"] any more

    monkeypatch.setattr(server, "_mapper", DriftedMapper())
    assert server._guess_font("g]kfn") == ("Preeti", 0.0)


def test_wildcard_cors_origin_is_refused_at_import():
    import subprocess

    result = subprocess.run(
        [sys.executable, "-c", "import api.server"],
        cwd=str(Path(__file__).resolve().parents[1]),
        env={"NEPALI_FONT_ALLOWED_ORIGINS": "*", "PATH": "/usr/bin:/bin"},
        capture_output=True,
        text=True,
    )
    assert result.returncode != 0
    assert "explicit origins" in result.stderr
