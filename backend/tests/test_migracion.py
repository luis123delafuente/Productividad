"""Migración de una base con el esquema en uso antes de `task.postponed` (CA17)."""

import sqlite3

import pytest
from sqlmodel import create_engine

from app import database

# Copia literal del esquema de app.db a 2026-12-24 (tablas que tocan las migraciones).
ESQUEMA_ANTERIOR = """
CREATE TABLE category (
    id INTEGER NOT NULL, name VARCHAR NOT NULL, slug VARCHAR NOT NULL,
    is_archived BOOLEAN NOT NULL DEFAULT 0, archived_at DATETIME, color VARCHAR,
    PRIMARY KEY (id), UNIQUE (name));
CREATE TABLE project (
    id INTEGER NOT NULL, category_id INTEGER NOT NULL, name VARCHAR NOT NULL, description VARCHAR,
    client VARCHAR, is_archived BOOLEAN NOT NULL, archived_at DATETIME, created_at DATETIME NOT NULL,
    PRIMARY KEY (id), FOREIGN KEY(category_id) REFERENCES category (id));
CREATE TABLE "task" (
    id INTEGER NOT NULL, project_id INTEGER, name VARCHAR NOT NULL, status VARCHAR NOT NULL,
    priority VARCHAR NOT NULL, due_date DATE, created_at DATETIME NOT NULL, is_archived BOOLEAN NOT NULL,
    archived_at DATETIME, in_today BOOLEAN NOT NULL, google_event_id VARCHAR, description VARCHAR,
    order_today INTEGER, order_kanban INTEGER, due_time TIME, planned_start DATETIME, planned_minutes INTEGER,
    PRIMARY KEY (id), FOREIGN KEY(project_id) REFERENCES project (id));
CREATE INDEX ix_task_project_id ON task (project_id);
CREATE TABLE subtask (
    id INTEGER NOT NULL, task_id INTEGER NOT NULL, name VARCHAR NOT NULL, is_checked BOOLEAN NOT NULL,
    PRIMARY KEY (id), FOREIGN KEY(task_id) REFERENCES task (id));
INSERT INTO category (id, name, slug) VALUES (1, 'Trabajo', 'trabajo');
INSERT INTO project (id, category_id, name, is_archived, created_at)
    VALUES (1, 1, 'P', 0, '2026-10-01 09:00:00.000000');
INSERT INTO task VALUES
    (1, 1, 'Completa', 'en_proceso', 'alta', '2026-12-30', '2026-10-01 09:00:00.000000', 0, NULL, 1, 'ev1',
     'desc', 2, 3, '10:00:00.000000', '2026-12-29 09:00:00.000000', 45),
    (2, NULL, 'Suelta', 'pendiente', 'media', NULL, '2026-10-02 09:00:00.000000', 0, NULL, 0, NULL,
     NULL, NULL, NULL, NULL, NULL, NULL),
    (3, 1, 'Archivada', 'terminado', 'media', NULL, '2026-10-02 09:00:00.000000', 1, '2026-11-02 00:10:00.000000', 0,
     NULL, NULL, NULL, NULL, NULL, NULL, NULL);
INSERT INTO subtask VALUES (1, 1, 'Paso', 1);
"""


@pytest.fixture
def base_antigua(tmp_path, monkeypatch):
    path = tmp_path / "app.db"
    con = sqlite3.connect(path)
    con.executescript(ESQUEMA_ANTERIOR)
    con.close()
    engine = create_engine(f"sqlite:///{path}")
    monkeypatch.setattr(database, "engine", engine)
    yield path
    engine.dispose()


def _filas(path, tabla):
    con = sqlite3.connect(path)
    con.row_factory = sqlite3.Row
    filas = [dict(f) for f in con.execute(f"SELECT * FROM {tabla} ORDER BY id")]
    con.close()
    return filas


COLUMNAS_NUEVAS = (
    "postponed", "waiting_for", "waiting_on", "follow_up_date", "remaining", "plan_ref", "plan_milestone",
    "plan_depends_on", "plan_checked", "waiting_from_plan", "last_activity_at",
)
COLUMNAS_PROYECTO = ("plan_total", "plan_done", "plan_synced_at")


def _quitar(fila, columnas):
    return {c: fila.pop(c) for c in columnas}


def test_la_base_anterior_se_actualiza_sin_perder_datos(base_antigua):
    antes = {t: _filas(base_antigua, t) for t in ("category", "project", "task", "subtask")}

    database.init_db()
    despues = {t: _filas(base_antigua, t) for t in antes}

    nuevas = [_quitar(t, COLUMNAS_NUEVAS) for t in despues["task"]]
    assert [n.pop("last_activity_at") for n in nuevas] == [t["archived_at"] or t["created_at"] for t in antes["task"]]
    assert [n.pop("postponed") for n in nuevas] == [0] * len(nuevas)
    assert all(v is None for n in nuevas for v in n.values())
    assert all(v is None for p in despues["project"] for v in _quitar(p, COLUMNAS_PROYECTO).values())
    assert despues == antes

    database.init_db()  # arrancar otra vez no cambia nada
    otra_vez = _filas(base_antigua, "task")
    for t in otra_vez:
        _quitar(t, COLUMNAS_NUEVAS)
    assert otra_vez == antes["task"]

    con = sqlite3.connect(base_antigua)
    assert con.execute("PRAGMA integrity_check").fetchone() == ("ok",)
    assert con.execute("PRAGMA foreign_key_check").fetchall() == []
    assert con.execute("SELECT count(*) FROM organizedday").fetchone() == (0,)
    con.close()
