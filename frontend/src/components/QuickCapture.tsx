import { useEffect, useRef, useState } from "react";
import { useCreateTask } from "../hooks/useTasks";
import { shortcutsPaused } from "../lib/keyboard";
import { PlusIcon } from "./icons";
import "./QuickCapture.css";

/** Apuntar una tarea al vuelo desde cualquier pantalla. Va a la bandeja de entrada:
 * sin proyecto y sin entrar en Hoy. */
export function QuickCapture() {
  const dialog = useRef<HTMLDialogElement | null>(null);
  const [name, setName] = useState("");
  const [saved, setSaved] = useState<string | null>(null);
  const createTask = useCreateTask();

  function open() {
    setSaved(null);
    createTask.reset();
    dialog.current?.showModal();
  }

  useEffect(() => {
    function handleKey(e: KeyboardEvent) {
      if (e.key !== "n" || e.repeat || e.metaKey || e.ctrlKey || e.altKey || shortcutsPaused(e.target)) return;
      e.preventDefault();
      setSaved(null);
      dialog.current?.showModal();
    }
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, []);

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed || createTask.isPending) return;
    createTask.mutate(
      { name: trimmed },
      {
        onSuccess: () => {
          setName("");
          setSaved(trimmed);
        },
      },
    );
  }

  return (
    <>
      <button type="button" className="btn capture-button" onClick={open} title="Apuntar una tarea (n)">
        <PlusIcon /> Apuntar <kbd>n</kbd>
      </button>
      <dialog
        ref={dialog}
        className="capture"
        aria-label="Apuntar una tarea"
        onClick={(e) => e.target === e.currentTarget && dialog.current?.close()}
      >
        <form onSubmit={handleSubmit}>
          <input
            autoFocus
            aria-label="Tarea"
            placeholder="¿Qué quieres apuntar?"
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
          <p role="status">
            {createTask.isError
              ? "No se pudo guardar. Inténtalo de nuevo."
              : saved
                ? `Apuntada: ${saved}. Escribe otra o pulsa Esc.`
                : "Intro para guardar en la bandeja de entrada. Esc para salir."}
          </p>
        </form>
      </dialog>
    </>
  );
}
