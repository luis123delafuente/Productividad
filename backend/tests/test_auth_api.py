"""Acceso de un solo usuario en APP_MODE=server. El modo local sigue abierto."""

import pytest
from fastapi.testclient import TestClient

from app.auth import COOKIE_NAME, _login_failures
from app.config import get_settings
from app.database import get_session
from app.main import app

PASSWORD = "clave-de-prueba-12"


@pytest.fixture
def client(session):
    def _get_session_override():
        yield session

    app.dependency_overrides[get_session] = _get_session_override
    _login_failures.clear()
    yield TestClient(app, base_url="http://localhost:8000")
    app.dependency_overrides.clear()
    _login_failures.clear()


@pytest.fixture
def server_mode(monkeypatch):
    settings = get_settings()
    monkeypatch.setattr(settings, "app_mode", "server")
    monkeypatch.setattr(settings, "app_password", PASSWORD)
    monkeypatch.setattr(settings, "cookie_secure", False)
    return settings


def test_modo_local_no_pide_login(client):
    status = client.get("/api/auth/status").json()
    assert status == {"required": False, "authenticated": True}
    assert client.get("/api/tasks").status_code == 200
    assert client.get("/api/health").json() == {"status": "ok"}


def test_modo_servidor_cierra_la_api(client, server_mode):
    assert client.get("/api/health").status_code == 200
    status = client.get("/api/auth/status").json()
    assert status == {"required": True, "authenticated": False}
    denied = client.get("/api/tasks")
    assert denied.status_code == 401
    assert denied.json()["detail"] == "No autenticado"


def test_login_incorrecto_no_abre_sesion(client, server_mode):
    response = client.post("/api/auth/login", json={"password": "no-es-la-clave"})
    assert response.status_code == 401
    assert client.get("/api/tasks").status_code == 401


def test_login_correcto_abre_la_api_con_cookie(client, server_mode):
    response = client.post("/api/auth/login", json={"password": PASSWORD})
    assert response.status_code == 200
    assert response.json() == {"required": True, "authenticated": True}
    assert COOKIE_NAME in response.cookies
    assert client.get("/api/tasks").status_code == 200
    assert client.get("/api/auth/status").json()["authenticated"] is True


def test_bearer_abre_la_api_para_el_mcp(client, server_mode):
    denied = client.get("/api/tasks", headers={"Authorization": "Bearer otra-clave"})
    assert denied.status_code == 401
    ok = client.get("/api/tasks", headers={"Authorization": f"Bearer {PASSWORD}"})
    assert ok.status_code == 200


def test_logout_cierra_la_sesion(client, server_mode):
    client.post("/api/auth/login", json={"password": PASSWORD})
    assert client.get("/api/tasks").status_code == 200
    client.post("/api/auth/logout")
    assert client.get("/api/tasks").status_code == 401


def test_login_bloquea_tras_varios_fallos(client, server_mode):
    for _ in range(8):
        assert client.post("/api/auth/login", json={"password": "mala"}).status_code == 401
    blocked = client.post("/api/auth/login", json={"password": PASSWORD})
    assert blocked.status_code == 429
