"""Leer `.harness/plan.md` y llevar sus tareas al proyecto asociado (spec estado-proyectos).

Lo usan la herramienta sincronizar_plan y el hook de Claude Code (hook_plan.py).
Aquí solo se lee: el plan nunca se escribe desde la app.
"""

import hashlib
import re
from pathlib import Path

from pd_api import ApiError
from repos import MAPA_POR_DEFECTO, _escribir, _leer, raiz_repo
from validacion import error_fecha

PLAN = Path(".harness") / "plan.md"
MAX_NOMBRE = 160
CODIGO = r"[A-Z]\d+[a-z]?"
TAREA_RE = re.compile(r"^- \[([ xX])\] \**(" + CODIGO + r")\**(?:[.:]\**\s+|\s+[—–-]\s+)(.+)$")
CASILLA_RE = re.compile(r"^- \[[ xX]\] ")
HITO_RE = re.compile(r"^#{2,}\s+(.+?)\s*#*$")
DATO_RE = re.compile(r"^\s+- \**(Falta|Espera|Depende de)\**:\**\s*(.*)$", re.IGNORECASE)


class PlanInvalido(ApiError):
    """El plan no se puede llevar a la app; el mensaje dice por qué."""


def _corta(texto, maximo):
    texto = " ".join(texto.split())
    if len(texto) <= maximo:
        return texto
    return texto[: maximo - 1].rsplit(" ", 1)[0].rstrip(" ,;:") + "…"


def _limpio(texto):
    return texto.replace("**", "").replace("`", "").strip()


def _nombre(texto):
    """Lo que hay antes de la primera raya: detrás van los criterios y las notas."""
    return _corta(_limpio(re.split(r"\s+—\s+", texto, maxsplit=1)[0]).rstrip("."), MAX_NOMBRE)


def _dependencias(texto):
    """Códigos de la lista inicial. «nada. Va antes de T62» no depende de T62."""
    lista = re.split(r"\.(?:\s|$)", re.sub(r"\([^)]*\)", "", texto), maxsplit=1)[0]
    codigos = []
    for parte in re.split(r",|;|\s+y\s+", lista):
        if re.match(r"^" + CODIGO + r"$", parte.strip()) and parte.strip() not in codigos:
            codigos.append(parte.strip())
    return codigos


def _espera(texto, donde, avisos):
    """«<qué> · de <quién> · reclamar AAAA-MM-DD»; las dos últimas partes son opcionales."""
    que, quien, cuando = [], None, None
    for parte in (p.strip() for p in _limpio(texto).split("·")):
        reclamar = re.match(r"^reclamar\s+(\S+?)\.?$", parte, re.IGNORECASE)
        if reclamar:
            if error_fecha(reclamar.group(1)):
                avisos.append(f"{donde}: la fecha de reclamar no es AAAA-MM-DD ({reclamar.group(1)}); se ignora.")
            else:
                cuando = reclamar.group(1)
        elif que and re.match(r"^de\s+\S", parte, re.IGNORECASE):
            quien = parte[2:].strip().rstrip(".")
        elif parte:
            que.append(parte)
    if not que:
        avisos.append(f"{donde}: «Espera» no dice qué se espera; se ignora.")
        return {}
    return {
        "waiting_for": _corta(" · ".join(que).rstrip("."), 300),
        "waiting_on": _corta(quien, 120) if quien else None,
        "follow_up_date": cuando,
    }


def leer_plan(texto):
    """(tareas, avisos). Cada tarea, con los campos de POST /projects/{id}/plan."""
    tareas, avisos, sin_codigo = [], [], 0
    hito, actual, dato, en_codigo = None, None, None, False
    datos = {}  # código -> {"falta": texto, ...}, juntando las líneas que siguen

    for linea in texto.splitlines():
        if linea.lstrip().startswith("```"):
            en_codigo, dato = not en_codigo, None
            continue
        if en_codigo:
            continue
        titulo, tarea, campo = HITO_RE.match(linea), TAREA_RE.match(linea), DATO_RE.match(linea)
        if titulo:
            hito, actual, dato = _corta(_limpio(titulo.group(1)), MAX_NOMBRE), None, None
        elif tarea:
            actual, dato = tarea.group(2), None
            tareas.append({
                "ref": actual, "name": _nombre(tarea.group(3)),
                "checked": tarea.group(1) != " ", "milestone": hito,
            })
        elif CASILLA_RE.match(linea):
            sin_codigo += 1
            actual, dato = None, None
        elif campo and actual:
            dato = campo.group(1).lower()
            datos.setdefault(actual, {})[dato] = campo.group(2).strip()
        elif dato and re.match(r"^\s+[^\s\-→]", linea):
            datos[actual][dato] += " " + linea.strip()
        else:
            dato = None

    if not tareas:
        raise PlanInvalido(
            "El plan no tiene tareas con código (por ejemplo, «- [ ] T1. Nombre»), así que no se lleva nada a la app."
        )
    codigos = [t["ref"] for t in tareas]
    repetidos = sorted({c for c in codigos if codigos.count(c) > 1})
    if repetidos:
        raise PlanInvalido(f"El plan repite códigos de tarea: {', '.join(repetidos)}. No se lleva nada a la app.")
    if sin_codigo:
        avisos.append(f"{sin_codigo} casillas del plan no tienen código y no se llevan a la app.")

    for tarea in tareas:
        extra = datos.get(tarea["ref"], {})
        tarea["depends_on"] = _dependencias(extra.get("depende de", ""))
        # De las cerradas solo importa que lo están.
        if tarea["checked"]:
            continue
        if extra.get("falta"):
            tarea["remaining"] = _corta(_limpio(extra["falta"]), 500)
        if extra.get("espera"):
            tarea.update(_espera(extra["espera"], tarea["ref"], avisos))
    return tareas, avisos


# ---------------------------------------------------------------- llevarlo a la app


def huella(texto, project_id):
    return hashlib.sha256(f"{project_id}\n{texto}".encode()).hexdigest()


def _estado(mapa):
    return Path(mapa).with_name("planes.json")


def anotar(mapa, raiz, **datos):
    """Recuerda qué versión del plan ya está en la app (o qué error dio)."""
    estado = _leer(_estado(mapa))
    estado[raiz] = datos
    _escribir(_estado(mapa), estado)


def anotado(mapa, raiz):
    return _leer(_estado(mapa)).get(raiz) or {}


def leer_plan_de(raiz):
    ruta = Path(raiz) / PLAN
    try:
        return ruta.read_text(encoding="utf-8")
    except FileNotFoundError:
        raise PlanInvalido(f"No hay plan en {ruta}.") from None
    except (OSError, UnicodeDecodeError) as exc:
        raise PlanInvalido(f"No se puede leer {ruta}: {exc}") from None


def proyecto_asociado(raiz, mapa):
    """Proyecto del repo. Dos repos con plan no pueden compartirlo: mezclarían sus códigos."""
    datos = _leer(mapa)
    project_id = datos.get(raiz)
    if project_id is None:
        return None
    otros = [r for r, p in datos.items() if p == project_id and r != raiz and (Path(r) / PLAN).is_file()]
    if otros:
        raise PlanInvalido(f"El proyecto #{project_id} ya recibe el plan de {otros[0]}; cada proyecto admite uno.")
    return project_id


def enviar_plan(project_id, texto, request, simular=False):
    tareas, avisos = leer_plan(texto)
    respuesta = request("POST", f"/projects/{project_id}/plan", {"tasks": tareas, "dry_run": simular})
    respuesta["notices"] = avisos + respuesta["notices"]
    return respuesta


def sincronizar_plan(ruta, aplicar, request, mapa=MAPA_POR_DEFECTO):
    raiz = raiz_repo(ruta)
    project_id = proyecto_asociado(raiz, mapa)
    if project_id is None:
        raise ApiError(f"El repo {raiz} no está asociado a ningún proyecto. Usa antes asociar_repo.")
    texto = leer_plan_de(raiz)
    respuesta = enviar_plan(project_id, texto, request, simular=not aplicar)
    if aplicar:
        anotar(mapa, raiz, huella=huella(texto, project_id))
    return {
        "aplicado": aplicar,
        "project_id": project_id,
        "progreso": f"{respuesta['done']} de {respuesta['total']}",
        "crea": respuesta["created"],
        "actualiza": respuesta["updated"],
        "termina": respuesta["finished"],
        "reabre": respuesta["reopened"],
        "avisos": respuesta["notices"],
        **({} if aplicar else {"nota": "Vista previa: no se ha guardado nada. Enséñala y espera el sí del usuario."}),
    }
