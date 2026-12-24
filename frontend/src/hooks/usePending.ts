import { useCallback, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { tasksApi } from "../api/tasks";
import type { Task } from "../api/types";
import { invalidateTaskViews } from "./useTasks";

export type PendingAction = "today" | "done" | "postpone" | "activate" | "delete" | "move";

const CALL: Record<PendingAction, (id: number, projectId?: number) => Promise<unknown>> = {
  today: (id) => tasksApi.toggleInToday(id, true),
  done: (id) => tasksApi.updateStatus(id, "Terminado"),
  postpone: (id) => tasksApi.setPostponed(id, true),
  activate: (id) => tasksApi.setPostponed(id, false),
  delete: (id) => tasksApi.remove(id),
  move: (id, projectId) => tasksApi.update(id, { project_id: projectId }),
};

const FAILURE: Record<PendingAction, string> = {
  today: "No se pudo añadir a Hoy",
  done: "No se pudo marcar como hecha",
  postpone: "No se pudo posponer",
  activate: "No se pudo devolver a Pendientes",
  delete: "No se pudo borrar",
  move: "No se pudo llevar al proyecto",
};

export function usePending() {
  return useQuery({ queryKey: ["pending"], queryFn: tasksApi.pending });
}

/** Acciones de la lista de pendientes, sobre una tarea o sobre una serie entera.
 * Se esconden al instante y, si la acción falla, vuelven a su sitio con un aviso.
 * Se esconden por id (en vez de tocar la caché) para que varias acciones seguidas
 * no se pisen entre sí. */
export function usePendingActions() {
  const qc = useQueryClient();
  const [hidden, setHidden] = useState<ReadonlySet<number>>(new Set());
  const [notice, setNotice] = useState<string | null>(null);

  const run = useCallback(
    async (tasks: Task[], action: PendingAction, projectId?: number) => {
      const ids = tasks.map((t) => t.id);
      setNotice(null);
      setHidden((prev) => new Set([...prev, ...ids]));
      const failed: Task[] = [];
      for (const task of tasks) {
        try {
          const result = await CALL[action](task.id, projectId);
          const warning = (result as { calendar_sync_warning?: string | null } | undefined)?.calendar_sync_warning;
          if (warning) setNotice(warning);
        } catch {
          failed.push(task);
        }
      }
      if (failed.length > 0) {
        const which = failed.length === 1 ? `«${failed[0].name}»` : `${failed.length} tareas`;
        setNotice(`${FAILURE[action]}: ${which}. Inténtalo de nuevo.`);
      }
      if (failed.length < tasks.length) {
        invalidateTaskViews(qc);
        // Se dejan de esconder cuando la lista ya refleja el cambio, para que no parpadee.
        await qc.refetchQueries({ queryKey: ["pending"] });
      }
      setHidden((prev) => new Set([...prev].filter((id) => !ids.includes(id))));
    },
    [qc],
  );

  return { hidden, notice, clearNotice: () => setNotice(null), run };
}
