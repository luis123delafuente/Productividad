import { createContext, useContext } from "react";
import type { Task } from "../api/types";

/** Abre la ventana de una tarea. La ventana vive en `App`: es la misma en todas las pantallas. */
export const OpenTaskContext = createContext<(task: Task) => void>(() => {});

export function useOpenTask() {
  return useContext(OpenTaskContext);
}

/** Para pulsar en cualquier punto de una fila o tarjeta sin robarle el clic a sus botones y enlaces. */
export function onOwnClick(open: () => void) {
  return (e: React.MouseEvent) => {
    if (!(e.target as HTMLElement).closest("button, a, input, select, textarea, label, [role=button]")) open();
  };
}
