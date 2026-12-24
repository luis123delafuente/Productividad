import { api } from "./client";
import type { Agenda, PlaceableResponse } from "./types";

export const agendaApi = {
  get: (start: string, days: number) => api.get<Agenda>(`/agenda?start=${start}&days=${days}`),
  placeable: () => api.get<PlaceableResponse>("/agenda/placeable"),
};
