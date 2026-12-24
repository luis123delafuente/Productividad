"""Calendario cómodo (spec calendario): por colocar, Hoy al planificar y varios calendarios de Google."""

from datetime import date, datetime, time, timedelta
from urllib.parse import unquote

import httpx
import pytest
from fastapi.testclient import TestClient
from sqlmodel import select

from app.database import get_session
from app.main import app
from app.models import Category, GoogleCalendarPref, GoogleToken, Project, Task, TaskPriority, TaskStatus
from app.services import calendar_service
from app.services.archive_service import check_and_run_daily_today_reset

HOY = date.today()
AYER, MANANA = HOY - timedelta(days=1), HOY + timedelta(days=1)
LISTA = "https://www.googleapis.com/auth/calendar.calendarlist.readonly"


def a_las(dia, hora=9, minuto=0):
    return datetime.combine(dia, time(hora, minuto))


@pytest.fixture
def client(session):
    app.dependency_overrides[get_session] = lambda: session
    yield TestClient(app)
    app.dependency_overrides.clear()


@pytest.fixture
def project(session):
    category = session.exec(select(Category).where(Category.slug == "trabajo")).one()
    proj = Project(category_id=category.id, name="Proyecto")
    session.add(proj)
    session.commit()
    return proj


def _add(session, **campos):
    task = Task(**campos)
    session.add(task)
    session.commit()
    session.refresh(task)
    return task


# --- CA1: por colocar ------------------------------------------------------


def test_por_colocar_contenido_y_orden(client, session, project):
    p = project.id
    archivado = Project(category_id=project.category_id, name="Viejo", is_archived=True)
    session.add(archivado)
    session.commit()
    _add(session, project_id=p, name="hoy 2", in_today=True, order_today=1, due_date=AYER)
    _add(session, project_id=p, name="hoy 1", in_today=True, order_today=0)
    _add(session, project_id=p, name="hoy ya puesta", in_today=True, planned_start=a_las(HOY))
    _add(session, project_id=p, name="urgente", due_date=MANANA)
    _add(session, project_id=p, name="media")
    _add(session, project_id=p, name="alta", priority=TaskPriority.alta)
    _add(session, name="se quedó sin hacer", planned_start=a_las(AYER, 23, 55), priority=TaskPriority.baja)
    _add(session, project_id=p, name="pospuesta", postponed=True)
    _add(session, project_id=p, name="futura", planned_start=a_las(MANANA))
    _add(session, project_id=p, name="hecha ayer", planned_start=a_las(AYER), status=TaskStatus.terminado)
    _add(session, project_id=p, name="archivada", is_archived=True)
    _add(session, project_id=archivado.id, name="oculta")

    data = client.get("/api/agenda/placeable").json()

    assert {g: [t["name"] for t in ts] for g, ts in data.items()} == {
        "hoy": ["hoy 1", "hoy 2"],
        "urgentes": ["urgente"],
        "bandeja": ["se quedó sin hacer"],
        "pendientes": ["alta", "media"],
        "bloqueadas": [],
        "mas_adelante": ["pospuesta"],
    }
    assert data["hoy"][0]["category_id"] == project.category_id


# --- CA13: planificar para hoy --------------------------------------------


def _planificar(client, task, **body):
    resp = client.patch(f"/api/tasks/{task.id}/planning", json=body)
    assert resp.status_code == 200, resp.text
    return resp.json()


def test_planificar_para_hoy_la_anade_a_hoy_y_desplanificar_no_la_quita(client, session):
    task = _add(session, name="t", postponed=True)
    data = _planificar(client, task, planned_start=a_las(HOY, 9, 15).isoformat())
    assert (data["in_today"], data["postponed"]) == (True, False)
    data = _planificar(client, task, planned_start=None)
    assert (data["in_today"], data["planned_start"]) == (True, None)


def test_planificar_para_otro_dia_no_toca_hoy(client, session):
    fuera, dentro = _add(session, name="f"), _add(session, name="d", in_today=True)
    assert _planificar(client, fuera, planned_start=a_las(MANANA).isoformat())["in_today"] is False
    assert _planificar(client, dentro, planned_start=a_las(MANANA).isoformat())["in_today"] is True


def test_mover_o_estirar_dentro_de_hoy_no_devuelve_a_hoy_lo_que_se_quito(client, session):
    task = _add(session, name="t", planned_start=a_las(HOY), planned_minutes=60)
    assert _planificar(client, task, planned_start=a_las(HOY, 11).isoformat())["in_today"] is False
    assert _planificar(client, task, planned_minutes=25)["in_today"] is False


def test_una_terminada_no_vuelve_a_hoy_al_moverla(client, session):
    task = _add(session, name="t", status=TaskStatus.terminado)
    assert _planificar(client, task, planned_start=a_las(HOY).isoformat())["in_today"] is False


# --- CA21: al llegar el día -----------------------------------------------


def test_lo_planificado_entra_en_hoy_al_llegar_su_dia_una_sola_vez(session, project):
    jueves, viernes = datetime(2026, 10, 22, 8), datetime(2026, 10, 23, 8)
    archivado = Project(category_id=project.category_id, name="Viejo", is_archived=True)
    session.add(archivado)
    session.commit()
    plan = {"planned_start": datetime(2026, 10, 23, 9, 15), "planned_minutes": 30}
    task = _add(session, name="viernes", postponed=True, **plan)
    otras = [
        _add(session, name="hecha", status=TaskStatus.terminado, **plan),
        _add(session, name="archivada", is_archived=True, **plan),
        _add(session, name="de proyecto archivado", project_id=archivado.id, **plan),
        _add(session, name="sábado", planned_start=datetime(2026, 10, 24)),
    ]

    check_and_run_daily_today_reset(session, jueves)
    session.refresh(task)
    assert task.in_today is False

    # Devuelve solo las terminadas que ha limpiado, como siempre.
    assert check_and_run_daily_today_reset(session, viernes) == 0
    session.refresh(task)
    assert (task.in_today, task.postponed) == (True, False)
    assert [t.in_today for t in otras] == [False] * 4

    task.in_today = False
    session.add(task)
    session.commit()
    check_and_run_daily_today_reset(session, viernes + timedelta(hours=3))
    session.refresh(task)
    assert task.in_today is False


# --- CA14 a CA17: calendarios de Google -----------------------------------


class Respuesta:
    def __init__(self, payload, status=200):
        self.payload, self.status_code = payload, status

    def raise_for_status(self):
        if self.status_code >= 400:
            raise httpx.HTTPStatusError("fallo", request=None, response=None)

    def json(self):
        return self.payload


def evento(id_, uid=None, inicio="2026-10-22T10:00:00+02:00", titulo=None):
    return {"id": id_, "iCalUID": uid or id_, "summary": titulo or id_,
            "start": {"dateTime": inicio}, "end": {"dateTime": "2026-10-22T11:00:00+02:00"}}


@pytest.fixture
def google(session, monkeypatch):
    """Google de mentira: `eventos` por calendario (None = ese calendario falla) y `calendarios`."""

    class Google:
        eventos = {"primary": []}
        calendarios = [
            {"id": "yo@example.com", "summary": "yo@example.com", "primary": True, "backgroundColor": "#111111"},
            {"id": "equipo#1@group.calendar.google.com", "summary": "Equipo", "backgroundColor": "#22aa22"},
        ]
        falla_lista = False
        llamadas = []

    g = Google()
    g.llamadas = []

    def get(url, headers=None, params=None, timeout=None):
        g.llamadas.append(url)
        if url.endswith("/calendarList"):
            return Respuesta({}, 500) if g.falla_lista else Respuesta({"items": g.calendarios})
        cal = unquote(url.split("/calendars/")[1].removesuffix("/events"))
        items = g.eventos[cal]
        return Respuesta({}, 500) if items is None else Respuesta({"items": items})

    monkeypatch.setattr(calendar_service.httpx, "get", get)
    monkeypatch.setattr(calendar_service.httpx, "post", lambda *a, **k: None)
    monkeypatch.setattr(calendar_service, "_get_valid_access_token", lambda s: "tok")
    token = session.get(GoogleToken, 1)
    token.connected, token.refresh_token = True, "r"
    token.scope = f"https://www.googleapis.com/auth/calendar.events {LISTA}"
    session.add(token)
    session.commit()
    return g


EQUIPO = "equipo#1@group.calendar.google.com"


def _elegir(session, id_=EQUIPO, name="Equipo", visible=True, color="#22aa22"):
    session.add(GoogleCalendarPref(id=id_, name=name, visible=visible, color=color))
    session.commit()


def _agenda(client):
    return client.get("/api/agenda", params={"start": "2026-10-19"}).json()


def test_de_entrada_solo_se_ve_el_principal(client, google):
    data = client.get("/api/calendar/calendars").json()
    assert (data["needs_permission"], data["error"]) == (False, False)
    assert [(c["id"], c["name"], c["visible"], c["color"]) for c in data["calendars"]] == [
        ("primary", "Principal", True, None),
        (EQUIPO, "Equipo", False, "#22aa22"),
    ]
    google.eventos = {"primary": [evento("a")], EQUIPO: [evento("b")]}
    assert [e["id"] for e in _agenda(client)["events"]] == ["a"]


def test_elegir_un_calendario_y_su_color(client, google):
    google.eventos = {"primary": [evento("a")], EQUIPO: [evento("b")]}
    body = {"id": EQUIPO, "name": "Equipo", "visible": True, "color": "#aa0000"}
    assert client.put("/api/calendar/calendars", json=body).status_code == 200

    assert client.get("/api/calendar/calendars").json()["calendars"][1]["visible"] is True
    eventos = _agenda(client)["events"]
    assert [(e["id"], e["calendar_id"], e["calendar_name"], e["color"]) for e in eventos] == [
        ("a", "primary", "Principal", None),
        ("b", EQUIPO, "Equipo", "#aa0000"),
    ]

    client.put("/api/calendar/calendars", json={"id": "primary", "name": "Principal", "visible": False, "color": None})
    assert [e["id"] for e in _agenda(client)["events"]] == ["b"]


def test_color_no_valido_se_rechaza(client, google):
    body = {"id": EQUIPO, "name": "Equipo", "visible": True, "color": "rojo"}
    assert client.put("/api/calendar/calendars", json=body).status_code == 422


def test_el_mismo_evento_en_dos_calendarios_sale_una_vez(client, session, google):
    _elegir(session)
    google.eventos = {
        "primary": [evento("a", "uid"), evento("serie_2", "serie", "2026-10-23T10:00:00+02:00")],
        # Mismo instante escrito en otra zona horaria, y otro día de la misma serie.
        EQUIPO: [evento("a2", "uid", "2026-10-22T08:00:00Z"), evento("serie_1", "serie")],
    }
    assert [e["id"] for e in _agenda(client)["events"]] == ["a", "serie_2", "serie_1"]


def test_si_falla_un_calendario_se_ven_los_demas_y_se_dice_cual(client, session, google):
    _elegir(session)
    google.eventos = {"primary": [evento("a")], EQUIPO: None}
    data = _agenda(client)
    assert [e["id"] for e in data["events"]] == ["a"]
    assert data["google"]["failed_calendars"] == ["Equipo"]
    assert data["google"]["error"] is False


def test_si_fallan_todos_es_un_error(client, session, google):
    _elegir(session)
    google.eventos = {"primary": None, EQUIPO: None}
    assert _agenda(client)["google"]["error"] is True


def test_sin_el_permiso_nuevo_sigue_el_principal_y_se_pide_reconectar(client, session, google):
    token = session.get(GoogleToken, 1)
    token.scope = "https://www.googleapis.com/auth/calendar.events openid"
    session.add(token)
    session.commit()
    google.eventos = {"primary": [evento("a")]}

    assert client.get("/api/calendar/calendars").json() == {"needs_permission": True, "error": False, "calendars": []}
    assert not any("calendarList" in url for url in google.llamadas)
    assert [e["id"] for e in _agenda(client)["events"]] == ["a"]


def test_la_conexion_pide_el_permiso_de_listar():
    assert LISTA in calendar_service.CALENDAR_SCOPE.split()


def test_si_la_lista_falla_se_avisa_y_no_se_pierde_lo_elegido(client, session, google):
    _elegir(session)
    google.falla_lista = True
    assert client.get("/api/calendar/calendars").json()["error"] is True
    assert session.get(GoogleCalendarPref, EQUIPO) is not None


def test_un_calendario_que_ya_no_esta_en_la_cuenta_se_olvida(client, session, google):
    _elegir(session, id_="viejo", name="Viejo")
    client.get("/api/calendar/calendars")
    assert session.get(GoogleCalendarPref, "viejo") is None


def test_desconectar_olvida_los_calendarios_elegidos(client, session, google):
    _elegir(session)
    client.post("/api/calendar/disconnect")
    assert session.exec(select(GoogleCalendarPref)).all() == []
