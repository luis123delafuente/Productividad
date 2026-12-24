import { useState } from "react";
import type { Task } from "../api/types";
import { usePending, usePendingActions, type PendingAction } from "../hooks/usePending";
import { PendingRowBody } from "./PendingRowBody";
import { TaskListPanel } from "./TaskListPanel";

function PendingRow({
  task,
  rowRef,
  onAction,
  onKeyDown,
}: {
  task: Task;
  rowRef: (el: HTMLLIElement | null) => void;
  onAction: (action: PendingAction) => void;
  onKeyDown: (e: React.KeyboardEvent<HTMLLIElement>) => void;
}) {
  const [confirming, setConfirming] = useState(false);

  return (
    <li ref={rowRef} className="pending-row" tabIndex={-1} aria-label={task.name} onKeyDown={onKeyDown}>
      <PendingRowBody task={task} />
      <div className="pending-row__actions" onBlur={() => setConfirming(false)}>
        <div className="pending-row__secondary">
          <button type="button" onClick={() => onAction("done")}>
            Hecha
          </button>
          {task.postponed ? (
            <button type="button" onClick={() => onAction("activate")}>
              Recuperar
            </button>
          ) : (
            <button type="button" onClick={() => onAction("postpone")}>
              Posponer
            </button>
          )}
          <button
            type="button"
            className={confirming ? "is-confirming" : ""}
            onClick={() => (confirming ? onAction("delete") : setConfirming(true))}
          >
            {confirming ? "¿Seguro?" : "Borrar"}
          </button>
        </div>
        <button
          type="button"
          className="pending-row__add"
          onClick={() => onAction("today")}
          aria-label={`Añadir a Hoy: ${task.name}`}
          title="Añadir a Hoy (Intro)"
        >
          + Hoy
        </button>
      </div>
    </li>
  );
}

/** `focusSearch`: al abrirse con "/", empezar escribiendo en la búsqueda. */
export function PendingPanel({ focusSearch }: { focusSearch: boolean }) {
  const { data, isLoading, isError } = usePending();
  const { hidden, notice, clearNotice, run } = usePendingActions();

  return (
    <TaskListPanel
      id="pendientes"
      title="Pendientes"
      hint="/ buscar · ↑↓ recorrer · Intro añadir"
      emptyText="No te queda nada pendiente."
      groups={[
        { title: "Urgentes", tasks: data?.urgentes ?? [], urgent: true },
        { title: "El resto", tasks: data?.pendientes ?? [], quiet: true },
      ]}
      later={data?.mas_adelante ?? []}
      isLoading={isLoading}
      isError={isError && !data}
      focusSearch={focusSearch}
      hidden={hidden}
      notice={notice}
      onClearNotice={clearNotice}
      onEnter={(task, moveOn) => {
        moveOn();
        void run(task, "today");
      }}
      renderRow={(task, { rowRef, onKeyDown, moveOn }) => (
        <PendingRow
          key={task.id}
          task={task}
          rowRef={rowRef}
          onKeyDown={onKeyDown}
          onAction={(action) => {
            moveOn();
            void run(task, action);
          }}
        />
      )}
    />
  );
}
