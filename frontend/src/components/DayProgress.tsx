import type { Task } from "../api/types";
import "./DayProgress.css";

/** El día en tramos: uno por tarea elegida, y las hechas se llenan. */
export function DayProgress({ tasks }: { tasks: Task[] }) {
  if (tasks.length === 0) return null;
  const done = tasks.filter((t) => t.status === "Terminado").length;
  const left = tasks.length - done;

  return (
    <div className="day-progress">
      <div className="day-progress__bar" aria-hidden="true">
        {tasks.map((task, i) => (
          <span key={task.id} className={i < done ? "is-done" : ""} />
        ))}
      </div>
      <p>{left === 0 ? "Todo hecho por hoy" : `${done} de ${tasks.length} hechas`}</p>
    </div>
  );
}
