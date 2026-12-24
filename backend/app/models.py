from datetime import date, datetime, time
from enum import Enum
from typing import Optional

from sqlmodel import Field, Index, Relationship, SQLModel


class TaskStatus(str, Enum):
    pendiente = "Pendiente"
    en_proceso = "En proceso"
    terminado = "Terminado"


class TaskPriority(str, Enum):
    alta = "Alta"
    media = "Media"
    baja = "Baja"


class Category(SQLModel, table=True):
    id: Optional[int] = Field(default=None, primary_key=True)
    name: str = Field(unique=True)
    slug: str = Field(unique=True, index=True)
    # Color "#rrggbb" con el que se pintan en el calendario las tareas
    # planificadas de este bloque. None = color por defecto de la app.
    color: Optional[str] = None
    is_archived: bool = Field(default=False)
    archived_at: Optional[datetime] = None

    projects: list["Project"] = Relationship(
        back_populates="category",
        sa_relationship_kwargs={"cascade": "all, delete-orphan"},
    )


class Project(SQLModel, table=True):
    id: Optional[int] = Field(default=None, primary_key=True)
    category_id: int = Field(foreign_key="category.id", index=True)
    name: str
    description: Optional[str] = None
    client: Optional[str] = None
    is_archived: bool = Field(default=False)
    archived_at: Optional[datetime] = None
    created_at: datetime = Field(default_factory=datetime.now)

    # Progreso del plan del repo asociado (ver plan_service). None = sin plan.
    plan_total: Optional[int] = None
    plan_done: Optional[int] = None
    # Ultima vez que el plan trajo algun cambio.
    plan_synced_at: Optional[datetime] = None

    category: Category = Relationship(back_populates="projects")
    tasks: list["Task"] = Relationship(
        back_populates="project",
        sa_relationship_kwargs={"cascade": "all, delete-orphan"},
    )


class Task(SQLModel, table=True):
    # Dos sincronizaciones a la vez no pueden crear dos veces la misma tarea del plan.
    __table_args__ = (Index("ix_task_plan_ref", "project_id", "plan_ref", unique=True),)

    id: Optional[int] = Field(default=None, primary_key=True)
    # None = tarea suelta, sin proyecto (p.ej. "hacer la maleta", creada
    # directamente desde Hoy para un dia concreto, no vive en ningun Kanban).
    project_id: Optional[int] = Field(default=None, foreign_key="project.id", index=True)
    name: str
    description: Optional[str] = None
    status: TaskStatus = Field(default=TaskStatus.pendiente)
    priority: TaskPriority = Field(default=TaskPriority.media)
    due_date: Optional[date] = None
    # Hora concreta dentro de due_date. None = la tarea solo tiene dia
    # (fecha limite); con hora, es una cita: el evento de Google Calendar
    # pasa de ser de todo el dia a un bloque horario. Nunca tiene sentido
    # sin due_date, y quitar la fecha la borra tambien.
    due_time: Optional[time] = None
    # Planificacion: cuando se piensa HACER la tarea (bloque en el calendario
    # de la app). Independiente de la entrega (due_date/due_time) y nunca se
    # manda a Google. None = sin planificar (aparece en la bandeja).
    planned_start: Optional[datetime] = None
    planned_minutes: Optional[int] = None
    created_at: datetime = Field(default_factory=datetime.now)

    # Archivado semanal automático (independiente del archivado de proyecto).
    is_archived: bool = Field(default=False)
    archived_at: Optional[datetime] = None

    # Seleccion manual para la vista "Hoy".
    in_today: bool = Field(default=False)

    # "Ahora no": sale plegada en "Mas adelante". Independiente de la prioridad;
    # anadirla a Hoy quita la marca.
    postponed: bool = Field(default=False)

    # Orden manual explicito, uno por vista (son independientes: reordenar en
    # Hoy no debe alterar la posicion de la tarea dentro de su columna del
    # Kanban, y viceversa). None = nunca se ha reordenado a mano en esa vista
    # todavia, y se ordena por fecha de creacion como hasta ahora; cualquier
    # tarea con un entero asignado se ordena siempre antes que las que tienen
    # None.
    order_today: Optional[int] = Field(default=None)
    order_kanban: Optional[int] = Field(default=None)

    # Id del evento espejo en Google Calendar (fuente de verdad unica).
    google_event_id: Optional[str] = None

    # Espera a alguien: que, de quien y cuando reclamarlo. Sin `waiting_for` no hay
    # espera. Independiente del estado y de la prioridad.
    waiting_for: Optional[str] = None
    waiting_on: Optional[str] = None
    follow_up_date: Optional[date] = None
    # Que falta para terminarla, en una frase.
    remaining: Optional[str] = None

    # Tarea traida del plan de un repo: codigo ("T53b"), hito y codigos de los que
    # depende, separados por comas.
    plan_ref: Optional[str] = None
    plan_milestone: Optional[str] = None
    plan_depends_on: Optional[str] = None
    # Lo ultimo que se leyo en el plan (cerrada o no, y su linea «Espera»): solo se
    # aplica lo que cambia alli, para no deshacer lo que se cambia en la app.
    plan_checked: Optional[bool] = None
    waiting_from_plan: Optional[str] = None

    # Ultima vez que alguien toco la tarea. Las limpiezas automaticas no cuentan.
    last_activity_at: Optional[datetime] = Field(default_factory=datetime.now)

    project: Optional[Project] = Relationship(back_populates="tasks")
    subtasks: list["Subtask"] = Relationship(
        back_populates="task",
        sa_relationship_kwargs={"cascade": "all, delete-orphan"},
    )
    images: list["TaskImage"] = Relationship(
        back_populates="task",
        sa_relationship_kwargs={"cascade": "all, delete-orphan"},
    )


class Subtask(SQLModel, table=True):
    id: Optional[int] = Field(default=None, primary_key=True)
    task_id: int = Field(foreign_key="task.id", index=True)
    name: str
    is_checked: bool = Field(default=False)

    task: Task = Relationship(back_populates="subtasks")


class TaskImage(SQLModel, table=True):
    """Imagen de referencia adjunta a la descripcion de una tarea.

    El binario vive en disco (`images_dir / storage_name`) para no inflar
    `app.db` ni sus copias de seguridad diarias en Google Drive; aqui solo se
    guardan los metadatos y la relacion con la tarea.
    """

    id: Optional[int] = Field(default=None, primary_key=True)
    task_id: int = Field(foreign_key="task.id", index=True)
    filename: str
    content_type: str
    storage_name: str = Field(unique=True)
    created_at: datetime = Field(default_factory=datetime.now)

    task: Task = Relationship(back_populates="images")


class EventColorRule(SQLModel, table=True):
    """Regla de color para eventos de Google en el calendario de la app: si el
    titulo contiene `keyword` (sin distinguir mayusculas ni acentos), el evento
    se pinta con `color`. Gana la primera regla, por orden de creacion."""

    id: Optional[int] = Field(default=None, primary_key=True)
    keyword: str
    color: str
    created_at: datetime = Field(default_factory=datetime.now)


class OrganizedDay(SQLModel, table=True):
    """Un dia en el que se organizo algo (ver organized_days_service)."""

    day: date = Field(primary_key=True)


class GoogleCalendarPref(SQLModel, table=True):
    """Calendario de Google elegido en Ajustes. Sin fila: el principal
    (id "primary") se ve y los demas no."""

    id: str = Field(primary_key=True)
    name: str
    visible: bool = Field(default=False)
    # None = sin color propio (gris, como siempre).
    color: Optional[str] = None


class GoogleToken(SQLModel, table=True):
    """Fila unica (id=1) con las credenciales OAuth del usuario."""

    id: Optional[int] = Field(default=1, primary_key=True)
    access_token: Optional[str] = None
    refresh_token: Optional[str] = None
    token_expiry: Optional[datetime] = None
    scope: Optional[str] = None
    connected: bool = Field(default=False)
    # Google rechazo el refresh token (caducado o revocado): la conexion sigue
    # marcada como `connected` pero ya no sirve, hasta que el usuario reconecte.
    needs_reauth: bool = Field(default=False)
    google_account_email: Optional[str] = None


class AppSettings(SQLModel, table=True):
    """Fila unica (id=1) con el estado del archivado semanal y la limpieza diaria de Hoy."""

    id: Optional[int] = Field(default=1, primary_key=True)
    last_weekly_archive_run: Optional[datetime] = None
    last_daily_today_reset_run: Optional[datetime] = None
