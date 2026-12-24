# Spec: Pendientes en Hoy
Estado: aprobada (2026-12-24)

Fase 1 de `.harness/hoja-de-ruta.md`.

## Objetivo

Que Luis elija su día completo desde la pantalla Hoy, viendo juntas todas sus tareas abiertas y sin entrar en ningún
proyecto. Hoy no lo hace: hay 64 tareas abiertas en 15 proyectos, 63 sin fecha, y ninguna vista cómoda que las reúna.

## Definiciones

- **Pendiente**: tarea sin terminar, no archivada, fuera de Hoy y sin proyecto archivado. Incluye las sueltas.
- **Pospuesta**: tarea con la marca nueva `postponed`, independiente de la prioridad: una tarea Alta puede estar pospuesta.
- **Más adelante**: pendientes pospuestas que no son urgentes.
- **Urgente**: pendiente vencida o que vence en los próximos 3 días, de cualquier prioridad.
- **Día organizado**: día en el que se añade alguna tarea a Hoy, se reordena Hoy o se planifica una tarea en el
  calendario, desde la app o desde Claude.

## Pantalla

```
Hoy                          Días organizados: 3 de los últimos 10 laborables
┌ Elegidas para hoy ──────┐  ┌ Pendientes (61) ───────────────────────┐
│ [añadir tarea rápida]   │  │ [buscar]  [bloque]  [proyecto]  [prior.]│
│ ≡ Tarea A               │  │ URGENTES                                │
│ ≡ Tarea B               │  │  Tarea C · Proyecto · vence mañana   [+]│
│                         │  │ PENDIENTES                              │
│                         │  │  Tarea D · Proyecto · hace 70 días   [+]│
│                         │  │ ▸ MÁS ADELANTE (1)                      │
└─────────────────────────┘  └─────────────────────────────────────────┘
```

En ventanas estrechas, Pendientes va debajo de las elegidas.

## Criterios de aceptación

### Backend
- [x] CA1: `GET /api/tasks/pending` devuelve las pendientes en tres listas (`urgentes`, `pendientes`, `mas_adelante`).
  Ninguna tarea sale en dos listas. Cada una incluye proyecto y bloque. — pytest, con casos de tarea suelta, terminada,
  archivada, ya en Hoy, de proyecto archivado, pospuesta (sale en `mas_adelante`) y pospuesta vencida (sale en `urgentes`).
- [x] CA2: Orden. `urgentes`: por fecha y, a igual fecha, por prioridad. Las otras dos: primero En proceso, después por
  prioridad y después de más reciente a más antigua. — pytest.
- [x] CA3: Quitar de Hoy una tarea suelta **no la borra**: vuelve a Pendientes con sus datos, y su evento de Google, si
  lo tiene, no se toca. — pytest.
- [x] CA4: Se guarda una fila por día organizado, sin duplicados. Quitar tareas, completarlas o abrir la app no cuenta.
  — pytest para cada acción que cuenta y para las que no.
- [x] CA5: `GET /api/today` devuelve también cuántos de los últimos 10 días de lunes a viernes, hoy incluido, están
  organizados. No descuenta festivos. — pytest con fechas fijas, incluido un fin de semana.

- [x] CA16: Se puede posponer una tarea y quitarle la marca. Añadirla a Hoy se la quita. Posponer no cambia la prioridad,
  las fechas ni Google Calendar. — pytest.
- [x] CA17: Una base de datos con el esquema actual se actualiza al arrancar sin perder ningún dato, y ninguna tarea
  queda pospuesta. Arrancar otra vez no cambia nada. — pytest sobre una SQLite temporal con el esquema antiguo.

### Pantalla Hoy
- [x] CA6: `+` pasa la tarea a Hoy con un clic. Al quitarla de Hoy vuelve a Pendientes. — navegador.
- [x] CA7: La búsqueda filtra por nombre y proyecto, sin distinguir mayúsculas ni acentos, y se combina con los filtros
  de bloque, proyecto y prioridad. Con una búsqueda activa, "Más adelante" se despliega si tiene resultados. — navegador.
- [x] CA8: Teclado: `/` lleva a la búsqueda, `↑` y `↓` recorren la lista, `Intro` añade a Hoy y deja el foco en la
  siguiente, `Esc` limpia la búsqueda. Los atajos no actúan al escribir en otro campo. — navegador, sin usar el ratón.
- [x] CA9: Cada pendiente permite, sin abrir su proyecto: marcarla como hecha, posponerla o devolverla a
  Pendientes, y borrarla con un segundo clic de confirmación. — navegador.
- [x] CA10: Las pendientes con más de 60 días muestran su antigüedad, y un filtro "Antiguas" enseña solo esas, para el
  repaso inicial. — navegador.
- [x] CA11: Desaparece el bloque de sugerencias de la pantalla. La API las mantiene porque las usa `ver_agenda`.
  — navegador y tests del MCP en verde.
- [x] CA12: Si falla una acción, la tarea vuelve a su sitio y se muestra un aviso. — navegador, con el backend de prueba
  parado.

- [x] CA19: Pendientes se pliega y se despliega con un botón, y la app recuerda cómo quedó. Plegada, Hoy ocupa todo el
  ancho y el botón enseña cuántas pendientes y urgentes hay. `/` la despliega y busca. — navegador.

### Claude (MCP)
- [x] CA13: Quitar de Hoy una tarea suelta pasa a ser un cambio directo, y ningún texto del MCP ni del README dice que la
  borra. — tests del MCP con los dos Python.

- [x] CA18: `listar_tareas` indica si una tarea está pospuesta, y `actualizar_tareas` puede posponerla o quitarle la marca
  como cambio directo. — tests del MCP con los dos Python.

### Cierre
- [ ] CA14: Luis elige las tareas de un día real, incluida una de cada uno de al menos 3 proyectos, sin salir de Hoy.
  — observación.
- [ ] CA15: La app se abre desde el Dock en su propia ventana. — lo instala Luis desde Safari o Chrome.

Las pruebas en navegador usan un backend aparte con una base de datos temporal, nunca `localhost:8000` ni `app.db`.

## Enfoque

El backend agrupa y ordena, y el navegador busca y filtra: así las reglas se prueban con pytest, porque el frontend no
tiene tests, y con decenas de tareas filtrar en el navegador es inmediato. Descartado: hacer una vista "Pendientes"
aparte, porque organizar el día seguiría repartido entre dos pantallas. No hay dependencias nuevas.

## Datos

- Tabla nueva con una fila por día organizado (la fecha es la clave). La crea `create_all` al arrancar.
- Columna nueva `task.postponed`, falsa por defecto. Necesita su parche en `_add_missing_columns` (`database.py`) y el
  test de migración de CA17, el primero del proyecto.

## Fuera de alcance

- Posponer hasta una fecha concreta: la tarea se queda en "Más adelante" hasta que se le quite la marca, se añada a Hoy
  o pase a ser urgente por su fecha.
- Mostrar las reuniones del día en Hoy y leer más calendarios (fase 2).
- Editar en Pendientes la descripción, las fechas o las subtareas: para eso está el proyecto.
- Seleccionar varias tareas a la vez, y arrastrar de Pendientes a Hoy.
- Que Claude u otro automatismo elija el día.
- Rediseñar el resto de la app.

## Riesgos

| Riesgo | Mitigación |
|---|---|
| La lista se vuelve otra cosa larga que no se mira | "Más adelante" plegado y repaso inicial con el filtro "Antiguas" |
| La columna nueva daña la base de datos real | Test de migración, ensayo con una copia y copia de seguridad antes de desplegar |
| Borrar por error durante el repaso | Confirmación en dos pasos y copia de seguridad antes de desplegar |
| Backend y MCP no coinciden sobre las tareas sueltas | Se cambian y se prueban juntos; tras desplegar hay que reiniciar Claude Desktop y Code |

## Decisiones

- 2026-12-24: quitar de Hoy una tarea suelta la devuelve a Pendientes; ya no la borra (CA3, CA13).
- 2026-12-24: "Más adelante" usa una marca propia de posponer, no la prioridad Baja, para separar "poco importante" de
  "ahora no" (CA1, CA9, CA16-CA18).
- 2026-12-24: tras ver la demo, Pendientes pasa a ser plegable: siempre a la vista mete demasiado ruido cuando el día ya
  está elegido (CA19).

## Abierto

Nada pendiente.
