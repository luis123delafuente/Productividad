import { createContext, useContext } from "react";
import type { PlanningVars } from "../../hooks/useAgenda";

/** Guardar cambios de planificacion. Vive en la pantalla para que el aviso de
 * un fallo salga siempre en el mismo sitio, aunque el panel ya este cerrado. */
export const PlanningContext = createContext<(vars: PlanningVars) => void>(() => {});

export function usePlanTask() {
  return useContext(PlanningContext);
}
