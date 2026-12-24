"""Cómo va cada proyecto: abiertas, bloqueadas, vencidas, progreso y actividad."""

from datetime import datetime, timedelta

from sqlmodel import Session, select

from app.models import Project, Task, TaskStatus
from app.schemas import ProjectRead
from app.services.task_view import is_blocked, open_dependencies

STALLED_DAYS = 14


def read_project(session: Session, project: Project, now: datetime | None = None) -> ProjectRead:
    now = now or datetime.now()
    tasks = session.exec(select(Task).where(Task.project_id == project.id)).all()
    open_tasks = [t for t in tasks if t.status != TaskStatus.terminado and not t.is_archived]
    has_plan = project.plan_total is not None
    moments = [t.last_activity_at for t in tasks] + [project.plan_synced_at]
    last_activity = max((m for m in moments if m is not None), default=None)
    return ProjectRead(
        **project.model_dump(),
        task_count=len(open_tasks),
        blocked_count=sum(is_blocked(t, open_dependencies(session, t)) for t in open_tasks),
        overdue_count=sum(t.due_date is not None and t.due_date < now.date() for t in open_tasks),
        progress_done=project.plan_done if has_plan else sum(t.status == TaskStatus.terminado for t in tasks),
        progress_total=project.plan_total if has_plan else len(tasks),
        has_plan=has_plan,
        last_activity_at=last_activity,
        stalled=bool(open_tasks) and last_activity is not None and last_activity < now - timedelta(days=STALLED_DAYS),
    )
