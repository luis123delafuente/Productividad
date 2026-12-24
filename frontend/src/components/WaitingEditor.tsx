import { useState } from "react";
import type { Task } from "../api/types";
import { useSetWaiting } from "../hooks/useTasks";
import "./WaitingEditor.css";

/** Marcar que una tarea espera a alguien, cambiarlo o quitar la marca. */
export function WaitingEditor({ task, onClose }: { task: Task; onClose: () => void }) {
  const [what, setWhat] = useState(task.waiting_for ?? "");
  const [who, setWho] = useState(task.waiting_on ?? "");
  const [when, setWhen] = useState(task.follow_up_date ?? "");
  const setWaiting = useSetWaiting();

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!what.trim()) return;
    setWaiting.mutate(
      { id: task.id, waiting_for: what.trim(), waiting_on: who.trim() || null, follow_up_date: when || null },
      { onSuccess: onClose },
    );
  }

  return (
    <form
      className="waiting-editor"
      aria-label={`A quién espera: ${task.name}`}
      onSubmit={handleSubmit}
      onKeyDown={(e) => {
        if (e.key === "Escape") {
          e.preventDefault(); // que no cierre además la ventana de la tarea
          onClose();
        }
        // Las flechas y el Intro son del formulario, no de la lista.
        e.stopPropagation();
      }}
    >
      <label className="waiting-editor__what">
        Qué esperas
        <input autoFocus required maxLength={300} value={what} onChange={(e) => setWhat(e.target.value)} />
      </label>
      <label>
        De quién
        <input maxLength={120} value={who} onChange={(e) => setWho(e.target.value)} />
      </label>
      <label>
        Reclamar el
        <input type="date" value={when} onChange={(e) => setWhen(e.target.value)} />
      </label>
      <div className="waiting-editor__actions">
        <button type="submit" className="btn btn--primary" disabled={!what.trim() || setWaiting.isPending}>
          Guardar
        </button>
        {task.waiting_for && (
          <button
            type="button"
            className="btn"
            disabled={setWaiting.isPending}
            onClick={() => setWaiting.mutate({ id: task.id, waiting_for: null }, { onSuccess: onClose })}
          >
            Ya no espera
          </button>
        )}
        <button type="button" className="btn btn--ghost" onClick={onClose}>
          Cancelar
        </button>
      </div>
      {setWaiting.isError && <p role="alert">No se pudo guardar. Inténtalo de nuevo.</p>}
    </form>
  );
}
