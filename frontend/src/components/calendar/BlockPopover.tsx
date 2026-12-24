import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import type { Task } from "../../api/types";
import { useSetTaskStatus } from "../../hooks/useTasks";
import { useOpenTask } from "../../lib/openTask";
import { addMinutes, formatDuration, minutesSinceMidnight, parseDateTime, parseISODate, toLocalDateTime } from "../../lib/dates";
import { DEFAULT_PLANNED_MINUTES } from "../../lib/planning";
import { editedTimes, formatClock } from "./layout";
import type { PopoverSide } from "./PlannedBlock";
import { usePlanTask } from "./planning";

const PRESETS = [15, 30, 60, 90, 120];

interface Props {
  task: Task;
  side: PopoverSide;
  onClose: () => void;
}

export function BlockPopover({ task, side, onClose }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const planTask = usePlanTask();
  const openTask = useOpenTask();
  const setStatus = useSetTaskStatus();
  const duration = task.planned_minutes ?? DEFAULT_PLANNED_MINUTES;
  const start = minutesSinceMidnight(parseDateTime(task.planned_start!));
  const startClock = formatClock(start);
  const endClock = formatClock(start + duration);
  const [startText, setStartText] = useState(startClock);
  const [endText, setEndText] = useState(endClock);
  const [error, setError] = useState<string | null>(null);
  const done = task.status === "Terminado";

  useEffect(() => {
    setStartText(startClock);
    setEndText(endClock);
    setError(null);
  }, [startClock, endClock]);

  // Al final del dia el panel quedaria por debajo de la ventana.
  useEffect(() => {
    ref.current?.scrollIntoView({ block: "nearest" });
  }, []);

  /** Guarda lo escrito. False si no vale, y entonces explica por que. */
  function save(): boolean {
    const next = editedTimes({ start, duration }, startText, endText);
    if ("error" in next) {
      setError(next.error);
      return false;
    }
    setError(null);
    setStartText(formatClock(next.start));
    setEndText(formatClock(next.start + next.duration));
    if (next.start !== start || next.duration !== duration) {
      const day = parseISODate(task.planned_start!.slice(0, 10));
      planTask({
        task,
        planned_start: next.start === start ? undefined : toLocalDateTime(addMinutes(day, next.start)),
        planned_minutes: next.duration === duration ? undefined : next.duration,
      });
    }
    return true;
  }

  // Al pulsar fuera se guarda lo escrito. Si no vale, el panel se queda abierto
  // una vez para que se lea el motivo.
  const closeOutside = useRef(() => {});
  useEffect(() => {
    closeOutside.current = () => {
      if (error !== null || save()) onClose();
    };
  });

  useEffect(() => {
    function onPointerDown(e: PointerEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) closeOutside.current();
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    // En el siguiente tick: el mismo clic que abre el popover no debe cerrarlo.
    const id = setTimeout(() => document.addEventListener("pointerdown", onPointerDown));
    document.addEventListener("keydown", onKey);
    return () => {
      clearTimeout(id);
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [onClose]);

  function timeInput(label: string, value: string, onChange: (text: string) => void) {
    return (
      <label className="cal-popover__time">
        {label}
        <input
          type="time"
          value={value}
          onChange={(e) => {
            setError(null);
            onChange(e.target.value);
          }}
          onKeyDown={(e) => e.key === "Enter" && save()}
        />
      </label>
    );
  }

  return (
    <div
      ref={ref}
      className={`cal-popover cal-popover--${side}`}
      role="dialog"
      aria-label={`Planificación de ${task.name}`}
      onClick={(e) => e.stopPropagation()}
      onPointerDown={(e) => e.stopPropagation()}
    >
      <p className="cal-popover__title">{task.name}</p>
      {task.project_id && task.project_name && (
        <Link className="cal-popover__project" to={`/proyecto/${task.project_id}`}>
          {task.project_name}
        </Link>
      )}

      <div
        className="cal-popover__times"
        onBlur={(e) => {
          // Pasar de una hora a la otra no guarda a medias.
          if (!e.currentTarget.contains(e.relatedTarget)) save();
        }}
      >
        {timeInput("De", startText, setStartText)}
        {timeInput("a", endText, setEndText)}
      </div>
      {error && (
        <p className="cal-popover__error" role="alert">
          {error}
        </p>
      )}

      <p className="cal-popover__label">Duración · {formatDuration(duration)}</p>
      <div className="cal-popover__presets">
        {PRESETS.map((value) => (
          <button
            key={value}
            type="button"
            className={`cal-chip ${value === duration ? "is-active" : ""}`}
            onClick={() => value !== duration && planTask({ task, planned_minutes: value })}
          >
            {formatDuration(value)}
          </button>
        ))}
      </div>

      <div className="cal-popover__actions">
        <button
          type="button"
          className="btn"
          onClick={() => {
            onClose();
            openTask(task);
          }}
        >
          Abrir la tarea
        </button>
        <button
          type="button"
          className="btn btn--ghost"
          onClick={() => setStatus.mutate({ id: task.id, status: done ? "Pendiente" : "Terminado" })}
        >
          {done ? "Reabrir" : "Completar"}
        </button>
        <button
          type="button"
          className="btn btn--ghost"
          onClick={() => {
            planTask({ task, planned_start: null });
            onClose();
          }}
        >
          Quitar del calendario
        </button>
      </div>
    </div>
  );
}
