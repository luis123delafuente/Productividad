# Spec: Calendario cómodo de usar
Estado: aprobada (2026-12-24)

Fase 2 de `.harness/hoja-de-ruta.md`.

## Objetivo

Que Luis coloque sus tareas en el día en segundos y a la hora exacta, viendo sus reuniones. El calendario actual funciona,
pero no lo usa: solo 10 de sus 355 tareas se han planificado alguna vez. Le cuesta encontrar la tarea, no puede ponerla a
las 9:15, ajustar la duración es incómodo y los solapes no se leen.

## Definiciones

- **Bloque**: tarea planificada, con hora de inicio y duración. Vive solo en la app; nunca se envía a Google.
- **Por colocar**: tarea abierta sin planificar, o planificada en un día ya pasado y sin terminar.
- **Línea de horas**: la columna de un día en la pantalla Calendario, con sus reuniones y sus bloques.

## Criterios de aceptación

### Encontrar la tarea
- [x] CA1: La lista "Sin planificar" se sustituye por la de Pendientes de la fase 1, con la misma búsqueda y los mismos
  filtros. Solo enseña tareas por colocar, en este orden: elegidas para Hoy, urgentes, el resto y "Más adelante" plegado.
  — pytest para el contenido y el orden; navegador para la búsqueda.
- [x] CA2: Cada tarea se arrastra desde la lista a su hueco y desaparece de la lista. Al soltarla otra vez en la lista,
  se desplanifica. — navegador.
- [x] CA3: La lista se pliega y se despliega, y la app recuerda cómo quedó. — navegador.

### Hora y duración
- [x] CA4: Al arrastrar, el bloque se ajusta de 5 en 5 minutos y enseña la hora mientras se mueve. Se puede dejar a las
  9:15 al primer intento. — test de la geometría y navegador.
- [x] CA5: El borde inferior del bloque se estira para cambiar la duración, de 5 en 5 minutos, con un mínimo de 5 y un
  máximo de 12 horas (los límites actuales). Mientras se estira, enseña la hora de fin y la duración. — navegador.
- [x] CA6: Al pulsar un bloque se pueden escribir la hora de inicio y la de fin, al minuto. Una hora de fin anterior a la de
  inicio no se guarda y se explica. — navegador.
- [x] CA7: Las horas ocupan más alto que ahora, para que 5 minutos sean manejables con el ratón (al menos 6 px), y el
  calendario se abre a la altura de la hora actual. — navegador.
- [x] CA8: Si falla el guardado, el bloque vuelve a su sitio y se muestra un aviso. — navegador, con el backend de prueba
  parado.

### Solapes
- [x] CA9: Dos cosas que coinciden van montadas: debajo la que más dura, a todo el ancho; encima la que menos, desplazada a la
  derecha. A igual duración, encima va la que empieza más tarde y, si empiezan a la vez, siempre la misma.
  — test de la geometría.
- [x] CA10: Nada queda tapado del todo: con 2 o 3 cosas a la vez, de cada una se ve al menos un 30 % del ancho en toda su
  altura y se lee el principio de su nombre. — test de la geometría, y capturas de las vistas Día y Semana.
- [x] CA11: Al pasar el ratón, o al llegar con el teclado, la de debajo sale entera al frente. — navegador.

### Hoy
- [x] CA12: La pantalla Hoy sigue enseñando solo las tareas elegidas, sin línea de horas, y Pendientes sale plegada mientras
  Luis no la despliegue: ahora, la primera vez sale desplegada. — navegador.
- [x] CA13: Planificar una tarea para hoy la añade a Hoy. Quitarla del calendario no la quita de Hoy. — pytest.
- [x] CA21: Una tarea planificada para otro día entra en Hoy cuando llega ese día, una sola vez: si Luis la quita de Hoy, no
  vuelve a entrar. — pytest con fechas fijas.

### Calendarios de Google
- [ ] CA14: En Ajustes salen los calendarios de la cuenta, con su nombre, para elegir cuáles se ven y con qué color. De
  entrada solo se ve el principal, como ahora. — pytest con Google simulado y observación de Luis con su cuenta.
- [x] CA15: Un mismo evento presente en varios calendarios sale una sola vez. — pytest.
- [x] CA16: Si falla un calendario, se ven los demás y se avisa de cuál falta. — pytest.
- [x] CA17: Hasta que Luis vuelva a conectar la cuenta, todo sigue funcionando con el calendario principal, y Ajustes explica
  qué hacer. — pytest con la conexión actual.
- [x] CA18: Los eventos de Google siguen siendo de solo lectura, y lo que la app escribe en Google no cambia: solo tareas con
  fecha y hora, en el calendario principal. — tests actuales en verde.

### Cierre
- [x] CA19: `ver_agenda` devuelve los eventos de los calendarios elegidos. — tests del MCP con los dos Python.
- [ ] CA20: Luis planifica un día real completo, con al menos una tarea que no empiece ni a en punto ni a y media.
  — observación.

Las pruebas usan un backend aparte, datos ficticios y Google simulado. Nunca `localhost:8000`, `app.db` ni la cuenta real.

## Enfoque

Se mejora el calendario actual, sobre `@dnd-kit`, y se reutiliza la lista de Pendientes. Descartado: sustituirlo por una
librería de calendario, porque habría que rehacer encima la lista, los colores y la regla de Google.

Se añade `vitest`, solo para desarrollo: la geometría (minutos, estirado y solapes) es lo que más se puede romper y el
frontend no tiene tests.

## Google

- Permiso nuevo: `calendar.calendarlist.readonly`, el mínimo para listar los calendarios. El actual, `calendar.events`, ya
  sirve para leer los eventos de cada uno. Fuente: documentación de Google Calendar API v3, `calendarList.list` y
  `events.list`.
- Luis tiene que volver a conectar la cuenta una vez desde Ajustes.

## Datos

Tabla nueva con los calendarios elegidos y su color. Ninguna tabla existente cambia.

## Fuera de alcance

- Ver el día por horas o las reuniones en la pantalla Hoy.
- Teams, Outlook e iCloud (versión de equipos).
- Crear, mover o borrar eventos de Google desde el calendario, y enviarle la planificación.
- Vista de mes, tareas repetidas y que la app proponga huecos sola.
- Los calendarios de otras personas que la cuenta de Luis no vea ya.

## Riesgos

| Riesgo | Mitigación |
|---|---|
| Arrastrar, estirar y pulsar se confunden entre sí | Zona propia para estirar, y prueba de los tres gestos en navegador |
| En la vista Semana, con columnas estrechas, los solapes siguen sin leerse | Capturas con casos reales antes de dar por bueno CA10; traer al frente al pasar el ratón |

## Decisiones

- 2026-12-24: el día por horas vive solo en la pantalla Calendario. Hoy se queda con las tareas elegidas y Pendientes
  plegada, para desplegarla solo al cambiar el día (CA12).
- 2026-12-24: planificar una tarea para hoy la añade a Hoy, y quitarla del calendario la deja en Hoy (CA13). CA21 es
  la consecuencia para los demás días, propuesta por Claude.

## Abierto

En la app de uso diario desde el 2026-12-24, con el visto bueno de Luis. Faltan sus dos observaciones: CA14 (volver a
conectar Google y elegir calendarios) y CA20 (planificar un día real completo).
