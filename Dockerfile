# Imagen del servidor siempre encendido. El Mac sigue usando el LaunchAgent
# y no necesita Docker.
FROM node:22-bookworm AS frontend
WORKDIR /src/frontend
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci
COPY frontend/ ./
RUN npm run build

FROM python:3.12-slim
WORKDIR /app
ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    APP_MODE=server \
    COOKIE_SECURE=true \
    DATABASE_URL=sqlite:////data/app.db \
    IMAGES_DIR=/data/images \
    TZ=Europe/Madrid

COPY backend/requirements.txt /app/backend/requirements.txt
RUN pip install --no-cache-dir -r /app/backend/requirements.txt

COPY backend /app/backend
COPY --from=frontend /src/frontend/dist /app/frontend/dist

RUN mkdir -p /data/images /data/backups
VOLUME ["/data"]
EXPOSE 8000

WORKDIR /app/backend
# 0.0.0.0: dentro del contenedor. Quien publica el puerto debe ponerlo detras
# de HTTPS y de la contrasena; no abras 8000 a internet sin Access o tunel.
CMD ["python", "-m", "uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000"]
