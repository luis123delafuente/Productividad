import type { TaskPriority } from "../api/types";

const LEVEL: Record<TaskPriority, number> = { Baja: 1, Media: 2, Alta: 3 };

/** Tres barras que suben. Solo la alta lleva color: es la única que tiene que saltar a la vista. */
export function PriorityBadge({ priority }: { priority: TaskPriority }) {
  return (
    <span className={`priority priority--${priority.toLowerCase()}`} title={`Prioridad ${priority.toLowerCase()}`}>
      <svg viewBox="0 0 12 12" width="12" height="12" aria-hidden="true">
        {[1, 2, 3].map((n) => (
          <rect
            key={n}
            className={n > LEVEL[priority] ? "is-off" : undefined}
            x={(n - 1) * 4 + 0.5}
            y={12 - n * 3.6}
            width="3"
            height={n * 3.6}
            rx="1"
          />
        ))}
      </svg>
      <span className={priority === "Alta" ? undefined : "sr-only"}>{priority}</span>
    </span>
  );
}
