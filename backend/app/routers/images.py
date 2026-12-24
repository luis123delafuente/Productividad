from fastapi import APIRouter, File, HTTPException, UploadFile
from fastapi.responses import FileResponse

from app.deps import SessionDep, TaskDep
from app.models import TaskImage
from app.schemas import TaskImageRead
from app.services import images_service
from app.services.task_view import touch

router = APIRouter(tags=["images"])


def _get_image_or_404(image_id: int, session: SessionDep) -> TaskImage:
    image = session.get(TaskImage, image_id)
    if image is None:
        raise HTTPException(status_code=404, detail="Imagen no encontrada")
    return image


@router.post("/api/tasks/{task_id}/images", response_model=TaskImageRead, status_code=201)
async def upload_task_image(task: TaskDep, session: SessionDep, file: UploadFile = File(...)):
    # Leemos al menos 1 byte mas del limite para rechazar ficheros enormes
    # sin cargar cientos de megas en memoria.
    data = await file.read(images_service.MAX_IMAGE_BYTES + 1)
    storage_name, content_type, filename = images_service.save_image_bytes(data, file.filename)

    image = TaskImage(
        task_id=task.id,
        filename=filename,
        content_type=content_type,
        storage_name=storage_name,
    )
    try:
        touch(task)
        session.add(image)
        session.commit()
        session.refresh(image)
    except Exception:
        images_service.delete_image_file(storage_name)
        raise
    return image


@router.get("/api/images/{image_id}")
def get_task_image(image_id: int, session: SessionDep):
    image = _get_image_or_404(image_id, session)
    path = images_service.image_path(image.storage_name)
    if not path.is_file():
        raise HTTPException(status_code=404, detail="Fichero de imagen no encontrado")
    return FileResponse(
        path,
        media_type=image.content_type,
        headers={
            # El fichero es inmutable (cada subida genera un UUID nuevo), asi
            # el navegador puede cachearlo sin revalidar.
            "Cache-Control": "private, max-age=31536000, immutable",
            "X-Content-Type-Options": "nosniff",
        },
    )


@router.delete("/api/images/{image_id}", status_code=204)
def delete_task_image(image_id: int, session: SessionDep):
    image = _get_image_or_404(image_id, session)
    touch(image.task)
    session.delete(image)
    session.commit()
