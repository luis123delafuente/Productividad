from datetime import datetime

from fastapi import APIRouter, HTTPException
from sqlalchemy.exc import IntegrityError
from sqlmodel import select

from app.deps import ProjectDep, SessionDep
from app.models import Category, Project
from app.schemas import PlanSyncRequest, PlanSyncResponse, ProjectCreate, ProjectRead, ProjectUpdate
from app.services.plan_service import sync_plan
from app.services.project_service import read_project

router = APIRouter(prefix="/api", tags=["projects"])


@router.get("/categories/{category_id}/projects", response_model=list[ProjectRead])
def list_category_projects(category_id: int, session: SessionDep):
    projects = session.exec(
        select(Project)
        .where(Project.category_id == category_id, Project.is_archived == False)  # noqa: E712
        .order_by(Project.created_at.desc())
    ).all()
    return [read_project(session, p) for p in projects]


@router.get("/projects", response_model=list[ProjectRead])
def list_projects(session: SessionDep):
    """Todos los proyectos activos de bloques activos, por bloque y nombre."""
    projects = session.exec(
        select(Project)
        .join(Category, Project.category_id == Category.id)
        .where(Project.is_archived == False, Category.is_archived == False)  # noqa: E712
        .order_by(Category.id, Project.name)
    ).all()
    return [read_project(session, p) for p in projects]


@router.get("/projects/archived", response_model=list[ProjectRead])
def list_archived_projects(session: SessionDep):
    projects = session.exec(
        select(Project).where(Project.is_archived == True).order_by(Project.archived_at.desc())  # noqa: E712
    ).all()
    return [read_project(session, p) for p in projects]


@router.post("/projects", response_model=ProjectRead, status_code=201)
def create_project(body: ProjectCreate, session: SessionDep):
    project = Project(**body.model_dump())
    session.add(project)
    session.commit()
    session.refresh(project)
    return read_project(session, project)


@router.get("/projects/{project_id}", response_model=ProjectRead)
def get_project(project: ProjectDep, session: SessionDep):
    return read_project(session, project)


@router.patch("/projects/{project_id}", response_model=ProjectRead)
def update_project(project: ProjectDep, body: ProjectUpdate, session: SessionDep):
    updates = body.model_dump(exclude_unset=True)
    for key, value in updates.items():
        setattr(project, key, value)
    session.add(project)
    session.commit()
    session.refresh(project)
    return read_project(session, project)


@router.post("/projects/{project_id}/plan", response_model=PlanSyncResponse)
def sync_project_plan(project: ProjectDep, body: PlanSyncRequest, session: SessionDep):
    """Trae las tareas del plan del repo asociado (ver plan_service)."""
    if project.is_archived:
        raise HTTPException(status_code=409, detail="El proyecto está archivado.")
    refs = [t.ref for t in body.tasks]
    repeated = sorted({r for r in refs if refs.count(r) > 1})
    if repeated:
        raise HTTPException(status_code=422, detail=f"Códigos repetidos en el plan: {', '.join(repeated)}.")
    # Con autoflush, una simulacion escribiria antes de deshacerse.
    with session.no_autoflush:
        result = sync_plan(session, project, body.tasks)
    if body.dry_run:
        session.rollback()
        return result
    try:
        session.commit()
    except IntegrityError:
        session.rollback()
        raise HTTPException(status_code=409, detail="Otra sincronización del mismo plan está en marcha.") from None
    return result


@router.post("/projects/{project_id}/archive", response_model=ProjectRead)
def archive_project(project: ProjectDep, session: SessionDep):
    project.is_archived = True
    project.archived_at = datetime.now()
    session.add(project)
    session.commit()
    session.refresh(project)
    return read_project(session, project)


@router.post("/projects/{project_id}/reopen", response_model=ProjectRead)
def reopen_project(project: ProjectDep, session: SessionDep):
    project.is_archived = False
    project.archived_at = None
    session.add(project)
    session.commit()
    session.refresh(project)
    return read_project(session, project)


@router.delete("/projects/{project_id}", status_code=204)
def delete_project(project: ProjectDep, session: SessionDep):
    if not project.is_archived:
        raise HTTPException(
            status_code=409,
            detail="Solo se pueden borrar permanentemente proyectos ya archivados. Archiva el proyecto primero.",
        )
    session.delete(project)
    session.commit()
