import { useState } from "react";
import type { Task } from "../api/types";
import { usePending, usePendingActions, type PendingAction } from "../hooks/usePending";
import { PendingRowBody } from "./PendingRowBody";
import { ProjectPicker } from "./ProjectPicker";
import { TaskListPanel, type RowProps } from "./TaskListPanel";
import { WaitingEditor } from "./WaitingEditor";

function PendingRow({
  task,
  rowRef,
  series,
  onAction,
  onKeyDown,
}: {
  task: Task;
  onAction: (action: PendingAction, projectId?: number) => void;
} & Omit<RowProps, "moveOn">) {
  const [confirming, setConfirming] = useState(false);
  const [editingWait, setEditingWait] = useState(false);
  const all = series && series.rest.length > 0 ? ` las ${series.rest.length + 1}` : "";

  return (
    <li ref={rowRef} className="pending-row" tabIndex={-1} aria-label={task.name} onKeyDown={onKeyDown}>
      <PendingRowBody
        task={task}
        series={series}
        loose={<ProjectPicker label={`Llevar a un proyecto: ${task.name}`} onPick={(id) => onAction("move", id)} />}
      />
      <div className="pending-row__actions" onBlur={() => setConfirming(false)}>
        <div className="pending-row__secondary">
          <button type="button" onClick={() => onAction("done")}>
            Hecha
          </button>
          <button type="button" aria-expanded={editingWait} onClick={() => setEditingWait((v) => !v)}>
            Espera…
          </button>
          {task.postponed ? (
            <button type="button" onClick={() => onAction("activate")}>
              Recuperar{all}
            </button>
          ) : (
            <button type="button" onClick={() => onAction("postpone")}>
              Posponer{all}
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
      {editingWait && <WaitingEditor task={task} onClose={() => setEditingWait(false)} />}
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
        { title: "Bandeja de entrada", tasks: data?.bandeja ?? [] },
        { title: "El resto", tasks: data?.pendientes ?? [], quiet: true },
        { title: "Bloqueadas", tasks: data?.bloqueadas ?? [], folded: true },
        { title: "Más adelante", tasks: data?.mas_adelante ?? [], folded: true },
      ]}
      isLoading={isLoading}
      isError={isError && !data}
      focusSearch={focusSearch}
      hidden={hidden}
      notice={notice}
      onClearNotice={clearNotice}
      onEnter={(task, moveOn) => {
        moveOn();
        void run([task], "today");
      }}
      renderRow={(task, { rowRef, onKeyDown, moveOn, series }) => (
        <PendingRow
          key={task.id}
          task={task}
          rowRef={rowRef}
          series={series}
          onKeyDown={onKeyDown}
          onAction={(action, projectId) => {
            moveOn();
            // Posponer o recuperar una serie plegada es cosa de todas; lo demás, solo de la que se ve.
            const whole = action === "postpone" || action === "activate";
            void run(whole ? [task, ...(series?.rest ?? [])] : [task], action, projectId);
          }}
        />
      )}
    />
  );
}
