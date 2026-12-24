import { useEffect } from "react";
import { Link } from "react-router-dom";
import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import type { Task } from "../api/types";
import { formatDuration, formatTime, formatWeekday, parseDateTime, toISODate } from "../lib/dates";
import { onOwnClick, useOpenTask } from "../lib/openTask";
import { dueLabel as dueText, isOverdue, waitingLabel } from "../lib/pending";
import { BlockDot } from "./BlockDot";
import { PriorityBadge } from "./PriorityBadge";
import { useSetTaskStatus, useToggleInToday } from "../hooks/useTasks";
import "./TaskCard.css";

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

  const { listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: task.id,
    data: { status: task.status },
    disabled: { droppable: !reorderable },
  });

  // Al soltar llega un clic sobre lo que se agarró. dnd-kit no deja que llegue a React, pero el navegador
  // seguiría el enlace o marcaría la casilla igualmente.
  useEffect(() => {
    if (!isDragging) return;
    const ignore = (e: MouseEvent) => e.preventDefault();
    window.addEventListener("click", ignore, true);
    return () => {
      setTimeout(() => window.removeEventListener("click", ignore, true), 50);
    };
  }, [isDragging]);

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
  };

  const checkedCount = task.subtasks.filter((s) => s.is_checked).length;
  const waiting = waitingLabel(task);
  const due = dueText(task);
  const dueLabel = due && task.due_time ? `${due} a las ${task.due_time.slice(0, 5)}` : due;
  const plannedAt = task.planned_start ? parseDateTime(task.planned_start) : null;
  const plannedLabel = plannedAt
    ? `${formatWeekday(plannedAt)} ${formatTime(plannedAt)} · ${formatDuration(task.planned_minutes ?? 60)}`
    : null;
  const plannedLink = plannedAt ? `/calendario?vista=dia&fecha=${toISODate(plannedAt)}` : null;

  function handleToggleDone() {
    setTaskStatus.mutate({ id: task.id, status: isDone ? "Pendiente" : "Terminado" });
  }

  return (
    // Se arrastra desde cualquier punto. Un clic sin mover sigue abriendo la tarea o pulsando el botón:
    // el arrastre no empieza hasta mover unos píxeles (activationConstraint).
    <div
      ref={setNodeRef}
      style={style}
      {...listeners}
      onClick={onOwnClick(() => openTask(task))}
      className={`task-card ${isDragging ? "is-dragging" : ""} ${isDone ? "is-done" : ""} ${showChecklist ? "task-card--checklist" : ""}`}
    >
      <div className="task-card__drag-handle" aria-hidden="true">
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
          <PriorityBadge priority={task.priority} />
          {showProjectTag && task.project_name && task.project_id && (
            <Link
              draggable={false}
              to={`/proyecto/${task.project_id}`}
              className="task-card__project-tag"
              title={`Ir al proyecto "${task.project_name}"`}
            >
              <BlockDot categoryId={task.category_id} />
              {task.project_name}
            </Link>
          )}
          {dueLabel && !isDone && (
            <span className={`task-card__due ${isOverdue(task) ? "is-overdue" : ""}`}>{dueLabel}</span>
          )}
          {plannedLabel && (
            <Link draggable={false} className="task-card__planned" to={plannedLink!} title="Planificada en el calendario">
              {plannedLabel}
            </Link>
          )}
          {task.calendar_sync_warning && (
            <span className="task-card__warning" title={task.calendar_sync_warning}>
              ⚠ Sin sincronizar
            </span>
          )}
          {task.subtasks.length > 0 && (
            <span className="task-card__progress" title="Subtareas hechas">
              {checkedCount} de {task.subtasks.length}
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
        </div>
      </div>
      <button
        className={`task-card__today-toggle ${task.in_today ? "is-active" : ""}`}
        onClick={() => toggleInToday.mutate({ id: task.id, inToday: !task.in_today })}
        title={task.in_today ? "Quitar de Hoy" : "Añadir a Hoy"}
      >
        {showChecklist ? "Quitar" : task.in_today ? "Hoy" : "+ Hoy"}
      </button>
    </div>
  );
}
