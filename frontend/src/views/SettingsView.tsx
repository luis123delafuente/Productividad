import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { authApi } from "../api/auth";
import { calendarApi } from "../api/calendar";
import { useCalendarStatus, useDisconnectCalendar } from "../hooks/useCalendarStatus";
import { useCategories, useReopenCategory } from "../hooks/useCategories";
import { CalendarColorsSettings } from "../components/CalendarColorsSettings";
import { GoogleCalendarsSettings } from "../components/GoogleCalendarsSettings";
import "./SettingsView.css";

export function SettingsView() {
  const { data: status, isLoading } = useCalendarStatus();
  const disconnect = useDisconnectCalendar();
  const { data: categories } = useCategories();
  const reopenCategory = useReopenCategory();
  const archivedCategories = categories?.filter((c) => c.is_archived) ?? [];
  const [searchParams] = useSearchParams();
  const [notice, setNotice] = useState<string | null>(null);
  const [authRequired, setAuthRequired] = useState(false);

  useEffect(() => {
    authApi.status().then((status) => setAuthRequired(status.required)).catch(() => setAuthRequired(false));
  }, []);

  useEffect(() => {
    const result = searchParams.get("calendar");
    if (result === "connected") setNotice("Google Calendar conectado correctamente.");
    if (result === "error") setNotice("No se pudo conectar con Google Calendar. Inténtalo de nuevo.");
  }, [searchParams]);

  return (
    <div>
      <div className="main__header">
        <div>
          <h1 className="main__title">Ajustes</h1>
          <p className="main__subtitle">Conexión con Google Calendar, colores y bloques archivados.</p>
        </div>
      </div>

      {notice && <div className="settings-view__notice">{notice}</div>}

      {isLoading && <p>Cargando...</p>}

      {status && (
        <div className="settings-view__card">
          <p>
            Estado:{" "}
            <strong>
              {!status.connected
                ? "No conectado"
                : status.needs_reauth
                  ? `Conexión caducada (${status.google_account_email ?? "cuenta"})`
                  : `Conectado (${status.google_account_email ?? "cuenta"})`}
            </strong>
          </p>
          <p className="settings-view__hint">
            Al conectar, cada tarea con fecha y hora de entrega crea un evento en tu calendario principal de
            Google (las que solo tienen fecha no). Completar una tarea no borra el evento; sigue quedando como
            registro. Tus eventos se muestran en la pantalla Calendario; la planificación de tareas no se envía a
            Google.
          </p>
          {status.connected && status.needs_reauth && (
            <button className="btn btn--primary" onClick={() => calendarApi.startConnect()}>
              Reconectar Google Calendar
            </button>
          )}
          {status.connected ? (
            <button className="btn btn--danger" onClick={() => disconnect.mutate()}>
              Desconectar
            </button>
          ) : (
            <button className="btn btn--primary" onClick={() => calendarApi.startConnect()}>
              Conectar Google Calendar
            </button>
          )}
        </div>
      )}

      {status?.connected && !status.needs_reauth && <GoogleCalendarsSettings />}

      <CalendarColorsSettings />

      {authRequired && (
        <div className="settings-view__card">
          <p>
            <strong>Sesión del servidor</strong>
          </p>
          <p className="settings-view__hint">
            Esta copia pide contraseña porque no corre solo en este Mac. Cerrar sesión no borra ningún dato.
          </p>
          <button
            className="btn"
            onClick={async () => {
              await authApi.logout();
              window.location.reload();
            }}
          >
            Cerrar sesión
          </button>
        </div>
      )}

      <div className="settings-view__card">
        <p>
          <strong>Bloques archivados</strong>
        </p>
        {archivedCategories.length === 0 ? (
          <p className="settings-view__hint">No hay bloques archivados.</p>
        ) : (
          <ul className="settings-view__archived-list">
            {archivedCategories.map((category) => (
              <li key={category.id}>
                <Link to={`/categoria/${category.slug}`}>{category.name}</Link>
                <button className="btn btn--ghost" onClick={() => reopenCategory.mutate(category.id)}>
                  Reabrir
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
