"""Pendientes: las tareas abiertas que no están en Hoy (vista Hoy) y las que
quedan por colocar en un hueco (Calendario).

Cada tarea sale en una sola lista. Lo urgente (vencido o que vence pronto) manda
sobre la marca de pospuesta, para que una fecha cercana no quede escondida.
"""

from datetime import date, datetime, time, timedelta

from sqlmodel import Session, or_, select

from app.models import Project, Task, TaskPriority, TaskStatus

URGENT_DAYS = 3

_PRIORITY_RANK = {TaskPriority.alta: 0, TaskPriority.media: 1, TaskPriority.baja: 2}


def _open_tasks():
    return (
        select(Task)
        .outerjoin(Project, Task.project_id == Project.id)
        .where(Task.is_archived == False)  # noqa: E712
        .where(Task.status != TaskStatus.terminado)
        .where(or_(Task.project_id == None, Project.is_archived == False))  # noqa: E711, E712
        .order_by(Task.created_at.desc())
    )


def get_pending(session: Session, today: date | None = None) -> dict[str, list[Task]]:
    tasks = session.exec(_open_tasks().where(Task.in_today == False)).all()  # noqa: E712
    return _group(tasks, today or date.today())


def get_placeable(session: Session, today: date | None = None) -> dict[str, list[Task]]:
    """Abiertas sin planificar, o planificadas en un día pasado y sin terminar.
    Las elegidas para Hoy van aparte, en el orden de Hoy."""
    today = today or date.today()
    tasks = session.exec(
        _open_tasks().where(or_(Task.planned_start == None, Task.planned_start < datetime.combine(today, time.min)))  # noqa: E711
    ).all()
    chosen = sorted((t for t in tasks if t.in_today), key=today_order)
    return {"hoy": chosen, **_group([t for t in tasks if not t.in_today], today)}


def today_order(task: Task):
    return (task.order_today is None, task.order_today or 0, task.created_at)


def _group(tasks: list[Task], today: date) -> dict[str, list[Task]]:
    horizon = today + timedelta(days=URGENT_DAYS)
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
