"""Lectura de planes (CA6, CA12), con los formatos de los planes reales. Sin red."""

import unittest

from plan import PlanInvalido, leer_plan

PLAN = """# Plan: ejemplo — spec: .harness/specs/ejemplo.md

- [ ] T0. Antes de cualquier hito
## Hito 1: `datos` **listos**
- [x] T1. Esqueleto andante: `mcp/` en el repo — CA16, CA2
  - Depende de: —
  - Falta: esto ya da igual
- [ ] T53b. Plan redactado por la IA (fase 3) — toca prompt — y esquema
  - Hecho cuando: pasa.
  - Falta: la pasada de evals,
    con su coste.
  - Espera: la revisión del catálogo · de Ana Ruiz · reclamar 2027-01-08
  - Depende de: T1, T53a (cerrada), la fórmula y un ejemplo (T99), T1
  - [ ] T53c. Un paso suelto, no es tarea
### Mantenimiento
- [X] T2 — Con raya en vez de punto
- [ ] **T3.** En negrita
  - **Espera:** acceso al servidor.
  - Depende de: nada. Va antes de T62 (cuestionario), T75 y T76.
- [ ] Sin código
  - Falta: no es de T3
```
- [ ] T9. Dentro de un ejemplo
```
- [ ] L4. Dominio
  - Depende de: T10, L5
  - Espera: un número · fijo · reclamar pronto
"""


class TestLeerPlan(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        lista, cls.avisos = leer_plan(PLAN)
        cls.tareas = {t["ref"]: t for t in lista}

    def test_codigos_nombres_hitos_y_casillas(self):
        self.assertEqual(
            [(t["ref"], t["name"], t["checked"], t["milestone"]) for t in self.tareas.values()],
            [
                ("T0", "Antes de cualquier hito", False, None),
                ("T1", "Esqueleto andante: mcp/ en el repo", True, "Hito 1: datos listos"),
                ("T53b", "Plan redactado por la IA (fase 3)", False, "Hito 1: datos listos"),
                ("T2", "Con raya en vez de punto", True, "Mantenimiento"),
                ("T3", "En negrita", False, "Mantenimiento"),
                ("L4", "Dominio", False, "Mantenimiento"),
            ],
        )

    def test_falta_y_espera(self):
        tarea = self.tareas["T53b"]
        self.assertEqual(tarea["remaining"], "la pasada de evals, con su coste.")
        self.assertEqual(
            (tarea["waiting_for"], tarea["waiting_on"], tarea["follow_up_date"]),
            ("la revisión del catálogo", "Ana Ruiz", "2027-01-08"),
        )
        self.assertEqual(self.tareas["T3"]["waiting_for"], "acceso al servidor")
        self.assertNotIn("remaining", self.tareas["T3"])
        self.assertNotIn("remaining", self.tareas["T1"])

    def test_dependencias(self):
        self.assertEqual(self.tareas["T53b"]["depends_on"], ["T1", "T53a"])
        self.assertEqual(self.tareas["T3"]["depends_on"], [])
        self.assertEqual(self.tareas["L4"]["depends_on"], ["T10", "L5"])

    def test_lo_dudoso_se_avisa(self):
        self.assertEqual((self.tareas["L4"]["waiting_for"], self.tareas["L4"]["follow_up_date"]), ("un número · fijo", None))
        self.assertEqual(len(self.avisos), 2, self.avisos)

    def test_nombre_muy_largo_se_corta(self):
        tareas, _ = leer_plan("- [ ] T1. " + "palabra " * 60)
        self.assertLessEqual(len(tareas[0]["name"]), 160)
        self.assertTrue(tareas[0]["name"].endswith("palabra…"))

    def test_sin_codigos_o_con_codigos_repetidos_no_se_lleva_nada(self):
        with self.assertRaisesRegex(PlanInvalido, "no tiene tareas con código"):
            leer_plan("# Plan\n- [ ] Hacer cosas\n")
        with self.assertRaisesRegex(PlanInvalido, "repite códigos de tarea: T1"):
            leer_plan("- [ ] T1. Una\n- [x] T1. Otra\n")


if __name__ == "__main__":
    unittest.main()
