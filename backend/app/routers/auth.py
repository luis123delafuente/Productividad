from fastapi import APIRouter, HTTPException, Request, Response
from pydantic import BaseModel, Field

from app.auth import (
    clear_login_failures,
    clear_session_cookie,
    client_ip,
    issue_session,
    login_blocked,
    password_matches,
    record_login_failure,
    request_authenticated,
    set_session_cookie,
)
from app.config import auth_required

router = APIRouter(prefix="/api/auth", tags=["auth"])


class AuthStatus(BaseModel):
    required: bool
    authenticated: bool


class LoginBody(BaseModel):
    password: str = Field(min_length=1, max_length=200)


@router.get("/status", response_model=AuthStatus)
def auth_status(request: Request):
    required = auth_required()
    return AuthStatus(required=required, authenticated=(not required) or request_authenticated(request))


@router.post("/login", response_model=AuthStatus)
def login(body: LoginBody, request: Request, response: Response):
    if not auth_required():
        return AuthStatus(required=False, authenticated=True)

    ip = client_ip(request)
    if login_blocked(ip):
        raise HTTPException(status_code=429, detail="Demasiados intentos. Espera unos minutos.")

    if not password_matches(body.password):
        record_login_failure(ip)
        raise HTTPException(status_code=401, detail="Contraseña incorrecta")

    clear_login_failures(ip)
    set_session_cookie(response, issue_session())
    return AuthStatus(required=True, authenticated=True)


@router.post("/logout", response_model=AuthStatus)
def logout(response: Response):
    clear_session_cookie(response)
    required = auth_required()
    return AuthStatus(required=required, authenticated=not required)
