"""Pendientes: las tareas abiertas que no están en Hoy (vista Hoy) y las que
quedan por colocar en un hueco (Calendario).

Cada tarea sale en una sola lista. Lo urgente (vencido, que vence pronto o que
toca reclamar) manda sobre bloqueada y pospuesta, para que una fecha cercana no
quede escondida en un grupo plegado.
"""

from collections import defaultdict
from datetime import date, datetime, time, timedelta

from sqlmodel import Session, or_, select

from app.models import Project, Task, TaskPriority, TaskStatus
from app.schemas import SeriesRead, TaskRead
from app.services.task_view import MIN_SERIES, is_blocked, open_dependencies, series_key, series_number, to_read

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
    return _group(session, tasks, today or date.today())


def get_placeable(session: Session, today: date | None = None) -> dict[str, list[Task]]:
    """Abiertas sin planificar, o planificadas en un día pasado y sin terminar.
    Las elegidas para Hoy van aparte, en el orden de Hoy."""
    today = today or date.today()
    tasks = session.exec(
        _open_tasks().where(or_(Task.planned_start == None, Task.planned_start < datetime.combine(today, time.min)))  # noqa: E711
    ).all()
    chosen = sorted((t for t in tasks if t.in_today), key=today_order)
    return {"hoy": chosen, **_group(session, [t for t in tasks if not t.in_today], today)}


def today_order(task: Task):
    return (task.order_today is None, task.order_today or 0, task.created_at)


def _group(session: Session, tasks: list[Task], today: date) -> dict[str, list[Task]]:
    horizon = today + timedelta(days=URGENT_DAYS)

    def urgent_day(task: Task) -> date | None:
        """Día que la hace urgente: el de entrega o, si ya toca, el de reclamar."""
        days = []
        if task.due_date is not None and task.due_date <= horizon:
            days.append(task.due_date)
        if task.waiting_for and task.follow_up_date is not None and task.follow_up_date <= today:
            days.append(task.follow_up_date)
        return min(days, default=None)

    urgent = [t for t in tasks if urgent_day(t) is not None]
    rest = [t for t in tasks if urgent_day(t) is None]
    blocked_ids = {t.id for t in rest if is_blocked(t, open_dependencies(session, t))}
    blocked = [t for t in rest if t.id in blocked_ids]
    free = [t for t in rest if t.id not in blocked_ids]
    # Los sort son estables: a igualdad, queda lo más reciente primero.
    urgent.sort(key=lambda t: (urgent_day(t), _PRIORITY_RANK[t.priority]))
    blocked.sort(key=lambda t: (t.follow_up_date or date.max, _PRIORITY_RANK[t.priority]))
    free.sort(key=lambda t: (t.status != TaskStatus.en_proceso, _PRIORITY_RANK[t.priority]))
    active = [t for t in free if not t.postponed]
    return {
        "urgentes": urgent,
        "bandeja": [t for t in active if t.project_id is None],
        "pendientes": [t for t in active if t.project_id is not None],
        "bloqueadas": blocked,
        "mas_adelante": [t for t in free if t.postponed],
    }


def read_groups(session: Session, groups: dict[str, list[Task]]) -> dict[str, list[TaskRead]]:
    series = _series(session)

    def read(task: Task) -> TaskRead:
        item = to_read(task)
        item.series = series.get(task.id)
        return item

    return {name: [read(t) for t in tasks] for name, tasks in groups.items()}


def _series(session: Session) -> dict[int, SeriesRead]:
    """Tareas que solo se distinguen por el número final, con tres o más abiertas."""
    families = defaultdict(list)
    for task in session.exec(select(Task).where(Task.project_id != None)).all():  # noqa: E711
        key = series_key(task)
        if key is not None:
            families[key].append(task)

    found = {}
    for (project_id, prefix), tasks in families.items():
        open_tasks = [t for t in tasks if t.status != TaskStatus.terminado and not t.is_archived]
        if len(open_tasks) < MIN_SERIES:
            continue
        done = sum(t.status == TaskStatus.terminado for t in tasks)
        for task in open_tasks:
            found[task.id] = SeriesRead(
                key=f"{project_id}:{prefix}", number=series_number(task), done=done, total=len(tasks)
            )
    return found
