import { Link } from "react-router-dom";
import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import type { Task } from "../api/types";
import { formatDuration, formatTime, formatWeekday, parseDateTime, toISODate } from "../lib/dates";
import { onOwnClick, useOpenTask } from "../lib/openTask";
import { waitingLabel } from "../lib/pending";
import { PriorityBadge } from "./PriorityBadge";
import { useSetTaskStatus, useToggleInToday } from "../hooks/useTasks";
import "./TaskCard.css";

function formatDueDate(dueDate: string | null, dueTime: string | null): string | null {
  if (!dueDate) return null;
  const [year, month, day] = dueDate.split("-");
  const date = `${day}/${month}/${year.slice(2)}`;
  return dueTime ? `${date} · ${dueTime.slice(0, 5)}` : date;
}

export function TaskCard({
  task,
  showChecklist = false,
  showProjectTag = false,
  reorderable = true,
}: {
  task: Task;
  showChecklist?: boolean;
  showProjectTag?: boolean;
  /** Si la tarjeta también actúa como zona de suelta para reordenar (Hoy
   * siempre; el Kanban solo en modo "Manual"). Desactivarlo cuando no hace
   * falta evita que dnd-kit tenga que evaluar colisión contra cada tarjeta
   * en vez de solo contra las 3 columnas, que es lo que hacía el simple
   * cambio de estado mucho menos fluido. */
  reorderable?: boolean;
}) {
  const openTask = useOpenTask();
  const toggleInToday = useToggleInToday();
  const setTaskStatus = useSetTaskStatus();
  const isDone = task.status === "Terminado";

  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: task.id,
    data: { status: task.status },
    disabled: { droppable: !reorderable },
  });

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
  };

  const checkedCount = task.subtasks.filter((s) => s.is_checked).length;
  const waiting = waitingLabel(task);
  const dueLabel = formatDueDate(task.due_date, task.due_time);
  const plannedAt = task.planned_start ? parseDateTime(task.planned_start) : null;
  const plannedLabel = plannedAt
    ? `▸ ${formatWeekday(plannedAt)} ${formatTime(plannedAt)} · ${formatDuration(task.planned_minutes ?? 60)}`
    : null;
  const plannedLink = plannedAt ? `/calendario?vista=dia&fecha=${toISODate(plannedAt)}` : null;

  function handleToggleDone() {
    setTaskStatus.mutate({ id: task.id, status: isDone ? "Pendiente" : "Terminado" });
  }

  return (
    <div
      ref={setNodeRef}
      style={style}
      onClick={onOwnClick(() => openTask(task))}
      className={`task-card ${isDragging ? "is-dragging" : ""} ${showChecklist ? "task-card--checklist" : ""}`}
    >
      <div className="task-card__drag-handle" {...listeners} {...attributes} aria-label="Mover tarea">
        ⠿
      </div>
      {showChecklist && (
        <input
          type="checkbox"
          className="task-card__checkbox"
          checked={isDone}
          onChange={handleToggleDone}
          aria-label={isDone ? "Marcar como pendiente" : "Marcar como terminada"}
        />
      )}
      <div className="task-card__body">
        <div className="task-card__top">
          <PriorityBadge priority={task.priority} />
          {showProjectTag && task.project_name && task.project_id && (
            <Link
              to={`/proyecto/${task.project_id}`}
              className="task-card__project-tag"
              title={`Ir al proyecto "${task.project_name}"`}
            >
              {task.project_name}
            </Link>
          )}
          {task.calendar_sync_warning && (
            <span className="task-card__warning" title={task.calendar_sync_warning}>
              ⚠
            </span>
          )}
        </div>
        <button
          className={`task-card__name ${isDone ? "is-done" : ""}`}
          onClick={() => openTask(task)}
          title="Abrir la tarea"
        >
          {task.plan_ref && <span className="task-code">{task.plan_ref}</span>}
          {task.name}
        </button>
        {waiting && <p className="task-waiting">{waiting}</p>}
        {task.remaining && !isDone && <p className="task-remaining">Falta: {task.remaining}</p>}
        {task.plan_milestone && (
          <p className="task-milestone" title={task.plan_milestone}>
            {task.plan_milestone}
          </p>
        )}
        <div className="task-card__meta">
          {dueLabel && <span className="task-card__due">{dueLabel}</span>}
          {plannedLabel && (
            <Link className="task-card__planned" to={plannedLink!} title="Planificada en el calendario">
              {plannedLabel}
            </Link>
          )}
          {task.subtasks.length > 0 && (
            <span className="task-card__progress">
              {checkedCount}/{task.subtasks.length}
            </span>
          )}
          {task.images.length > 0 && (
            <span
              className="task-card__image-count"
              title={`${task.images.length} ${task.images.length === 1 ? "imagen adjunta" : "imágenes adjuntas"}`}
            >
              <svg viewBox="0 0 16 16" width="12" height="12" aria-hidden="true">
                <rect
                  x="1.5"
                  y="2.5"
                  width="13"
                  height="11"
                  rx="1.5"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.3"
                />
                <circle cx="5.5" cy="6.2" r="1.1" fill="currentColor" />
                <path
                  d="M2.5 12l3.4-3.3 2.3 2.1 2.5-2.6 2.8 3.8"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.3"
                  strokeLinejoin="round"
                />
              </svg>
              {task.images.length}
            </span>
          )}
          <button
            className={`task-card__today-toggle ${task.in_today ? "is-active" : ""}`}
            onClick={() => toggleInToday.mutate({ id: task.id, inToday: !task.in_today })}
            title={task.in_today ? "Quitar de Hoy" : "Añadir a Hoy"}
          >
            {task.in_today ? "En Hoy" : "+ Hoy"}
          </button>
        </div>
      </div>
    </div>
  );
}
