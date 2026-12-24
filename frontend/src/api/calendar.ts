import { api } from "./client";
import type { CalendarStatus, GoogleCalendar, GoogleCalendars } from "./types";

export const calendarApi = {
  status: () => api.get<CalendarStatus>("/calendar/status"),
  authUrl: () => api.get<{ url: string }>("/calendar/auth-url"),
  disconnect: () => api.post<{ connected: boolean }>("/calendar/disconnect"),
  calendars: () => api.get<GoogleCalendars>("/calendar/calendars"),
  updateCalendar: (calendar: GoogleCalendar) => api.put<GoogleCalendar>("/calendar/calendars", calendar),
  // Redirige a la pantalla de consentimiento de Google (conectar o reconectar).
  startConnect: async () => {
    const { url } = await api.get<{ url: string }>("/calendar/auth-url");
    window.location.href = url;
  },
};
