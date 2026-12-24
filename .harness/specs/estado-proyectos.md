# Spec: Saber cómo va cada proyecto sin preguntar
Estado: aprobada (2026-12-24)

Fase 2b de `.harness/hoja-de-ruta.md`. Va antes de las dos semanas de uso.

## Objetivo

Que Luis vea en la app qué queda en cada proyecto, qué está bloqueado y por quién, sin preguntárselo a Claude, y que eso
esté al día solo.

## Definiciones

- **Plan**: `.harness/plan.md` de un repo asociado a un proyecto de la app.
- **Tarea del plan**: línea `- [ ] T53b. Nombre` (letra, número y letra opcional). Los `##` son sus hitos. Lo que cuelga de
  ella (criterios, notas, subtareas) no se lleva a la app.
- **Qué falta**: línea opcional dentro de la tarea, `- Falta: <frase>`.
- **Espera a alguien**: línea opcional `- Espera: <qué> · de <quién> · reclamar AAAA-MM-DD`. La fecha es opcional.
- **Espera a otra tarea**: sale de `- Depende de: T62, T64a`, si alguna de esas sigue abierta.
- **Bloqueada**: tarea abierta que espera a alguien o a otra tarea.

## Criterios de aceptación

### Bloqueadas
- [x] CA1: Cualquier tarea, venga de un plan o no, se puede marcar como «Espera a alguien» desde la app, con qué se espera
  (obligatorio), de quién y cuándo reclamarlo. No cambia su estado ni su prioridad. — pytest y navegador.
- [x] CA2: Al quitar la marca, la tarea vuelve a donde estaba. Terminarla también la quita. — pytest.
- [x] CA3: En Pendientes y en «Por colocar», las bloqueadas salen en su propio grupo plegado, con lo que esperan a la
  vista. El día de reclamar suben a Urgentes, y ahí se quedan hasta que se cambia la fecha o se desbloquean. — pytest para
  los grupos; navegador.
- [x] CA4: Una bloqueada elegida para Hoy sigue en Hoy, con su marca. — pytest.
- [x] CA5: Una tarea que espera a otra se desbloquea sola al terminar la última de la que depende. — pytest.

### El plan llega solo a la app
- [x] CA6: La sincronización crea en el proyecto las tareas abiertas del plan que no estén, con su código y su hito, y
  actualiza nombre, hito, «Falta» y esperas de las que ya estén. Repetirla sin cambios no toca nada. — unittest con planes
  de ejemplo y con copias de los formatos reales.
- [x] CA7: Las que ya estaban cerradas al sincronizar por primera vez no se crean: solo cuentan para el progreso. Las que se
  cierran después pasan a Terminado. — unittest.
- [x] CA8: La prioridad, Hoy, las fechas, «Posponer» y la planificación son de Luis: la sincronización no los toca.
  — unittest.
- [x] CA9: La sincronización nunca borra. Si una tarea desaparece del plan, o Luis la termina en la app y en el plan sigue
  abierta, se respeta lo que hay en la app y se avisa. — unittest.
- [x] CA10: Nunca llama a Google: las tareas del plan llegan sin fecha de entrega. — unittest.
- [x] CA11: Al terminar cada respuesta de Claude Code en un repo asociado, si el plan ha cambiado, se sincroniza sin que nadie
  lo pida, en menos de 2 s y en segundo plano. Si la app está parada o el plan no se entiende, no molesta ni bloquea a
  Claude: queda en un registro y se reintenta la próxima vez. — unittest y prueba real con un repo de ejemplo.
- [x] CA12: Si un plan no tiene tareas con código, no se crea nada y se dice por qué. — unittest.
- [ ] CA13: Las instrucciones del MCP piden a Claude escribir `Falta:` y `Espera:` en el plan cuando cambie algo de eso, en
  lugar de solo contarlo en prosa. — test del texto, y observación en las dos semanas de uso.

### Preguntar por un proyecto
- [x] CA14: Una herramienta del MCP, `estado_proyecto`, devuelve en una llamada progreso, en curso, bloqueadas (qué y de
  quién), qué toca después y última actividad. Sin proyecto, da una línea por cada proyecto activo. — unittest.
- [x] CA15: `listar_tareas` y `actualizar_tareas` leen y cambian las esperas y «Falta». — unittest con los dos Python.

### Vista general de cada bloque
- [x] CA16: En la pantalla de un bloque, cada proyecto enseña una barra de progreso y una línea: abiertas, bloqueadas, vencidas
  y última actividad. Lo que es cero no se enseña. — navegador, y captura con 8 proyectos.
- [x] CA17: El bloque enseña arriba la suma de sus proyectos en una sola línea. — navegador.
- [x] CA18: El progreso es hechas de todas. Con plan, sale del plan («85 de 95»); sin plan, de las tareas de la app,
  archivadas incluidas. — pytest.
- [x] CA19: Un proyecto con tareas abiertas y sin actividad en 14 días se marca «parado». — pytest con fechas fijas.
- [x] CA20: Un proyecto con plan enseña sus tareas con el código, el hito y «Falta». — navegador.

### Menos ruido y apuntar más fácil (I-1, I-2 e I-3 de `.harness/ideas.md`)
- [x] CA23: Tres o más tareas abiertas del mismo proyecto que solo cambian en el número final («Clase 1», «Clase 2»…) son una
  serie: en Pendientes y en «Por colocar» sale solo la siguiente, con «0 de 20». Las urgentes salen siempre, buscar
  encuentra cualquiera y la serie se puede desplegar. — pytest y navegador.
- [x] CA24: Posponer o recuperar una serie plegada lo hace con todas las suyas de esa lista. — navegador.
- [x] CA25: Desde cualquier pantalla se apunta una tarea sin proyecto y sin que entre en Hoy, con el ratón o con la tecla
  «n». — navegador.
- [x] CA26: Las tareas sin proyecto salen juntas en Pendientes, en «Bandeja de entrada», y se llevan a un proyecto desde la
  misma fila. — pytest y navegador.
- [x] CA27: Las instrucciones del MCP piden subtareas solo si Luis las pide. — test del texto.

### Cierre
- [x] CA21: Las 355 tareas actuales no cambian al actualizar la base. — test de migración, y ensayo con una copia.
- [ ] CA22: GeoMarketing queda asociado y sus 10 tareas abiertas se ven bien, con las que esperan al Bench y a MDF como
  bloqueadas. — observación de Luis.

Las pruebas usan un backend aparte, datos ficticios y planes de ejemplo. Nunca `localhost:8000`, `app.db` ni los repos reales.

## Enfoque

| Enfoque | A favor | En contra |
|---|---|---|
| Pedir a Claude, en las instrucciones, que apunte el avance | Casi nada que programar | Depende de que se acuerde; es lo que falla hoy |
| Que la app lea los planes del disco | Siempre al día | Ata la app a ficheros de este Mac y estorba a la versión de equipos |
| **Un programa que lee el plan y lo manda a la API, lanzado por un hook de Claude Code** | No depende de que Claude se acuerde; la app solo conoce su API | Hay que añadir un hook a la configuración de Claude Code |

**Recomendado:** el tercero. Lo repetible (hechas, abiertas, nombres, dependencias) lo hace el código. Claude solo aporta
lo que exige criterio: qué falta y a quién se espera. El programa vive en `mcp/`, solo con la biblioteca estándar, y usa la
asociación de repos que ya existe.

Se usa el hook `Stop`, que salta al terminar cada respuesta y recibe la carpeta de trabajo (documentación de Claude Code,
«hooks»). Si se edita un plan a mano, llega con la siguiente respuesta de Claude en ese repo.

El plan manda sobre la app y la app no escribe en el plan. Así no puede estropear un fichero de otro proyecto.

## Datos

- `task`: columnas nuevas, vacías al migrar: `waiting_for` (qué), `waiting_on` (quién), `follow_up_date`, `remaining`
  (qué falta), `plan_ref`, `plan_milestone`, `plan_depends_on`, `last_activity_at`, y dos para saber qué vino del plan (`plan_checked`,
  `waiting_from_plan`): así, quitar una espera del plan no borra una puesta a mano, y reabrir en el plan reabre en la app.
- `project`: `plan_total`, `plan_done` y `plan_synced_at`.
- `(project_id, plan_ref)` identifica la tarea, también si está archivada, para no crearla dos veces.
- `last_activity_at` cambia al tocar una tarea o sus subtareas, no con las limpiezas automáticas. Al migrar se rellena con la
  fecha de archivado o de creación, que es lo único que se sabe.
- Migración a mano en `database.py`, con su test y con el rebuild de `task` revisado.

## Fuera de alcance

- Escribir en los planes desde la app, y llevar subtareas, notas o criterios.
- Avisos o correos automáticos a quien bloquea.
- Que la app decida la prioridad de bloques o proyectos: enseña, y decide Luis.
- Planes con otro formato y proyectos sin repo, que siguen a mano como hasta ahora.

## Riesgos

| Riesgo | Mitigación |
|---|---|
| Pendientes se llena de tareas técnicas | Bloqueadas plegadas aparte, filtro por proyecto, y cada repo se asocia solo si Luis quiere |
| Claude no escribe `Falta:` y `Espera:` | Lo demás llega igual por código; se mira en las dos semanas de uso |
| Un plan mal leído ensucia la app | Nunca borra, y la primera sincronización de cada repo enseña antes lo que va a crear |

## Decisiones

- 2026-12-24 (Luis): a la app van las tareas del plan, no solo los hitos ni las subtareas. Cada una dice qué falta; se
  distingue esperar a alguien de esperar a otra tarea; las cerradas solo cuentan para el progreso; el hito es una etiqueta.

- 2026-12-24 (Luis): aprobada con I-1, I-2 e I-3 dentro, el hook en `~/.claude/settings.json` y las líneas `Falta:` y `Espera:`
  en el plan de GeoMarketing.
- 2026-12-24 (al programar): una bloqueada que además vence en 3 días o menos sale en Urgentes, no en el grupo plegado: la
  regla de la fase 1 es que una fecha cercana no se esconde.
- 2026-12-24 (al programar): si Luis cambia en la app una espera que vino del plan, se respeta hasta que cambie esa línea del plan.
- 2026-12-24 (al programar): la primera sincronización se hace con la herramienta `sincronizar_plan`; el hook no actúa antes.
- 2026-12-24 (Luis): la espera también se puede poner al crear la tarea, como campo opcional (CA1).

## Abierto

Nada pendiente.
