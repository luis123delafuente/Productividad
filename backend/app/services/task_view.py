"""Forma única en la que la API enseña una tarea, y qué la tiene bloqueada."""

import re
from datetime import datetime

from sqlmodel import Session, select
from sqlalchemy.orm import object_session

from app.models import Task, TaskStatus
from app.schemas import BlockerRead, TaskRead

_SERIES = re.compile(r"^(.*\D)(\d+)$")
MIN_SERIES = 3


def to_read(task: Task, warning: str | None = None) -> TaskRead:
    blockers = open_dependencies(object_session(task), task)
    return TaskRead(
        **task.model_dump(),
        project_name=task.project.name if task.project else None,
        category_id=task.project.category_id if task.project else None,
        calendar_sync_warning=warning,
        blocked=is_blocked(task, blockers),
        blocked_by=[BlockerRead(ref=t.plan_ref, name=t.name) for t in blockers],
        subtasks=list(task.subtasks),
        images=list(task.images),
    )


def open_dependencies(session: Session, task: Task) -> list[Task]:
    """Tareas abiertas del plan de las que depende. Las que no están en la app ya
    estaban cerradas al traer el plan, así que no bloquean."""
    refs = [r for r in (task.plan_depends_on or "").split(",") if r]
    if not refs or task.project_id is None or task.status == TaskStatus.terminado:
        return []
    return list(
        session.exec(
            select(Task)
            .where(Task.project_id == task.project_id, Task.plan_ref.in_(refs))
            .where(Task.status != TaskStatus.terminado)
            .order_by(Task.id)
        ).all()
    )


def is_blocked(task: Task, blockers: list[Task]) -> bool:
    return task.status != TaskStatus.terminado and bool(task.waiting_for or blockers)


def clear_waiting(task: Task) -> None:
    task.waiting_for = task.waiting_on = task.follow_up_date = None


def touch(task: Task) -> None:
    """Alguien ha trabajado en la tarea. Las limpiezas automáticas no llaman a esto."""
    task.last_activity_at = datetime.now()


def series_key(task: Task) -> tuple[int, str] | None:
    """«Clase 12» y «Clase 13» del mismo proyecto comparten clave."""
    match = _SERIES.match(task.name.strip())
    if match is None or task.project_id is None:
        return None
    return task.project_id, " ".join(match.group(1).casefold().split())


def series_number(task: Task) -> int:
    return int(_SERIES.match(task.name.strip()).group(2))
