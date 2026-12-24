import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ACCEPTED_IMAGE_TYPES, extractClipboardImages } from "../api/images";
import { tasksApi } from "../api/tasks";
import type { Task } from "../api/types";
import { useUploadTaskImage } from "../hooks/useTaskImages";
import { invalidateTaskViews } from "../hooks/useTasks";
import { useTaskSave } from "../hooks/useTaskSave";
import { formatDayMonth, parseDateTime } from "../lib/dates";
import { SubtaskChecklist } from "./SubtaskChecklist";
import { TaskDescription } from "./TaskDescription";
import { TaskFields } from "./TaskFields";
import { TaskImages } from "./TaskImages";
import { BlockDot } from "./BlockDot";
import "./TaskDialog.css";

function TaskName({ task, onSave }: { task: Task; onSave: (name: string) => void }) {
  const [name, setName] = useState(task.name);
  useEffect(() => setName(task.name), [task.name]);

  return (
    <textarea
      className={`task-dialog__name ${task.status === "Terminado" ? "is-done" : ""}`}
      aria-label="Nombre"
      rows={1}
      value={name}
      onChange={(e) => setName(e.target.value.replace(/\n/g, " "))}
      onKeyDown={(e) => {
        if (e.key !== "Enter") return;
        e.preventDefault();
        e.currentTarget.blur();
      }}
      onBlur={() => {
        const trimmed = name.trim();
        if (!trimmed) setName(task.name);
        else if (trimmed !== task.name) onSave(trimmed);
      }}
    />
  );
}

function DeleteTask({ hasEvent, onDelete }: { hasEvent: boolean; onDelete: () => void }) {
  const [confirming, setConfirming] = useState(false);
  if (!confirming) {
    return (
      <button type="button" className="btn btn--ghost btn--danger" onClick={() => setConfirming(true)}>
        Eliminar tarea
      </button>
    );
  }
  return (
    <div className="task-dialog__confirm" role="group" aria-label="Confirmar que se elimina">
      <span>{hasEvent ? "Se borra para siempre, también de Google Calendar." : "Se borra para siempre."}</span>
      <button type="button" className="btn task-dialog__delete" onClick={onDelete}>
        Sí, eliminar
      </button>
      <button type="button" className="btn" autoFocus onClick={() => setConfirming(false)}>
        Cancelar
      </button>
    </div>
  );
}

/** Una tarea en grande, para leerla y cambiarla entera. `initial` se enseña mientras llega la última versión. */
export function TaskDialog({ initial, onClose }: { initial: Task; onClose: () => void }) {
  const id = initial.id;
  const dialog = useRef<HTMLDialogElement | null>(null);
  const fileInput = useRef<HTMLInputElement | null>(null);
  const pressedOutside = useRef(false);
  const qc = useQueryClient();
  const [deleting, setDeleting] = useState(false);
  /** Ya borrada, pero su evento de Google no: hay que decirlo antes de cerrar. */
  const [orphan, setOrphan] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const { save, settled, notice, warn } = useTaskSave();
  const upload = useUploadTaskImage();
  const { data: task, isError } = useQuery({
    queryKey: ["task", id],
    queryFn: () => tasksApi.get(id),
    placeholderData: initial,
    enabled: !deleting,
  });

  useEffect(() => {
    const el = dialog.current!;
    el.showModal();
    el.focus();
    return () => el.close(); // devuelve el foco a donde estaba
  }, []);

  /** Guarda lo que se esté escribiendo. Si no se puede, se queda abierta para que se lea el motivo. */
  async function close() {
    if (dialog.current?.contains(document.activeElement)) (document.activeElement as HTMLElement).blur();
    if (await settled()) onClose();
  }

  async function remove() {
    setDeleting(true);
    try {
      const { calendar_sync_warning } = await tasksApi.remove(id);
      invalidateTaskViews(qc);
      if (!calendar_sync_warning) return onClose();
      setOrphan(true);
      warn(calendar_sync_warning);
    } catch {
      setDeleting(false);
      warn("No se pudo eliminar la tarea. Inténtalo de nuevo.");
    }
  }

  async function uploadFiles(files: File[]) {
    warn(null);
    for (const file of files) {
      try {
        await upload.mutateAsync({ taskId: id, file });
      } catch (err) {
        warn(err instanceof Error ? err.message : "No se pudo subir la imagen.");
      }
    }
  }

  function handlePaste(e: React.ClipboardEvent) {
    const files = extractClipboardImages(e.clipboardData);
    if (files.length === 0) return;
    e.preventDefault();
    void uploadFiles(files);
  }

  function handleDrop(e: React.DragEvent) {
    if (!e.dataTransfer.types.includes("Files")) return;
    e.preventDefault();
    setDragOver(false);
    const files = Array.from(e.dataTransfer.files).filter((f) => f.type.startsWith("image/"));
    if (files.length === 0) warn("Solo se pueden adjuntar imágenes (PNG, JPEG, WebP o GIF).");
    else void uploadFiles(files);
  }

  return (
    <dialog
      ref={dialog}
      tabIndex={-1}
      className={`task-dialog ${dragOver ? "is-drag-over" : ""}`}
      aria-label={task?.name ?? initial.name}
      onCancel={(e) => {
        if (e.target !== e.currentTarget) return; // el selector de ficheros también lo lanza
        e.preventDefault();
        void close();
      }}
      onClose={(e) => {
        if (e.target === e.currentTarget && !e.currentTarget.open) onClose();
      }}
      // Seleccionar texto y soltar fuera no es pulsar fuera.
      onPointerDown={(e) => (pressedOutside.current = e.target === e.currentTarget)}
      onClick={(e) => e.target === e.currentTarget && pressedOutside.current && void close()}
      onPaste={handlePaste}
      onDragOver={(e) => {
        if (!e.dataTransfer.types.includes("Files")) return;
        e.preventDefault();
        setDragOver(true);
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDragOver(false);
      }}
      onDrop={handleDrop}
    >
      <div className="task-dialog__layout">
        <header className="task-dialog__header">
          <p>
            {task?.project_id ? <Link to={`/proyecto/${task.project_id}`}><BlockDot categoryId={task.category_id} /> {task.project_name}</Link> : "Sin proyecto"}
            {task?.plan_ref && <span>{task.plan_ref}</span>}
            {task?.plan_milestone && <span>{task.plan_milestone}</span>}
          </p>
          <button type="button" className="task-dialog__close" onClick={() => void close()} aria-label="Cerrar">
            ×
          </button>
        </header>

        {notice && (
          <p className="task-dialog__notice" role="alert">
            {notice}
          </p>
        )}

        {orphan ? (
          <p className="task-dialog__main">La tarea se ha eliminado.</p>
        ) : !task ? (
          <p className="task-dialog__main">{isError ? "Esta tarea ya no existe o no se pudo cargar." : "Cargando…"}</p>
        ) : (
          <>
            <div className="task-dialog__main">
              <TaskName task={task} onSave={(name) => void save(() => tasksApi.update(id, { name }))} />
              {task.remaining && task.status !== "Terminado" && (
                <p className="task-remaining">Falta: {task.remaining}</p>
              )}
              <TaskDescription
                value={task.description}
                onSave={(description) => save(() => tasksApi.update(id, { description }))}
              />
              <section className="task-dialog__section">
                <div className="task-dialog__section-head">
                  <h3>
                    Subtareas
                    {task.subtasks.length > 0 &&
                      ` · ${task.subtasks.filter((s) => s.is_checked).length} de ${task.subtasks.length}`}
                  </h3>
                </div>
                <SubtaskChecklist taskId={id} subtasks={task.subtasks} />
              </section>
              <section className="task-dialog__section">
                <div className="task-dialog__section-head">
                  <h3>Imágenes</h3>
                  <button type="button" onClick={() => fileInput.current?.click()} disabled={upload.isPending}>
                    {upload.isPending ? "Subiendo…" : "+ Imagen"}
                  </button>
                  <input
                    ref={fileInput}
                    type="file"
                    accept={ACCEPTED_IMAGE_TYPES}
                    multiple
                    hidden
                    onChange={(e) => {
                      const files = Array.from(e.target.files ?? []);
                      e.target.value = "";
                      void uploadFiles(files);
                    }}
                  />
                </div>
                {task.images.length === 0 && <p className="task-dialog__hint">Pega una captura o arrástrala aquí.</p>}
                <TaskImages images={task.images} />
              </section>
            </div>
            <aside className="task-dialog__side">
              <TaskFields task={task} save={save} />
            </aside>
            <footer className="task-dialog__footer">
              <span>Creada el {formatDayMonth(parseDateTime(task.created_at))} · los cambios se guardan solos</span>
              <DeleteTask hasEvent={task.google_event_id !== null} onDelete={() => void remove()} />
            </footer>
          </>
        )}
      </div>
    </dialog>
  );
}
