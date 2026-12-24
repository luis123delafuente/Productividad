"""Estado de los proyectos (spec estado-proyectos): bloqueadas, plan, progreso, series y bandeja."""

from datetime import date, datetime, timedelta

import pytest
from fastapi.testclient import TestClient
from sqlmodel import select

from app.database import get_session
from app.main import app
from app.models import Category, Project, Task, TaskPriority, TaskStatus
from app.services import calendar_service
from app.services.archive_service import check_and_run_weekly_archive
from app.services.project_service import read_project

HOY = date.today()
AYER, MANANA = HOY - timedelta(days=1), HOY + timedelta(days=1)
HECHA = TaskStatus.terminado


@pytest.fixture
def client(session, monkeypatch):
    for nombre in ("create_event_for_task", "update_event_for_task", "delete_event_for_task"):
        monkeypatch.setattr(calendar_service, nombre, lambda *a: pytest.fail("no debe tocar Google"))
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


def _esperar(client, task, **body):
    return client.patch(f"/api/tasks/{task.id}/waiting", json=body)


def _grupos(client, ruta="/api/tasks/pending"):
    return {g: [t["name"] for t in ts] for g, ts in client.get(ruta).json().items()}


def _plan(client, project, *tasks, **extra):
    resp = client.post(f"/api/projects/{project.id}/plan", json={"tasks": list(tasks), **extra})
    assert resp.status_code == 200, resp.text
    return resp.json()


def _t(ref, name=None, checked=False, **extra):
    return {"ref": ref, "name": name or f"Tarea {ref}", "checked": checked, **extra}


def _por_codigo(session, project):
    session.expire_all()
    return {t.plan_ref: t for t in session.exec(select(Task).where(Task.project_id == project.id)).all()}


# --- CA1 a CA5: bloqueadas ---------------------------------------------------


def test_marcar_y_quitar_la_espera(client, session, project):
    task = _add(session, project_id=project.id, name="t", status=TaskStatus.en_proceso, priority=TaskPriority.alta)

    datos = _esperar(client, task, waiting_for=" el catálogo ", waiting_on="Ana", follow_up_date=str(MANANA)).json()
    assert (datos["waiting_for"], datos["waiting_on"], datos["follow_up_date"]) == ("el catálogo", "Ana", str(MANANA))
    assert (datos["status"], datos["priority"], datos["blocked"]) == ("En proceso", "Alta", True)
    assert _grupos(client)["bloqueadas"] == ["t"]

    datos = _esperar(client, task, follow_up_date=None).json()  # lo omitido se queda
    assert (datos["waiting_for"], datos["waiting_on"], datos["follow_up_date"]) == ("el catálogo", "Ana", None)

    datos = _esperar(client, task, waiting_for=None).json()
    assert (datos["waiting_for"], datos["waiting_on"], datos["blocked"]) == (None, None, False)
    assert _grupos(client)["pendientes"] == ["t"]


def test_una_espera_necesita_que_se_espera(client, session):
    task = _add(session, name="t")
    assert _esperar(client, task, waiting_on="Ana").status_code == 422
    assert client.get(f"/api/tasks/{task.id}").json()["waiting_on"] is None
    client.patch(f"/api/tasks/{task.id}/status", json={"status": "Terminado"})
    assert _esperar(client, task, waiting_for="x").status_code == 409


def test_crear_ya_con_la_espera(client, session, project):
    espera = {"waiting_for": " el logo ", "waiting_on": "Ana", "follow_up_date": str(MANANA)}
    datos = client.post("/api/tasks", json={"project_id": project.id, "name": "t", **espera}).json()
    assert (datos["waiting_for"], datos["waiting_on"], datos["follow_up_date"]) == ("el logo", "Ana", str(MANANA))
    assert (datos["blocked"], datos["status"], _grupos(client)["bloqueadas"]) == (True, "Pendiente", ["t"])

    assert client.post("/api/tasks", json={"name": "x", "waiting_on": "Ana"}).status_code == 422
    assert client.post("/api/tasks", json={"name": "x"}).json()["blocked"] is False


def test_terminar_quita_la_espera(client, session, project):
    task = _add(session, project_id=project.id, name="t", waiting_for="x", waiting_on="Ana", follow_up_date=HOY)
    datos = client.patch(f"/api/tasks/{task.id}/status", json={"status": "Terminado"}).json()
    assert (datos["waiting_for"], datos["waiting_on"], datos["follow_up_date"]) == (None, None, None)


@pytest.mark.parametrize("ruta", ["/api/tasks/pending", "/api/agenda/placeable"])
def test_grupo_de_bloqueadas_y_dia_de_reclamar(client, session, project, ruta):
    p = project.id
    _add(session, project_id=p, name="sin fecha", waiting_for="x")
    _add(session, project_id=p, name="reclamar mañana", waiting_for="x", follow_up_date=MANANA)
    _add(session, project_id=p, name="reclamar hoy", waiting_for="x", follow_up_date=HOY)
    _add(session, project_id=p, name="reclamar ayer", waiting_for="x", follow_up_date=AYER, postponed=True)
    _add(session, project_id=p, name="vencida que espera", waiting_for="x", due_date=HOY)
    _add(session, project_id=p, name="pospuesta que espera", waiting_for="x", postponed=True)
    _add(session, project_id=p, name="libre")

    grupos = _grupos(client, ruta)

    assert grupos["urgentes"][0] == "reclamar ayer"
    assert sorted(grupos["urgentes"][1:]) == ["reclamar hoy", "vencida que espera"]
    assert grupos["bloqueadas"][0] == "reclamar mañana"
    assert sorted(grupos["bloqueadas"][1:]) == ["pospuesta que espera", "sin fecha"]
    assert (grupos["pendientes"], grupos["mas_adelante"]) == (["libre"], [])


def test_una_bloqueada_elegida_para_hoy_sigue_en_hoy(client, session, project):
    _add(session, project_id=project.id, name="t", in_today=True, waiting_for="x")
    hoy = client.get("/api/today").json()["selected"]
    assert [(t["name"], t["blocked"], t["waiting_for"]) for t in hoy] == [("t", True, "x")]


def test_se_desbloquea_sola_al_terminar_la_ultima_dependencia(client, session, project):
    _plan(client, project, _t("T0", checked=True), _t("T1"), _t("T2"), _t("T3", depends_on=["T0", "T1", "T2", "T9"]))
    tareas = _por_codigo(session, project)

    def bloqueantes():
        datos = client.get(f"/api/tasks/{tareas['T3'].id}").json()
        assert datos["blocked"] == bool(datos["blocked_by"])
        return [b["ref"] for b in datos["blocked_by"]]

    assert bloqueantes() == ["T1", "T2"]  # T0 ya estaba hecha y T9 no existe
    for ref, quedan in (("T1", ["T2"]), ("T2", [])):
        client.patch(f"/api/tasks/{tareas[ref].id}/status", json={"status": "Terminado"})
        assert bloqueantes() == quedan
    assert _grupos(client)["pendientes"] == ["Tarea T3"]


# --- CA6 a CA10: el plan -----------------------------------------------------


def test_la_primera_vez_crea_solo_las_abiertas_y_repetir_no_toca_nada(client, session, project):
    plan = [
        _t("T1", checked=True),
        _t("T2", milestone="Hito 1", remaining="la prueba", waiting_for="acceso", waiting_on="Ana",
           follow_up_date=str(MANANA)),
    ]
    res = _plan(client, project, *plan)
    assert (res["created"], res["done"], res["total"]) == (["T2. Tarea T2"], 1, 2)

    tarea = client.get("/api/tasks", params={"project_id": project.id}).json()[0]
    assert {k: tarea[k] for k in ("plan_ref", "name", "plan_milestone", "remaining", "waiting_for", "waiting_on")} == {
        "plan_ref": "T2", "name": "Tarea T2", "plan_milestone": "Hito 1", "remaining": "la prueba",
        "waiting_for": "acceso", "waiting_on": "Ana",
    }
    assert (tarea["due_date"], tarea["in_today"], tarea["priority"]) == (None, False, "Media")

    antes = client.get(f"/api/projects/{project.id}").json()
    res = _plan(client, project, *plan)
    assert [res[k] for k in ("created", "updated", "finished", "reopened", "notices")] == [[]] * 5
    assert client.get("/api/tasks", params={"project_id": project.id}).json() == [tarea]
    assert client.get(f"/api/projects/{project.id}").json() == antes


def test_simular_no_guarda_nada(client, session, project):
    res = _plan(client, project, _t("T1"), dry_run=True)
    assert res["created"] == ["T1. Tarea T1"]
    session.expire_all()
    assert session.exec(select(Task)).all() == []
    assert client.get(f"/api/projects/{project.id}").json()["has_plan"] is False


def test_actualiza_lo_del_plan_y_respeta_lo_de_la_app(client, session, project):
    _plan(client, project, _t("T1", remaining="a", waiting_for="x"))
    task = _por_codigo(session, project)["T1"]
    cita = datetime(2027, 1, 4, 9)
    task.priority, task.postponed, task.due_date = TaskPriority.alta, True, date(2027, 1, 5)
    task.planned_start, task.planned_minutes, task.status = cita, 30, TaskStatus.en_proceso
    session.add(task)
    session.commit()

    res = _plan(client, project, _t("T1", "Otro nombre", milestone="Hito 2"))

    assert res["updated"] == ["T1. Otro nombre"]
    task = _por_codigo(session, project)["T1"]
    assert (task.name, task.plan_milestone, task.remaining, task.waiting_for) == ("Otro nombre", "Hito 2", None, None)
    assert (task.priority, task.postponed, task.due_date) == (TaskPriority.alta, True, date(2027, 1, 5))
    assert (task.planned_start, task.planned_minutes, task.status) == (cita, 30, TaskStatus.en_proceso)


def test_lo_cambiado_en_la_app_sobre_una_espera_no_se_deshace(client, session, project):
    espera = dict(waiting_for="acceso", waiting_on="Ana", follow_up_date=str(AYER))
    _plan(client, project, _t("T1", **espera), _t("T2", **espera), _t("T3"))
    tareas = _por_codigo(session, project)
    _esperar(client, tareas["T1"], follow_up_date=str(MANANA))
    _esperar(client, tareas["T2"], waiting_for=None)
    _esperar(client, tareas["T3"], waiting_for="a mano")

    _plan(client, project, _t("T1", **espera), _t("T2", **espera), _t("T3", remaining="algo"))
    tareas = _por_codigo(session, project)
    assert tareas["T1"].follow_up_date == MANANA
    assert (tareas["T2"].waiting_for, tareas["T3"].waiting_for) == (None, "a mano")

    # Lo que cambia en el plan sí llega: se quita en T1 y se cambia en T2.
    _plan(client, project, _t("T1"), _t("T2", waiting_for="otra cosa"), _t("T3"))
    tareas = _por_codigo(session, project)
    assert [tareas[r].waiting_for for r in ("T1", "T2", "T3")] == [None, "otra cosa", "a mano"]


def test_cerrar_y_reabrir_en_el_plan(client, session, project):
    _plan(client, project, _t("T1", waiting_for="x"), _t("T2"))
    res = _plan(client, project, _t("T1", checked=True), _t("T2"))
    assert res["finished"] == ["T1. Tarea T1"]
    tarea = _por_codigo(session, project)["T1"]
    assert (tarea.status, tarea.waiting_for) == (HECHA, None)

    check_and_run_weekly_archive(session, datetime.now() + timedelta(days=8))
    assert _por_codigo(session, project)["T1"].is_archived
    assert _plan(client, project, _t("T1", checked=True), _t("T2"))["created"] == []  # archivada: no se repite

    assert _plan(client, project, _t("T1"), _t("T2"))["reopened"] == ["T1. Tarea T1"]
    tarea = _por_codigo(session, project)["T1"]
    assert (tarea.status, tarea.is_archived) == (TaskStatus.pendiente, False)


def test_las_discrepancias_se_respetan_y_se_avisan(client, session, project):
    _plan(client, project, _t("T1"), _t("T2"), _t("T3"))
    tareas = _por_codigo(session, project)
    client.patch(f"/api/tasks/{tareas['T1'].id}/status", json={"status": "Terminado"})
    _plan(client, project, _t("T1"), _t("T2", checked=True), _t("T3"))
    client.patch(f"/api/tasks/{tareas['T2'].id}/status", json={"status": "Pendiente"})

    avisos = _plan(client, project, _t("T1"), _t("T2", checked=True))["notices"]

    assert [a.split(".")[0] for a in avisos] == ["T1", "T2", "T3"]
    estados = {r: t.status for r, t in _por_codigo(session, project).items()}
    assert estados == {"T1": HECHA, "T2": TaskStatus.pendiente, "T3": TaskStatus.pendiente}


def test_codigos_repetidos_o_proyecto_archivado(client, session, project):
    url = f"/api/projects/{project.id}/plan"
    assert client.post(url, json={"tasks": [_t("T1"), _t("T1", "otra")]}).status_code == 422
    client.post(f"/api/projects/{project.id}/archive")
    assert client.post(url, json={"tasks": [_t("T1")]}).status_code == 409
    assert session.exec(select(Task)).all() == []


def test_mover_a_otro_proyecto_la_suelta_de_su_plan(client, session, project):
    otro = Project(category_id=project.category_id, name="Otro")
    session.add(otro)
    session.commit()
    _plan(client, project, _t("T1"))
    _plan(client, otro, _t("T1"))
    task = _por_codigo(session, project)["T1"]
    datos = client.patch(f"/api/tasks/{task.id}", json={"project_id": otro.id}).json()
    assert (datos["project_id"], datos["plan_ref"]) == (otro.id, None)


# --- CA18 y CA19: progreso y actividad ---------------------------------------


def test_progreso_sin_plan_cuenta_archivadas_y_con_plan_sale_del_plan(client, session, project):
    p = project.id
    _add(session, project_id=p, name="hecha y archivada", status=HECHA, is_archived=True)
    _add(session, project_id=p, name="hecha", status=HECHA, due_date=AYER)
    _add(session, project_id=p, name="vencida", due_date=AYER)
    _add(session, project_id=p, name="espera", waiting_for="x", due_date=HOY)

    datos = client.get("/api/projects").json()[0]
    assert (datos["progress_done"], datos["progress_total"], datos["has_plan"]) == (2, 4, False)
    assert (datos["task_count"], datos["blocked_count"], datos["overdue_count"]) == (2, 1, 1)

    _plan(client, project, _t("T1", checked=True), _t("T2", checked=True), _t("T3"))
    datos = client.get(f"/api/projects/{p}").json()
    assert (datos["progress_done"], datos["progress_total"], datos["has_plan"]) == (2, 3, True)


def test_parado_a_los_14_dias_solo_con_tareas_abiertas(session, project):
    ahora = datetime(2026, 12, 24, 12)
    task = _add(session, project_id=project.id, name="t", last_activity_at=ahora - timedelta(days=14))
    assert read_project(session, project, ahora).stalled is False
    assert read_project(session, project, ahora + timedelta(seconds=1)).stalled is True
    task.status = HECHA
    session.add(task)
    session.commit()
    assert read_project(session, project, ahora + timedelta(days=30)).stalled is False


def test_la_actividad_cambia_al_tocar_la_tarea_y_no_con_las_limpiezas(client, session, project):
    vieja = datetime(2026, 1, 1)
    task = _add(session, project_id=project.id, name="t", last_activity_at=vieja)
    sub = client.post(f"/api/tasks/{task.id}/subtasks", json={"name": "s"}).json()

    def toca(llamada):
        task.last_activity_at = vieja
        session.add(task)
        session.commit()
        llamada()
        session.refresh(task)
        return task.last_activity_at != vieja

    url = f"/api/tasks/{task.id}"
    assert toca(lambda: client.patch(url, json={"description": "d"}))
    assert toca(lambda: client.patch(f"{url}/status", json={"status": "En proceso"}))
    assert toca(lambda: client.patch(f"{url}/due_date", json={"due_date": str(HOY)}))
    assert toca(lambda: client.patch(f"{url}/planning", json={"planned_start": f"{MANANA}T09:00"}))
    assert toca(lambda: client.patch(f"{url}/in_today", json={"in_today": True}))
    assert toca(lambda: client.patch(f"{url}/waiting", json={"waiting_for": "x"}))
    assert toca(lambda: client.patch(f"/api/subtasks/{sub['id']}", json={"is_checked": True}))
    assert toca(lambda: client.delete(f"/api/subtasks/{sub['id']}"))
    client.patch(f"{url}/status", json={"status": "Terminado"})
    assert not toca(lambda: check_and_run_weekly_archive(session, datetime.now() + timedelta(days=8)))


# --- CA23 y CA26: series y bandeja -------------------------------------------


def test_series_por_proyecto_con_tres_abiertas_o_mas(client, session, project):
    otro = Project(category_id=project.category_id, name="Otro")
    session.add(otro)
    session.commit()
    p = project.id
    _add(session, project_id=p, name="Clase 1", status=HECHA, is_archived=True)
    for n in (2, 3, 10):
        _add(session, project_id=p, name=f"Clase {n}")
    _add(session, project_id=p, name="Sección 1")
    _add(session, project_id=p, name="Sección 2")
    _add(session, project_id=otro.id, name="Clase 4")
    for n in range(3):
        _add(session, name=f"Suelta {n}")

    tareas = [t for ts in client.get("/api/tasks/pending").json().values() for t in ts]

    series = {t["name"]: t["series"] for t in tareas if t["series"]}
    assert set(series) == {"Clase 2", "Clase 3", "Clase 10"}
    assert series["Clase 10"] == {"key": f"{p}:clase", "number": 10, "done": 1, "total": 4}


def test_la_bandeja_se_vacia_al_llevar_la_tarea_a_un_proyecto(client, session, project):
    task = client.post("/api/tasks", json={"name": "apuntada"}).json()
    assert (task["in_today"], _grupos(client)["bandeja"]) == (False, ["apuntada"])
    client.patch(f"/api/tasks/{task['id']}", json={"project_id": project.id})
    grupos = _grupos(client)
    assert (grupos["bandeja"], grupos["pendientes"]) == ([], ["apuntada"])
