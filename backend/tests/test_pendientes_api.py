"""Pendientes en Hoy: listas, posponer, tareas sueltas y días organizados (spec pendientes-en-hoy)."""

from datetime import date, datetime, timedelta

import pytest
from fastapi.testclient import TestClient
from sqlmodel import func, select

from app.database import get_session
from app.main import app
from app.models import Category, OrganizedDay, Project, Task, TaskPriority, TaskStatus
from app.services import calendar_service, organized_days_service
from app.services.organized_days_service import count_organized_days, mark_day_organized

HOY = date.today()
ALTA, MEDIA, BAJA = TaskPriority.alta, TaskPriority.media, TaskPriority.baja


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


def _nombres(client):
    data = client.get("/api/tasks/pending").json()
    return {grupo: [t["name"] for t in tareas] for grupo, tareas in data.items()}


# --- CA1 y CA2: listas y orden --------------------------------------------


def test_cada_pendiente_sale_en_una_sola_lista(client, session, project):
    archivado = Project(category_id=project.category_id, name="Viejo", is_archived=True)
    session.add(archivado)
    session.commit()
    ayer = HOY - timedelta(days=1)
    p = project.id
    _add(session, project_id=p, name="normal")
    _add(session, project_id=None, name="suelta")
    _add(session, project_id=p, name="pospuesta", postponed=True, priority=ALTA)
    _add(session, project_id=p, name="pospuesta vencida", postponed=True, due_date=ayer)
    _add(session, project_id=p, name="baja vencida", priority=BAJA, due_date=ayer)
    _add(session, project_id=p, name="vence en 3", due_date=HOY + timedelta(days=3))
    _add(session, project_id=p, name="vence en 4", due_date=HOY + timedelta(days=4))
    _add(session, project_id=p, name="hecha", status=TaskStatus.terminado, due_date=ayer)
    _add(session, project_id=p, name="archivada", is_archived=True)
    _add(session, project_id=p, name="en hoy", in_today=True, due_date=ayer)
    _add(session, project_id=archivado.id, name="oculta")

    listas = _nombres(client)

    assert sorted(listas["urgentes"]) == ["baja vencida", "pospuesta vencida", "vence en 3"]
    assert sorted(listas["pendientes"]) == ["normal", "vence en 4"]
    assert listas["bandeja"] == ["suelta"]
    assert listas["mas_adelante"] == ["pospuesta"]


def test_las_pendientes_llevan_proyecto_y_bloque(client, session, project):
    _add(session, project_id=project.id, name="normal")
    task = client.get("/api/tasks/pending").json()["pendientes"][0]
    assert (task["project_name"], task["category_id"], task["postponed"]) == ("Proyecto", project.category_id, False)


@pytest.mark.parametrize(("pospuestas", "lista"), [(False, "pendientes"), (True, "mas_adelante")])
def test_orden_en_proceso_prioridad_y_mas_reciente(client, session, project, pospuestas, lista):
    base = datetime.now() - timedelta(days=90)

    def nueva(name, dias, **campos):
        _add(session, project_id=project.id, name=name, created_at=base + timedelta(days=dias), postponed=pospuestas, **campos)

    nueva("media vieja", 0)
    nueva("media nueva", 5)
    nueva("baja", 9, priority=BAJA)
    nueva("alta", 1, priority=ALTA)
    nueva("baja en proceso", 2, priority=BAJA, status=TaskStatus.en_proceso)

    assert _nombres(client)[lista] == ["baja en proceso", "alta", "media nueva", "media vieja", "baja"]


def test_orden_de_urgentes_por_fecha_y_prioridad(client, session):
    _add(session, name="mañana media", due_date=HOY + timedelta(days=1), priority=MEDIA)
    _add(session, name="mañana alta", due_date=HOY + timedelta(days=1), priority=ALTA)
    _add(session, name="ayer baja", due_date=HOY - timedelta(days=1), priority=BAJA)
    assert _nombres(client)["urgentes"] == ["ayer baja", "mañana alta", "mañana media"]


# --- CA3: quitar de Hoy una tarea suelta -----------------------------------


def test_quitar_de_hoy_una_suelta_la_devuelve_a_pendientes(client, session, monkeypatch):
    llamadas = []
    monkeypatch.setattr(calendar_service, "delete_event_for_task", lambda *a: llamadas.append(a))
    task = _add(session, name="maleta", in_today=True, google_event_id="ev1", description="ropa",
                due_date=HOY + timedelta(days=30))

    resp = client.patch(f"/api/tasks/{task.id}/in_today", json={"in_today": False})

    assert resp.status_code == 200
    assert (resp.json()["description"], resp.json()["google_event_id"]) == ("ropa", "ev1")
    assert _nombres(client)["bandeja"] == ["maleta"]
    assert llamadas == []


# --- CA16: posponer --------------------------------------------------------


def test_posponer_y_quitar_la_marca(client, session, monkeypatch):
    for nombre in ("create_event_for_task", "update_event_for_task", "delete_event_for_task"):
        monkeypatch.setattr(calendar_service, nombre, lambda *a: pytest.fail("no debe tocar Google"))
    cita = HOY + timedelta(days=30)
    task = _add(session, name="t", priority=ALTA, due_date=cita, google_event_id="ev1")

    datos = client.patch(f"/api/tasks/{task.id}/postponed", json={"postponed": True}).json()
    assert (datos["postponed"], datos["priority"], datos["due_date"]) == (True, "Alta", cita.isoformat())
    assert _nombres(client)["mas_adelante"] == ["t"]

    client.patch(f"/api/tasks/{task.id}/postponed", json={"postponed": False})
    assert _nombres(client)["bandeja"] == ["t"]


@pytest.mark.parametrize("ruta", ["in_today", "suggestion"])
def test_anadir_a_hoy_quita_la_marca(client, session, ruta):
    task = _add(session, name="t", postponed=True)
    if ruta == "in_today":
        resp = client.patch(f"/api/tasks/{task.id}/in_today", json={"in_today": True})
    else:
        resp = client.post(f"/api/today/{task.id}/add-suggestion")
    assert (resp.json()["in_today"], resp.json()["postponed"]) == (True, False)


def test_posponer_una_tarea_de_hoy_la_saca_de_hoy(client, session):
    task = _add(session, name="t", in_today=True)
    datos = client.patch(f"/api/tasks/{task.id}/postponed", json={"postponed": True}).json()
    assert (datos["in_today"], datos["postponed"]) == (False, True)


# --- CA4 y CA5: días organizados -------------------------------------------


def _dias(session):
    return session.exec(select(func.count()).select_from(OrganizedDay)).one()


def _crear_en_hoy(client, _t):
    client.post("/api/tasks", json={"name": "x", "in_today": True})


def _anadir_a_hoy(client, t):
    client.patch(f"/api/tasks/{t}/in_today", json={"in_today": True})


def _sugerencia(client, t):
    client.post(f"/api/today/{t}/add-suggestion")


def _reordenar(client, t):
    client.patch("/api/today/reorder", json={"task_ids": [t]})


def _planificar(client, t):
    client.patch(f"/api/tasks/{t}/planning", json={"planned_start": "2026-12-28T10:00:00"})


@pytest.mark.parametrize("accion", [_crear_en_hoy, _anadir_a_hoy, _sugerencia, _reordenar, _planificar])
def test_acciones_que_organizan_el_dia_cuentan_una_sola_vez(client, session, accion):
    task = _add(session, name="t")
    accion(client, task.id)
    accion(client, task.id)
    assert _dias(session) == 1


def test_lo_que_no_es_organizar_no_cuenta(client, session):
    task = _add(session, name="t", in_today=True, planned_start=datetime(2026, 12, 28, 10))
    client.get("/api/today")
    client.get("/api/tasks/pending")
    client.post("/api/tasks", json={"name": "fuera de hoy"})
    client.patch(f"/api/tasks/{task.id}/in_today", json={"in_today": True})  # ya estaba
    client.patch(f"/api/tasks/{task.id}/planning", json={"planned_start": None})
    client.patch(f"/api/tasks/{task.id}/status", json={"status": "Terminado"})
    client.patch(f"/api/tasks/{task.id}/in_today", json={"in_today": False})
    client.patch(f"/api/tasks/{task.id}/postponed", json={"postponed": True})
    assert _dias(session) == 0


def test_cuenta_los_ultimos_diez_laborables(session):
    # Jueves 24-12-2026: los 10 laborables van del viernes 11 al jueves 24.
    hoy = date(2026, 12, 24)
    for dia in (10, 11, 12, 13, 21, 24):  # 10 queda fuera; 12 y 13 son fin de semana
        mark_day_organized(session, date(2026, 12, dia))
    session.commit()
    assert count_organized_days(session, hoy) == 3
    # El domingo 27, la ventana es del lunes 14 al viernes 25.
    assert count_organized_days(session, date(2026, 12, 27)) == 2


def test_hoy_devuelve_los_dias_organizados(client, session, monkeypatch):
    monkeypatch.setattr(organized_days_service, "_today", lambda: date(2026, 12, 24))
    task = _add(session, name="t")
    assert client.get("/api/today").json()["organized_days"] == 0
    _anadir_a_hoy(client, task.id)
    assert client.get("/api/today").json()["organized_days"] == 1
