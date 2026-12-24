from datetime import date, datetime

from fastapi import APIRouter, HTTPException
from sqlalchemy import or_
from sqlmodel import select

from app.deps import SessionDep, TaskDep
from app.models import Project, Task, TaskStatus
from app.schemas import (
    PendingResponse,
    TaskCreate,
    TaskDeleteResponse,
    TaskDueDateUpdate,
    TaskInTodayUpdate,
    TaskPlanningUpdate,
    TaskPostponedUpdate,
    TaskRead,
    TaskStatusUpdate,
    TaskUpdate,
    TaskWaitingUpdate,
)
from app.services import calendar_service
from app.services.archive_service import restore_task
from app.services.organized_days_service import mark_day_organized
from app.services.pending_service import get_pending, read_groups
from app.services.task_view import clear_waiting, to_read, touch

router = APIRouter(prefix="/api/tasks", tags=["tasks"])

# Duracion de un bloque planificado cuando no se indica otra.
DEFAULT_PLANNED_MINUTES = 60


@router.post("", response_model=TaskRead, status_code=201)
def create_task(body: TaskCreate, session: SessionDep):
    task = Task(**body.model_dump())
    task.waiting_for = (task.waiting_for or "").strip() or None
    task.waiting_on = (task.waiting_on or "").strip() or None
    if task.waiting_for is None and (task.waiting_on or task.follow_up_date):
        raise HTTPException(status_code=422, detail="Falta qué se espera (waiting_for).")
    if task.status == TaskStatus.terminado:
        clear_waiting(task)
    session.add(task)
    if task.in_today:
        mark_day_organized(session)
    session.commit()
    session.refresh(task)

    warning = None
    if _wants_event(task):
        warning = calendar_service.create_event_for_task(session, task)
        session.refresh(task)
    return to_read(task, warning)


def _wants_event(task: Task) -> bool:
    """Solo una entrega con dia Y hora se refleja en Google Calendar. Una tarea
    con solo fecha limite vive unicamente en la app (marcador en su calendario)."""
    return task.due_date is not None and task.due_time is not None


@router.get("", response_model=list[TaskRead])
def list_tasks(session: SessionDep, project_id: int | None = None, sin_proyecto: bool = False):
    """Tareas activas en una lista plana (lo usa el servidor MCP). Excluye las
    archivadas y las de proyectos archivados; las sueltas (sin proyecto) salen
    siempre que no se filtre por proyecto, esten o no en Hoy."""
    query = select(Task).outerjoin(Project).where(Task.is_archived == False)  # noqa: E712
    if project_id is not None:
        query = query.where(Task.project_id == project_id)
    elif sin_proyecto:
        query = query.where(Task.project_id.is_(None))
    query = query.where(or_(Task.project_id.is_(None), Project.is_archived == False))  # noqa: E712
    tasks = session.exec(query.order_by(Task.project_id, Task.created_at)).all()
    return [to_read(t) for t in tasks]


@router.get("/pending", response_model=PendingResponse)
def list_pending(session: SessionDep):
    """Todas las tareas abiertas que no estan en Hoy, agrupadas y ordenadas."""

    return read_groups(session, get_pending(session))


@router.get("/{task_id}", response_model=TaskRead)
def get_task(task: TaskDep):
    return to_read(task)


@router.patch("/{task_id}", response_model=TaskRead)
def update_task(task: TaskDep, body: TaskUpdate, session: SessionDep):
    updates = body.model_dump(exclude_unset=True)
    if updates.get("project_id", task.project_id) != task.project_id:
        # Su codigo y sus dependencias son del plan del proyecto que deja.
        task.plan_ref = task.plan_milestone = task.plan_depends_on = None
        task.plan_checked = task.waiting_from_plan = None
    for key, value in updates.items():
        setattr(task, key, value)
    touch(task)
    session.add(task)
    session.commit()
    session.refresh(task)
    return to_read(task)


@router.patch("/{task_id}/status", response_model=TaskRead)
def update_task_status(task: TaskDep, body: TaskStatusUpdate, session: SessionDep):
    """Cambia el estado (columna del Kanban). NUNCA toca el calendario:
    completar una tarea antes de su fecha limite no debe borrar su evento."""
    task.status = body.status
    if task.status == TaskStatus.terminado:
        clear_waiting(task)
    touch(task)
    session.add(task)
    session.commit()
    session.refresh(task)
    return to_read(task)


@router.patch("/{task_id}/due_date", response_model=TaskRead)
def update_task_due_date(task: TaskDep, body: TaskDueDateUpdate, session: SessionDep):
    """Fecha y hora se actualizan por aqui, juntas o por separado.

    Un campo omitido en el cuerpo se deja como esta (mandarlo a null si lo que
    se quiere es borrarlo): asi una llamada que solo cambia la fecha no tira
    por accidente la hora que ya tenia la tarea.
    """
    sent = body.model_fields_set
    old_date, old_time = task.due_date, task.due_time
    new_date = body.due_date if "due_date" in sent else old_date
    new_time = body.due_time if "due_time" in sent else old_time
    # Una hora suelta no significa nada sin dia: quitar la fecha se lleva la hora.
    if new_date is None:
        new_time = None

    task.due_date = new_date
    task.due_time = new_time
    touch(task)
    session.add(task)
    session.commit()
    session.refresh(task)

    warning = None
    if (old_date, old_time) != (new_date, new_time):
        if _wants_event(task):
            # Crea el evento si no lo habia, o reescribe el existente (incluido
            # un evento heredado de todo el dia, que pasa a bloque horario).
            warning = calendar_service.update_event_for_task(session, task)
        elif task.google_event_id:
            # Sin fecha o sin hora ya no hay evento. Los eventos heredados de
            # todo el dia solo se borran aqui, cuando se toca la fecha de su tarea.
            warning = calendar_service.delete_event_for_task(session, task)
    session.refresh(task)
    return to_read(task, warning)


@router.patch("/{task_id}/planning", response_model=TaskRead)
def update_task_planning(task: TaskDep, body: TaskPlanningUpdate, session: SessionDep):
    """Planificacion (cuando se hace la tarea) en el calendario de la app.

    NUNCA toca Google Calendar: la planificacion vive solo en la app. Mismo
    criterio que due_date para campos omitidos frente a null.
    """
    sent = body.model_fields_set
    was_planned_for_today = _is_today(task.planned_start)
    if "planned_start" in sent:
        task.planned_start = body.planned_start
    if "planned_minutes" in sent:
        task.planned_minutes = body.planned_minutes

    if task.planned_start is None:
        task.planned_minutes = None
    elif task.planned_minutes is None:
        task.planned_minutes = DEFAULT_PLANNED_MINUTES

    if "planned_start" in sent and task.planned_start is not None:
        mark_day_organized(session)
    # Planificar para hoy es elegirla para Hoy. Moverla dentro del dia no: si se
    # quito de Hoy a proposito, no vuelve.
    if _is_today(task.planned_start) and not was_planned_for_today and task.status != TaskStatus.terminado:
        task.in_today = True
        task.postponed = False
    touch(task)
    session.add(task)
    session.commit()
    session.refresh(task)
    return to_read(task)


def _is_today(moment: datetime | None) -> bool:
    return moment is not None and moment.date() == date.today()


@router.patch("/{task_id}/in_today", response_model=TaskRead)
def update_task_in_today(task: TaskDep, body: TaskInTodayUpdate, session: SessionDep):
    """Quitar de Hoy nunca borra: la tarea vuelve a Pendientes, tambien si es
    una tarea suelta sin proyecto. No toca su evento de Google."""
    if body.in_today:
        if not task.in_today:
            mark_day_organized(session)
        task.postponed = False
    task.in_today = body.in_today
    touch(task)
    session.add(task)
    session.commit()
    session.refresh(task)
    return to_read(task)


@router.patch("/{task_id}/postponed", response_model=TaskRead)
def update_task_postponed(task: TaskDep, body: TaskPostponedUpdate, session: SessionDep):
    """Posponer ("ahora no") saca la tarea de Hoy. NUNCA toca la prioridad, las
    fechas ni Google Calendar."""
    task.postponed = body.postponed
    if body.postponed:
        task.in_today = False
    touch(task)
    session.add(task)
    session.commit()
    session.refresh(task)
    return to_read(task)


@router.patch("/{task_id}/waiting", response_model=TaskRead)
def update_task_waiting(task: TaskDep, body: TaskWaitingUpdate, session: SessionDep):
    """Espera a alguien. NUNCA toca el estado, la prioridad ni Google Calendar."""
    sent = {
        key: (value.strip() or None) if isinstance(value, str) else value
        for key, value in body.model_dump(exclude_unset=True).items()
    }
    if sent.get("waiting_for", task.waiting_for) is None:
        if "waiting_for" not in sent:
            raise HTTPException(status_code=422, detail="Falta qué se espera (waiting_for).")
        clear_waiting(task)
    elif task.status == TaskStatus.terminado:
        raise HTTPException(status_code=409, detail="La tarea está terminada: no puede esperar a nadie.")
    else:
        for key, value in sent.items():
            setattr(task, key, value)
    touch(task)
    session.add(task)
    session.commit()
    session.refresh(task)
    return to_read(task)


@router.post("/{task_id}/restore", response_model=TaskRead)
def restore_task_endpoint(task: TaskDep, session: SessionDep):
    touch(task)
    task = restore_task(session, task)
    return to_read(task)


@router.delete("/{task_id}", response_model=TaskDeleteResponse)
def delete_task(task: TaskDep, session: SessionDep):
    """Devuelve 200 con el aviso de Google (si fallo borrar el evento) en vez
    de 204, para que quien borra sepa que pudo quedar un evento huerfano."""
    warning = None
    if task.google_event_id:
        warning = calendar_service.delete_event_for_task(session, task)
    session.delete(task)
    session.commit()
    return TaskDeleteResponse(calendar_sync_warning=warning)
