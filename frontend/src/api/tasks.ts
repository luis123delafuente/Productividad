import { api } from "./client";
import type { PendingResponse, Task, TaskPriority, TaskStatus } from "./types";

export interface TaskCreateInput {
  // Sin project_id: tarea suelta, sin proyecto (creada desde Hoy).
  project_id?: number | null;
  name: string;
  description?: string | null;
  priority?: TaskPriority;
  status?: TaskStatus;
  due_date?: string | null;
  due_time?: string | null;
  in_today?: boolean;
  waiting_for?: string | null;
  waiting_on?: string | null;
  follow_up_date?: string | null;
}

export interface WaitingInput {
  waiting_for: string | null;
  waiting_on?: string | null;
  follow_up_date?: string | null;
}

export const tasksApi = {
  pending: () => api.get<PendingResponse>("/tasks/pending"),
  get: (id: number) => api.get<Task>(`/tasks/${id}`),
  create: (input: TaskCreateInput) => api.post<Task>("/tasks", input),
  update: (id: number, input: { name?: string; description?: string | null; priority?: TaskPriority; project_id?: number }) =>
    api.patch<Task>(`/tasks/${id}`, input),
  updateStatus: (id: number, status: TaskStatus) => api.patch<Task>(`/tasks/${id}/status`, { status }),
  // Los campos omitidos no se tocan en el backend: mandar solo la fecha no
  // borra la hora, y viceversa.
  updateDueDate: (id: number, patch: { due_date?: string | null; due_time?: string | null }) =>
    api.patch<Task>(`/tasks/${id}/due_date`, patch),
  // Mismo criterio que updateDueDate: lo omitido no se toca; planned_start a
  // null quita la tarea del calendario. Nunca toca Google Calendar.
  updatePlanning: (id: number, patch: { planned_start?: string | null; planned_minutes?: number | null }) =>
    api.patch<Task>(`/tasks/${id}/planning`, patch),
  toggleInToday: (id: number, in_today: boolean) => api.patch<Task>(`/tasks/${id}/in_today`, { in_today }),
  setPostponed: (id: number, postponed: boolean) => api.patch<Task>(`/tasks/${id}/postponed`, { postponed }),
  setWaiting: (id: number, input: WaitingInput) => api.patch<Task>(`/tasks/${id}/waiting`, input),
  restore: (id: number) => api.post<Task>(`/tasks/${id}/restore`),
  remove: (id: number) => api.delete<{ calendar_sync_warning: string | null }>(`/tasks/${id}`),
};
