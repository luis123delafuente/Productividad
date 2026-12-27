#!/usr/bin/env python3
"""Copia la base SQLite local y las imagenes a otra carpeta (el volumen del servidor).

Por defecto solo ensena lo que haria (dry-run). No toca backend/data/app.db
salvo que se pida un destino explicito. Nunca se ejecuta solo al arrancar.

Uso (dry-run):
    python scripts/import_local_data.py --source-db data/app.db --dest-dir /destino

Aplicar de verdad:
    python scripts/import_local_data.py --source-db ... --dest-dir ... --apply

El origen se abre en solo lectura. El destino, si ya tiene app.db, no se pisa
salvo --replace.
"""

from __future__ import annotations

import argparse
import shutil
import sqlite3
import sys
from pathlib import Path

DEFAULT_LIVE_DB = Path(__file__).resolve().parent.parent / "data" / "app.db"


def _parse_args(argv: list[str] | None = None) -> argparse.Namespace:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--source-db", required=True, type=Path, help="SQLite local de origen (solo lectura)")
    parser.add_argument(
        "--source-images",
        type=Path,
        default=None,
        help="Carpeta de imagenes. Por defecto, 'images' junto a la base de origen.",
    )
    parser.add_argument("--dest-dir", required=True, type=Path, help="Carpeta destino (p. ej. el volumen /data)")
    parser.add_argument("--apply", action="store_true", help="Escribe de verdad. Sin este flag, solo dry-run.")
    parser.add_argument(
        "--replace",
        action="store_true",
        help="Permite pisar un app.db que ya exista en el destino.",
    )
    return parser.parse_args(argv)


def _images_dir(source_db: Path, explicit: Path | None) -> Path:
    return explicit if explicit is not None else source_db.parent / "images"


def inspect_source(source_db: Path, source_images: Path) -> dict:
    if not source_db.is_file():
        raise FileNotFoundError(f"No existe la base de origen: {source_db}")
    uri = f"file:{source_db.resolve()}?mode=ro"
    with sqlite3.connect(uri, uri=True) as connection:
        tables = [
            row[0]
            for row in connection.execute(
                "SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name"
            )
        ]
        counts = {}
        for table in tables:
            counts[table] = connection.execute(f"SELECT COUNT(*) FROM {table}").fetchone()[0]
        images = []
        if "taskimage" in tables:
            images = [row[0] for row in connection.execute("SELECT storage_name FROM taskimage")]
    missing_images = [name for name in images if not (source_images / name).is_file()]
    present_images = [name for name in images if (source_images / name).is_file()]
    return {
        "tables": counts,
        "images_in_db": len(images),
        "images_found": present_images,
        "images_missing": missing_images,
    }


def copy_database(source_db: Path, dest_db: Path) -> None:
    dest_db.parent.mkdir(parents=True, exist_ok=True)
    tmp = dest_db.with_suffix(dest_db.suffix + ".tmp")
    source = sqlite3.connect(f"file:{source_db.resolve()}?mode=ro", uri=True)
    try:
        destination = sqlite3.connect(tmp)
        try:
            source.backup(destination)
        finally:
            destination.close()
    finally:
        source.close()
    tmp.replace(dest_db)


def copy_images(source_images: Path, dest_images: Path, names: list[str]) -> int:
    dest_images.mkdir(parents=True, exist_ok=True)
    copied = 0
    for name in names:
        origin = source_images / name
        target = dest_images / name
        shutil.copy2(origin, target)
        copied += 1
    return copied


def run(argv: list[str] | None = None) -> int:
    args = _parse_args(argv)
    source_db = args.source_db.expanduser().resolve()
    dest_dir = args.dest_dir.expanduser().resolve()
    source_images = _images_dir(source_db, args.source_images.expanduser().resolve() if args.source_images else None)
    dest_db = dest_dir / "app.db"
    dest_images = dest_dir / "images"

    live = DEFAULT_LIVE_DB.resolve()
    if dest_db == live:
        print(
            "El destino es la base local de uso diario (backend/data/app.db). "
            "Este script no escribe ahi.",
            file=sys.stderr,
        )
        return 2

    try:
        report = inspect_source(source_db, source_images)
    except (FileNotFoundError, sqlite3.Error) as exc:
        print(str(exc), file=sys.stderr)
        return 1

    print(f"Origen: {source_db}")
    print(f"Imagenes de origen: {source_images}")
    print(f"Destino: {dest_dir}")
    print("Filas por tabla:")
    for table, count in report["tables"].items():
        print(f"  {table}: {count}")
    print(f"Imagenes en la base: {report['images_in_db']}")
    print(f"Imagenes encontradas: {len(report['images_found'])}")
    if report["images_missing"]:
        print("Imagenes que faltan en disco:")
        for name in report["images_missing"]:
            print(f"  {name}")

    if dest_db.exists() and not args.replace:
        print(f"Ya existe {dest_db}. Pasa --replace para pisarlo.", file=sys.stderr)
        return 3

    if not args.apply:
        print("Dry-run: no se ha copiado nada. Pasa --apply para copiar.")
        return 0

    dest_dir.mkdir(parents=True, exist_ok=True)
    copy_database(source_db, dest_db)
    copied = copy_images(source_images, dest_images, report["images_found"])
    print(f"Copiada la base a {dest_db}")
    print(f"Copiadas {copied} imagenes a {dest_images}")
    return 0


if __name__ == "__main__":
    sys.exit(run())
