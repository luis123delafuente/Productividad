# Servidor siempre encendido

La copia del Mac sigue igual: LaunchAgent, `localhost:8000`, sin login. Este
documento explica cómo dejar **otra** copia en un servidor que no se apaga, para
usar la app desde el móvil. Móvil y Mac, cuando el Mac apunte a esa URL, leen y
escriben la misma base.

No se ha desplegado nada en ninguna cuenta. No se ha tocado `backend/data/app.db`.

## Por qué no Workers + D1 (plan gratuito)

Se investigó Cloudflare Workers con D1, que era la opción preferida si encajaba.

| Pieza | Encaje |
|---|---|
| Python Workers + FastAPI | GA desde septiembre de 2026. El mismo FastAPI puede correr en Workers. |
| D1 | SQLite gestionado. El tamaño de estos datos (~cientos de KB) cabe de sobra. El plan gratuito da 5 GB, 500 MB por base, 5 millones de filas leídas/día y 100 000 escritas/día. |
| Plan gratuito de Workers | **10 ms de CPU por petición**, 128 MB de memoria, 50 subpeticiones externas. FastAPI + SQLModel/Pydantic en Pyodide supera esos 10 ms de forma habitual. El plan de pago (5 USD/mes) sube el CPU a 30 s. |
| Disco | Workers solo tienen un sistema de ficheros en memoria y efímero. Las imágenes de tareas, los backups de `app.db` y el propio fichero SQLite no pueden vivir ahí. Harían falta R2 (imágenes) y reescribir backups. |
| SQLModel sobre D1 | D1 no es un fichero SQLite local. SQLAlchemy necesita un dialecto (hoy, uno comunitario) y las transacciones no se comportan igual. Las migraciones a mano de `database.py` usan `PRAGMA` y copias de fichero. |
| Reloj | En Workers `datetime.now()` es UTC. La app usa la hora local del Mac para «hoy», el archivado semanal y la limpieza de Hoy. |
| Estado OAuth | El `state` de Google vive en memoria del proceso. En Workers cada isolate es distinto. |
| Containers | Ejecutarían la imagen Docker tal cual, pero **no están en el plan gratuito**. |

Conclusión: Workers + D1 **no encaja** si hay que mantener el plan gratuito y el
backend actual. Reescribir la API en TypeScript para Workers sería otro producto.

La forma que sí encaja, y puede seguir en planes gratuitos:

1. El mismo FastAPI + SQLite, en Docker, en una máquina siempre encendida
   (un VPS pequeño, un Always Free de Oracle, un mini PC en casa).
2. Cloudflare Tunnel para HTTPS sin abrir puertos.
3. Cloudflare Access (Zero Trust Free, hasta 50 usuarios) delante del hostname,
   solo con el correo de Luis.
4. Además, `APP_MODE=server` y `APP_PASSWORD`: la API no queda abierta aunque
   alguien se salte Access o el túnel esté mal configurado.

Workers + D1 queda como camino futuro **si** se acepta el plan de pago de
Workers y se porta la capa de datos. No es el despliegue preparado aquí.

## Qué cambia en el repositorio

- `APP_MODE=local` (defecto): sin login, igual que ahora.
- `APP_MODE=server`: login de un solo usuario. Sin `APP_PASSWORD` de 12+
  caracteres el proceso no arranca.
- Cookie de sesión HttpOnly para el navegador; `Authorization: Bearer` para
  clientes (MCP más adelante).
- El frontend de producción llama a `/api` en el mismo origen, para que el
  móvil no busque `localhost:8000`.
- `Dockerfile` y `docker-compose.yml`: el puerto queda en `127.0.0.1:8000`.
- Script de importación, dry-run por defecto.

La versión multiusuario de Mediformplus sigue fuera.

## Despliegue (cuando Luis lo haga)

Hace falta una máquina que no se apague, con Docker. Esta sesión no crea esa
máquina ni entra en Cloudflare.

1. En el servidor, clonar el repo.
2. Copiar `.env.server.example` a `.env.server` y rellenar:
   - `APP_PASSWORD` larga, solo en esa máquina.
   - `FRONTEND_ORIGIN` y `GOOGLE_REDIRECT_URI` con `https://` del hostname real.
   - `ALLOWED_HOSTS` con ese hostname.
   - Client ID y Secret de Google, si se quiere Calendar en el servidor.
3. En Google Cloud Console, añadir el redirect URI
   `https://<hostname>/api/calendar/oauth/callback`. El de localhost se queda
   para la copia del Mac.
4. `docker compose up -d --build`
5. Comprobar en el servidor: `curl -s http://127.0.0.1:8000/api/health`
6. Delante, Cloudflare Tunnel + Access (pasos que solo Luis puede hacer, abajo).
7. En el móvil, abrir `https://<hostname>`, pasar Access si está activo, y
   entrar con `APP_PASSWORD`. Se puede instalar como app (Añadir a pantalla
   de inicio).

`TZ=Europe/Madrid` en la imagen: «hoy» y el archivado usan esa zona, no UTC.

Backups: el mismo mecanismo de siempre, dentro del volumen `/data`. Conviene
copiar ese volumen fuera de la máquina (otro disco, Drive, etc.).

La app de Mac y el MCP de Claude **siguen hablando con localhost**, salvo que
Luis cambie a propósito `PRODUCTIVIDAD_API_URL`. Mientras el Mac use su propia
base, el móvil (servidor) y el Mac **no** están coordinados. Para coordinarlos,
Mac y móvil tienen que usar la URL del servidor. Eso implica dejar de escribir
en la base local o aceptar dos copias distintas.

## Importar los datos locales (después, a mano)

No se ha ejecutado contra datos reales.

En el Mac, con el servicio parado o sobre una copia del backup (mejor una
copia, no el `app.db` vivo):

```bash
# Dry-run: cuenta filas e imágenes, no escribe nada.
python3 backend/scripts/import_local_data.py \
  --source-db backend/data/backups/app_<fecha>.db \
  --source-images backend/data/images \
  --dest-dir /tmp/productividad-export

# Copia de verdad a una carpeta de trabajo, nunca a backend/data.
python3 backend/scripts/import_local_data.py \
  --source-db backend/data/backups/app_<fecha>.db \
  --source-images backend/data/images \
  --dest-dir /tmp/productividad-export \
  --apply
```

Luego, en el servidor, con el contenedor parado, copiar `app.db` e `images/`
al volumen (`docker compose cp` o el punto de montaje). Arrancar otra vez.

El script se niega a escribir en `backend/data/app.db`. Si el destino ya tiene
base, exige `--replace`.

Los tokens de Google van dentro de `app.db`. Si el redirect URI del servidor
es otro, puede hacer falta volver a conectar Calendar en Ajustes.

## Pasos que solo Luis puede hacer

- Elegir y pagar (o crear la cuenta Always Free de) la máquina siempre encendida.
- Crear `.env.server` con la contraseña y los secretos de Google. No van a git.
- En Cloudflare: crear el túnel, el DNS del hostname y la aplicación Access
  con su correo. El plan Zero Trust Free pide una tarjeta aunque no cobre.
- Añadir el redirect URI nuevo en Google Cloud Console y, si hace falta,
  volver a conectar Calendar.
- Decidir si el Mac pasa a usar la URL del servidor (datos coordinados) o
  sigue con la base local (Mac y móvil separados).
- Ejecutar la importación cuando quiera llevarse los datos. Nadie más debe
  lanzarla contra `app.db`.

## MCP por HTTP, más adelante

Hoy Claude Desktop y Claude Code arrancan `mcp/server.py` por **stdio** en el
Mac. Eso no se ha cambiado: sigue igual, contra `localhost:8000` por defecto.

Cuando el MCP tenga que usarse fuera del Mac (Claude en el móvil, u otro
cliente remoto):

1. No sustituir stdio. El uso local de Claude se queda como está.
2. Publicar un segundo transporte, Streamable HTTP o SSE, **en el servidor**,
   detrás de Access y de un token. Nunca un `/mcp` abierto.
3. El proceso MCP del servidor llamaría a `http://127.0.0.1:8000/api` con
   `PRODUCTIVIDAD_API_TOKEN` (ya soportado en `mcp/pd_api.py` si se define).
4. Si el hostname está detrás de Access, el cliente remoto necesita un
   **service token** de Access (`CF_ACCESS_CLIENT_ID` y
   `CF_ACCESS_CLIENT_SECRET`). Esas cabeceras también se envían solo si
   existen las variables.
5. Claude Desktop/Code en el Mac pueden seguir con stdio aunque la API viva
   en el servidor: bastaría `PRODUCTIVIDAD_API_URL=https://<hostname>/api` y
   el token. Eso es configuración local de Luis, no un cambio del protocolo.
6. `confirmar_cambios` seguiría pidiendo permiso en el cliente. Un MCP HTTP
   no debe saltarse esa regla.

Hasta entonces, con el Mac apagado Claude no ve la app: el MCP local no tiene
a quién preguntar. El móvil usa la web.
