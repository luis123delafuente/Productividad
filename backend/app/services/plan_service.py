"""Lleva a un proyecto las tareas del plan de su repo (spec estado-proyectos).

El plan manda sobre código, nombre, hito, dependencias y «Falta». De si está
cerrada y de a quién espera solo se aplica lo que cambia en el plan, para no
deshacer lo que se cambia en la app. Nunca borra, y nunca toca prioridad, Hoy,
fechas, «Posponer», planificación ni Google Calendar.
"""

import json
from datetime import datetime

from sqlmodel import Session, select

from app.models import Project, Task, TaskStatus
from app.schemas import PlanSyncResponse, PlanTask
from app.services.task_view import clear_waiting, touch


def sync_plan(session: Session, project: Project, tasks: list[PlanTask]) -> PlanSyncResponse:
    """Deja los cambios en la sesión, sin commit: quien llama decide si guardarlos."""
    result = PlanSyncResponse(
        created=[], updated=[], finished=[], reopened=[], notices=[],
        done=sum(t.checked for t in tasks), total=len(tasks),
    )
    known = {
        t.plan_ref: t
        for t in session.exec(select(Task).where(Task.project_id == project.id, Task.plan_ref != None)).all()  # noqa: E711
    }

    for item in tasks:
        label = f"{item.ref}. {item.name}"
        task = known.pop(item.ref, None)
        if task is None:
            if not item.checked:
                task = Task(project_id=project.id, plan_ref=item.ref, plan_checked=False, name=item.name)
                _apply(task, item)
                session.add(task)
                result.created.append(label)
            continue

        was_checked, task.plan_checked = task.plan_checked, item.checked
        done = task.status == TaskStatus.terminado
        if item.checked:
            if not was_checked and not done:
                task.status = TaskStatus.terminado
                clear_waiting(task)
                touch(task)
                result.finished.append(label)
            elif not done:
                result.notices.append(f"{label}: cerrada en el plan y abierta en la app.")
            continue
        if was_checked and done:
            task.status = TaskStatus.pendiente
            task.is_archived, task.archived_at = False, None
            task.waiting_from_plan = None
            _apply(task, item)
            touch(task)
            result.reopened.append(label)
        elif done:
            result.notices.append(f"{label}: terminada en la app y abierta en el plan.")
        elif _apply(task, item):
            touch(task)
            result.updated.append(label)

    for ref, task in known.items():
        if task.status != TaskStatus.terminado:
            result.notices.append(f"{ref}. {task.name}: ya no está en el plan y sigue abierta en la app.")

    changed = result.created or result.updated or result.finished or result.reopened
    if changed or (project.plan_done, project.plan_total) != (result.done, result.total):
        project.plan_done, project.plan_total = result.done, result.total
        project.plan_synced_at = datetime.now()
        session.add(project)
    return result


def _apply(task: Task, item: PlanTask) -> bool:
    """Datos que manda el plan. Devuelve si ha cambiado algo."""
    values = {
        "name": item.name,
        "plan_milestone": item.milestone,
        "plan_depends_on": ",".join(item.depends_on) or None,
        "remaining": item.remaining,
    }
    changed = False
    for key, value in values.items():
        if getattr(task, key) != value:
            setattr(task, key, value)
            changed = True

    waiting = _waiting_text(item.waiting_for, item.waiting_on, item.follow_up_date)
    if waiting != task.waiting_from_plan:
        previous = json.loads(task.waiting_from_plan)[0] if task.waiting_from_plan else None
        if waiting is not None:
            task.waiting_for, task.waiting_on, task.follow_up_date = (
                item.waiting_for, item.waiting_on, item.follow_up_date,
            )
        elif task.waiting_for == previous:
            clear_waiting(task)
        task.waiting_from_plan = waiting
        changed = True
    return changed


def _waiting_text(what, who, when) -> str | None:
    return json.dumps([what, who, str(when) if when else None], ensure_ascii=False) if what else None
