"""Importacion de la copia local: dry-run por defecto y nunca pisa la base viva."""

import sqlite3
from pathlib import Path

from scripts.import_local_data import DEFAULT_LIVE_DB, run


def _make_source(folder: Path) -> Path:
    folder.mkdir(parents=True, exist_ok=True)
    db = folder / "app.db"
    images = folder / "images"
    images.mkdir()
    connection = sqlite3.connect(db)
    connection.execute("CREATE TABLE task (id INTEGER PRIMARY KEY, name TEXT)")
    connection.execute("INSERT INTO task (name) VALUES ('Desde el Mac')")
    connection.execute(
        "CREATE TABLE taskimage (id INTEGER PRIMARY KEY, storage_name TEXT)"
    )
    connection.execute("INSERT INTO taskimage (storage_name) VALUES ('foto.png')")
    connection.commit()
    connection.close()
    (images / "foto.png").write_bytes(b"png-bytes")
    return db


def test_dry_run_no_escribe_nada(tmp_path, capsys):
    source = _make_source(tmp_path / "origen")
    dest = tmp_path / "destino"
    code = run(["--source-db", str(source), "--dest-dir", str(dest)])
    assert code == 0
    assert not dest.exists()
    out = capsys.readouterr().out
    assert "Dry-run" in out
    assert "task: 1" in out


def test_apply_copia_base_e_imagenes(tmp_path):
    source = _make_source(tmp_path / "origen")
    dest = tmp_path / "destino"
    code = run(["--source-db", str(source), "--dest-dir", str(dest), "--apply"])
    assert code == 0
    copied = sqlite3.connect(dest / "app.db")
    assert copied.execute("SELECT name FROM task").fetchone()[0] == "Desde el Mac"
    copied.close()
    assert (dest / "images" / "foto.png").read_bytes() == b"png-bytes"
    # El origen sigue intacto.
    original = sqlite3.connect(source)
    assert original.execute("SELECT COUNT(*) FROM task").fetchone()[0] == 1
    original.close()


def test_no_pisa_destino_sin_replace(tmp_path):
    source = _make_source(tmp_path / "origen")
    dest = tmp_path / "destino"
    dest.mkdir()
    (dest / "app.db").write_bytes(b"ya-hay-datos")
    code = run(["--source-db", str(source), "--dest-dir", str(dest), "--apply"])
    assert code == 3
    assert (dest / "app.db").read_bytes() == b"ya-hay-datos"


def test_nunca_escribe_en_la_base_viva(tmp_path):
    source = _make_source(tmp_path / "origen")
    code = run(
        [
            "--source-db",
            str(source),
            "--dest-dir",
            str(DEFAULT_LIVE_DB.parent),
            "--apply",
            "--replace",
        ]
    )
    assert code == 2
