"""Días organizados: mide si la app sirve para organizar el día (hoja de ruta, fase 3).

Cuenta añadir algo a Hoy, reordenar Hoy o planificar una tarea, desde la app o
desde Claude. Quitar, completar o abrir la app no cuenta.
"""

from datetime import date, timedelta

from sqlalchemy.dialects.sqlite import insert
from sqlmodel import Session, func, select

from app.models import OrganizedDay

WINDOW_WORKDAYS = 10


def _today() -> date:
    return date.today()


def mark_day_organized(session: Session, day: date | None = None) -> None:
    """No hace commit: se guarda junto con el cambio que lo provoca. El insert
    ignora duplicados para que dos clics seguidos no choquen entre sí."""
    session.execute(insert(OrganizedDay).values(day=day or _today()).on_conflict_do_nothing())


def count_organized_days(session: Session, today: date | None = None) -> int:
    """Días organizados entre los últimos 10 de lunes a viernes, hoy incluido."""
    day = today or _today()
    workdays: list[date] = []
    while len(workdays) < WINDOW_WORKDAYS:
        if day.weekday() < 5:
            workdays.append(day)
        day -= timedelta(days=1)
    return session.exec(select(func.count()).where(OrganizedDay.day.in_(workdays))).one()
