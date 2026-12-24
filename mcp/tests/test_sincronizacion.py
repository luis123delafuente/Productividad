"""El plan llega solo a la app, y estado_proyecto (CA6 a CA11, CA14, CA15). Backend temporal y repo de ejemplo."""

import json
import os
import subprocess
import sys
import time

from tests._entorno import RAIZ, EntornoIntegracion

HOOK = RAIZ / "mcp" / "hook_plan.py"
PLAN = """# Plan
## Hito 1: datos
- [x] T1. Muestra
- [ ] T2. Informe — CA1
  - Falta: la portada
- [ ] T3. Catálogo
  - Espera: la revisión · de Ana · reclamar 2099-01-08
- [ ] T4. Entrega
  - Depende de: T1, T2
"""


class TestSincronizacion(EntornoIntegracion):
    def setUp(self):
        super().setUp()
        cat = self.api("GET", "/categories")[0]["id"]
        self.pid = self.api("POST", "/projects", {"category_id": cat, "name": "Repo de ejemplo"})["id"]
        self.repo = self.home / "repo"
        (self.repo / ".harness").mkdir(parents=True)
        (self.repo / "src").mkdir()
        subprocess.run(["git", "init", "-q", str(self.repo)], check=True)
        self.escribir(PLAN)

    def escribir(self, texto):
        (self.repo / ".harness" / "plan.md").write_text(texto, encoding="utf-8")

    def hook(self, api_url=None, entrada=None):
        """Lanza el hook como lo hace Claude Code. Devuelve los segundos que tarda."""
        inicio = time.monotonic()
        hecho = subprocess.run(
            [sys.executable, str(HOOK)],
            input=entrada or json.dumps({"hook_event_name": "Stop", "cwd": str(self.repo / "src")}),
            capture_output=True, text=True, timeout=20,
            env=dict(os.environ, HOME=str(self.home), PRODUCTIVIDAD_API_URL=api_url or self.api_url),
        )
        self.assertEqual((hecho.returncode, hecho.stdout, hecho.stderr), (0, "", ""))
        return time.monotonic() - inicio

    def registro(self):
        log = self.home / ".claude" / "productividad" / "sincronizacion.log"
        return log.read_text(encoding="utf-8").splitlines() if log.exists() else []

    def tareas(self):
        return {t["plan_ref"]: t for t in self.api("GET", f"/tasks?project_id={self.pid}")}

    def traer(self):
        self.llamar("asociar_repo", {"ruta": str(self.repo), "project_id": self.pid})
        payload, es_error = self.llamar("sincronizar_plan", {"ruta": str(self.repo), "aplicar": True})
        self.assertFalse(es_error, payload)
        return payload

    def test_la_primera_vez_se_ensena_antes_y_el_hook_espera(self):
        self.hook()
        self.assertEqual(self.registro(), [])  # repo sin asociar: nada
        payload, es_error = self.llamar("sincronizar_plan", {"ruta": str(self.repo)})
        self.assertTrue(es_error, payload)

        self.llamar("asociar_repo", {"ruta": str(self.repo), "project_id": self.pid})
        self.hook()
        self.hook()
        self.assertEqual(len(self.registro()), 1)  # el mismo error solo se apunta una vez
        self.assertIn("primera sincronización", self.registro()[0])

        payload, _ = self.llamar("sincronizar_plan", {"ruta": str(self.repo)})
        self.assertEqual((payload["aplicado"], payload["progreso"]), (False, "1 de 4"))
        self.assertEqual(payload["crea"], ["T2. Informe", "T3. Catálogo", "T4. Entrega"])
        self.assertEqual(self.tareas(), {})

        self.assertEqual(self.traer()["crea"], payload["crea"])
        self.assertEqual(set(self.tareas()), {"T2", "T3", "T4"})
        self.assertTrue(all(t["due_date"] is None and t["google_event_id"] is None for t in self.tareas().values()))

    def test_el_hook_lleva_los_cambios_en_menos_de_dos_segundos(self):
        self.traer()
        antes = self.tareas()
        self.hook()
        self.assertEqual((self.tareas(), self.registro()), (antes, []))  # plan igual: nada

        self.escribir(PLAN.replace("- [ ] T2", "- [x] T2") + "- [ ] T5. Nueva\n")
        self.assertLess(self.hook(), 2)

        tareas = self.tareas()
        self.assertEqual((tareas["T2"]["status"], tareas["T5"]["name"]), ("Terminado", "Nueva"))
        self.assertFalse(tareas["T4"]["blocked"])
        self.assertIn("1 creadas, 0 actualizadas, 1 terminadas, 0 reabiertas; 2 de 5 hechas", self.registro()[0])

    def test_con_la_app_parada_no_molesta_y_se_reintenta(self):
        self.traer()
        self.escribir(PLAN + "- [ ] T5. Nueva\n")
        self.hook(api_url="http://127.0.0.1:1/api")
        self.assertIn("no se ha sincronizado", self.registro()[0])
        self.assertNotIn("T5", self.tareas())
        self.hook()
        self.assertIn("T5", self.tareas())

    def test_un_plan_que_no_se_entiende_no_cambia_nada(self):
        self.traer()
        antes = self.tareas()
        self.escribir(PLAN + "- [ ] T2. Repetida\n")
        self.hook()
        self.assertIn("repite códigos", self.registro()[0])
        self.assertEqual(self.tareas(), antes)
        self.hook(entrada="esto no es JSON")
        self.assertIn("error inesperado", self.registro()[-1])

    def test_dos_repos_con_plan_no_comparten_proyecto(self):
        self.traer()
        otro = self.home / "otro"
        (otro / ".harness").mkdir(parents=True)
        (otro / ".harness" / "plan.md").write_text(PLAN, encoding="utf-8")
        self.llamar("asociar_repo", {"ruta": str(otro), "project_id": self.pid})
        payload, es_error = self.llamar("sincronizar_plan", {"ruta": str(otro)})
        self.assertTrue(es_error)
        self.assertIn("cada proyecto admite uno", payload)

    def test_estado_de_un_proyecto_y_de_todos(self):
        self.traer()
        tareas = self.tareas()
        self.llamar("actualizar_tareas", {"cambios": [{"task_id": tareas["T2"]["id"], "status": "En proceso"}]})
        suelta = self.api("POST", "/tasks", {"project_id": self.pid, "name": "A mano", "due_date": "2020-01-01"})

        payload, es_error = self.llamar("estado_proyecto", {"project_id": self.pid})

        self.assertFalse(es_error, payload)
        resumen = payload["proyecto"]
        self.assertEqual(
            [resumen[k] for k in ("progreso", "abiertas", "bloqueadas", "vencidas", "parado")], ["1 de 4", 4, 2, 1, False]
        )
        self.assertEqual([(t["tarea"].split(" ", 1)[1], t["falta"]) for t in payload["en_curso"]], [("T2. Informe", "la portada")])
        bloqueadas = {b["tarea"].split(" ", 1)[1]: b for b in payload["bloqueadas"]}
        self.assertEqual((bloqueadas["T3. Catálogo"]["espera"], bloqueadas["T3. Catálogo"]["de"]), ("la revisión", "Ana"))
        self.assertEqual(bloqueadas["T4. Entrega"]["espera_a_tareas"], ["T2. Informe"])
        self.assertEqual([t["tarea"] for t in payload["siguientes"]], [f"#{suelta['id']} A mano"])

        payload, _ = self.llamar("estado_proyecto")
        self.assertIn(resumen, payload["proyectos"])

    def test_leer_y_cambiar_esperas_y_lo_que_falta(self):
        tid = self.api("POST", "/tasks", {"project_id": self.pid, "name": "A mano"})["id"]
        cambio = {"task_id": tid, "remaining": "el logo", "waiting_for": "el logo", "waiting_on": "Ana", "follow_up_date": "2099-01-08"}
        payload, es_error = self.llamar("actualizar_tareas", {"cambios": [cambio]})
        self.assertFalse(es_error, payload)
        leida = self.llamar("listar_tareas", {"project_id": self.pid})[0]["tasks"][0]
        self.assertEqual({k: leida[k] for k in cambio if k != "task_id"}, {k: v for k, v in cambio.items() if k != "task_id"})

        self.llamar("actualizar_tareas", {"cambios": [{"task_id": tid, "waiting_for": None}]})
        leida = self.llamar("listar_tareas", {"project_id": self.pid})[0]["tasks"][0]
        self.assertEqual((leida["waiting_for"], leida["waiting_on"], leida["remaining"]), (None, None, "el logo"))

        for malo in ({"waiting_on": "Ana"}, {"waiting_for": ""}, {"waiting_for": "x", "follow_up_date": "pronto"},
                     {"waiting_for": "x", "status": "Terminado"}):
            with self.subTest(malo):
                payload, es_error = self.llamar("actualizar_tareas", {"cambios": [{"task_id": tid, **malo}]})
                self.assertTrue(es_error)
                self.assertIn("No se ha aplicado nada", payload)
