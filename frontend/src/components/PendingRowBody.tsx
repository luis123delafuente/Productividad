import { Link } from "react-router-dom";
import type { Task } from "../api/types";
import { OLD_DAYS, ageInDays, dueLabel } from "../lib/pending";
import { PriorityBadge } from "./PriorityBadge";

/** Nombre y datos de una tarea, igual en Pendientes y en la lista del calendario. */
export function PendingRowBody({ task }: { task: Task }) {
  const due = dueLabel(task);
  const age = ageInDays(task);

  return (
    <div className="pending-row__body">
      <span className="pending-row__name">{task.name}</span>
      <div className="pending-row__meta">
        <PriorityBadge priority={task.priority} />
        {task.project_id !== null ? (
          <Link to={`/proyecto/${task.project_id}`} className="pending-row__project" draggable={false}>
            {task.project_name}
          </Link>
        ) : (
          <span>Sin proyecto</span>
        )}
        {task.status === "En proceso" && <span className="pending-row__doing">En proceso</span>}
        {due && <span className="pending-row__due">{due}</span>}
        {age > OLD_DAYS && <span>hace {age} días</span>}
      </div>
    </div>
  );
}
