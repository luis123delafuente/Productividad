import { useCallback, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { tasksApi } from "../api/tasks";
import type { Task } from "../api/types";
import { invalidateTaskViews } from "./useTasks";

export type PendingAction = "today" | "done" | "postpone" | "activate" | "delete";

const CALL: Record<PendingAction, (id: number) => Promise<unknown>> = {
  today: (id) => tasksApi.toggleInToday(id, true),
  done: (id) => tasksApi.updateStatus(id, "Terminado"),
  postpone: (id) => tasksApi.setPostponed(id, true),
  activate: (id) => tasksApi.setPostponed(id, false),
  delete: (id) => tasksApi.remove(id),
};

const FAILURE: Record<PendingAction, string> = {
  today: "No se pudo añadir a Hoy",
  done: "No se pudo marcar como hecha",
  postpone: "No se pudo posponer",
  activate: "No se pudo devolver a Pendientes",
  delete: "No se pudo borrar",
};

export function usePending() {
  return useQuery({ queryKey: ["pending"], queryFn: tasksApi.pending });
}

/** Acciones de la lista de pendientes. La tarea se esconde al instante y, si la
 * acción falla, vuelve a su sitio con un aviso. Se esconde por id (en vez de
 * tocar la caché) para que varias acciones seguidas no se pisen entre sí. */
export function usePendingActions() {
  const qc = useQueryClient();
  const [hidden, setHidden] = useState<ReadonlySet<number>>(new Set());
  const [notice, setNotice] = useState<string | null>(null);

  const run = useCallback(
    async (task: Task, action: PendingAction) => {
      setNotice(null);
      setHidden((prev) => new Set(prev).add(task.id));
      try {
        const result = await CALL[action](task.id);
        const warning = (result as { calendar_sync_warning?: string | null } | undefined)?.calendar_sync_warning;
        if (warning) setNotice(warning);
        invalidateTaskViews(qc);
        // Se deja de esconder cuando la lista ya refleja el cambio, para que no parpadee.
        await qc.refetchQueries({ queryKey: ["pending"] });
      } catch {
        setNotice(`${FAILURE[action]}: «${task.name}». Inténtalo de nuevo.`);
      } finally {
        setHidden((prev) => {
          const next = new Set(prev);
          next.delete(task.id);
          return next;
        });
      }
    },
    [qc],
  );

  return { hidden, notice, clearNotice: () => setNotice(null), run };
}
