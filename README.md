# Productividad

App local de un solo usuario para gestionar tareas y proyectos: 4 categorías fijas
(Trabajo, Freelance, Universidad, Personal), proyectos dinámicos, tablero Kanban con
drag & drop, vista "Hoy" curada a mano, doble archivado reversible (semanal automático
por fecha + manual por proyecto) y espejo con el calendario principal de Google Calendar.

En el Mac todo corre en tu ordenador. Lo único que sale a internet es, opcionalmente, la
sincronización puntual con la API de Google Calendar.

Para usar la app desde el móvil con el Mac apagado, el repo queda preparado
para un servidor siempre encendido (sección 6 y `docs/servidor.md`). Esa copia
es opcional: el LaunchAgent local no cambia.

El asistente es **Claude** (Claude Desktop o Claude Code), conectado a la app con un
servidor MCP local (sección 4): lee tu día y tu agenda, crea y actualiza tareas, y para
lo arriesgado te enseña una vista previa y te pide confirmación. La app no lleva ningún
modelo de IA dentro ni necesita claves de API.

## Estructura

```
backend/    API FastAPI + SQLite (SQLModel) — sirve tambien el frontend compilado
frontend/   React + TypeScript + Vite
mcp/        Servidor MCP para Claude (Python 3.9+, solo biblioteca estándar) y sus tests
deploy/     LaunchAgent de macOS, app de Mac y ejemplo de túnel
docs/       Servidor siempre encendido, importación y MCP por HTTP
```

## 1. Backend

Requisitos: Python 3.11+.

```bash
cd backend
python3 -m venv .venv
source .venv/bin/activate        # Windows: .venv\Scripts\activate
pip install -r requirements.txt
cp .env.example .env              # rellena las credenciales de Google (paso 3) cuando las tengas
uvicorn app.main:app --reload --port 8000
```

La API queda en `http://localhost:8000`. Al arrancar crea `backend/data/app.db`
(SQLite), siembra las 4 categorías fijas y comprueba si toca archivado semanal.

Si existe `frontend/dist` (el build de producción, ver sección 2), el propio
backend lo sirve directamente en `/` — no hace falta levantar el frontend por
separado. Si no existe (por ejemplo, en una copia recién clonada antes del
primer `npm run build`), el backend sigue funcionando igual, solo que sin
servir el frontend en la raíz.

Tests:

```bash
cd backend
source .venv/bin/activate
python -m pytest
```

### Copias de seguridad

Al arrancar, y cada 24 h mientras el servicio está en marcha, se copia `app.db` a
`backend/data/backups/`. Las imágenes adjuntas a tareas van a `backend/data/backups/images/`
y se conservan mientras alguna copia de la base las use. Si `BACKUP_MIRROR_DIR` está definido en
`backend/.env`, todo se copia también a esa carpeta (por ejemplo, una de Google Drive).

Para restaurar una copia, con el servicio parado: guarda aparte el `app.db` actual, copia el
`app_<fecha>.db` elegido como `backend/data/app.db` y copia el contenido de `backups/images/`
en `backend/data/images/`.

## 2. Frontend

Requisitos: Node 18+.

**Desarrollo activo** (recarga en caliente, dos procesos separados):

```bash
cd frontend
npm install
npm run dev
```

Se abre en `http://localhost:5173` y habla con la API en `http://localhost:8000`.
Con backend y frontend arrancados por separado, abre `http://localhost:5173` en
el navegador. Nota: en este modo pon `FRONTEND_ORIGIN=http://localhost:5173` en
`backend/.env` (ver sección 3, CORS y redirección de OAuth de Google apuntan a
esta variable).

**Build de producción** (un único proceso, ver sección 5 para dejarlo siempre
arrancado):

```bash
cd frontend
npm install       # solo la primera vez
npm run build
```

Esto genera `frontend/dist`. A partir de aquí, un solo `uvicorn app.main:app
--port 8000` (o el LaunchAgent de la sección 5) sirve la API **y** la app
completa en `http://localhost:8000` — no hace falta arrancar Vite. Repite
`npm run build` cada vez que cambies código del frontend; el backend siempre
sirve el contenido de `frontend/dist` tal cual esté en ese momento.

## 3. Conectar Google Calendar (paso manual, una sola vez)

La integración hace dos cosas con Google Calendar:

- **Escribe**, siempre en tu calendario **principal**, un evento solo para las tareas cuya entrega tiene **fecha y hora**: un
  bloque de **1 hora** a esa hora. Una tarea con solo fecha no va a Google. Quitar la
  hora o la fecha borra el evento, y cambiarlas lo actualiza. Completar una tarea nunca
  borra su evento (queda como registro). Los eventos de todo el día creados antes de
  esta regla se quedan como están hasta que cambies la fecha de su tarea.
- **Lee** los eventos de los calendarios que elijas en **Ajustes** (de entrada, solo el
  principal) para mostrarlos en la pantalla **Calendario** de la app, junto a tus tareas
  planificadas. Si la cuenta se conectó antes de poder elegir calendarios, Ajustes pide
  volver a conectarla para aceptar el permiso de ver la lista. La planificación (cuándo piensas hacer una tarea) vive solo
  en la app y nunca se envía a Google.

Para habilitarla:

1. Ve a [Google Cloud Console](https://console.cloud.google.com/) y crea un proyecto
   nuevo (o usa uno existente).
2. En **APIs y servicios → Biblioteca**, busca **Google Calendar API** y haz clic en
   **Habilitar**.
3. En **APIs y servicios → Pantalla de consentimiento OAuth**:
   - Tipo de usuario: **Externo** (si no tienes Google Workspace) y modo **Prueba/Testing**
     basta para un uso personal — añade tu propia cuenta de Gmail como "usuario de prueba".
   - Rellena nombre de la app y correo de contacto (los mínimos obligatorios).
4. En **APIs y servicios → Credenciales → Crear credenciales → ID de cliente de OAuth**:
   - Tipo de aplicación: **Aplicación web**.
   - En **URI de redirección autorizados**, añade exactamente:
     `http://localhost:8000/api/calendar/oauth/callback`
   - Guarda y copia el **Client ID** y el **Client Secret** que se generan.
5. En `backend/.env` (creado a partir de `.env.example`), rellena:
   ```
   GOOGLE_CLIENT_ID=tu-client-id
   GOOGLE_CLIENT_SECRET=tu-client-secret
   GOOGLE_REDIRECT_URI=http://localhost:8000/api/calendar/oauth/callback
   ```
6. Reinicia el backend (`uvicorn ...`) para que recoja las variables nuevas.
7. En la app, ve a **Ajustes → Conectar Google Calendar**, inicia sesión con la cuenta
   de Gmail que añadiste como usuario de prueba y acepta los permisos de calendario.

Si la pantalla de consentimiento queda en modo "Prueba", solo las cuentas que añadas
explícitamente como "usuarios de prueba" podrán conectar — es la opción más simple
para un uso estrictamente personal y no requiere el proceso de verificación de Google.

Las credenciales viven solo en `backend/.env` (fuera de control de versiones) y los
tokens obtenidos se guardan en tu propio `app.db` local, nunca en un servidor externo.

## 4. Conectar Claude (servidor MCP)

`mcp/server.py` es un servidor MCP local que Claude Desktop y Claude Code arrancan como
subproceso. Habla con la API de la app en `http://localhost:8000/api` (o en
`PRODUCTIVIDAD_API_URL`), así que la app tiene que estar arrancada (sección 5).

### Qué puede hacer Claude

| Tipo | Herramientas | ¿Pide permiso? |
|---|---|---|
| Lectura | `listar_proyectos`, `listar_tareas`, `ver_agenda` (Hoy, bloques, entregas, vencidas y eventos de Google), `proyecto_de_repo`, `estado_proyecto` (progreso, bloqueadas y qué toca; sin proyecto, todos) | No |
| Directo | `crear_tareas` (sin hora), `crear_proyecto`, `actualizar_tareas`, `actualizar_subtareas`, `asociar_repo`, `sincronizar_plan` (la primera vez, enseñando antes lo que crea) | No |
| Propuesta | `proponer_cambios`: valida y devuelve una vista previa y un código, **sin aplicar nada** | No |
| Confirmación | `confirmar_cambios(codigo)` | **Sí, siempre** |

**Qué necesita confirmación** (y por tanto pasa por `proponer_cambios` → vista previa →
tu "sí" → `confirmar_cambios`):

- crear tareas con fecha **y** hora (crean un evento en Google Calendar);
- cambiar la fecha o la hora cuando afecta a Google: la tarea tenía hora o evento, o va a
  tenerla. Cambiar solo la fecha de una tarea con hora **mueve** su evento;
- borrar tareas o subtareas, y archivar o reabrir proyectos.

Lo impone el código, no solo las instrucciones:

- las herramientas directas rechazan esos cambios (un lote mixto no aplica nada);
- el código de una propuesta es de un solo uso y caduca a los 30 minutos;
- si algo de lo afectado cambia entre la propuesta y la confirmación, no se aplica nada;
- `confirmar_cambios` es la única herramienta marcada como destructiva y nunca debe estar
  en la lista de permitidas, así que el cliente pide permiso cada vez.

### Registrarlo (una vez)

En los comandos, `<repo>` es la ruta absoluta de este repositorio.

**Claude Code**:

```bash
claude mcp add -s user productividad -- /usr/bin/python3 <repo>/mcp/server.py
```

Y en `~/.claude/settings.json`, deja que las herramientas que no necesitan confirmación
se usen sin preguntar (`confirmar_cambios` **no** va aquí):

```json
"permissions": {
  "allow": [
    "mcp__productividad__estado_proyecto", "mcp__productividad__listar_proyectos", "mcp__productividad__listar_tareas",
    "mcp__productividad__ver_agenda", "mcp__productividad__proyecto_de_repo",
    "mcp__productividad__proponer_cambios", "mcp__productividad__crear_tareas",
    "mcp__productividad__crear_proyecto", "mcp__productividad__actualizar_tareas",
    "mcp__productividad__actualizar_subtareas", "mcp__productividad__asociar_repo"
  ]
}
```

**Claude Desktop**: en `~/Library/Application Support/Claude/claude_desktop_config.json`:

```json
"mcpServers": {
  "productividad": {
    "command": "/bin/bash",
    "args": ["-c", "exec /usr/bin/python3 \"$0\"", "<repo>/mcp/server.py"]
  }
}
```

El rodeo por `/bin/bash` es necesario mientras el repo esté en el Escritorio. Si Desktop
lanza `/usr/bin/python3` directamente, macOS le niega el acceso al fichero
(`[Errno 1] Operation not permitted`), aunque Claude tenga permiso sobre el Escritorio.
`/bin/bash` ya tiene "Acceso total al disco" por el LaunchAgent (sección 5.2). Reinicia
Desktop (⌘Q) y, cuando te pida permiso por cada herramienta, elige "permitir siempre" en
todas **menos** `confirmar_cambios`.

**Después de cambiar algo en `mcp/`**, los clientes siguen con el proceso que cargaron al
arrancar: reinicia Desktop (⌘Q) y abre una sesión nueva en Code. Si el cambio también
toca el backend, reinicia el servicio (sección 5.2).

### Repo → proyecto

Desde Claude Code, la primera vez que pides tareas "de este proyecto", Claude pregunta a
qué proyecto de la app corresponde el repo y lo recuerda en
`~/.claude/productividad/repo-map.json` (`{"<raíz del repo>": project_id}`). Si ese
proyecto se archiva o se borra, vuelve a preguntar.

### El plan de cada repo llega solo a la app

Si un repo asociado tiene `.harness/plan.md` con tareas con código (`- [ ] T53b. Nombre`), sus tareas abiertas
aparecen en el proyecto. La primera vez se pide a Claude («trae el plan de este repo a la app»): enseña lo que va
a crear y, con tu sí, lo guarda. Después lo hace un hook `Stop` al terminar cada respuesta de Claude Code, si el plan ha
cambiado. En `~/.claude/settings.json`, dentro de `hooks`:

```json
"Stop": [{ "hooks": [{
  "type": "command", "async": true, "timeout": 20,
  "command": "/usr/bin/python3 \"<ruta del repo>/mcp/hook_plan.py\""
}] }]
```

Dentro de una tarea del plan, dos líneas opcionales dicen qué le falta y a quién espera:

```markdown
- [ ] T8. Conexión con la base
  - Falta: medir el error
  - Espera: el acceso a la base · de Sistemas · reclamar 2027-01-08
  - Depende de: T3, T5
```

- El plan manda sobre nombre, hito, «Falta» y dependencias. Prioridad, Hoy, fechas, posponer y planificación son de la app.
- Nunca borra ni escribe en el plan, y nunca toca Google. Si la app y el plan no coinciden, se respeta la app y se apunta.
- Registro: `~/.claude/productividad/sincronizacion.log`. Qué versión de cada plan está ya en la app: `planes.json`, al lado.

### Tests del servidor

```bash
/usr/bin/python3 -m unittest discover -s mcp/tests -t mcp            # Python 3.9, como Desktop
backend/.venv/bin/python -m unittest discover -s mcp/tests -t mcp    # Python del backend
```

Los tests de integración arrancan un backend temporal (puerto libre, SQLite temporal,
Google sin conectar) y hablan con el servidor por stdio. Nunca tocan `localhost:8000`,
`backend/data/app.db` ni Google. Si no existe `backend/.venv`, esos tests se omiten.

## 5. Dejar la app siempre arrancada en macOS (LaunchAgent)

Para no tener que abrir una terminal cada vez: un único servicio (backend +
frontend consolidados, sección 2) arranca solo al iniciar sesión, se mantiene
corriendo en segundo plano de forma permanente y se reinicia solo si falla.

### 5.1 Generar el build de producción del frontend

```bash
cd frontend
npm install
npm run build
```

Repite `npm run build` cada vez que cambies el frontend — el backend sirve
siempre lo que haya en `frontend/dist` en ese momento (hace falta reiniciar el
servicio, ver 5.3, para que recoja un build nuevo).

### 5.2 Instalar y activar el LaunchAgent

El repo incluye `deploy/launchd/com.productividad.app.plist`, ya apuntando a
las rutas de este proyecto, y `backend/scripts/run_server.sh`, el script que
arranca `uvicorn` en el puerto fijo `8000`.

```bash
# Copiar el LaunchAgent al sitio donde macOS los busca
cp deploy/launchd/com.productividad.app.plist ~/Library/LaunchAgents/

# Activarlo (arranca ya mismo y queda registrado para futuros inicios de sesión)
launchctl load ~/Library/LaunchAgents/com.productividad.app.plist
```

**Permiso de macOS necesario (una sola vez):** si el proyecto vive dentro de
una carpeta protegida (`Escritorio`, `Documentos`, `Descargas`), macOS impide
por defecto que procesos lanzados por `launchd` accedan a ella, aunque tú sí
puedas hacerlo desde Terminal. Si el log (ver 5.3) muestra `Operation not
permitted`, dale acceso total al disco a `/bin/bash`:

1. **Ajustes del Sistema → Privacidad y seguridad → Acceso total al disco**.
2. Botón **`+`** → `Cmd+Shift+G` → escribe `/bin/bash` → **Ir** → **Abrir**.
3. Activa el interruptor junto a `bash`.
4. Vuelve a cargar el agente: `launchctl unload` y `launchctl load` (comandos
   abajo).

Para desactivarlo o comprobar su estado más adelante:

```bash
# Desactivar (para el servicio y ya no arranca solo al iniciar sesión)
launchctl unload ~/Library/LaunchAgents/com.productividad.app.plist

# Reactivar tras un unload, o despues de recompilar el frontend / cambiar el backend
launchctl load ~/Library/LaunchAgents/com.productividad.app.plist

# Comprobar que esta cargado y su PID (si aparece "-" en vez de un PID,
# esta cargado pero no corriendo — revisa el log)
launchctl list | grep com.productividad.app
```

### 5.3 Comprobar que está corriendo y ver los logs

```bash
# Deberia responder {"status":"ok"}
curl http://localhost:8000/api/health

# Log combinado (arranque, avisos de puerto ocupado, y salida normal de uvicorn)
tail -f ~/Library/Logs/Productividad/server.log
```

También se puede abrir ese fichero de log con doble clic desde Finder (`Cmd+Shift+G`
→ pega `~/Library/Logs/Productividad/`) sin necesidad de terminal.

El servicio usa siempre el puerto fijo `8000`. Si al arrancar ese puerto ya
está ocupado, `backend/scripts/run_server.sh` no falla en silencio:

- Si lo ocupa una instancia anterior de este mismo servidor que no se cerró
  bien, la cierra automáticamente y arranca sin más.
- Si lo ocupa un proceso ajeno, no lo toca — dice en el log qué PID y qué
  comando es, y aborta el arranque para que lo revises tú (`lsof -i :8000`).

`KeepAlive` hace que, si el proceso muere por cualquier motivo (incluido un
`kill` manual), `launchd` lo reinicie solo en unos segundos.

### 5.4 Acceso rápido desde el navegador (sin terminal)

Tres formas, se pueden usar a la vez:

**App en su propia ventana**: en Chrome, con `http://localhost:8000` abierto, menú de tres puntos → «Guardar y compartir» →
«Instalar página como aplicación». El nombre y el icono salen de `frontend/public/manifest.json`. Si cambia el icono, hay
que desinstalarla y volver a instalarla.

**Marcador del navegador**: con el servicio arrancado, abre
`http://localhost:8000` y guárdalo como marcador (⌘D en Chrome/Safari/Firefox).

**Icono de un clic en Escritorio o Dock**: el repo incluye
`deploy/Productividad.webloc`, un fichero de "ubicación web" de macOS que abre
directamente esa URL en el navegador por defecto al hacer doble clic.

1. Copia o arrastra `deploy/Productividad.webloc` a tu Escritorio (o
   renómbralo a tu gusto, p.ej. `Productividad.webloc`).
2. Doble clic para comprobar que abre `http://localhost:8000` en el navegador.
3. Opcional, para tenerlo en el Dock: arrástralo desde el Escritorio hasta el
   lado derecho del Dock (la zona de documentos/carpetas).

### 5.5 App de Mac

`deploy/mac` es la app de macOS (Swift, sin dependencias). Necesita el servicio de §5.2 en marcha:

- **Ventana propia**, sin navegador, con las mismas pantallas que sirve `localhost:8000` (WebKit). Recuerda tamaño y posición.
  Los enlaces y el permiso de Google se abren en el navegador. Si el servidor no responde, lo dice y reintenta sola.
- **Menús y atajos**: ⌘1 Hoy, ⌘2 Calendario, ⌘3 Archivo, ⌘, Ajustes, ⌘[ y ⌘] atrás y adelante, ⌘R recargar, ⌘N apuntar.
- **⌃⌥N** desde cualquier programa abre una ventana para apuntar una tarea. Intro la guarda en la bandeja de entrada y
  Esc cierra sin perder lo escrito. No necesita permiso de accesibilidad.
- **Icono en la barra de menús** con el número de tareas abiertas de Hoy y su lista. Se actualiza al abrirlo y cada 5 minutos.

Al cerrar la ventana siguen el icono y el atajo; con ⌘Q se cierra todo.

Instalar o actualizar (con la app cerrada, ⌘Q). Solo hace falta si cambia `deploy/mac`; los cambios del frontend llegan solos:

```bash
deploy/mac/compilar.sh ~/Applications
open ~/Applications/Productividad.app
```

Para que arranque sola, sin abrir la ventana: menú Productividad → «Abrir al iniciar sesión».

Pruebas, siempre contra un backend de prueba (se niegan a usar el puerto 8000, pero crean tareas donde apunten):

```bash
cd deploy/mac
swiftc -swift-version 5 Nucleo.swift Captura.swift Ventana.swift pruebas/main.swift -o /tmp/pruebas-mac
PRODUCTIVIDAD_API_URL=http://localhost:8123/api /tmp/pruebas-mac
```

La demo necesita alguna tarea en Hoy. Con una carpeta como argumento, guarda ahí imágenes de las ventanas.

## Decisiones de arquitectura

- **SQLModel en vez de SQLAlchemy + Pydantic por separado**: mismo autor que FastAPI,
  une el modelo de tabla y la validación en una sola clase. Para un esquema pequeño de
  un solo usuario reduce boilerplate sin perder tipado. Se usa `create_all()` en el
  arranque en vez de Alembic — es una app local greenfield de un usuario; una
  herramienta de migraciones añadiría mantenimiento sin beneficio real aquí.
- **OAuth de Google implementado con rutas FastAPI propias + `httpx`**, en vez de
  `google-auth-oauthlib`/`google-api-python-client`: la app ya es un servidor local que
  el usuario abre en el navegador, así que el flujo de autorización encaja de forma
  nativa como un botón dentro de la propia UI en vez de un flujo de consola aparte.
  Menos dependencias, llamadas REST directas y transparentes.
- **Un evento por tarea, `google_event_id` como única fuente de verdad**: crear,
  actualizar y borrar el evento se decide exclusivamente por la transición del campo
  `due_date` (ver `backend/app/routers/tasks.py` y `backend/app/services/calendar_service.py`).
  Cambiar el `status` de una tarea (incluido pasarla a "Terminado") **nunca** llama al
  servicio de calendario — es la garantía central de que completar una tarea antes de
  su fecha límite no borra su evento.
- **Archivado semanal calculado por fecha, no por un proceso en segundo plano**: se
  guarda la fecha del último archivado y, en cada arranque del backend y en cada carga
  del frontend, se compara contra el lunes 00:00 más reciente. Si ya se cruzó ese
  límite, se archiva; si no, no hace nada. Es idempotente y no depende de que la app
  esté corriendo justo el domingo a medianoche (`backend/app/services/archive_service.py`).
- **Archivado semanal de tareas y archivado manual de proyecto son independientes**:
  el barrido semanal excluye explícitamente las tareas de proyectos ya archivados
  manualmente, y reabrir un proyecto no toca sus tareas — nunca hay pérdida de datos.
- **TanStack Query + `@dnd-kit`** en el frontend: el Kanban usa actualización optimista
  (la tarjeta salta de columna al soltarla) con reversión automática si la petición
  falla, para que el drag & drop se sienta instantáneo sin recargar la página.
- **Orden manual con `order_today` y `order_kanban` como dos campos independientes
  en `Task`**, en vez de uno solo compartido: la vista Hoy y la columna de un
  proyecto en el Kanban son selecciones de tareas distintas, y reordenar en una no
  debe desordenar la otra (hay un test que lo comprueba explícitamente, ver
  Verificación). Ambos son `Optional[int]` con `None` por defecto — una tarea nunca
  reordenada a mano cae al final, ordenada por fecha de creación como siempre; al
  arrastrarla por primera vez, el backend asigna un entero a **todas** las tareas
  visibles en ese momento en esa vista (`PATCH /api/today/reorder` y
  `PATCH /api/projects/{id}/kanban/reorder`, cada uno recibe la lista completa de
  ids ya en el orden final). El Kanban gana un cuarto modo de orden, "Manual"
  (`SortToggle`), y el reordenamiento dentro de una columna solo se persiste en ese
  modo — en el resto, el orden lo recalcula siempre el criterio elegido
  (prioridad/fecha), así que arrastrar no tendría ningún efecto duradero.
- **Dirección visual deliberada** (ver `frontend/src/styles/tokens.css`): estética de
  "fichero de archivo" — papel neutro, acento petróleo, y tres tintas semánticas para
  prioridad (óxido/latón/musgo). El motivo distintivo es un "sello" tipográfico mono
  rotado, reutilizado en los badges de prioridad, las cabeceras del Kanban y la marca
  de "archivado" — un único gesto visual repetido en vez de decoración genérica de
  dashboard.
- **Claude por MCP en vez de un modelo de IA dentro de la app** (el asistente integrado
  anterior se retiró en noviembre de 2026): un solo asistente, el que ya se usa a diario. La app no
  tiene prompts, claves ni cuotas de un proveedor, y Claude ve el código del repo cuando
  trocea trabajo desde Claude Code.
- **El servidor MCP usa la API HTTP, nunca SQLite directamente**: crear o cambiar una
  fecha desde Claude dispara exactamente el mismo espejo de Google Calendar que hacerlo
  desde la interfaz.
- **Solo biblioteca estándar y JSON-RPC a mano**, en vez del SDK oficial `mcp`: Claude
  Desktop lo lanza con `/usr/bin/python3` (3.9) sin dependencias ni entorno virtual. Los
  formatos de fecha y hora se validan con expresiones regulares fijas, porque
  `fromisoformat` acepta más formatos en Python 3.11+ que en 3.9.
- **La confirmación la imponen el código y el cliente, no las instrucciones**: propuestas
  con código de un solo uso, caducidad y foto del estado (`mcp/proponer.py`), y
  `confirmar_cambios` fuera de la lista de permitidas. Así lo confirmado es exactamente lo
  que se enseñó en la vista previa.
- **La regla "afecta a Google" vive en una función pura** (`mcp/riesgo.py`) que replica
  `routers/tasks.py::update_task_due_date`. Si cambia esa regla en el backend, hay que
  cambiar también esta función y su tabla de tests.

## Verificación

Comprobado explícitamente antes de dar el trabajo por terminado (ver
`backend/tests/`):

- Las 4 categorías siempre aparecen, incluso sin proyectos (`test_tasks_api.py`).
- Un proyecto archivado se reabre sin perder tareas y admite tareas nuevas de
  inmediato (`test_tasks_api.py`).
- Completar una tarea nunca dispara ninguna llamada al servicio de calendario — se
  verifica que el endpoint de cambio de estado no importa ni invoca
  `calendar_service` (`test_calendar_service.py`).
- El archivado semanal es idempotente, se calcula por fecha (no por reloj de fondo) y
  nunca toca tareas de proyectos archivados manualmente (`test_archive_service.py`).
- Las subtareas nunca cambian el estado de la tarea padre (`test_tasks_api.py`).
- Geometría del calendario (`npm test` en `frontend/`, con vitest): ajuste de 5 en 5 minutos,
  estirado, horas escritas a mano y solapes. El resto del frontend no tiene tests.
- Servidor MCP (`mcp/tests`, 72 tests, con Python 3.9 y con el del backend):
  - una vista previa nunca cambia nada;
  - un código reutilizado, caducado o con el estado cambiado entre medias no aplica nada;
  - un lote con un cambio que necesita confirmación, o con cualquier error, no aplica nada
    y devuelve todos los errores juntos;
  - la tabla de "afecta a Google" cubre, entre otros, cambiar solo la fecha de una tarea
    con hora;
  - las anotaciones de cada herramienta coinciden con la tabla de diseño.
- Comprobado en vivo con Claude Desktop (9 de noviembre de 2026): "¿qué tengo hoy?" usa
  `ver_agenda`; crear una tarea no pide permiso; borrarla enseña la vista previa y
  `confirmar_cambios` pide permiso antes de aplicar.
- Las rutas del asistente retirado y cualquier ruta `/api` inexistente dan 404 con
  cualquier método (`test_retirada_asistente.py`).
- El orden manual se guarda y se puede recuperar tal cual (`test_tasks_api.py`).
- Reordenar a mano en Hoy y reordenar a mano una columna del Kanban son operaciones
  independientes: una no desordena la otra, ni siquiera cuando ambas vistas
  comparten las mismas tareas (`test_tasks_api.py::test_reordering_kanban_column_is_independent_from_today_order`).
  Verificado también en vivo contra la instancia real con `curl` (reorder,
  recarga para confirmar persistencia, restaurar el orden original) y de forma
  interactiva en el navegador (drag & drop en Hoy y en una columna del Kanban en
  modo "Manual").

**Consolidación backend+frontend y LaunchAgent (sección 5)**, comprobado en
vivo contra el LaunchAgent real instalado en esta máquina, no solo leído en
el código:

- Con el build de producción en `frontend/dist`, el backend sirve `/`,
  rutas de React Router como `/proyecto/3` o `/ajustes` (fallback de SPA,
  código 200 con `index.html`), y los assets estáticos (`/assets/*.js` con
  `content-type` correcto) — sin tocar ninguna ruta de la API.
- Una ruta `/api/...` inexistente sigue devolviendo 404 JSON real, nunca cae
  al fallback de SPA (evita que un endpoint borrado o mal escrito parezca
  "responder" con HTML).
- `launchctl load` con el `.plist` de `deploy/launchd/` deja el servicio
  escuchando en `http://localhost:8000` sin ninguna terminal abierta después.
- `kill -9` al proceso: `launchd` (`KeepAlive`) lo reinicia solo en segundos,
  con un PID nuevo, sin intervención manual.
- Puerto 8000 ocupado por un proceso ajeno al arrancar: el script no lo toca,
  dice en el log el PID y el comando exactos, y aborta en vez de fallar en
  silencio o matar algo que no le pertenece.
- Puerto 8000 ocupado por una instancia colgada del propio servidor (p.ej. un
  cierre anterior mal hecho): el script la detecta, la termina y arranca la
  nueva con normalidad.
- El fichero `deploy/Productividad.webloc` abre `http://localhost:8000` en el
  navegador por defecto con un solo doble clic.
- El script arranca `uvicorn` con `--host localhost`, no `--host 127.0.0.1`:
  `/etc/hosts` resuelve `localhost` tanto a `127.0.0.1` como a `::1`, y algunos
  clientes prueban primero la dirección IPv6 — con `127.0.0.1` esa conexión se
  rechaza antes de caer al IPv4. Se detectó al verificar el acceso desde
  navegador real (`curl -6 http://[::1]:8000` fallaba con el bind antiguo,
  funciona con el nuevo).

**Pendiente de verificar por el usuario** (no automatizable desde aquí): que
el servicio sigue arrancando solo tras un **reinicio completo** del Mac (el
comportamiento de `RunAtLoad` en un LaunchAgent ya cargado está garantizado
por `launchd`, pero un reinicio real de la máquina no se puede simular en
esta sesión).

La verificación end-to-end contra la API real de Google Calendar (crear/editar/borrar
el evento de verdad) requiere que completes tu propio flujo OAuth con el paso 3 de
arriba; la lógica que decide *cuándo* llamar a Google está cubierta por tests, pero la
llamada real a Google solo se puede probar con credenciales tuyas.

**Nota sobre pruebas visuales**: no dispongo de un navegador para verificar
interactivamente el drag & drop o el aspecto final — el frontend se ha verificado con
`tsc -b`, `vite build` sin errores y pruebas manuales contra la API real vía curl. Antes
de darlo por definitivo, abre `http://localhost:5173` y prueba tú mismo el tablero
Kanban y el flujo de Google Calendar.

## 6. Servidor siempre encendido (opcional)

La copia local no se sustituye. El detalle, la decisión de no usar Workers + D1
en el plan gratuito, la importación y el MCP por HTTP están en
[`docs/servidor.md`](docs/servidor.md).

Resumen:

1. En una máquina que no se apague: copiar `.env.server.example` a `.env.server`,
   rellenar `APP_PASSWORD` (mínimo 12 caracteres) y el hostname HTTPS.
2. `docker compose up -d --build`. El puerto solo escucha en `127.0.0.1:8000`.
3. Delante, Cloudflare Tunnel + Access. Sin contraseña el proceso en modo
   servidor no arranca: la API no queda abierta.
4. Importar datos locales **después**, con
   `backend/scripts/import_local_data.py` (dry-run si no pasas `--apply`).
   No lo lances contra la base viva del Mac.

Claude en el Mac sigue usando el MCP por stdio. El uso por HTTP queda
documentado para más adelante, sin cambiar el registro actual.
