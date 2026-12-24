import { useEffect, useRef, useState } from "react";
import { useDraggable } from "@dnd-kit/core";
import type { Task } from "../../api/types";
import { useSetTaskStatus } from "../../hooks/useTasks";
import { formatDuration, formatTime, isSameDay, minutesSinceMidnight } from "../../lib/dates";
import { DEFAULT_PLANNED_MINUTES } from "../../lib/planning";
import { BlockPopover } from "./BlockPopover";
import { colorStyle, useCalendarColors } from "./colors";
import { GridSlot } from "./GridSlot";
import {
  COMPACT_HEIGHT,
  DAY_MINUTES,
  PX_PER_MINUTE,
  blockInterval,
  formatClock,
  resizedDuration,
  type PositionedItem,
} from "./layout";
import { usePlanTask } from "./planning";

export type PopoverSide = "left" | "right" | "inside";

interface Props {
  task: Task;
  day: Date;
  pos: PositionedItem;
  front: boolean;
  selected: boolean;
  popoverSide: PopoverSide;
  onFront: (key: string) => void;
  onSelect: (taskId: number | null) => void;
}

/** Estirar el borde inferior. Devuelve la duracion mientras se estira (o null)
 * y los manejadores del asa. */
function useResize(task: Task, startMinutes: number, duration: number) {
  const planTask = usePlanTask();
  const origin = useRef<number | null>(null);
  const [resized, setResized] = useState<number | null>(null);
  const active = resized !== null;

  useEffect(() => {
    if (!active) return;
    function cancel(e: KeyboardEvent) {
      if (e.key !== "Escape") return;
      origin.current = null;
      setResized(null);
    }
    document.addEventListener("keydown", cancel);
    return () => document.removeEventListener("keydown", cancel);
  }, [active]);

  return {
    resized,
    handle: {
      onPointerDown: (e: React.PointerEvent) => {
        e.stopPropagation(); // que no empiece a arrastrar el bloque
        if (e.button !== 0) return;
        e.currentTarget.setPointerCapture(e.pointerId);
        origin.current = e.pageY;
        setResized(duration);
      },
      onPointerMove: (e: React.PointerEvent) => {
        if (origin.current === null || e.pageY === origin.current) return;
        setResized(resizedDuration(startMinutes, duration, e.pageY - origin.current));
      },
      onPointerUp: () => {
        if (origin.current === null) return;
        origin.current = null;
        if (resized !== null && resized !== duration) planTask({ task, planned_minutes: resized });
        setResized(null);
      },
      onPointerCancel: () => {
        origin.current = null;
        setResized(null);
      },
    },
  };
}

export function PlannedBlock({ task, day, pos, front, selected, popoverSide, onFront, onSelect }: Props) {
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({
    id: `block:${task.id}`,
    data: { task },
  });
  const setStatus = useSetTaskStatus();
  const color = useCalendarColors().taskColor(task);
  const done = task.status === "Terminado";
  const { start, end } = blockInterval(task);
  const startMinutes = minutesSinceMidnight(start);
  const duration = task.planned_minutes ?? DEFAULT_PLANNED_MINUTES;
  const { resized, handle } = useResize(task, startMinutes, duration);
  const height = resized === null ? pos.height : resized * PX_PER_MINUTE;
  const compact = height < COMPACT_HEIGHT;
  // Lo que cruza la medianoche se cambia desde su panel.
  const resizable = isSameDay(start, day) && startMinutes + duration <= DAY_MINUTES;
  const toggleSelected = () => onSelect(selected ? null : task.id);

  function toggleDone(e: React.MouseEvent) {
    e.stopPropagation();
    setStatus.mutate({ id: task.id, status: done ? "Pendiente" : "Terminado" });
  }

  return (
    <GridSlot
      pos={pos}
      height={height}
      front={front || resized !== null}
      selected={selected}
      hasMeta={!compact}
      onFront={onFront}
    >
      <div
        ref={setNodeRef}
        className={`cal-block ${done ? "is-done" : ""} ${isDragging ? "is-dragging" : ""} ${compact ? "is-compact" : ""}`}
        style={colorStyle(color)}
        title={`${task.name} · ${formatTime(start)}–${formatTime(end)}`}
        {...listeners}
        {...attributes}
        onClick={toggleSelected}
        onKeyDown={(e) => {
          if (e.target !== e.currentTarget || (e.key !== "Enter" && e.key !== " ")) return;
          e.preventDefault();
          toggleSelected();
        }}
      >
        <div className="cal-block__label">
          <button
            type="button"
            className="cal-block__check"
            aria-label={done ? "Marcar como pendiente" : "Marcar como completada"}
            aria-pressed={done}
            onPointerDown={(e) => e.stopPropagation()}
            onClick={toggleDone}
          >
            {done ? "✓" : ""}
          </button>
          <div className="cal-block__body">
            <span className="cal-block__name">{task.name}</span>
            {!compact && (
              <span className="cal-block__meta">
                {formatTime(start)} · {formatDuration(duration)}
                {task.project_name ? ` · ${task.project_name}` : ""}
              </span>
            )}
          </div>
        </div>
      </div>
      {resizable && !isDragging && (
        <div className="cal-resize" title="Estira para cambiar la duración" {...handle}>
          {resized !== null && (
            <span className="cal-resize__label">
              hasta {formatClock(startMinutes + resized)} · {formatDuration(resized)}
            </span>
          )}
        </div>
      )}
      {selected && <BlockPopover task={task} side={popoverSide} onClose={() => onSelect(null)} />}
    </GridSlot>
  );
}
