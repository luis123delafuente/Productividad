# Hoja de ruta — propuesta del 2026-12-24

Estado: **aprobada por Luis el 2026-12-24**. No sustituye a `plan.md`: cada fase pasa antes por su spec.

## Objetivo

1. Ahora: que Luis organice sus días con la app. Hoy no lo hace porque la fricción es alta.
2. A medio plazo: una versión multiusuario para organizar departamentos y equipos, vendible a negocios.
   Primer candidato: Mediformplus.

## Diagnóstico

Recuentos de `app.db` (solo lectura, 2026-12-24):

| Dato | Valor |
|---|---|
| Tareas abiertas | 64, repartidas en 15 proyectos |
| Abiertas sin fecha | 63 de 64 |
| Abiertas creadas hace más de 60 días | 46 de 64 |
| Tareas con fecha, de todas las que hay | 10 de 355 |
| Tareas planificadas en el calendario, de todas las que hay | 10 de 355 |
| Bloques y proyectos activos | 5 y 24 |

- **La app se usa para apuntar y cerrar tareas, no para planificar.** Todas las semanas se crean y archivan tareas, pero casi
  ninguna recibe fecha o hueco.
- **No hay una vista general.** Hoy solo enseña lo ya elegido. La única lista que cruza proyectos es la bandeja
  "Sin planificar", escondida en el Calendario y pensada para arrastrar.
- **Las sugerencias de Hoy no pueden funcionar.** Exigen prioridad alta y fecha en 3 días o menos
  (`suggestions_service.py`), y casi nada tiene fecha.
- **El calendario solo lee el calendario principal de Google** (`calendar_service.py`, `calendars/primary`). Lo que
  esté en otros calendarios no aparece.
- **Base técnica sana:** pasan los 102 tests del backend y los 70 del MCP, y no hay errores de tipos ni de lint.
  El frontend no tiene tests.
- **Trabajo a medias:** las imágenes en tareas están sin commit. Además, el backup copia `app.db`, pero no
  `backend/data/images/`.

## Fases

### Fase 0. Cerrar lo abierto (pequeña)
Hecha en la rama `fase-0-imagenes` el 2026-12-24. Servicio reiniciado y primera copia de las imágenes hecha.

- Revisar y hacer commit de las imágenes en tareas.
- Incluir `backend/data/images/` en el backup y en la copia de Google Drive.

**Terminada cuando:** el árbol de git está limpio y una imagen se recupera desde una copia.

### Fase 1. Organizar el día desde una sola pantalla (mediana)
Spec aprobada: `.harness/specs/pendientes-en-hoy.md`. En la app de uso diario desde el 2026-12-24,
con el visto bueno de Luis. Falta usarla un día real (CA14) e instalarla en el Dock (CA15).

- En **Hoy**, junto a lo elegido, una lista **Pendientes** con todas las tareas abiertas de todos los proyectos.
- Buscar, filtrar por bloque, proyecto y prioridad, y pasar una tarea a Hoy con un clic o con el teclado.
- No depende de fechas: ordena por prioridad y antigüedad, y pone arriba lo vencido o lo que vence pronto.
- Quitar el bloque de sugerencias, que queda cubierto por la lista.
- Repaso inicial de las 46 tareas antiguas: hacer, dejar para más adelante o borrar.
- Guardar qué días se organiza algo, para poder medir la fase 3.
- Instalar la web actual como app en el Dock (Safari o Chrome), con ventana e icono propios y sin desarrollo.

`GET /api/tasks` ya devuelve las tareas de todos los proyectos, así que el grueso es frontend.

**Terminada cuando:** se elige el día completo sin salir de Hoy ni entrar en ningún proyecto.

### Fase 2. Un calendario en el que confiar (mediana)
Spec aprobada: `.harness/specs/calendario.md`. En la app de uso diario desde el 2026-12-24, con el visto bueno de Luis.
Falta que vuelva a conectar Google (CA14) y planifique un día real completo (CA20).

- Leer varios calendarios de Google y elegir en Ajustes cuáles se ven, cada uno con su color.
- El día por horas, con las reuniones, vive solo en la pantalla Calendario. Hoy se queda con las tareas elegidas
  (decidido el 2026-12-24).
- Rehacer cómo se planifica en el calendario actual, que funciona pero a Luis no le resulta práctico (2026-12-24):
  - **Encontrar las tareas**: arrastrar le va bien; lo que le cuesta es buscarlas en la lista "Sin planificar". Propuesta:
    sustituirla por la misma lista de Pendientes de la fase 1 (búsqueda, filtros, urgentes arriba, "Más adelante"
    plegado), con las elegidas para Hoy las primeras, y arrastrar desde ahí al hueco.
  - **Hora exacta**: no puede poner las 9:15. El arrastre ajusta a 30 minutos (`SLOT_MINUTES` en `layout.ts`) y el panel
    de la tarea (`BlockPopover.tsx`) cambia la duración, pero no la hora.
  - **Duración**: ajustarla es incómodo. Solo se puede con botones de 30, 60, 90 y 120 minutos o escribiendo los minutos
    en el panel; el bloque no se puede estirar en el calendario. Quiere una forma más directa.
  - **Solapes**: ahora se reparten el ancho del día en columnas estrechas y se ven muy mal. Decidido (2026-12-24): van
    montados, con lo que menos dura encima de lo que más dura, y sin taparlo: siempre se tienen que poder ver y leer
    los dos. Por definir en la spec: dos cosas de igual duración, y tres o más a la vez.
- La escritura no cambia: solo las tareas con fecha y hora crean evento, y en el calendario principal.

Solo Google: Luis no usa otros calendarios (confirmado el 2026-12-24). Teams queda para la versión de equipos.

Por confirmar en la spec: qué permiso extra de Google hace falta para listar calendarios (obligaría a reconectar la
cuenta).

**Terminada cuando:** no hace falta abrir otro calendario para saber qué hay ese día.

### Fase 2b. Saber cómo va cada proyecto sin preguntar (mediana)

**Instalada en la app de uso diario el 2026-12-24**, con el hook activado. Pendiente: que Luis apruebe las 10 tareas de
GeoMarketing (CA22) y ver en las dos semanas de uso si Claude escribe `Falta:` y `Espera:` (CA13).
Pedida por Luis el 2026-12-24. Va justo después de la fase 2 y **antes** de la 3, para que entre en las dos semanas de
prueba. Spec aprobada: `.harness/specs/estado-proyectos.md`.

**Problema:** Luis desarrolla con specs y planes, y las tareas viven en ficheros de cada repo. Tiene que preguntar todo el
rato qué queda, cómo va y qué está bloqueado.

**Lo que hay hoy (revisado en `mcp/`):**
- Se puede asociar un repo a un proyecto y crear, cambiar y terminar tareas. Pero las instrucciones solo piden apuntar
  cuando Luis lo dice, así que lo que avanza en el repo no llega a la app.
- No existe el concepto de bloqueada. Los estados son Pendiente, En proceso y Terminado.
- No hay resumen: `listar_proyectos` da solo nombres y `listar_tareas` devuelve todas las tareas con todos sus campos.
- No se guarda cuándo se termina o se toca una tarea, así que no se puede saber qué proyecto lleva semanas parado.

**Propuesta:**
1. **Bloqueada, con motivo:** qué se espera, de quién y, si se quiere, cuándo reclamarlo. Es una marca aparte del estado,
   como «Posponer»: al desbloquearla, sigue donde estaba.
2. **Las bloqueadas, juntas**, para saber a quién perseguir. Las que toca reclamar salen arriba.
3. **Estado de un proyecto en una sola consulta** desde Claude: en curso, bloqueado y por quién, y qué toca después.
4. **Que el avance llegue solo:** al empezar, terminar o bloquear una tarea en un repo asociado, Claude lo refleja en la app.
5. **Guardar la última actividad** de cada tarea, que hace falta para el punto 6.
6. **Vista general de cada bloque, sin llenarla:** una línea por proyecto con progreso, abiertas, bloqueadas o vencidas y
   última actividad. Sirve para decidir a qué bloque y a qué proyecto dar prioridad.

**Decidido por Luis (2026-12-24):** a la app van las **tareas del plan**, no solo los hitos. Lo pequeño (subtareas, criterios
de «hecho cuando» y notas) no le interesa.

**Referencia real:** `MDF/GeoMarketing/.harness/plan.md`, señalado por Luis. Tiene 1.436 líneas y 95 tareas, 85 cerradas y
10 abiertas, en hitos. Lo que enseña para la spec:
- El tamaño bueno es la tarea «T53b», con su hito como etiqueta. Las cerradas cuentan para el progreso, pero traerlas
  una a una sería ruido.
- Varias abiertas están casi hechas y solo les «falta» algo concreto: ese «falta» es lo que hay que enseñar.
- Hay dos clases de freno: esperar a alguien de fuera (un acceso, una revisión) y depender de otra tarea del plan.
- Los bloqueos y desbloqueos están escritos en notas con fecha dentro de cada tarea, no en un campo. Por eso hay que
  preguntar.
- Hay tareas partidas (T81 con T81a, T81b y T81c), y el repo aún no está asociado a su proyecto en la app.

### Fase 3. Dos semanas de uso real (sin desarrollo, salvo arreglos)
**Se sigue adelante si:** se organizan al menos 8 de 10 días laborables. Si no, se busca la causa antes de añadir nada.

Se apunta cada día en `.harness/registro-uso.md`: primero si la usa, y después si le resulta útil y cuánta fricción tiene
(orden pedido por Luis).

Aquí se decide también si hace falta una app de escritorio propia. Solo compensa si en estas semanas se echan en falta
cosas que la app del Dock no da, como un atajo global para apuntar tareas o un icono en la barra de menús.

### Fase 4. Validar la versión de equipos antes de construirla (pequeña)
- Hablar con 2 o 3 responsables de departamento de Mediformplus: cómo reparten hoy el trabajo, qué se les pierde y
  qué han probado.
- Enseñarles un prototipo navegable con datos ficticios.
- Elegir **un** departamento para el piloto y acordar qué tendría que mejorar para que lo pagaran.

**Se sigue adelante si:** un departamento se compromete a usarlo a diario durante el piloto.

### Fase 5. Versión de equipos (grande, con spec y evaluación de riesgos propias)
Alcance mínimo: usuarios, departamentos, responsable de cada tarea, permisos y vista del responsable.

Calendarios: en Mediformplus unos equipos usan Google Calendar, otros Teams y otros los dos (dicho por Luis el
2026-12-24). Esta versión tendría que leer ambos y mostrarlos en una vista cruzada. En la fase 4 hay que comprobar qué
usa cada departamento, también para elegir el del piloto.

Lo que hoy impide que sea multiusuario:
- No hay inicio de sesión: la seguridad se basa en que solo se accede desde `localhost`.
- "Hoy", su orden y la planificación son columnas de la tarea (`in_today`, `order_today`, `planned_start`). Con varias
  personas tienen que ser de cada usuario.
- La conexión con Google y los ajustes son una fila única (`id=1`).
- SQLite con migraciones a mano: haría falta una base de datos de servidor y migraciones versionadas y con tests.
- El MCP funciona en local y sin identificar a nadie.
- Datos de empleados y de una empresa: RGPD, copias, registro de accesos y soporte.

Decisión pendiente: evolucionar este código o separar un producto nuevo. Mientras tanto, la app personal sigue en local.
Al aprobar esta fase hay que cambiar `proyecto.md`, que deja fuera el multiusuario y la nube, y rehacer `riesgos.md`.

## Qué no hacer todavía

- Añadir usuarios o permisos a la app personal "por si acaso", antes de la fase 4.
- Reescribir la app para escritorio antes de la fase 3.
- Rediseñar toda la interfaz: primero la pantalla en la que se organiza el día.

## Por qué podría fallar

| Riesgo | Cómo se evita |
|---|---|
| Pendientes se convierte en otra lista larga que no se mira | Repaso inicial de tareas antiguas, filtros y elegir con un clic |
| Se salta a la versión de equipos sin que la personal funcione | La fase 3 tiene un umbral claro |
| Se construye para Mediformplus lo que suponemos, no lo que necesitan | Entrevistas y prototipo antes de programar |
| Los cambios rompen la app de uso diario | Specs pequeñas, y permiso antes de compilar o reiniciar |
