"""Backups de app.db (riesgos 2026-11-10, T17 y T18). Todo en tmp_path: nunca toca la base real."""

import os
import sqlite3
import time

import pytest

from app.backup import MAX_BACKUPS, backup_database, ensure_daily_backup

DIA = 86400


def _crear_db(path, valor="a"):
    con = sqlite3.connect(path)
    con.execute("CREATE TABLE IF NOT EXISTS t (v TEXT)")
    con.execute("INSERT INTO t VALUES (?)", (valor,))
    con.commit()
    con.close()


def _backup_falso(backups_dir, mtime):
    path = backups_dir / f"app_{int(mtime)}.db"
    path.write_bytes(b"x")
    os.utime(path, (mtime, mtime))
    return path


def _backups(backups_dir):
    return sorted(backups_dir.glob("app_*.db"))


# --- T17: backup diario ---------------------------------------------------


def test_backup_diario_se_crea_si_el_ultimo_tiene_mas_de_24h(tmp_path):
    db = tmp_path / "app.db"
    _crear_db(db)
    backups_dir = tmp_path / "backups"
    backups_dir.mkdir()
    ahora = time.time()
    _backup_falso(backups_dir, ahora - 2 * DIA)
    os.utime(db, (ahora - 60, ahora - 60))

    nuevo = ensure_daily_backup(db, now=ahora)

    assert nuevo is not None and nuevo.exists()
    con = sqlite3.connect(nuevo)
    assert con.execute("SELECT v FROM t").fetchall() == [("a",)]  # copia consistente y legible
    con.close()
    assert len(_backups(backups_dir)) == 2


def test_backup_diario_no_se_crea_si_el_ultimo_es_reciente(tmp_path):
    db = tmp_path / "app.db"
    _crear_db(db)
    backups_dir = tmp_path / "backups"
    backups_dir.mkdir()
    ahora = time.time()
    _backup_falso(backups_dir, ahora - 3600)

    assert ensure_daily_backup(db, now=ahora) is None
    assert len(_backups(backups_dir)) == 1


def test_backup_diario_no_se_crea_si_la_base_no_ha_cambiado(tmp_path):
    db = tmp_path / "app.db"
    _crear_db(db)
    backups_dir = tmp_path / "backups"
    backups_dir.mkdir()
    ahora = time.time()
    os.utime(db, (ahora - 3 * DIA, ahora - 3 * DIA))
    _backup_falso(backups_dir, ahora - 2 * DIA)

    assert ensure_daily_backup(db, now=ahora) is None
    assert len(_backups(backups_dir)) == 1


def test_backup_diario_se_crea_si_no_hay_ninguno(tmp_path):
    db = tmp_path / "app.db"
    _crear_db(db)

    assert ensure_daily_backup(db) is not None
    assert len(_backups(tmp_path / "backups")) == 1


# --- T18: poda que conserva backups antiguos ------------------------------


def test_bucle_de_reinicios_no_barre_los_backups_de_dias_anteriores(tmp_path):
    db = tmp_path / "app.db"
    _crear_db(db)
    backups_dir = tmp_path / "backups"
    backups_dir.mkdir()
    ahora = time.time()
    ayer = _backup_falso(backups_dir, ahora - 1.5 * DIA)  # 1,5 días: otro día natural aunque se ejecute a medianoche
    hace_3_semanas = _backup_falso(backups_dir, ahora - 21 * DIA)

    # 40 arranques seguidos en 5 minutos, cada uno con un mtime distinto de la base.
    for i in range(40):
        mtime = ahora - 300 + i * 7
        os.utime(db, (mtime, mtime))
        backup_database(db)

    restantes = _backups(backups_dir)
    assert ayer in restantes
    assert hace_3_semanas in restantes
    assert len(restantes) == MAX_BACKUPS + 2


def test_la_poda_borra_lo_que_sobra_fuera_de_las_ventanas(tmp_path):
    db = tmp_path / "app.db"
    _crear_db(db)
    backups_dir = tmp_path / "backups"
    backups_dir.mkdir()
    ahora = time.time()
    muy_viejo = _backup_falso(backups_dir, ahora - 200 * DIA)
    for i in range(MAX_BACKUPS):
        _backup_falso(backups_dir, ahora - 3600 - i * 60)
    os.utime(db, (ahora, ahora))

    backup_database(db)

    assert not muy_viejo.exists()
    assert len(_backups(backups_dir)) == MAX_BACKUPS


# --- Copia espejo fuera del disco (Google Drive) ---------------------------


def test_el_espejo_recibe_los_backups_que_le_faltan(tmp_path):
    db = tmp_path / "app.db"
    _crear_db(db)
    backups_dir = tmp_path / "backups"
    backups_dir.mkdir()
    ahora = time.time()
    previo = _backup_falso(backups_dir, ahora - 3 * DIA)
    espejo = tmp_path / "drive" / "Productividad-backups"

    nuevo = backup_database(db, mirror_dir=espejo)

    nombres = sorted(p.name for p in espejo.glob("app_*.db"))
    assert nombres == sorted([previo.name, nuevo.name])
    assert (espejo / previo.name).stat().st_mtime == previo.stat().st_mtime


def test_el_backup_diario_tambien_va_al_espejo(tmp_path):
    db = tmp_path / "app.db"
    _crear_db(db)
    espejo = tmp_path / "espejo"

    nuevo = ensure_daily_backup(db, mirror_dir=espejo)

    assert (espejo / nuevo.name).exists()


def test_el_espejo_se_poda_con_la_misma_politica(tmp_path):
    db = tmp_path / "app.db"
    _crear_db(db)
    espejo = tmp_path / "espejo"
    espejo.mkdir()
    ahora = time.time()
    muy_viejo = _backup_falso(espejo, ahora - 200 * DIA)
    for i in range(MAX_BACKUPS):
        _backup_falso(espejo, ahora - 3600 - i * 60)

    backup_database(db, mirror_dir=espejo)

    assert not muy_viejo.exists()
    assert len(list(espejo.glob("app_*.db"))) == MAX_BACKUPS


def test_si_el_espejo_falla_el_backup_local_se_hace_igual(tmp_path, caplog):
    db = tmp_path / "app.db"
    _crear_db(db)
    espejo = tmp_path / "no-es-carpeta"
    espejo.write_text("fichero, no carpeta")

    nuevo = backup_database(db, mirror_dir=espejo)

    assert nuevo is not None and nuevo.exists()
    assert "espejo" in caplog.text.lower()


# --- Imagenes adjuntas (fase 0 de la hoja de ruta) --------------------------


def _anadir_imagen(db, images_dir, nombre, contenido=b"png"):
    images_dir.mkdir(exist_ok=True)
    (images_dir / nombre).write_bytes(contenido)
    con = sqlite3.connect(db)
    con.execute("CREATE TABLE IF NOT EXISTS taskimage (storage_name TEXT)")
    con.execute("INSERT INTO taskimage VALUES (?)", (nombre,))
    con.commit()
    con.close()


def _borrar_imagen(db, images_dir, nombre):
    (images_dir / nombre).unlink()
    con = sqlite3.connect(db)
    con.execute("DELETE FROM taskimage WHERE storage_name = ?", (nombre,))
    con.commit()
    con.close()


def _copias(carpeta):
    return sorted(p.name for p in (carpeta / "images").iterdir())


@pytest.mark.parametrize("hacer_backup", [backup_database, ensure_daily_backup])
def test_las_imagenes_se_recuperan_desde_la_copia_y_desde_el_espejo(tmp_path, hacer_backup):
    db = tmp_path / "app.db"
    imagenes = tmp_path / "images"
    _anadir_imagen(db, imagenes, "a.png", b"contenido")
    (imagenes / "a-medias.png.tmp").write_bytes(b"x")
    espejo = tmp_path / "espejo"

    hacer_backup(db, mirror_dir=espejo, images_dir=imagenes)

    for carpeta in (tmp_path / "backups", espejo):
        assert _copias(carpeta) == ["a.png"]
        assert (carpeta / "images" / "a.png").read_bytes() == b"contenido"


def test_una_imagen_borrada_se_conserva_mientras_una_copia_de_la_base_la_use(tmp_path):
    db = tmp_path / "app.db"
    imagenes = tmp_path / "images"
    espejo = tmp_path / "espejo"
    ahora = time.time()
    _anadir_imagen(db, imagenes, "a.png")
    _anadir_imagen(db, imagenes, "b.png")
    os.utime(db, (ahora - 100, ahora - 100))
    antigua = backup_database(db, mirror_dir=espejo, images_dir=imagenes)

    _borrar_imagen(db, imagenes, "a.png")
    os.utime(db, (ahora, ahora))
    backup_database(db, mirror_dir=espejo, images_dir=imagenes)
    assert _copias(tmp_path / "backups") == _copias(espejo) == ["a.png", "b.png"]

    # Cuando la poda se lleva la ultima copia que la usaba, la imagen tambien se va.
    antigua.unlink()
    backup_database(db, mirror_dir=espejo, images_dir=imagenes)
    assert _copias(tmp_path / "backups") == _copias(espejo) == ["b.png"]


def test_si_una_copia_no_se_puede_leer_no_se_borra_ninguna_imagen(tmp_path):
    db = tmp_path / "app.db"
    imagenes = tmp_path / "images"
    _anadir_imagen(db, imagenes, "a.png")
    antigua = backup_database(db, images_dir=imagenes)
    antigua.write_bytes(b"esto no es una base de datos sqlite" * 100)

    _borrar_imagen(db, imagenes, "a.png")
    ahora = time.time() + 10
    os.utime(db, (ahora, ahora))
    backup_database(db, images_dir=imagenes)

    assert _copias(tmp_path / "backups") == ["a.png"]


def test_si_fallan_las_imagenes_el_backup_de_la_base_se_hace_igual(tmp_path, caplog):
    db = tmp_path / "app.db"
    imagenes = tmp_path / "images"
    _anadir_imagen(db, imagenes, "a.png")
    backups_dir = tmp_path / "backups"
    backups_dir.mkdir()
    (backups_dir / "images").write_text("fichero, no carpeta")

    nuevo = backup_database(db, images_dir=imagenes)

    assert nuevo is not None and nuevo.exists()
    assert "imagenes" in caplog.text.lower()
