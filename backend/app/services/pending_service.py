"""Pendientes de la vista Hoy: todas las tareas abiertas que no están en Hoy.

Cada tarea sale en una sola lista. Lo urgente (vencido o que vence pronto) manda
sobre la marca de pospuesta, para que una fecha cercana no quede escondida.
"""

from datetime import date, timedelta

from sqlmodel import Session, or_, select

from app.models import Project, Task, TaskPriority, TaskStatus

URGENT_DAYS = 3

_PRIORITY_RANK = {TaskPriority.alta: 0, TaskPriority.media: 1, TaskPriority.baja: 2}


def get_pending(session: Session, today: date | None = None) -> dict[str, list[Task]]:
    horizon = (today or date.today()) + timedelta(days=URGENT_DAYS)
    tasks = session.exec(
        select(Task)
        .outerjoin(Project, Task.project_id == Project.id)
        .where(Task.is_archived == False)  # noqa: E712
        .where(Task.in_today == False)  # noqa: E712
        .where(Task.status != TaskStatus.terminado)
        .where(or_(Task.project_id == None, Project.is_archived == False))  # noqa: E711, E712
        .order_by(Task.created_at.desc())
    ).all()

    urgent = [t for t in tasks if t.due_date is not None and t.due_date <= horizon]
    rest = [t for t in tasks if t.due_date is None or t.due_date > horizon]
    # Los sort son estables: a igualdad, queda lo más reciente primero.
    urgent.sort(key=lambda t: (t.due_date, _PRIORITY_RANK[t.priority]))
    rest.sort(key=lambda t: (t.status != TaskStatus.en_proceso, _PRIORITY_RANK[t.priority]))
    return {
        "urgentes": urgent,
        "pendientes": [t for t in rest if not t.postponed],
        "mas_adelante": [t for t in rest if t.postponed],
    }
