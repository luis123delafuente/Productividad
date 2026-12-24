import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { calendarApi } from "../api/calendar";
import type { GoogleCalendar, GoogleCalendars } from "../api/types";

export function useCalendarStatus() {
  return useQuery({ queryKey: ["calendar-status"], queryFn: calendarApi.status });
}

export function useDisconnectCalendar() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: calendarApi.disconnect,
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["calendar-status"] });
      qc.invalidateQueries({ queryKey: ["agenda"] });
    },
  });
}

const CALENDARS_KEY = ["google-calendars"];

export function useGoogleCalendars() {
  return useQuery({ queryKey: CALENDARS_KEY, queryFn: calendarApi.calendars });
}

/** Elegir si un calendario se ve y con que color. */
export function useUpdateGoogleCalendar() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: calendarApi.updateCalendar,
    onMutate: async (calendar: GoogleCalendar) => {
      await qc.cancelQueries({ queryKey: CALENDARS_KEY });
      qc.setQueryData<GoogleCalendars>(CALENDARS_KEY, (data) =>
        data && { ...data, calendars: data.calendars.map((c) => (c.id === calendar.id ? calendar : c)) },
      );
    },
    onSettled: () => {
      qc.invalidateQueries({ queryKey: CALENDARS_KEY });
      qc.invalidateQueries({ queryKey: ["agenda"] });
    },
  });
}
