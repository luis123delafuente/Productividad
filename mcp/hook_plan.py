#!/usr/bin/env python3
"""Hook `Stop` de Claude Code: lleva a la app el plan del repo si ha cambiado.

Se lanza al terminar cada respuesta, en cualquier carpeta. Solo actúa en repos
asociados a un proyecto que ya tuvo su primera sincronización con sincronizar_plan
(la que enseña antes lo que va a crear). Nunca molesta a Claude: no escribe nada
en la salida y siempre termina con 0. Lo que pasa queda en
~/.claude/productividad/sincronizacion.log.
"""

import json
import sys
from datetime import datetime
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

from pd_api import ApiError, request  # noqa: E402
from plan import PLAN, anotado, anotar, enviar_plan, huella, leer_plan_de, proyecto_asociado  # noqa: E402
from repos import MAPA_POR_DEFECTO, raiz_repo  # noqa: E402

MAX_LOG = 200_000
ESPERA_API = 5


def _api(method, path, body=None):
    return request(method, path, body, timeout=ESPERA_API)


def registrar(mapa, raiz, mensaje):
    log = Path(mapa).with_name("sincronizacion.log")
    log.parent.mkdir(parents=True, exist_ok=True)
    if log.is_file() and log.stat().st_size > MAX_LOG:
        log.replace(log.with_suffix(".log.1"))
    with log.open("a", encoding="utf-8") as salida:
        salida.write(f"{datetime.now():%Y-%m-%d %H:%M:%S} {raiz}: {mensaje}\n")


def ejecutar(carpeta, mapa=MAPA_POR_DEFECTO, api=_api):
    """Devuelve lo que ha pasado, para los tests. None = no había nada que hacer."""
    if not Path(mapa).is_file():
        return None
    raiz = raiz_repo(carpeta)
    if not (Path(raiz) / PLAN).is_file():
        return None
    previo = {}
    try:
        project_id = proyecto_asociado(raiz, mapa)
        if project_id is None:
            return None
        previo = anotado(mapa, raiz)
        texto = leer_plan_de(raiz)
        if previo.get("huella") == huella(texto, project_id):
            return None
        if not api("GET", f"/projects/{project_id}").get("has_plan"):
            raise ApiError("falta la primera sincronización: pide a Claude que use sincronizar_plan.")
        res = enviar_plan(project_id, texto, api)
    except ApiError as exc:
        # Se reintenta en la próxima respuesta, pero el mismo error solo se apunta una vez.
        if previo.get("error") != str(exc):
            registrar(mapa, raiz, f"no se ha sincronizado: {exc}")
            anotar(mapa, raiz, **{**previo, "error": str(exc)})
        return f"error: {exc}"
    anotar(mapa, raiz, huella=huella(texto, project_id))
    resumen = (
        f"{len(res['created'])} creadas, {len(res['updated'])} actualizadas, {len(res['finished'])} terminadas, "
        f"{len(res['reopened'])} reabiertas; {res['done']} de {res['total']} hechas"
    )
    registrar(mapa, raiz, "; ".join([resumen, *res["notices"]]))
    return resumen


def main():
    try:
        carpeta = json.load(sys.stdin).get("cwd")
        if carpeta:
            ejecutar(carpeta)
    except Exception as exc:  # nunca debe estorbar a Claude
        try:
            registrar(MAPA_POR_DEFECTO, "hook", f"error inesperado: {exc!r}")
        except OSError:
            pass


if __name__ == "__main__":
    main()
