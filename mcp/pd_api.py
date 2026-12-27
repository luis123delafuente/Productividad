"""Cliente HTTP de la API de Productividad para el servidor MCP. Solo stdlib.

Compatible con Python 3.9: Claude Desktop lanza el servidor con /usr/bin/python3.
"""

import json
import os
import urllib.error
import urllib.request

DEFAULT_BASE_URL = "http://localhost:8000/api"

PRIORITIES = ("Alta", "Media", "Baja")
STATUSES = ("Pendiente", "En proceso", "Terminado")

NOT_RUNNING = (
    "La app de Productividad no responde en {url}\n"
    "Arráncala con: launchctl kickstart -k gui/$(id -u)/com.productividad.app"
)


class ApiError(Exception):
    pass


class NotFound(ApiError):
    pass


def base_url():
    """Se lee en cada llamada para que los tests puedan apuntar a un backend temporal."""
    return os.environ.get("PRODUCTIVIDAD_API_URL", DEFAULT_BASE_URL).rstrip("/")


def not_running_message():
    return NOT_RUNNING.format(url=base_url())


def _headers():
    """Cabeceras de cada llamada. En local no hace falta ninguna extra.

    Si mas adelante el MCP apunta al servidor:
    - PRODUCTIVIDAD_API_TOKEN: la misma APP_PASSWORD, como Bearer.
    - CF_ACCESS_CLIENT_ID / CF_ACCESS_CLIENT_SECRET: token de servicio de
      Cloudflare Access, si el hostname esta detras de Access.
    Sin esas variables, el comportamiento local no cambia.
    """
    headers = {"Content-Type": "application/json"}
    token = os.environ.get("PRODUCTIVIDAD_API_TOKEN", "").strip()
    if token:
        headers["Authorization"] = "Bearer " + token
    access_id = os.environ.get("CF_ACCESS_CLIENT_ID", "").strip()
    access_secret = os.environ.get("CF_ACCESS_CLIENT_SECRET", "").strip()
    if access_id and access_secret:
        headers["CF-Access-Client-Id"] = access_id
        headers["CF-Access-Client-Secret"] = access_secret
    return headers


def request(method, path, body=None, timeout=15):
    data = json.dumps(body).encode() if body is not None else None
    req = urllib.request.Request(
        base_url() + path,
        data=data,
        method=method,
        headers=_headers(),
    )
    try:
        with urllib.request.urlopen(req, timeout=timeout) as response:
            raw = response.read()
            return json.loads(raw) if raw else None
    except urllib.error.HTTPError as exc:
        detail = exc.read().decode("utf-8", "replace")[:300]
        if exc.code == 404:
            raise NotFound(f"{method} {path} → 404: {detail}") from exc
        raise ApiError(f"{method} {path} → HTTP {exc.code}: {detail}") from exc
    except urllib.error.URLError as exc:
        raise ApiError(f"Sin conexión con {base_url()} ({exc.reason})") from exc


def is_running():
    try:
        request("GET", "/health", timeout=5)
        return True
    except ApiError:
        return False


def kanban_task_names(project_id):
    columns = request("GET", f"/projects/{project_id}/kanban")
    return [task["name"] for tasks in columns.values() for task in tasks]
