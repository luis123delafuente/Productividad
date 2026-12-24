"""Datos del calendario de la app (vistas semana y dia).

Junta tres cosas para un rango de dias:
- bloques planificados (planned_start), solo en la app;
- marcadores de entrega (due_date);
- eventos de los calendarios de Google elegidos, de solo lectura.

Mismos filtros que el resto de vistas: tarea no archivada y proyecto no
archivado (o tarea suelta). Las tareas terminadas se siguen mostrando (tachadas
en el frontend) hasta el archivado semanal, igual que en el Kanban.
"""

from datetime import date, datetime, time, timedelta

from fastapi import APIRouter, Query
from sqlmodel import or_, select

from app.deps import SessionDep
from app.models import GoogleToken, Project, Task
from app.schemas import AgendaEvent, AgendaGoogleStatus, AgendaResponse, PlaceableResponse, TaskRead
from app.services import calendar_service
from app.services.pending_service import get_placeable

router = APIRouter(prefix="/api/agenda", tags=["agenda"])


def _to_read(task: Task) -> TaskRead:
    project = task.project
    return TaskRead(
        **task.model_dump(),
        project_name=project.name if project else None,
        category_id=project.category_id if project else None,
        subtasks=list(task.subtasks),
        images=list(task.images),
    )


def _visible_tasks():
    """Tareas no archivadas cuyo proyecto tampoco lo esta (o sin proyecto)."""
    return (
        select(Task)
        .outerjoin(Project, Task.project_id == Project.id)
        .where(
            Task.is_archived == False,  # noqa: E712
            or_(Task.project_id == None, Project.is_archived == False),  # noqa: E711, E712
        )
    )


@router.get("", response_model=AgendaResponse)
def get_agenda(
    session: SessionDep,
    start: date = Query(...),
    days: int = Query(default=7, ge=1, le=7),
):
    end = start + timedelta(days=days)
    range_start = datetime.combine(start, time.min)
    range_end = datetime.combine(end, time.min)

    blocks = session.exec(
        _visible_tasks()
        .where(Task.planned_start >= range_start, Task.planned_start < range_end)
        .order_by(Task.planned_start)
    ).all()
    deadlines = session.exec(
        _visible_tasks()
        .where(Task.due_date >= start, Task.due_date < end)
        .order_by(Task.due_date, Task.due_time)
    ).all()

    return AgendaResponse(
        blocks=[_to_read(t) for t in blocks],
        deadlines=[_to_read(t) for t in deadlines],
        **_google_events(session, start, end),
    )


def _google_events(session: SessionDep, start: date, end: date) -> dict:
    token = session.get(GoogleToken, 1)
    if token is None or not token.connected:
        return {"events": [], "google": AgendaGoogleStatus(connected=False)}

    read = calendar_service.list_events(session, start, end)
    session.refresh(token)  # list_events puede haber marcado needs_reauth
    if read is None:
        return {
            "events": [],
            "google": AgendaGoogleStatus(
                connected=True,
                needs_reauth=token.needs_reauth,
                error=not token.needs_reauth,
            ),
        }

    # Los eventos espejo de entregas ya salen como marcador de entrega: no
    # mostrarlos dos veces.
    mirrored = set(session.exec(select(Task.google_event_id).where(Task.google_event_id != None)).all())  # noqa: E711
    events = [AgendaEvent(**e) for e in read.events if e["id"] and e["id"] not in mirrored]
    return {"events": events, "google": AgendaGoogleStatus(connected=True, failed_calendars=read.failed)}


@router.get("/placeable", response_model=PlaceableResponse)
def list_placeable(session: SessionDep):
    """Lista de tareas por colocar, origen del arrastre al calendario."""
    return {group: [_to_read(t) for t in tasks] for group, tasks in get_placeable(session).items()}
