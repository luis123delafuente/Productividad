"""Almacenamiento en disco y validacion de imagenes adjuntas a tareas.

Los ficheros viven en `images_dir` (por defecto `backend/data/images/`) en vez
de como BLOBs dentro de `app.db`, para que la base SQLite y sus ~50 copias de
seguridad diarias (locales + espejo en Google Drive) sigan siendo ligeras.

Los eventos de SQLAlchemy en este modulo borran el fichero del disco en cuanto
se hace commit del borrado de la fila `TaskImage`, tanto si se borra la imagen
suelta como por borrado en cascada de una tarea, proyecto o bloque.
"""

import logging
from pathlib import Path
from uuid import uuid4

from fastapi import HTTPException
from sqlalchemy import event
from sqlalchemy.orm import Session as SASession
from sqlalchemy.orm import object_session

from app.config import get_settings
from app.models import TaskImage

logger = logging.getLogger(__name__)

MAX_IMAGE_BYTES = 10 * 1024 * 1024  # 10 MB

_PENDING_DELETE_KEY = "_pending_deleted_image_files"


def get_images_dir() -> Path:
    settings = get_settings()
    if settings.images_dir:
        return Path(settings.images_dir)
    db_path = Path(settings.database_url.removeprefix("sqlite:///"))
    return db_path.parent / "images"


def detect_image_type(data: bytes) -> tuple[str, str] | None:
    """Identifica el formato por magic bytes. Solo formatos raster seguros
    (nunca SVG, para evitar XSS al servirlos inline)."""
    if data.startswith(b"\x89PNG\r\n\x1a\n"):
        return ("image/png", ".png")
    if data.startswith(b"\xff\xd8\xff"):
        return ("image/jpeg", ".jpg")
    if data.startswith((b"GIF87a", b"GIF89a")):
        return ("image/gif", ".gif")
    if len(data) >= 12 and data[:4] == b"RIFF" and data[8:12] == b"WEBP":
        return ("image/webp", ".webp")
    return None


def sanitize_filename(filename: str | None, ext: str) -> str:
    raw = Path(filename).name if filename else ""
    cleaned = "".join(ch for ch in raw if ch >= " " and ch not in "/\\").strip()
    if not cleaned:
        return f"imagen{ext}"
    if len(cleaned) > 120:
        stem = Path(cleaned).stem[: 120 - len(ext)]
        return f"{stem}{ext}"
    return cleaned


def image_path(storage_name: str) -> Path:
    if Path(storage_name).name != storage_name or storage_name in ("", ".", ".."):
        raise ValueError(f"Nombre de almacenamiento invalido: {storage_name!r}")
    return get_images_dir() / storage_name


def save_image_bytes(data: bytes, original_filename: str | None) -> tuple[str, str, str]:
    """Valida y guarda en disco los bytes de una imagen.

    Devuelve `(storage_name, content_type, clean_filename)`.
    """
    if not data:
        raise HTTPException(status_code=400, detail="La imagen está vacía.")
    if len(data) > MAX_IMAGE_BYTES:
        raise HTTPException(status_code=413, detail="La imagen supera el límite de 10 MB.")

    detected = detect_image_type(data)
    if detected is None:
        raise HTTPException(
            status_code=415,
            detail="Formato no soportado. Usa PNG, JPEG, WebP o GIF.",
        )

    content_type, ext = detected
    clean_filename = sanitize_filename(original_filename, ext)
    storage_name = f"{uuid4().hex}{ext}"

    target_dir = get_images_dir()
    target_dir.mkdir(parents=True, exist_ok=True)
    destination = target_dir / storage_name
    tmp = destination.with_suffix(destination.suffix + ".tmp")
    tmp.write_bytes(data)
    tmp.replace(destination)

    return storage_name, content_type, clean_filename


def delete_image_file(storage_name: str) -> None:
    try:
        image_path(storage_name).unlink(missing_ok=True)
    except (OSError, ValueError):
        logger.warning("No se pudo borrar el fichero de imagen %s", storage_name, exc_info=True)


@event.listens_for(TaskImage, "after_delete")
def _queue_image_file_deletion(_mapper, _connection, target: TaskImage) -> None:
    session = object_session(target)
    if session is None:
        delete_image_file(target.storage_name)
        return
    pending = session.info.setdefault(_PENDING_DELETE_KEY, [])
    pending.append(target.storage_name)


@event.listens_for(SASession, "after_commit")
def _flush_deleted_image_files(session: SASession) -> None:
    pending = session.info.pop(_PENDING_DELETE_KEY, None)
    if not pending:
        return
    for storage_name in pending:
        delete_image_file(storage_name)


@event.listens_for(SASession, "after_rollback")
def _discard_deleted_image_files(session: SASession) -> None:
    session.info.pop(_PENDING_DELETE_KEY, None)
