"""Tests de imagenes adjuntas a la descripcion de una tarea."""

import pytest
from fastapi.testclient import TestClient
from sqlmodel import select

from app.database import get_session
from app.main import app
from app.models import Category, Project
from app.services import images_service

# Cabeceras minimas validas por magic bytes para cada formato permitido.
PNG_BYTES = b"\x89PNG\r\n\x1a\n" + b"\x00" * 32
JPEG_BYTES = b"\xff\xd8\xff\xe0" + b"\x00" * 32
WEBP_BYTES = b"RIFF\x24\x00\x00\x00WEBP" + b"\x00" * 32
GIF_BYTES = b"GIF89a" + b"\x00" * 32


@pytest.fixture
def client(session):
    def _get_session_override():
        yield session

    app.dependency_overrides[get_session] = _get_session_override
    test_client = TestClient(app)
    yield test_client
    app.dependency_overrides.clear()


@pytest.fixture
def project(session):
    category = session.exec(select(Category).where(Category.slug == "trabajo")).one()
    proj = Project(category_id=category.id, name="Proyecto visual")
    session.add(proj)
    session.commit()
    session.refresh(proj)
    return proj


@pytest.mark.parametrize(
    ("filename", "payload", "expected_ct"),
    [
        ("captura.png", PNG_BYTES, "image/png"),
        ("foto.jpg", JPEG_BYTES, "image/jpeg"),
        ("ui.webp", WEBP_BYTES, "image/webp"),
        ("anim.gif", GIF_BYTES, "image/gif"),
    ],
)
def test_upload_and_serve_supported_image_formats(client, project, isolated_images_dir, filename, payload, expected_ct):
    task = client.post("/api/tasks", json={"project_id": project.id, "name": "arreglar margen"}).json()

    resp = client.post(
        f"/api/tasks/{task['id']}/images",
        files={"file": (filename, payload, "application/octet-stream")},
    )
    assert resp.status_code == 201
    img = resp.json()
    assert img["task_id"] == task["id"]
    assert img["filename"] == filename
    assert img["content_type"] == expected_ct

    served = client.get(f"/api/images/{img['id']}")
    assert served.status_code == 200
    assert served.content == payload
    assert served.headers["content-type"] == expected_ct
    assert served.headers["x-content-type-options"] == "nosniff"
    assert "immutable" in served.headers["cache-control"]

    # Aparece en la tarea y en el Kanban.
    fetched = client.get(f"/api/tasks/{task['id']}").json()
    assert [i["id"] for i in fetched["images"]] == [img["id"]]

    kanban = client.get(f"/api/projects/{project.id}/kanban").json()
    assert [i["id"] for i in kanban["Pendiente"][0]["images"]] == [img["id"]]

    assert len(list(isolated_images_dir.iterdir())) == 1


def test_rejects_svg_text_empty_and_oversized_uploads(client, project, isolated_images_dir, monkeypatch):
    task = client.post("/api/tasks", json={"project_id": project.id, "name": "seguridad"}).json()

    svg = b'<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>'
    r_svg = client.post(f"/api/tasks/{task['id']}/images", files={"file": ("x.svg", svg, "image/svg+xml")})
    assert r_svg.status_code == 415

    r_txt = client.post(f"/api/tasks/{task['id']}/images", files={"file": ("fake.png", b"not a png", "image/png")})
    assert r_txt.status_code == 415

    r_empty = client.post(f"/api/tasks/{task['id']}/images", files={"file": ("empty.png", b"", "image/png")})
    assert r_empty.status_code == 400

    monkeypatch.setattr(images_service, "MAX_IMAGE_BYTES", 32)
    r_big = client.post(f"/api/tasks/{task['id']}/images", files={"file": ("big.png", PNG_BYTES, "image/png")})
    assert r_big.status_code == 413

    assert not isolated_images_dir.exists() or list(isolated_images_dir.iterdir()) == []


def test_delete_image_removes_row_and_file(client, project, isolated_images_dir):
    task = client.post("/api/tasks", json={"project_id": project.id, "name": "borrar imagen"}).json()
    img = client.post(
        f"/api/tasks/{task['id']}/images",
        files={"file": ("bug.png", PNG_BYTES, "image/png")},
    ).json()
    assert len(list(isolated_images_dir.iterdir())) == 1

    r = client.delete(f"/api/images/{img['id']}")
    assert r.status_code == 204
    assert client.get(f"/api/images/{img['id']}").status_code == 404
    assert client.get(f"/api/tasks/{task['id']}").json()["images"] == []
    assert list(isolated_images_dir.iterdir()) == []


def test_deleting_task_cleans_up_image_files(client, project, isolated_images_dir):
    task = client.post("/api/tasks", json={"project_id": project.id, "name": "con foto"}).json()
    client.post(f"/api/tasks/{task['id']}/images", files={"file": ("1.png", PNG_BYTES, "image/png")})
    client.post(f"/api/tasks/{task['id']}/images", files={"file": ("2.jpg", JPEG_BYTES, "image/jpeg")})
    assert len(list(isolated_images_dir.iterdir())) == 2

    resp = client.delete(f"/api/tasks/{task['id']}")
    assert resp.status_code == 200
    assert list(isolated_images_dir.iterdir()) == []


def test_deleting_project_and_category_cleans_up_image_files(client, session, isolated_images_dir):
    cat = client.post("/api/categories", json={"name": "Temporal"}).json()
    proj1 = client.post("/api/projects", json={"category_id": cat["id"], "name": "P1"}).json()
    proj2 = client.post("/api/projects", json={"category_id": cat["id"], "name": "P2"}).json()
    t1 = client.post("/api/tasks", json={"project_id": proj1["id"], "name": "T1"}).json()
    t2 = client.post("/api/tasks", json={"project_id": proj2["id"], "name": "T2"}).json()

    client.post(f"/api/tasks/{t1['id']}/images", files={"file": ("p1.png", PNG_BYTES, "image/png")})
    client.post(f"/api/tasks/{t2['id']}/images", files={"file": ("p2.png", PNG_BYTES, "image/png")})
    assert len(list(isolated_images_dir.iterdir())) == 2

    # Archivar y borrar proj1 limpia su imagen pero conserva la de proj2.
    client.post(f"/api/projects/{proj1['id']}/archive")
    assert client.delete(f"/api/projects/{proj1['id']}").status_code == 204
    assert len(list(isolated_images_dir.iterdir())) == 1

    # Borrar el bloque completo limpia la imagen restante.
    assert client.delete(f"/api/categories/{cat['id']}").status_code == 204
    assert list(isolated_images_dir.iterdir()) == []
