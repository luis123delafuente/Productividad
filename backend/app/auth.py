"""Acceso de un solo usuario cuando APP_MODE=server.

En local no hay login: la proteccion sigue siendo que el proceso solo escucha
en localhost. En el servidor, cada peticion a /api (salvo salud y el propio
login) exige la cookie de sesion o `Authorization: Bearer <APP_PASSWORD>`.

La cookie es HttpOnly, SameSite=Lax y, si COOKIE_SECURE=true, solo viaja por
HTTPS. El valor es una caducidad firmada con HMAC; no se guarda en la base.
"""

from __future__ import annotations

import hashlib
import hmac
import secrets
import time
from collections import defaultdict

from fastapi import HTTPException, Request, Response
from fastapi.responses import JSONResponse

from app.config import auth_required, get_settings

COOKIE_NAME = "productividad_sesion"
SESSION_TTL_SECONDS = 30 * 24 * 3600
LOGIN_WINDOW_SECONDS = 15 * 60
LOGIN_MAX_FAILURES = 8

# intentos fallidos por IP (solo en memoria: un proceso, un usuario).
_login_failures: dict[str, list[float]] = defaultdict(list)

PUBLIC_API = {
    ("GET", "/api/health"),
    ("GET", "/api/auth/status"),
    ("POST", "/api/auth/login"),
    ("POST", "/api/auth/logout"),
}


def _secret() -> bytes:
    password = get_settings().app_password
    if not password:
        raise RuntimeError("APP_PASSWORD vacia en modo servidor")
    return hashlib.sha256(f"productividad-sesion:{password}".encode()).digest()


def _sign(payload: str) -> str:
    return hmac.new(_secret(), payload.encode(), hashlib.sha256).hexdigest()


def issue_session() -> str:
    expires = int(time.time()) + SESSION_TTL_SECONDS
    nonce = secrets.token_urlsafe(16)
    payload = f"{expires}.{nonce}"
    return f"{payload}.{_sign(payload)}"


def session_valid(token: str | None) -> bool:
    if not token or token.count(".") != 2:
        return False
    expires_s, nonce, signature = token.split(".")
    payload = f"{expires_s}.{nonce}"
    if not hmac.compare_digest(signature, _sign(payload)):
        return False
    try:
        expires = int(expires_s)
    except ValueError:
        return False
    return expires >= int(time.time())


def password_matches(given: str) -> bool:
    expected = get_settings().app_password
    if not expected:
        return False
    return hmac.compare_digest(
        hashlib.sha256(given.encode()).digest(),
        hashlib.sha256(expected.encode()).digest(),
    )


def _bearer_token(request: Request) -> str | None:
    header = request.headers.get("authorization") or ""
    if header.lower().startswith("bearer "):
        return header[7:].strip()
    return None


def request_authenticated(request: Request) -> bool:
    if not auth_required():
        return True
    bearer = _bearer_token(request)
    if bearer is not None and password_matches(bearer):
        return True
    return session_valid(request.cookies.get(COOKIE_NAME))


def client_ip(request: Request) -> str:
    forwarded = request.headers.get("cf-connecting-ip") or request.headers.get("x-forwarded-for")
    if forwarded:
        return forwarded.split(",")[0].strip()
    return request.client.host if request.client else "unknown"


def login_blocked(ip: str) -> bool:
    now = time.time()
    recent = [stamp for stamp in _login_failures[ip] if now - stamp < LOGIN_WINDOW_SECONDS]
    _login_failures[ip] = recent
    return len(recent) >= LOGIN_MAX_FAILURES


def record_login_failure(ip: str) -> None:
    _login_failures[ip].append(time.time())


def clear_login_failures(ip: str) -> None:
    _login_failures.pop(ip, None)


def set_session_cookie(response: Response, token: str) -> None:
    settings = get_settings()
    response.set_cookie(
        COOKIE_NAME,
        token,
        max_age=SESSION_TTL_SECONDS,
        httponly=True,
        secure=settings.cookie_secure,
        samesite="lax",
        path="/",
    )


def clear_session_cookie(response: Response) -> None:
    settings = get_settings()
    response.delete_cookie(
        COOKIE_NAME,
        path="/",
        httponly=True,
        secure=settings.cookie_secure,
        samesite="lax",
    )


def ensure_server_ready() -> None:
    """El modo servidor no arranca abierto: sin contrasena no hay proceso."""
    settings = get_settings()
    if settings.app_mode != "server":
        return
    if len(settings.app_password) < 12:
        raise RuntimeError(
            "APP_MODE=server exige APP_PASSWORD de al menos 12 caracteres. "
            "No dejes la API abierta a internet."
        )


async def auth_middleware(request: Request, call_next):
    if not auth_required():
        return await call_next(request)

    path = request.url.path
    if not path.startswith("/api/"):
        return await call_next(request)

    if request.method == "OPTIONS":
        return await call_next(request)

    if (request.method, path) in PUBLIC_API:
        return await call_next(request)

    if request_authenticated(request):
        return await call_next(request)

    return JSONResponse({"detail": "No autenticado"}, status_code=401)


def require_auth_or_raise(request: Request) -> None:
    if not request_authenticated(request):
        raise HTTPException(status_code=401, detail="No autenticado")
