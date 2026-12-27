from functools import lru_cache

from pydantic import field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8", extra="ignore")

    database_url: str = "sqlite:///./data/app.db"
    # Carpeta donde se guardan las imagenes adjuntas a tareas. Vacio =
    # carpeta "images" junto a la base de datos (p. ej. backend/data/images).
    images_dir: str = ""
    # http://localhost:8000: el propio backend, que sirve el frontend ya
    # compilado (modo consolidado / LaunchAgent). Si trabajas en el frontend
    # con `npm run dev` (Vite en :5173) en paralelo, pon
    # FRONTEND_ORIGIN=http://localhost:5173 en backend/.env mientras tanto.
    frontend_origin: str = "http://localhost:8000"

    # Hosts aceptados en la cabecera Host (TrustedHostMiddleware): corta el DNS
    # rebinding desde webs ajenas. En local, solo localhost; los tests anaden
    # "testserver". En el servidor hay que incluir el hostname publico.
    allowed_hosts: list[str] = ["localhost", "127.0.0.1"]

    # Copia de los backups fuera del disco (p. ej. una carpeta de Google Drive
    # para escritorio). Vacio = desactivado. Va en backend/.env, no en el
    # codigo: la ruta de Drive lleva la cuenta de Google en el nombre.
    backup_mirror_dir: str = ""

    google_client_id: str = ""
    google_client_secret: str = ""
    google_redirect_uri: str = "http://localhost:8000/api/calendar/oauth/callback"

    # local: como hasta ahora, sin login, solo en este Mac.
    # server: un solo usuario, pide APP_PASSWORD. Nunca dejar server sin contrasena.
    app_mode: str = "local"
    app_password: str = ""
    # Cookie Secure: True detras de HTTPS (tunel o proxy). En local se queda False.
    cookie_secure: bool = False

    @field_validator("app_mode")
    @classmethod
    def _modo_conocido(cls, value: str) -> str:
        mode = value.strip().lower()
        if mode not in ("local", "server"):
            raise ValueError("APP_MODE debe ser 'local' o 'server'")
        return mode


@lru_cache
def get_settings() -> Settings:
    return Settings()


def auth_required() -> bool:
    return get_settings().app_mode == "server"
