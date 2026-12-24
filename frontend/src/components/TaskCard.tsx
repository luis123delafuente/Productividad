import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { ACCEPTED_IMAGE_TYPES, extractClipboardImages, imagesApi } from "../api/images";
import type { Task, TaskPriority } from "../api/types";
import { formatDuration, formatTime, formatWeekday, parseDateTime, toISODate } from "../lib/dates";
import { waitingLabel } from "../lib/pending";
import { ImageLightbox } from "./ImageLightbox";
import { PriorityBadge } from "./PriorityBadge";
import { SubtaskChecklist } from "./SubtaskChecklist";
import { WaitingEditor } from "./WaitingEditor";
import { useDeleteTaskImage, useUploadTaskImage } from "../hooks/useTaskImages";
import {
  useDeleteTask,
  useSetTaskStatus,
  useToggleInToday,
  useUpdateDueDate,
  useUpdateTask,
} from "../hooks/useTasks";
import "./TaskCard.css";

function formatDueDate(dueDate: string | null, dueTime: string | null): string | null {
  if (!dueDate) return null;
  const [year, month, day] = dueDate.split("-");
  const date = `${day}/${month}/${year.slice(2)}`;
  return dueTime ? `${date} · ${toInputTime(dueTime)}` : date;
}

/** El backend devuelve la hora como "HH:MM:SS"; <input type="time"> quiere "HH:MM". */
function toInputTime(dueTime: string | null): string {
  return dueTime ? dueTime.slice(0, 5) : "";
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
  const [expanded, setExpanded] = useState(false);
  const [name, setName] = useState(task.name);
  const [description, setDescription] = useState(task.description ?? "");
  const [dueDate, setDueDate] = useState(task.due_date ?? "");
  const [dueTime, setDueTime] = useState(toInputTime(task.due_time));
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);
  const [editingWait, setEditingWait] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const [uploadingCount, setUploadingCount] = useState(0);
  const [imageError, setImageError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const toggleInToday = useToggleInToday();
  const updateDueDate = useUpdateDueDate();
  const updateTask = useUpdateTask();
  const setTaskStatus = useSetTaskStatus();
  const deleteTask = useDeleteTask();
  const uploadImage = useUploadTaskImage();
  const deleteImage = useDeleteTaskImage();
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

  useEffect(() => {
    setName(task.name);
  }, [task.name]);

  useEffect(() => {
    setDescription(task.description ?? "");
  }, [task.description]);

  useEffect(() => {
    setDueDate(task.due_date ?? "");
  }, [task.due_date]);

  useEffect(() => {
    setDueTime(toInputTime(task.due_time));
  }, [task.due_time]);

  function handleNameBlur() {
    const trimmed = name.trim();
    if (!trimmed) {
      setName(task.name);
      return;
    }
    if (trimmed === task.name) return;
    updateTask.mutate({ id: task.id, name: trimmed });
  }

  function handleDescriptionBlur() {
    const trimmed = description.trim();
    if (trimmed === (task.description ?? "")) return;
    updateTask.mutate({ id: task.id, description: trimmed || null });
  }

  function handleDueDateBlur() {
    const nextDate = dueDate || null;
    if (nextDate === (task.due_date ?? null)) return;
    if (!nextDate) setDueTime("");
    updateDueDate.mutate({ id: task.id, dueDate: nextDate });
  }

  function handleDueTimeBlur() {
    const nextTime = dueTime || null;
    if (nextTime === (toInputTime(task.due_time) || null)) return;
    const nextDate = dueDate || null;
    // Si la fecha también se acaba de cambiar y aún no ha vuelto el refetch,
    // mandarla junto con la hora evita que el backend la descarte por llegar antes.
    if (nextDate !== (task.due_date ?? null)) {
      updateDueDate.mutate({ id: task.id, dueDate: nextDate, dueTime: nextTime });
      return;
    }
    updateDueDate.mutate({ id: task.id, dueTime: nextTime });
  }

  function handlePriorityChange(priority: TaskPriority) {
    updateTask.mutate({ id: task.id, priority });
  }

  function handleToggleDone() {
    setTaskStatus.mutate({ id: task.id, status: isDone ? "Pendiente" : "Terminado" });
  }

  async function uploadFiles(files: File[]) {
    if (files.length === 0) return;
    setImageError(null);
    setUploadingCount((c) => c + files.length);
    for (const file of files) {
      try {
        await uploadImage.mutateAsync({ taskId: task.id, file });
      } catch (err) {
        setImageError(err instanceof Error ? err.message : "No se pudo subir la imagen.");
      } finally {
        setUploadingCount((c) => Math.max(0, c - 1));
      }
    }
  }

  function handleDescriptionPaste(e: React.ClipboardEvent<HTMLTextAreaElement>) {
    const files = extractClipboardImages(e.clipboardData);
    if (files.length === 0) return;
    e.preventDefault();
    void uploadFiles(files);
  }

  function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const files = Array.from(e.target.files ?? []);
    e.target.value = "";
    void uploadFiles(files);
  }

  function handleDragOver(e: React.DragEvent<HTMLDivElement>) {
    if (!e.dataTransfer.types.includes("Files")) return;
    e.preventDefault();
    setDragOver(true);
  }

  function handleDragLeave(e: React.DragEvent<HTMLDivElement>) {
    if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
      setDragOver(false);
    }
  }

  function handleDrop(e: React.DragEvent<HTMLDivElement>) {
    if (!e.dataTransfer.types.includes("Files")) return;
    e.preventDefault();
    setDragOver(false);
    const files = Array.from(e.dataTransfer.files).filter((f) => f.type.startsWith("image/"));
    if (files.length === 0) {
      setImageError("Solo se pueden adjuntar imágenes (PNG, JPEG, WebP o GIF).");
      return;
    }
    void uploadFiles(files);
  }

  return (
    <div
      ref={setNodeRef}
      style={style}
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
          onClick={() => setExpanded((v) => !v)}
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

        {expanded && (
          <div className="task-card__expanded">
            <div className="field">
              <label htmlFor={`name-${task.id}`}>Nombre</label>
              <input
                id={`name-${task.id}`}
                value={name}
                onChange={(e) => setName(e.target.value)}
                onBlur={handleNameBlur}
              />
            </div>
            <div className="field">
              <label htmlFor={`priority-${task.id}`}>Prioridad</label>
              <select
                id={`priority-${task.id}`}
                value={task.priority}
                onChange={(e) => handlePriorityChange(e.target.value as TaskPriority)}
              >
                <option value="Alta">Alta</option>
                <option value="Media">Media</option>
                <option value="Baja">Baja</option>
              </select>
            </div>
            <div
              className={`field task-card__desc-field ${dragOver ? "is-drag-over" : ""}`}
              onDragOver={handleDragOver}
              onDragLeave={handleDragLeave}
              onDrop={handleDrop}
            >
              <div className="task-card__field-header">
                <label htmlFor={`description-${task.id}`}>Descripción</label>
                <button
                  type="button"
                  className="task-card__attach-btn"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={uploadingCount > 0}
                  title="Adjuntar imagen (también puedes pegar con ⌘V o arrastrar aquí)"
                >
                  + Imagen
                </button>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept={ACCEPTED_IMAGE_TYPES}
                  multiple
                  hidden
                  onChange={handleFileChange}
                />
              </div>
              <textarea
                id={`description-${task.id}`}
                className="task-card__description"
                placeholder="Añade una descripción o pega una imagen (⌘V)..."
                rows={2}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                onBlur={handleDescriptionBlur}
                onPaste={handleDescriptionPaste}
              />
              {uploadingCount > 0 && <span className="task-card__image-status">Subiendo imagen...</span>}
              {imageError && <span className="task-card__image-error">{imageError}</span>}
              {task.images.length > 0 && (
                <div className="task-card__images">
                  {task.images.map((img, idx) => (
                    <div key={img.id} className="task-card__image-thumb">
                      <button
                        type="button"
                        className="task-card__image-open"
                        onClick={() => setLightboxIndex(idx)}
                        title={`Ver ${img.filename}`}
                      >
                        <img src={imagesApi.url(img.id)} alt={img.filename} loading="lazy" />
                      </button>
                      <button
                        type="button"
                        className="task-card__image-remove"
                        onClick={() => deleteImage.mutate(img.id)}
                        aria-label={`Eliminar imagen ${img.filename}`}
                        title="Eliminar imagen"
                      >
                        ×
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
            <div className="task-card__when">
              <div className="field">
                <label htmlFor={`due-${task.id}`}>Fecha límite</label>
                <input
                  id={`due-${task.id}`}
                  type="date"
                  value={dueDate}
                  onChange={(e) => setDueDate(e.target.value)}
                  onBlur={handleDueDateBlur}
                  onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
                />
              </div>
              <div className="field">
                <label htmlFor={`due-time-${task.id}`}>Hora (opcional)</label>
                <input
                  id={`due-time-${task.id}`}
                  type="time"
                  // Sin día no hay nada a lo que colgar la hora: el backend la
                  // descartaría igualmente al guardar.
                  disabled={!dueDate}
                  title={dueDate ? "Con hora, la entrega se añade a tu Google Calendar" : "Pon antes una fecha"}
                  value={dueTime}
                  onChange={(e) => setDueTime(e.target.value)}
                  onBlur={handleDueTimeBlur}
                  onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
                />
              </div>
            </div>
            {!isDone &&
              (editingWait ? (
                <WaitingEditor task={task} onClose={() => setEditingWait(false)} />
              ) : (
                <button type="button" className="btn btn--ghost" onClick={() => setEditingWait(true)}>
                  {task.waiting_for ? "Cambiar la espera" : "Espera a alguien…"}
                </button>
              ))}
            <SubtaskChecklist taskId={task.id} subtasks={task.subtasks} />
            <div className="task-card__expanded-actions">
              <button
                className="btn btn--ghost btn--danger task-card__delete"
                onClick={() => deleteTask.mutate(task.id)}
              >
                Eliminar tarea
              </button>
            </div>
          </div>
        )}
      </div>
      {lightboxIndex !== null && task.images.length > 0 && (
        <ImageLightbox
          images={task.images.map((img) => ({ url: imagesApi.url(img.id), filename: img.filename }))}
          index={Math.min(lightboxIndex, task.images.length - 1)}
          onChangeIndex={setLightboxIndex}
          onClose={() => setLightboxIndex(null)}
        />
      )}
    </div>
  );
}
