"""Cómo va un proyecto, o todos, en una sola llamada (herramienta estado_proyecto)."""

from pd_api import ApiError, NotFound

ORDEN_PRIORIDAD = {"Alta": 0, "Media": 1, "Baja": 2}
MAX_SIGUIENTES = 5


def _titulo(tarea):
    codigo = f"{tarea['plan_ref']}. " if tarea.get("plan_ref") else ""
    return f"#{tarea['id']} {codigo}{tarea['name']}"


def _resumen(proyecto):
    actividad = proyecto.get("last_activity_at")
    return {
        "id": proyecto["id"],
        "name": proyecto["name"],
        "progreso": f"{proyecto['progress_done']} de {proyecto['progress_total']}",
        "abiertas": proyecto["task_count"],
        "bloqueadas": proyecto["blocked_count"],
        "vencidas": proyecto["overdue_count"],
        "ultima_actividad": actividad[:10] if actividad else None,
        "parado": proyecto["stalled"],
    }


def _bloqueo(tarea):
    return {
        "tarea": _titulo(tarea),
        "espera": tarea.get("waiting_for"),
        "de": tarea.get("waiting_on"),
        "reclamar": tarea.get("follow_up_date"),
        "espera_a_tareas": [f"{b['ref']}. {b['name']}" for b in tarea.get("blocked_by") or []],
        "falta": tarea.get("remaining"),
    }


def _linea(tarea):
    return {"tarea": _titulo(tarea), "entrega": tarea.get("due_date"), "falta": tarea.get("remaining")}


def estado_proyecto(project_id, request):
    if project_id is None:
        return {"proyectos": [_resumen(p) for p in request("GET", "/projects")]}
    try:
        proyecto = request("GET", f"/projects/{project_id}")
    except NotFound:
        raise ApiError(f"El proyecto #{project_id} no existe.") from None
    if proyecto.get("is_archived"):
        raise ApiError(f"El proyecto #{project_id} ({proyecto['name']}) está archivado.")
    abiertas = [t for t in request("GET", f"/tasks?project_id={project_id}") if t["status"] != "Terminado"]
    libres = [t for t in abiertas if not t["blocked"]]
    siguientes = sorted(
        (t for t in libres if t["status"] != "En proceso"),
        key=lambda t: (t["postponed"], t.get("due_date") or "9999", ORDEN_PRIORIDAD[t["priority"]], t["id"]),
    )
    return {
        "proyecto": _resumen(proyecto),
        "en_curso": [_linea(t) for t in libres if t["status"] == "En proceso"],
        "bloqueadas": [_bloqueo(t) for t in abiertas if t["blocked"]],
        "siguientes": [_linea(t) for t in siguientes[:MAX_SIGUIENTES]],
        "mas_sin_empezar": max(0, len(siguientes) - MAX_SIGUIENTES),
    }
