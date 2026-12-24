import { calendarApi } from "../api/calendar";
import { useGoogleCalendars, useUpdateGoogleCalendar } from "../hooks/useCalendarStatus";
import { SwatchPicker } from "./SwatchPicker";
import "./GoogleCalendarsSettings.css";

/** Que calendarios de la cuenta se ven en la pantalla Calendario, y su color. */
export function GoogleCalendarsSettings() {
  const { data, isLoading, isError } = useGoogleCalendars();
  const update = useUpdateGoogleCalendar();

  return (
    <div className="settings-view__card">
      <p>
        <strong>Calendarios que se ven</strong>
      </p>

      {isLoading && <p className="settings-view__hint">Cargando...</p>}

      {data?.needs_permission && (
        <>
          <p className="settings-view__hint">
            Ahora solo se ve tu calendario principal. Para elegir también los demás, Google pide un permiso más: ver la
            lista de tus calendarios. Vuelve a conectar tu cuenta y acepta todos los permisos. No se pierde nada, y
            mientras tanto todo sigue como hasta ahora.
          </p>
          <button className="btn btn--primary" onClick={() => calendarApi.startConnect()}>
            Volver a conectar Google Calendar
          </button>
        </>
      )}

      {(isError || data?.error) && (
        <p className="settings-view__hint">
          No se ha podido leer la lista de tus calendarios. Lo que ya habías elegido no cambia; vuelve a entrar en un rato.
        </p>
      )}

      {data && data.calendars.length > 0 && (
        <>
          <p className="settings-view__hint">
            Son de solo lectura. Las tareas con fecha y hora se siguen creando en el principal. Si un evento tiene una regla
            de color por palabra, manda la regla.
          </p>
          <ul className="google-calendars">
            {data.calendars.map((calendar) => (
              <li key={calendar.id}>
                <label className="google-calendars__name">
                  <input
                    type="checkbox"
                    checked={calendar.visible}
                    onChange={(e) => update.mutate({ ...calendar, visible: e.target.checked })}
                  />
                  <span className="google-calendars__dot" style={{ background: calendar.color ?? undefined }} aria-hidden />
                  {calendar.name}
                </label>
                {calendar.visible && (
                  <SwatchPicker
                    label={`Color de ${calendar.name}`}
                    allowNone
                    value={calendar.color}
                    onChange={(color) => update.mutate({ ...calendar, color })}
                  />
                )}
              </li>
            ))}
          </ul>
        </>
      )}
      {update.isError && (
        <p className="settings-view__hint" role="alert">
          No se ha podido guardar el cambio. Inténtalo de nuevo.
        </p>
      )}
    </div>
  );
}
