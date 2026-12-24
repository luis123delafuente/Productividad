import { useMutation, useQuery, useQueryClient, type QueryKey } from "@tanstack/react-query";
import { agendaApi } from "../api/agenda";
import { tasksApi } from "../api/tasks";
import type { Agenda, PlaceableResponse, Task } from "../api/types";
import { addDays, parseDateTime, parseISODate, toISODate } from "../lib/dates";
import { DEFAULT_PLANNED_MINUTES } from "../lib/planning";
import { invalidateTaskViews } from "./useTasks";

export function useAgenda(start: string, days: number) {
  return useQuery({
    queryKey: ["agenda", start, days],
    queryFn: () => agendaApi.get(start, days),
    // Cada carga consulta Google: no repetirla en cada cambio de foco.
    staleTime: 60_000,
  });
}

export function usePlaceable() {
  return useQuery({ queryKey: ["placeable"], queryFn: agendaApi.placeable });
}

export interface PlanningVars {
  task: Task;
  /** null = quitar del calendario; omitido = no tocar. */
  planned_start?: string | null;
  planned_minutes?: number;
}

function applyPlanning(task: Task, vars: PlanningVars): Task {
  const plannedStart = vars.planned_start !== undefined ? vars.planned_start : task.planned_start;
  const plannedMinutes = plannedStart
    ? vars.planned_minutes ?? task.planned_minutes ?? DEFAULT_PLANNED_MINUTES
    : null;
  return { ...task, planned_start: plannedStart, planned_minutes: plannedMinutes };
}

function inRange(task: Task, start: string, days: number): boolean {
  if (!task.planned_start) return false;
  const at = parseDateTime(task.planned_start);
  const from = parseISODate(start);
  return at >= from && at < addDays(from, days);
}

/** Sin planificar, o planificada en un dia pasado y sin terminar (como el backend). */
function isPlaceable(task: Task): boolean {
  if (task.status === "Terminado") return false;
  return !task.planned_start || task.planned_start.slice(0, 10) < toISODate(new Date());
}

/** Mueve la tarea a donde toca sin esperar al servidor, que luego fija el orden. */
function updatePlaceable(data: PlaceableResponse, task: Task): PlaceableResponse {
  const groups = Object.entries(data) as [keyof PlaceableResponse, Task[]][];
  const current = groups.find(([, tasks]) => tasks.some((t) => t.id === task.id))?.[0];
  const target = current ?? (task.in_today ? "hoy" : task.postponed ? "mas_adelante" : "pendientes");
  return Object.fromEntries(
    groups.map(([group, tasks]) => {
      if (isPlaceable(task) && group === target) {
        return [group, current ? tasks.map((t) => (t.id === task.id ? task : t)) : [task, ...tasks]];
      }
      return [group, tasks.filter((t) => t.id !== task.id)];
    }),
  ) as unknown as PlaceableResponse;
}

/** `onFailure`: el cambio no se guardo y todo ha vuelto a como estaba. */
export function useUpdatePlanning(onFailure: (task: Task) => void) {
  const qc = useQueryClient();

  return useMutation({
    mutationFn: ({ task, planned_start, planned_minutes }: PlanningVars) =>
      tasksApi.updatePlanning(task.id, {
        ...(planned_start !== undefined ? { planned_start } : {}),
        ...(planned_minutes !== undefined ? { planned_minutes } : {}),
      }),
    onMutate: async (vars) => {
      await qc.cancelQueries({ queryKey: ["agenda"] });
      await qc.cancelQueries({ queryKey: ["placeable"] });
      const snapshot: [QueryKey, unknown][] = [
        ...qc.getQueriesData({ queryKey: ["agenda"] }),
        ...qc.getQueriesData({ queryKey: ["placeable"] }),
      ];
      const updated = applyPlanning(vars.task, vars);

      for (const [key, data] of qc.getQueriesData<Agenda>({ queryKey: ["agenda"] })) {
        if (!data) continue;
        const [, start, days] = key as [string, string, number];
        const blocks = data.blocks.filter((t) => t.id !== updated.id);
        if (inRange(updated, start, days)) blocks.push(updated);
        blocks.sort((a, b) => (a.planned_start ?? "").localeCompare(b.planned_start ?? ""));
        qc.setQueryData<Agenda>(key, { ...data, blocks });
      }

      qc.setQueryData<PlaceableResponse>(["placeable"], (data) => data && updatePlaceable(data, updated));

      return { snapshot };
    },
    onError: (_err, vars, context) => {
      context?.snapshot.forEach(([key, data]) => qc.setQueryData(key, data));
      onFailure(vars.task);
    },
    onSettled: () => invalidateTaskViews(qc),
  });
}
