import { useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import type { Task } from "../api/types";
import { invalidateTaskViews } from "./useTasks";

/** Guarda los cambios de una tarea abierta y avisa si alguno falla. */
export function useTaskSave() {
  const qc = useQueryClient();
  const [notice, setNotice] = useState<string | null>(null);
  const saving = useRef(new Set<Promise<boolean>>());
  /** Hay un aviso que todavía no se ha podido leer. */
  const unread = useRef(false);

  function warn(text: string | null) {
    unread.current = text !== null;
    setNotice(text);
  }

  /** True si se guardó. */
  function save(call: () => Promise<Task>): Promise<boolean> {
    warn(null);
    const running = call().then(
      (task) => {
        qc.setQueryData(["task", task.id], task);
        invalidateTaskViews(qc);
        if (task.calendar_sync_warning) warn(task.calendar_sync_warning);
        return true;
      },
      () => {
        warn("No se pudo guardar el último cambio. Inténtalo de nuevo.");
        return false;
      },
    );
    saving.current.add(running);
    void running.then(() => saving.current.delete(running));
    return running;
  }

  /** Espera a lo que se esté guardando. False si hay un aviso por leer; solo una vez, para poder cerrar igualmente. */
  async function settled(): Promise<boolean> {
    await Promise.all(saving.current);
    const ok = !unread.current;
    unread.current = false;
    return ok;
  }

  return { save, settled, notice, warn };
}
