import { useMutation, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { tasksApi, type TaskCreateInput, type WaitingInput } from "../api/tasks";
import type { TaskStatus } from "../api/types";

/** Todas las vistas que muestran tareas. Cualquier cambio en una tarea
 * (estado, fecha, planificacion...) debe refrescarlas todas, para que el
 * ciclo de vida sea el mismo en Hoy, el Kanban y el Calendario. */
export function invalidateTaskViews(qc: QueryClient) {
  qc.invalidateQueries({ queryKey: ["task"] });
  qc.invalidateQueries({ queryKey: ["kanban"] });
  qc.invalidateQueries({ queryKey: ["today"] });
  qc.invalidateQueries({ queryKey: ["pending"] });
  qc.invalidateQueries({ queryKey: ["projects"] });
  qc.invalidateQueries({ queryKey: ["project"] });
  qc.invalidateQueries({ queryKey: ["archive"] });
  qc.invalidateQueries({ queryKey: ["agenda"] });
  qc.invalidateQueries({ queryKey: ["placeable"] });
}

function useInvalidateTaskViews() {
  const qc = useQueryClient();
  return () => invalidateTaskViews(qc);
}

export function useCreateTask() {
  const invalidate = useInvalidateTaskViews();
  return useMutation({
    mutationFn: (input: TaskCreateInput) => tasksApi.create(input),
    onSuccess: invalidate,
  });
}

export function useSetTaskStatus() {
  const invalidate = useInvalidateTaskViews();
  return useMutation({
    mutationFn: ({ id, status }: { id: number; status: TaskStatus }) => tasksApi.updateStatus(id, status),
    onSuccess: invalidate,
  });
}

export function useSetWaiting() {
  const invalidate = useInvalidateTaskViews();
  return useMutation({
    mutationFn: ({ id, ...input }: { id: number } & WaitingInput) => tasksApi.setWaiting(id, input),
    onSuccess: invalidate,
  });
}

export function useToggleInToday() {
  const invalidate = useInvalidateTaskViews();
  return useMutation({
    mutationFn: ({ id, inToday }: { id: number; inToday: boolean }) => tasksApi.toggleInToday(id, inToday),
    onSuccess: invalidate,
  });
}

export function useRestoreTask() {
  const invalidate = useInvalidateTaskViews();
  return useMutation({
    mutationFn: (id: number) => tasksApi.restore(id),
    onSuccess: invalidate,
  });
}
