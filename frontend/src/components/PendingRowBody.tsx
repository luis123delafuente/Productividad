import { Link } from "react-router-dom";
import type { Task } from "../api/types";
import type { ReactNode } from "react";
import { OLD_DAYS, ageInDays, dueLabel, waitingLabel } from "../lib/pending";
import { PriorityBadge } from "./PriorityBadge";
import type { SeriesProps } from "./TaskListPanel";

/** Nombre y datos de una tarea, igual en Pendientes y en la lista del calendario. */
export function PendingRowBody({
  task,
  series,
  loose = <span>Sin proyecto</span>,
}: {
  task: Task;
  series: SeriesProps | null;
  /** Qué enseñar en el sitio del proyecto si no tiene. */
  loose?: ReactNode;
}) {
  const due = dueLabel(task);
  const age = ageInDays(task);
  const waiting = waitingLabel(task);

  return (
    <div className="pending-row__body">
      <span className="pending-row__name">
        {task.plan_ref && <span className="task-code">{task.plan_ref}</span>}
        {task.name}
      </span>
      {waiting && <span className="task-waiting">{waiting}</span>}
      <div className="pending-row__meta">
        <PriorityBadge priority={task.priority} />
        {task.project_id !== null ? (
          <Link to={`/proyecto/${task.project_id}`} className="pending-row__project" draggable={false}>
            {task.project_name}
          </Link>
        ) : (
          loose
        )}
        {series && task.series && (
          <button
            type="button"
            className="pending-row__series"
            aria-expanded={series.rest.length === 0}
            onClick={series.onToggle}
            title={series.rest.length > 0 ? "Ver la serie entera" : "Plegar la serie"}
          >
            {series.rest.length > 0 ? "▸" : "▾"} {task.series.done} de {task.series.total}
          </button>
        )}
        {task.status === "En proceso" && <span className="pending-row__doing">En proceso</span>}
        {due && <span className="pending-row__due">{due}</span>}
        {age > OLD_DAYS && <span>hace {age} días</span>}
      </div>
    </div>
  );
}
