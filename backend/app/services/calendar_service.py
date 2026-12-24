"""Espejo (mirror) entre entregas de tareas y eventos en el calendario
PRIMARIO de Google, y lectura de los eventos para el calendario de la app.

Reglas de negocio (no negociables, ver plan / requisitos del usuario):
- Solo una entrega con fecha Y hora (due_date + due_time) tiene evento en
  Google. Una tarea con solo fecha vive unicamente en la app. Los eventos
  heredados de todo el dia (de antes de esta regla) se dejan como estan hasta
  que se toca la fecha de su tarea. La decision vive en `routers/tasks.py`.
- La planificacion (planned_start) NUNCA se manda a Google.
- `task.google_event_id` es la unica fuente de verdad: un evento por tarea,
  nunca duplicado.
- Completar una tarea (cambiar su `status`) NUNCA llama a este servicio.
  Esa garantia vive en `routers/tasks.py`, no aqui: el endpoint de status
  simplemente no importa estas funciones.
- Si Google no esta conectado, o la llamada a la API falla, la operacion
  local (guardar la tarea) igualmente tiene exito: el calendario es un
  anadido de mejor esfuerzo, nunca un bloqueante.
"""

import logging
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass, field
from datetime import date, datetime, time, timedelta
from urllib.parse import quote

import httpx
from sqlmodel import Session, select

from app.config import get_settings
from app.models import GoogleCalendarPref, GoogleToken, Task

logger = logging.getLogger(__name__)

TOKEN_URL = "https://oauth2.googleapis.com/token"
REVOKE_URL = "https://oauth2.googleapis.com/revoke"
CALENDARS_URL = "https://www.googleapis.com/calendar/v3/calendars"
# Escritura: siempre y solo en el calendario principal.
EVENTS_URL = f"{CALENDARS_URL}/primary/events"
CALENDAR_LIST_URL = "https://www.googleapis.com/calendar/v3/users/me/calendarList"
CALENDAR_LIST_SCOPE = "https://www.googleapis.com/auth/calendar.calendarlist.readonly"
CALENDAR_SCOPE = (
    "https://www.googleapis.com/auth/calendar.events "
    f"{CALENDAR_LIST_SCOPE} "
    "https://www.googleapis.com/auth/userinfo.email"
)
PRIMARY_ID = "primary"
PRIMARY_NAME = "Principal"


class CalendarSyncError(Exception):
    """Fallo al hablar con la API de Google. Nunca debe abortar la operacion local."""


def build_auth_url(state: str) -> str:
    settings = get_settings()
    params = httpx.QueryParams(
        {
            "client_id": settings.google_client_id,
            "redirect_uri": settings.google_redirect_uri,
            "response_type": "code",
            "scope": CALENDAR_SCOPE,
            "access_type": "offline",
            "prompt": "consent",
            "state": state,
        }
    )
    return f"https://accounts.google.com/o/oauth2/v2/auth?{params}"


def exchange_code_for_tokens(session: Session, code: str) -> GoogleToken:
    settings = get_settings()
    response = httpx.post(
        TOKEN_URL,
        data={
            "code": code,
            "client_id": settings.google_client_id,
            "client_secret": settings.google_client_secret,
            "redirect_uri": settings.google_redirect_uri,
            "grant_type": "authorization_code",
        },
        timeout=10,
    )
    response.raise_for_status()
    payload = response.json()

    token = session.get(GoogleToken, 1) or GoogleToken(id=1)
    token.access_token = payload["access_token"]
    if "refresh_token" in payload:
        token.refresh_token = payload["refresh_token"]
    token.token_expiry = datetime.now() + timedelta(seconds=payload.get("expires_in", 3600))
    token.scope = payload.get("scope")
    token.connected = True
    token.needs_reauth = False
    session.add(token)
    session.commit()
    session.refresh(token)
    return token


def disconnect(session: Session) -> None:
    token = session.get(GoogleToken, 1)
    if token is None or not token.connected:
        return
    if token.access_token:
        try:
            httpx.post(REVOKE_URL, params={"token": token.access_token}, timeout=10)
        except httpx.HTTPError:
            logger.warning("No se pudo revocar el token de Google (se limpia igualmente en local)")
    token.access_token = None
    token.refresh_token = None
    token.token_expiry = None
    token.connected = False
    token.needs_reauth = False
    token.google_account_email = None
    session.add(token)
    for pref in session.exec(select(GoogleCalendarPref)).all():
        session.delete(pref)
    session.commit()


def _get_valid_access_token(session: Session) -> str | None:
    """Devuelve un access token valido, refrescandolo si hace falta. None si no hay conexion.

    Si Google rechaza el refresh token (400/401: caducado, revocado o cliente
    invalido) se marca `needs_reauth` para que la app lo avise al usuario en
    vez de dejar de sincronizar en silencio. Un fallo transitorio (red caida,
    5xx, 429) NO lo marca: reintentara en la siguiente llamada.
    """
    token = session.get(GoogleToken, 1)
    if token is None or not token.connected or not token.refresh_token or token.needs_reauth:
        return None

    if token.token_expiry and token.token_expiry > datetime.now() + timedelta(seconds=30):
        return token.access_token

    settings = get_settings()
    try:
        response = httpx.post(
            TOKEN_URL,
            data={
                "refresh_token": token.refresh_token,
                "client_id": settings.google_client_id,
                "client_secret": settings.google_client_secret,
                "grant_type": "refresh_token",
            },
            timeout=10,
        )
    except httpx.HTTPError as exc:
        logger.warning("No se pudo contactar con Google para refrescar el token: %s", exc)
        return None

    if response.status_code != 200:
        logger.warning("No se pudo refrescar el token de Google: %s", response.text)
        if response.status_code in (400, 401):
            token.needs_reauth = True
            session.add(token)
            session.commit()
        return None

    payload = response.json()
    token.access_token = payload["access_token"]
    token.token_expiry = datetime.now() + timedelta(seconds=payload.get("expires_in", 3600))
    session.add(token)
    session.commit()
    return token.access_token


def check_connection(session: Session) -> None:
    """Fuerza la comprobacion del token si toca refrescarlo, para que un
    refresh token caducado se detecte al abrir la app y no solo cuando alguien
    guarda una tarea con fecha."""
    _get_valid_access_token(session)


# Duracion por defecto de una tarea con hora (una reunion tipica). La app no
# pide duracion al usuario: se prefiere un solo campo "hora" y que el bloque
# se ajuste luego en el propio Calendar si hace falta.
DEFAULT_EVENT_DURATION = timedelta(hours=1)


def _event_body_for_task(task: Task) -> dict:
    """Bloque horario de DEFAULT_EVENT_DURATION a la hora de la entrega.

    Solo se llama para entregas con fecha y hora. Se manda el instante con el
    offset local dentro del propio ISO 8601 (RFC 3339), que es lo que Google
    acepta sin necesidad de un campo `timeZone`; ese campo exigiria un nombre
    IANA ("Europe/Madrid"), no la abreviatura que da el sistema ("CEST"), asi
    que es mas seguro no mandarlo.

    El cuerpo manda SIEMPRE start y end completos, de forma que un evento
    heredado de todo el dia se reescribe al pasar a bloque horario.
    """
    assert task.due_date is not None and task.due_time is not None
    description = f"Tarea creada en la app de productividad (proyecto #{task.project_id})."

    start = datetime.combine(task.due_date, task.due_time).astimezone()
    end = start + DEFAULT_EVENT_DURATION
    return {
        "summary": task.name,
        "description": description,
        "start": {"dateTime": start.isoformat()},
        "end": {"dateTime": end.isoformat()},
    }


def create_event_for_task(session: Session, task: Task) -> str | None:
    """Se invoca cuando una tarea recibe fecha limite por primera vez.

    Devuelve None en exito/no-op, o un mensaje de aviso (no bloqueante) si algo fallo.
    """
    if task.due_date is None:
        return None
    access_token = _get_valid_access_token(session)
    if access_token is None:
        return None  # Google no conectado: la tarea ya se guardo en local, sin aviso.

    if task.google_event_id:
        # Ya existe un evento (posible doble llamada): actualizar en vez de duplicar.
        return update_event_for_task(session, task)

    try:
        response = httpx.post(
            EVENTS_URL,
            headers={"Authorization": f"Bearer {access_token}"},
            json=_event_body_for_task(task),
            timeout=10,
        )
        response.raise_for_status()
        task.google_event_id = response.json()["id"]
        session.add(task)
        session.commit()
        return None
    except httpx.HTTPError as exc:
        logger.warning("Fallo creando evento de calendario para tarea %s: %s", task.id, exc)
        return "No se pudo crear el evento en Google Calendar. La tarea se guardo igualmente."


def update_event_for_task(session: Session, task: Task) -> str | None:
    """Se invoca cuando due_date o due_time cambian a una fecha no nula."""
    if task.due_date is None:
        return None
    access_token = _get_valid_access_token(session)
    if access_token is None:
        return None

    if not task.google_event_id:
        # No habia evento que actualizar (recuperacion): crear uno nuevo.
        return create_event_for_task(session, task)

    try:
        response = httpx.patch(
            f"{EVENTS_URL}/{task.google_event_id}",
            headers={"Authorization": f"Bearer {access_token}"},
            json=_event_body_for_task(task),
            timeout=10,
        )
        if response.status_code == 404:
            # El evento fue borrado fuera de la app: recrearlo.
            task.google_event_id = None
            return create_event_for_task(session, task)
        response.raise_for_status()
        return None
    except httpx.HTTPError as exc:
        logger.warning("Fallo actualizando evento de calendario para tarea %s: %s", task.id, exc)
        return "No se pudo actualizar el evento en Google Calendar. La fecha se guardo igualmente."


@dataclass
class EventsRead:
    """Eventos leidos y nombres de los calendarios que no respondieron."""

    events: list[dict]
    failed: list[str] = field(default_factory=list)


def can_list_calendars(session: Session) -> bool:
    """Las conexiones de antes de poder elegir calendarios no tienen el permiso."""
    token = session.get(GoogleToken, 1)
    return token is not None and CALENDAR_LIST_SCOPE in (token.scope or "").split()


def list_calendars(session: Session) -> list[dict] | None:
    """Calendarios de la cuenta con lo elegido en Ajustes, el principal primero.
    None si Google no responde."""
    access_token = _get_valid_access_token(session)
    if access_token is None:
        return None
    try:
        response = httpx.get(
            CALENDAR_LIST_URL,
            headers={"Authorization": f"Bearer {access_token}"},
            params={"maxResults": 250},
            timeout=10,
        )
        response.raise_for_status()
        items = response.json().get("items", [])
    except httpx.HTTPError as exc:
        logger.warning("Fallo leyendo la lista de calendarios: %s", exc)
        return None

    prefs = {p.id: p for p in session.exec(select(GoogleCalendarPref)).all()}
    calendars = []
    for item in items:
        primary = bool(item.get("primary"))
        calendar_id = PRIMARY_ID if primary else item["id"]
        pref = prefs.pop(calendar_id, None)
        calendars.append(
            {
                "id": calendar_id,
                "name": PRIMARY_NAME if primary else item.get("summaryOverride") or item.get("summary") or item["id"],
                "visible": pref.visible if pref else primary,
                # El principal sale en gris de entrada, como siempre; los demas, con su color de Google.
                "color": pref.color if pref else None if primary else item.get("backgroundColor"),
            }
        )
    # Los que ya no estan en la cuenta fallarian en cada lectura sin poder quitarlos.
    for gone in prefs.values():
        if gone.id != PRIMARY_ID:
            session.delete(gone)
    session.commit()
    return sorted(calendars, key=lambda c: (c["id"] != PRIMARY_ID, c["name"].lower()))


def save_calendar_pref(session: Session, calendar_id: str, name: str, visible: bool, color: str | None) -> None:
    session.merge(GoogleCalendarPref(id=calendar_id, name=name, visible=visible, color=color))
    session.commit()


def _visible_calendars(session: Session) -> list[GoogleCalendarPref]:
    """Los elegidos, el principal primero (manda al quitar eventos repetidos)."""
    prefs = session.exec(select(GoogleCalendarPref).order_by(GoogleCalendarPref.name)).all()
    primary = next((p for p in prefs if p.id == PRIMARY_ID), None)
    if primary is None:
        primary = GoogleCalendarPref(id=PRIMARY_ID, name=PRIMARY_NAME, visible=True)
    return [c for c in (primary, *(p for p in prefs if p.id != PRIMARY_ID)) if c.visible]


def _event_key(item: dict) -> tuple:
    """El mismo evento en otro calendario comparte iCalUID; las repeticiones de
    una serie tambien, asi que cuenta ademas el instante de inicio."""
    start = item.get("start", {})
    moment = start.get("date") or datetime.fromisoformat(start["dateTime"]).timestamp()
    return (item.get("iCalUID") or item.get("id"), moment)


def list_events(session: Session, start_day: date, end_day: date) -> EventsRead | None:
    """Lectura (no escritura) de los eventos de los calendarios elegidos en el
    rango [start_day, end_day), para el calendario de la app.

    Devuelve eventos con hora y de todo el dia, ya expandidos (recurrentes
    incluidos), sin cancelados ni repetidos entre calendarios: `{id, summary,
    start, end, all_day, calendar_id, calendar_name, color}`, con start/end en
    ISO 8601 (`dateTime`) o fecha (`date`) segun `all_day`. Si falla algun
    calendario, su nombre va en `failed`. Devuelve None si Google no esta
    conectado o si fallan todos (mismo criterio de "no bloquear" que el resto
    de este modulo).
    """
    access_token = _get_valid_access_token(session)
    if access_token is None:
        return None
    calendars = [(c.id, c.name, c.color) for c in _visible_calendars(session)]
    if not calendars:
        return EventsRead([])

    params = {
        "timeMin": datetime.combine(start_day, time.min).astimezone().isoformat(),
        "timeMax": datetime.combine(end_day, time.min).astimezone().isoformat(),
        "singleEvents": "true",
        "orderBy": "startTime",
        "maxResults": 250,
    }

    def fetch(calendar_id: str) -> list[dict] | None:
        try:
            response = httpx.get(
                f"{CALENDARS_URL}/{quote(calendar_id, safe='')}/events",
                headers={"Authorization": f"Bearer {access_token}"},
                params=params,
                timeout=10,
            )
            response.raise_for_status()
            return response.json().get("items", [])
        except httpx.HTTPError as exc:
            logger.warning("Fallo leyendo eventos de un calendario: %s", exc)
            return None

    with ThreadPoolExecutor(max_workers=8) as pool:
        results = list(pool.map(fetch, [c[0] for c in calendars]))
    if all(items is None for items in results):
        return None

    read = EventsRead([])
    seen = set()
    for (calendar_id, name, color), items in zip(calendars, results):
        if items is None:
            read.failed.append(name)
            continue
        for item in items:
            if item.get("status") == "cancelled":
                continue
            key = _event_key(item)
            if key in seen:
                continue
            seen.add(key)
            start = item.get("start", {})
            end = item.get("end", {})
            all_day = "dateTime" not in start
            read.events.append(
                {
                    "id": item.get("id"),
                    "summary": item.get("summary", "(sin titulo)"),
                    "start": start.get("date") if all_day else start["dateTime"],
                    "end": end.get("date") if all_day else end.get("dateTime"),
                    "all_day": all_day,
                    "calendar_id": calendar_id,
                    "calendar_name": name,
                    "color": color,
                }
            )
    return read


def delete_event_for_task(session: Session, task: Task) -> str | None:
    """Se invoca al borrar la tarea, o al quitarle la fecha limite.

    Nunca se invoca al completar una tarea: esa es la garantia central
    ("completar antes de la fecha no borra el evento, queda como registro").
    """
    if not task.google_event_id:
        return None
    access_token = _get_valid_access_token(session)
    event_id = task.google_event_id
    task.google_event_id = None
    session.add(task)
    session.commit()

    if access_token is None:
        return None
    try:
        response = httpx.delete(
            f"{EVENTS_URL}/{event_id}",
            headers={"Authorization": f"Bearer {access_token}"},
            timeout=10,
        )
        if response.status_code not in (200, 204, 404, 410):
            response.raise_for_status()
        return None
    except httpx.HTTPError as exc:
        logger.warning("Fallo borrando evento de calendario para tarea %s: %s", task.id, exc)
        return "No se pudo borrar el evento en Google Calendar."
