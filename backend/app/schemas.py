import re
from datetime import date, datetime, time
from typing import Optional

from pydantic import field_validator
from sqlmodel import Field, SQLModel

from app.models import TaskPriority, TaskStatus


# ---- Category ----
class CategoryCreate(SQLModel):
    name: str


_HEX_COLOR = re.compile(r"^#[0-9a-fA-F]{6}$")


def _check_hex_color(value: Optional[str]) -> Optional[str]:
    """"#rrggbb" normalizado a minusculas. Validador explicito: el `regex=` de
    Field no se aplica en los modelos no-tabla de SQLModel con Pydantic v2."""
    if value is None:
        return None
    if not _HEX_COLOR.match(value):
        raise ValueError("El color debe tener el formato #rrggbb.")
    return value.lower()


class CategoryColorUpdate(SQLModel):
    # None = volver al color por defecto.
    color: Optional[str] = None

    _validate_color = field_validator("color")(_check_hex_color)


class CategoryRead(SQLModel):
    id: int
    name: str
    slug: str
    color: Optional[str] = None
    is_archived: bool
    archived_at: Optional[datetime] = None
    active_project_count: int
    archived_project_count: int


# ---- Project ----
class ProjectCreate(SQLModel):
    category_id: int
    name: str
    description: Optional[str] = None
    client: Optional[str] = None


class ProjectUpdate(SQLModel):
    name: Optional[str] = None
    description: Optional[str] = None
    client: Optional[str] = None


class ProjectRead(SQLModel):
    id: int
    category_id: int
    name: str
    description: Optional[str] = None
    client: Optional[str] = None
    is_archived: bool
    archived_at: Optional[datetime] = None
    created_at: datetime
    # Abiertas (sin terminar ni archivar).
    task_count: int = 0
    blocked_count: int = 0
    overdue_count: int = 0
    # Del plan del repo si lo hay; si no, de las tareas de la app, archivadas incluidas.
    progress_done: int = 0
    progress_total: int = 0
    has_plan: bool = False
    last_activity_at: Optional[datetime] = None
    # Con tareas abiertas y sin actividad en dos semanas.
    stalled: bool = False


# ---- Subtask ----
class SubtaskCreate(SQLModel):
    name: str


class SubtaskUpdate(SQLModel):
    name: Optional[str] = None
    is_checked: Optional[bool] = None


class SubtaskRead(SQLModel):
    id: int
    task_id: int
    name: str
    is_checked: bool


# ---- TaskImage ----
class TaskImageRead(SQLModel):
    id: int
    task_id: int
    filename: str
    content_type: str
    created_at: datetime


# ---- Task ----
class TaskCreate(SQLModel):
    # None = tarea suelta creada directamente desde Hoy, sin proyecto.
    project_id: Optional[int] = None
    name: str
    description: Optional[str] = None
    priority: TaskPriority = TaskPriority.media
    status: TaskStatus = TaskStatus.pendiente
    due_date: Optional[date] = None
    due_time: Optional[time] = None
    in_today: bool = False
    # Espera a alguien desde el principio (ver TaskWaitingUpdate).
    waiting_for: Optional[str] = Field(default=None, max_length=300)
    waiting_on: Optional[str] = Field(default=None, max_length=120)
    follow_up_date: Optional[date] = None


class TaskUpdate(SQLModel):
    name: Optional[str] = None
    description: Optional[str] = None
    priority: Optional[TaskPriority] = None
    project_id: Optional[int] = None
    remaining: Optional[str] = None


class TaskWaitingUpdate(SQLModel):
    """Omitir un campo lo deja como esta. `waiting_for` a null quita la espera
    entera; sin `waiting_for` no se puede guardar de quien ni cuando."""

    waiting_for: Optional[str] = Field(default=None, max_length=300)
    waiting_on: Optional[str] = Field(default=None, max_length=120)
    follow_up_date: Optional[date] = None


class TaskStatusUpdate(SQLModel):
    status: TaskStatus


class TaskDueDateUpdate(SQLModel):
    """Ambos campos son opcionales y se distinguen por `model_fields_set`:
    omitir uno lo deja como esta, mandarlo a null lo borra. Sin eso, el
    frontend que solo manda la fecha borraria la hora sin querer."""

    due_date: Optional[date] = None
    due_time: Optional[time] = None


class TaskPlanningUpdate(SQLModel):
    """Mismo criterio que TaskDueDateUpdate: omitir un campo lo deja como
    esta, mandar planned_start a null quita la tarea del calendario."""

    planned_start: Optional[datetime] = None
    planned_minutes: Optional[int] = Field(default=None, ge=5, le=720)


class TaskDeleteResponse(SQLModel):
    calendar_sync_warning: Optional[str] = None


class TaskInTodayUpdate(SQLModel):
    in_today: bool


class TaskPostponedUpdate(SQLModel):
    postponed: bool


class TaskReorderRequest(SQLModel):
    """Lista completa de ids ya en el orden final deseado (tal cual queda tras
    el drag & drop en el frontend), no una operacion incremental."""

    task_ids: list[int]


class KanbanReorderRequest(SQLModel):
    status: TaskStatus
    task_ids: list[int]


class BlockerRead(SQLModel):
    ref: str
    name: str


class SeriesRead(SQLModel):
    """Serie a la que pertenece la tarea («Clase 1», «Clase 2»…) y su avance."""

    key: str
    number: int
    done: int
    total: int


class TaskRead(SQLModel):
    id: int
    project_id: Optional[int] = None
    project_name: Optional[str] = None
    # Bloque del proyecto.
    category_id: Optional[int] = None
    name: str
    description: Optional[str] = None
    status: TaskStatus
    priority: TaskPriority
    due_date: Optional[date] = None
    due_time: Optional[time] = None
    planned_start: Optional[datetime] = None
    planned_minutes: Optional[int] = None
    created_at: datetime
    is_archived: bool
    archived_at: Optional[datetime] = None
    in_today: bool
    postponed: bool = False
    google_event_id: Optional[str] = None
    calendar_sync_warning: Optional[str] = None
    waiting_for: Optional[str] = None
    waiting_on: Optional[str] = None
    follow_up_date: Optional[date] = None
    remaining: Optional[str] = None
    plan_ref: Optional[str] = None
    plan_milestone: Optional[str] = None
    last_activity_at: Optional[datetime] = None
    # Espera a alguien o a otra tarea del plan que sigue abierta.
    blocked: bool = False
    blocked_by: list[BlockerRead] = []
    # Solo en las listas de Pendientes y Por colocar.
    series: Optional[SeriesRead] = None
    subtasks: list[SubtaskRead] = []
    images: list[TaskImageRead] = []


class PlanTask(SQLModel):
    ref: str = Field(min_length=2, max_length=20)
    name: str = Field(min_length=1, max_length=300)
    checked: bool = False
    milestone: Optional[str] = Field(default=None, max_length=300)
    remaining: Optional[str] = Field(default=None, max_length=1000)
    waiting_for: Optional[str] = Field(default=None, max_length=300)
    waiting_on: Optional[str] = Field(default=None, max_length=120)
    follow_up_date: Optional[date] = None
    depends_on: list[str] = []


class PlanSyncRequest(SQLModel):
    tasks: list[PlanTask] = Field(min_length=1)
    # Solo enseñar lo que cambiaria.
    dry_run: bool = False


class PlanSyncResponse(SQLModel):
    created: list[str]
    updated: list[str]
    finished: list[str]
    reopened: list[str]
    # Donde la app y el plan no coinciden y se respeta lo que hay en la app.
    notices: list[str]
    done: int
    total: int


class PendingResponse(SQLModel):
    urgentes: list[TaskRead]
    # Sin proyecto: apuntadas al vuelo, por clasificar.
    bandeja: list[TaskRead]
    pendientes: list[TaskRead]
    bloqueadas: list[TaskRead]
    mas_adelante: list[TaskRead]


class PlaceableResponse(PendingResponse):
    hoy: list[TaskRead]


# ---- Reglas de color de eventos ----
class ColorRuleCreate(SQLModel):
    keyword: str = Field(max_length=60)
    color: str

    _validate_color = field_validator("color")(_check_hex_color)


class ColorRuleUpdate(SQLModel):
    keyword: Optional[str] = Field(default=None, max_length=60)
    color: Optional[str] = None

    _validate_color = field_validator("color")(_check_hex_color)


class ColorRuleRead(SQLModel):
    id: int
    keyword: str
    color: str


# ---- Agenda (calendario de la app) ----
class AgendaEvent(SQLModel):
    """Evento de Google Calendar, de solo lectura. start/end son ISO 8601
    (`dateTime`) o, si `all_day`, fechas YYYY-MM-DD (end exclusivo)."""

    id: str
    summary: str
    start: str
    end: Optional[str] = None
    all_day: bool
    calendar_id: str = "primary"
    calendar_name: str = ""
    color: Optional[str] = None


class AgendaGoogleStatus(SQLModel):
    connected: bool
    needs_reauth: bool = False
    # Conectado y con token valido, pero la lectura de eventos fallo.
    error: bool = False
    # Nombres de los calendarios que no se pudieron leer (los demas si).
    failed_calendars: list[str] = []


class AgendaResponse(SQLModel):
    blocks: list["TaskRead"]
    deadlines: list["TaskRead"]
    events: list[AgendaEvent]
    google: AgendaGoogleStatus


# ---- Today ----
class TodayResponse(SQLModel):
    selected: list[TaskRead]
    suggestions: list[TaskRead]
    # Dias organizados de los ultimos 10 laborables.
    organized_days: int


# ---- Calendar ----
class CalendarStatus(SQLModel):
    connected: bool
    needs_reauth: bool = False
    google_account_email: Optional[str] = None


class GoogleCalendarUpdate(SQLModel):
    id: str = Field(min_length=1, max_length=300)
    name: str = Field(max_length=300)
    visible: bool
    color: Optional[str] = None

    _validate_color = field_validator("color")(_check_hex_color)


class GoogleCalendarRead(SQLModel):
    id: str
    name: str
    visible: bool
    color: Optional[str] = None


class GoogleCalendarsResponse(SQLModel):
    # Falta el permiso de listar: hay que volver a conectar la cuenta.
    needs_permission: bool = False
    error: bool = False
    calendars: list[GoogleCalendarRead] = []


class CalendarAuthUrl(SQLModel):
    url: str
