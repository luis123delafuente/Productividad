import { useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { ACCEPTED_IMAGE_TYPES, extractClipboardImages, imagesApi } from "../api/images";
import { invalidateTaskViews, useCreateTask } from "../hooks/useTasks";
import type { TaskPriority } from "../api/types";
import "./TaskForm.css";

interface PendingImage {
  id: string;
  file: File;
  previewUrl: string;
}

export function TaskForm({ projectId }: { projectId: number }) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [priority, setPriority] = useState<TaskPriority>("Media");
  const [dueDate, setDueDate] = useState("");
  const [dueTime, setDueTime] = useState("");
  const [pendingImages, setPendingImages] = useState<PendingImage[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [imageError, setImageError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const pendingRef = useRef<PendingImage[]>([]);
  const createTask = useCreateTask();
  const qc = useQueryClient();

  pendingRef.current = pendingImages;

  useEffect(() => {
    return () => {
      for (const item of pendingRef.current) URL.revokeObjectURL(item.previewUrl);
    };
  }, []);

  function addFiles(files: File[]) {
    if (files.length === 0) return;
    setImageError(null);
    const added: PendingImage[] = files.map((file, idx) => ({
      id: `${Date.now()}-${idx}-${file.name}`,
      file,
      previewUrl: URL.createObjectURL(file),
    }));
    setPendingImages((prev) => [...prev, ...added]);
  }

  function removePending(id: string) {
    setPendingImages((prev) => {
      const target = prev.find((item) => item.id === id);
      if (target) URL.revokeObjectURL(target.previewUrl);
      return prev.filter((item) => item.id !== id);
    });
  }

  function clearPending() {
    for (const item of pendingImages) URL.revokeObjectURL(item.previewUrl);
    setPendingImages([]);
  }

  function handleDescriptionPaste(e: React.ClipboardEvent<HTMLInputElement>) {
    const files = extractClipboardImages(e.clipboardData);
    if (files.length === 0) return;
    e.preventDefault();
    addFiles(files);
  }

  function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const files = Array.from(e.target.files ?? []);
    e.target.value = "";
    addFiles(files);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim() || submitting) return;
    setSubmitting(true);
    setImageError(null);
    try {
      const created = await createTask.mutateAsync({
        project_id: projectId,
        name: name.trim(),
        description: description.trim() || null,
        priority,
        due_date: dueDate || null,
        // Una hora sin dia no significa nada; el backend la descarta igual.
        due_time: (dueDate && dueTime) || null,
      });

      const errors: string[] = [];
      for (const item of pendingImages) {
        try {
          await imagesApi.upload(created.id, item.file);
        } catch (err) {
          errors.push(err instanceof Error ? err.message : `No se pudo subir ${item.file.name}`);
        }
      }
      if (pendingImages.length > 0) {
        invalidateTaskViews(qc);
      }

      setName("");
      setDescription("");
      setPriority("Media");
      setDueDate("");
      setDueTime("");
      clearPending();
      if (errors.length > 0) {
        setImageError(`Tarea creada, pero falló alguna imagen: ${errors[0]}`);
      } else {
        setOpen(false);
      }
    } finally {
      setSubmitting(false);
    }
  }

  function handleCancel() {
    clearPending();
    setImageError(null);
    setOpen(false);
  }

  if (!open) {
    return (
      <button className="btn btn--primary" onClick={() => setOpen(true)}>
        + Nueva tarea
      </button>
    );
  }

  return (
    <form className="task-form" onSubmit={handleSubmit}>
      <input
        autoFocus
        placeholder="Nombre de la tarea"
        value={name}
        onChange={(e) => setName(e.target.value)}
      />
      <input
        placeholder="Descripción (opcional, pega imagen con ⌘V)"
        value={description}
        onChange={(e) => setDescription(e.target.value)}
        onPaste={handleDescriptionPaste}
      />
      <button
        type="button"
        className="btn btn--ghost task-form__attach"
        onClick={() => fileInputRef.current?.click()}
        title="Adjuntar imagen de referencia"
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
      <select value={priority} onChange={(e) => setPriority(e.target.value as TaskPriority)}>
        <option value="Alta">Alta</option>
        <option value="Media">Media</option>
        <option value="Baja">Baja</option>
      </select>
      <input type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} />
      <input
        type="time"
        value={dueTime}
        disabled={!dueDate}
        title={dueDate ? "Hora de entrega (opcional): con hora, se añade a tu Google Calendar" : "Pon antes una fecha"}
        onChange={(e) => setDueTime(e.target.value)}
      />
      <button type="submit" className="btn btn--primary" disabled={submitting}>
        {submitting ? "Creando..." : "Crear"}
      </button>
      <button type="button" className="btn btn--ghost" onClick={handleCancel} disabled={submitting}>
        Cancelar
      </button>

      {pendingImages.length > 0 && (
        <div className="task-form__images">
          {pendingImages.map((item) => (
            <div key={item.id} className="task-form__image-thumb">
              <img src={item.previewUrl} alt={item.file.name} />
              <button
                type="button"
                className="task-form__image-remove"
                onClick={() => removePending(item.id)}
                aria-label={`Quitar ${item.file.name}`}
              >
                ×
              </button>
            </div>
          ))}
        </div>
      )}
      {imageError && <span className="task-form__error">{imageError}</span>}
    </form>
  );
}
