from app.auth import ensure_server_ready
from app.config import get_settings
import pytest


def test_modo_local_arranca_sin_contrasena():
    ensure_server_ready()


def test_modo_servidor_sin_contrasena_no_arranca(monkeypatch):
    settings = get_settings()
    monkeypatch.setattr(settings, "app_mode", "server")
    monkeypatch.setattr(settings, "app_password", "")
    with pytest.raises(RuntimeError, match="APP_PASSWORD"):
        ensure_server_ready()


def test_modo_servidor_con_contrasena_corta_no_arranca(monkeypatch):
    settings = get_settings()
    monkeypatch.setattr(settings, "app_mode", "server")
    monkeypatch.setattr(settings, "app_password", "corta")
    with pytest.raises(RuntimeError, match="APP_PASSWORD"):
        ensure_server_ready()
