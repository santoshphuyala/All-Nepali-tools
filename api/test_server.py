import io
import zipfile
from urllib.parse import unquote

import pytest
from fastapi.testclient import TestClient
from docx import Document

import server


@pytest.fixture
def client():
    with TestClient(server.app) as c:
        yield c


def docx_bytes():
    doc = Document()
    doc.add_paragraph('g]kfn')
    out = io.BytesIO()
    doc.save(out)
    return out.getvalue()


def upload(client, filename, data, **form):
    return client.post('/convert/file', files={'file': (filename, data)}, data=form)


def test_examples_and_detection(client):
    assert client.get('/health').status_code == 200
    assert client.post('/convert', json={'text': 'g]kfn'}).json()['output'] == 'नेपाल'
    assert client.post('/convert', json={'text': 'नेपाल', 'direction': 'u2p'}).json()['output'] == 'g]kfn'
    assert client.post('/detect', json={'text': 'g]kfn'}).json()['direction'] == 'legacy'
    assert client.post('/detect', json={'text': 'नेपाल'}).json()['direction'] == 'unicode'


def test_mixed_unicode_is_not_silently_skipped(client):
    assert client.post('/convert', json={'text': 'नेपाल g]kfn'}).status_code == 400
    assert client.post('/convert', json={'text': 'नेपाल'}).json()['output'] == 'नेपाल'
    assert upload(client, 'mixed.txt', 'नेपाल g]kfn'.encode()).status_code == 400


@pytest.mark.parametrize('form', [
    {'direction': 'bad'}, {'engine': 'bad'}, {'font': 'bad'},
    {'engine': 'preeti_unicode', 'font': 'Kantipur'},
    {'direction': 'u2p', 'engine': 'preeti_unicode'},
])
def test_upload_rejects_invalid_options(client, form):
    assert upload(client, 'a.txt', b'g]kfn', **form).status_code == 400


def test_docx_rejects_unknown_font_and_bad_engine(client):
    assert upload(client, 'a.docx', docx_bytes(), font='bad').status_code == 400
    assert upload(client, 'a.docx', docx_bytes(), engine='preeti_unicode').status_code == 400


@pytest.mark.parametrize('ext,payload', [('txt', b'g]kfn'), ('docx', None)])
def test_unicode_filename(client, ext, payload):
    response = upload(client, f'नेपाली.{ext}', payload if payload is not None else docx_bytes())
    assert response.status_code == 200, response.text
    disposition = response.headers['content-disposition']
    assert f'filename="download.{ext}"' in disposition
    assert unquote(disposition.split("filename*=UTF-8''", 1)[1]) == f'नेपाली-uni.{ext}'


def test_limits_and_bad_documents(client, monkeypatch):
    monkeypatch.setattr(server, 'MAX_REQUEST_BYTES', 1024)
    assert upload(client, 'a.txt', b'x' * 1025).status_code == 413
    monkeypatch.setattr(server, 'MAX_REQUEST_BYTES', 5 * 1024 * 1024)
    assert upload(client, 'a.txt', b'x' * (server.MAX_TEXT_CHARS + 1)).status_code == 413
    assert upload(client, 'a.docx', b'not a zip').status_code == 422
    archive = io.BytesIO()
    with zipfile.ZipFile(archive, 'w', zipfile.ZIP_DEFLATED) as z:
        z.writestr('large.xml', 'x' * 5000)
    monkeypatch.setattr(server, 'MAX_DOCX_EXPANDED', 1000)
    assert upload(client, 'a.docx', archive.getvalue()).status_code == 413


def test_known_engine_gap_is_visible(client):
    # This documented engine gap should not be confused with web converter parity.
    response = client.post('/convert', json={'text': 'cltlly'})
    assert response.status_code == 200
    assert response.json()['output'] != ''
