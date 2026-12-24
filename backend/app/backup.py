"""Backups automaticos de app.db.

No hay proceso en segundo plano ni cron:
- al arrancar el backend (antes de tocar la base de datos) se copia app.db a
  data/backups/ con el mtime de la base en el nombre;
- mientras el servicio sigue vivo, ensure_daily_backup() hace otra copia si la
  ultima tiene mas de 24 h y la base ha cambiado desde entonces. La llama un
  middleware de main.py como mucho una vez por hora.

La poda conserva los MAX_BACKUPS mas recientes y, ademas, el ultimo de cada dia
(KEEP_DAYS) y de cada semana (KEEP_WEEKS). Asi un bucle de reinicios (p. ej. una
migracion rota con launchd relanzando cada 10 s) no puede barrer las copias
sanas de dias anteriores.

Si BACKUP_MIRROR_DIR esta configurado (backend/.env), cada backup se copia
tambien alli: es la copia fuera del disco (carpeta de Google Drive).

Las imagenes adjuntas a tareas van aparte, en backups/images/ (y en el espejo):
una sola copia de cada una, porque nunca cambian. Se conservan mientras alguna
copia de la base las use, aunque ya se hayan borrado de la app, para que
restaurar una copia antigua recupere tambien sus imagenes.
"""

import logging
import os
import shutil
import sqlite3
import time
from datetime import datetime
from pathlib import Path

logger = logging.getLogger(__name__)

MAX_BACKUPS = 30
KEEP_DAYS = 14
KEEP_WEEKS = 8
DAILY_INTERVAL = 24 * 3600


def _destination(db_path: Path, backups_dir: Path) -> Path:
    stamp = int(db_path.stat().st_mtime)
    return backups_dir / f"{db_path.stem}_{stamp}{db_path.suffix}"


def _list_backups(backups_dir: Path, stem: str, suffix: str) -> list[Path]:
    """Backups de la base, del mas reciente al mas antiguo."""
    return sorted(
        backups_dir.glob(f"{stem}_*{suffix}"),
        key=lambda p: p.stat().st_mtime,
        reverse=True,
    )


def sync_mirror(backups_dir: Path, mirror_dir: Path | None, stem: str = "app", suffix: str = ".db") -> None:
    """Copia a mirror_dir (p. ej. una carpeta de Google Drive) los backups que le
    falten y lo poda con la misma politica. Es la copia fuera del disco: si falla
    (Drive cerrado, sin red), se registra y el backup local sigue valiendo."""
    if mirror_dir is None:
        return
    try:
        mirror_dir.mkdir(parents=True, exist_ok=True)
        for backup in _list_backups(backups_dir, stem, suffix):
            target = mirror_dir / backup.name
            if not target.exists():
                tmp = target.with_suffix(target.suffix + ".tmp")
                shutil.copy2(backup, tmp)
                tmp.replace(target)
        _prune_old_backups(mirror_dir, stem, suffix)
    except OSError:
        logger.exception("Fallo copiando los backups al espejo %s", mirror_dir)


def _referenced_images(backup: Path) -> set[str]:
    """Imagenes que usa una copia de la base (vacio si es anterior a las imagenes)."""
    con = sqlite3.connect(f"file:{backup}?mode=ro", uri=True)
    try:
        if not con.execute("SELECT 1 FROM sqlite_master WHERE name = 'taskimage'").fetchone():
            return set()
        return {row[0] for row in con.execute("SELECT storage_name FROM taskimage")}
    finally:
        con.close()


def _copy_missing_images(source: Path, target_dir: Path) -> None:
    target_dir.mkdir(parents=True, exist_ok=True)
    for image in source.iterdir():
        target = target_dir / image.name
        if image.suffix == ".tmp" or not image.is_file() or target.exists():
            continue
        tmp = target.with_suffix(target.suffix + ".tmp")
        shutil.copy2(image, tmp)
        tmp.replace(target)


def sync_images(images_dir: Path | None, backups_dir: Path, mirror_dir: Path | None, stem: str, suffix: str) -> None:
    """Copia las imagenes nuevas a backups/images/ y al espejo, y quita las que ya
    no usa ninguna copia de la base. Un fallo se registra y no afecta a la copia
    de la base; si alguna copia no se puede leer, no se borra ninguna imagen."""
    if images_dir is None:
        return
    local = backups_dir / "images"
    targets = [local]
    try:
        if images_dir.is_dir():
            _copy_missing_images(images_dir, local)
        if not local.is_dir():
            return
        if mirror_dir is not None:
            _copy_missing_images(local, mirror_dir / "images")
            targets.append(mirror_dir / "images")
    except OSError:
        logger.exception("Fallo copiando las imagenes a los backups")
        return

    try:
        in_use = {p.name for p in images_dir.iterdir()} if images_dir.is_dir() else set()
        for backup in _list_backups(backups_dir, stem, suffix):
            in_use |= _referenced_images(backup)
        for target_dir in targets:
            for image in target_dir.iterdir():
                if image.is_file() and image.name not in in_use:
                    image.unlink()
    except (OSError, sqlite3.Error):
        logger.warning("No se han podado las imagenes de los backups", exc_info=True)


def backup_database(
    db_path: Path, mirror_dir: Path | None = None, images_dir: Path | None = None
) -> Path | None:
    """Copia de arranque: la base aun no esta abierta, basta con copiar el fichero."""
    if not db_path.exists():
        return None

    backups_dir = db_path.parent / "backups"
    backups_dir.mkdir(parents=True, exist_ok=True)

    destination = _destination(db_path, backups_dir)
    if not destination.exists():
        shutil.copy2(db_path, destination)

    _prune_old_backups(backups_dir, db_path.stem, db_path.suffix)
    sync_mirror(backups_dir, mirror_dir, db_path.stem, db_path.suffix)
    sync_images(images_dir, backups_dir, mirror_dir, db_path.stem, db_path.suffix)
    return destination


def ensure_daily_backup(
    db_path: Path, now: float | None = None, mirror_dir: Path | None = None, images_dir: Path | None = None
) -> Path | None:
    """Copia diaria con el servicio en marcha. Devuelve la ruta creada o None si no hacia falta."""
    if not db_path.exists():
        return None
    now = time.time() if now is None else now

    backups_dir = db_path.parent / "backups"
    backups_dir.mkdir(parents=True, exist_ok=True)

    db_mtime = db_path.stat().st_mtime
    existing = _list_backups(backups_dir, db_path.stem, db_path.suffix)
    if existing:
        newest = existing[0].stat().st_mtime
        if now - newest < DAILY_INTERVAL or db_mtime <= newest:
            return None

    destination = _destination(db_path, backups_dir)
    if destination.exists():
        return None

    # La base esta abierta por el servidor: la API de backup de SQLite da una
    # copia consistente, cosa que no garantiza copiar el fichero a pelo.
    tmp = destination.with_suffix(destination.suffix + ".tmp")
    src = sqlite3.connect(f"file:{db_path}?mode=ro", uri=True)
    try:
        dst = sqlite3.connect(tmp)
        try:
            src.backup(dst)
        finally:
            dst.close()
    finally:
        src.close()
    tmp.replace(destination)
    # Mismo criterio que la copia de arranque: el mtime del backup es el de la base.
    os.utime(destination, (db_mtime, db_mtime))

    _prune_old_backups(backups_dir, db_path.stem, db_path.suffix, now=now)
    sync_mirror(backups_dir, mirror_dir, db_path.stem, db_path.suffix)
    sync_images(images_dir, backups_dir, mirror_dir, db_path.stem, db_path.suffix)
    return destination


def _prune_old_backups(backups_dir: Path, stem: str, suffix: str, now: float | None = None) -> None:
    now = time.time() if now is None else now
    backups = _list_backups(backups_dir, stem, suffix)

    keep = set(backups[:MAX_BACKUPS])
    seen_days: set = set()
    seen_weeks: set = set()
    for backup in backups:  # del mas reciente al mas antiguo: se queda el ultimo de cada dia/semana
        mtime = backup.stat().st_mtime
        age_days = (now - mtime) / 86400
        day = datetime.fromtimestamp(mtime).date()
        week = day.isocalendar()[:2]
        if age_days <= KEEP_DAYS and day not in seen_days:
            seen_days.add(day)
            keep.add(backup)
        if age_days <= KEEP_WEEKS * 7 and week not in seen_weeks:
            seen_weeks.add(week)
            keep.add(backup)

    for old in backups:
        if old not in keep:
            old.unlink()
