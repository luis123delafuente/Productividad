import { useDraggable, useDroppable } from "@dnd-kit/core";
import type { Task } from "../../api/types";
import { usePlaceable } from "../../hooks/useAgenda";
import { PendingRowBody } from "../PendingRowBody";
import { TaskListPanel, type RowProps } from "../TaskListPanel";
import { colorStyle, useCalendarColors } from "./colors";

function PlaceableRow({ task, rowRef, onKeyDown, series }: { task: Task } & Omit<RowProps, "moveOn">) {
  const { listeners, setNodeRef, isDragging } = useDraggable({ id: `tray:${task.id}`, data: { task } });
  const color = useCalendarColors().taskColor(task);

  return (
    <li
      ref={(el) => {
        setNodeRef(el);
        rowRef(el);
      }}
      className={`pending-row cal-tray-row ${isDragging ? "is-dragging" : ""}`}
      style={colorStyle(color)}
      tabIndex={-1}
      aria-label={task.name}
      onKeyDown={onKeyDown}
      {...listeners}
    >
      <PendingRowBody task={task} series={series} />
    </li>
  );
}

/** Tareas por colocar, para arrastrarlas a su hueco. Soltar aqui un bloque del
 * calendario lo desplanifica. */
export function PlaceablePanel() {
  const { data, isLoading, isError } = usePlaceable();
  const { setNodeRef, isOver } = useDroppable({ id: "tray" });

  return (
    <aside ref={setNodeRef} className={`cal-tray ${isOver ? "is-over" : ""}`} aria-label="Tareas por colocar">
      <TaskListPanel
        id="por-colocar"
        title="Por colocar"
        hint="arrastra a su hueco"
        emptyText="Todo colocado."
        groups={[
          { title: "Elegidas para Hoy", tasks: data?.hoy ?? [], whole: true },
          { title: "Urgentes", tasks: data?.urgentes ?? [], urgent: true },
          { title: "Bandeja de entrada", tasks: data?.bandeja ?? [] },
          { title: "El resto", tasks: data?.pendientes ?? [], quiet: true },
          { title: "Bloqueadas", tasks: data?.bloqueadas ?? [], folded: true },
          { title: "Más adelante", tasks: data?.mas_adelante ?? [], folded: true },
        ]}
        isLoading={isLoading}
        isError={isError && !data}
        renderRow={(task, { rowRef, onKeyDown, series }) => (
          <PlaceableRow key={task.id} task={task} rowRef={rowRef} onKeyDown={onKeyDown} series={series} />
        )}
      />
    </aside>
  );
}
