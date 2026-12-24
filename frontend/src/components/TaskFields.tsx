import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { tasksApi } from "../api/tasks";
import type { Task, TaskPriority, TaskStatus } from "../api/types";
import { formatDuration } from "../lib/dates";
import { waitingLabel } from "../lib/pending";
import { DEFAULT_PLANNED_MINUTES } from "../lib/planning";
import { ProjectPicker } from "./ProjectPicker";
import { WaitingEditor } from "./WaitingEditor";

const STATUSES: TaskStatus[] = ["Pendiente", "En proceso", "Terminado"];
const DURATIONS = [15, 30, 60, 90, 120];

type Save = (call: () => Promise<Task>) => Promise<boolean>;

/** Texto de un campo de fecha u hora mientras se escribe. */
function useDraft(saved: string) {
  const [draft, setDraft] = useState(saved);
  useEffect(() => setDraft(saved), [saved]);
  return [draft, setDraft] as const;
}

/** A medio escribir, el navegador da el campo por vacío: eso no es borrar la fecha. */
function halfWritten(e: React.FocusEvent<HTMLInputElement>): boolean {
  return e.target.validity.badInput;
}

const blurOnEnter = (e: React.KeyboardEvent<HTMLInputElement>) => {
  if (e.key === "Enter") e.currentTarget.blur();
};

function DueFields({ task, save }: { task: Task; save: Save }) {
  const savedDate = task.due_date ?? "";
  const savedTime = task.due_time?.slice(0, 5) ?? "";
  const [date, setDate] = useDraft(savedDate);
  const [time, setTime] = useDraft(savedTime);

  function handleBlur(e: React.FocusEvent<HTMLInputElement>) {
    if (halfWritten(e)) {
      setDate(savedDate);
      setTime(savedTime);
      return;
    }
    const nextTime = date ? time : "";
    if (date === savedDate && nextTime === savedTime) return;
    void save(() => tasksApi.updateDueDate(task.id, { due_date: date || null, due_time: nextTime || null }));
  }

  return (
    <fieldset className="task-fields__group">
      <legend>Fecha límite</legend>
      <div className="task-fields__row">
        <input
          type="date"
          aria-label="Fecha límite"
          value={date}
          onChange={(e) => setDate(e.target.value)}
          onBlur={handleBlur}
          onKeyDown={blurOnEnter}
        />
        <input
          type="time"
          aria-label="Hora límite (opcional)"
          disabled={!date}
          title={date ? "Con hora, la entrega se añade a tu Google Calendar" : "Pon antes una fecha"}
          value={time}
          onChange={(e) => setTime(e.target.value)}
          onBlur={handleBlur}
          onKeyDown={blurOnEnter}
        />
      </div>
      {task.google_event_id && <p>Está en tu Google Calendar.</p>}
    </fieldset>
  );
}

function PlanFields({ task, save }: { task: Task; save: Save }) {
  const saved = task.planned_start?.slice(0, 16) ?? "";
  const [start, setStart] = useDraft(saved);
  const minutes = task.planned_minutes ?? DEFAULT_PLANNED_MINUTES;
  const durations = DURATIONS.includes(minutes) ? DURATIONS : [...DURATIONS, minutes].sort((a, b) => a - b);

  function handleBlur(e: React.FocusEvent<HTMLInputElement>) {
    if (halfWritten(e)) return setStart(saved);
    if (start === saved) return;
    void save(() => tasksApi.updatePlanning(task.id, { planned_start: start ? `${start}:00` : null }));
  }

  return (
    <fieldset className="task-fields__group">
      <legend>Cuándo la hago</legend>
      <input
        type="datetime-local"
        aria-label="Cuándo la hago"
        value={start}
        onChange={(e) => setStart(e.target.value)}
        onBlur={handleBlur}
        onKeyDown={blurOnEnter}
      />
      {task.planned_start && (
        <>
          <select
            aria-label="Duración"
            value={minutes}
            onChange={(e) => {
              const planned_minutes = Number(e.target.value);
              void save(() => tasksApi.updatePlanning(task.id, { planned_minutes }));
            }}
          >
            {durations.map((value) => (
              <option key={value} value={value}>
                {formatDuration(value)}
              </option>
            ))}
          </select>
          <p>
            <Link to={`/calendario?vista=dia&fecha=${task.planned_start.slice(0, 10)}`}>Ver en el calendario</Link>
            <button type="button" onClick={() => void save(() => tasksApi.updatePlanning(task.id, { planned_start: null }))}>
              Quitar
            </button>
          </p>
        </>
      )}
    </fieldset>
  );
}

/** Los datos de una tarea. Cada cambio se guarda solo. */
export function TaskFields({ task, save }: { task: Task; save: Save }) {
  const [editingWait, setEditingWait] = useState(false);
  const waiting = waitingLabel(task);

  return (
    <div className="task-fields">
      <fieldset className="task-fields__group">
        <legend>Estado</legend>
        <div className="task-fields__status">
          {STATUSES.map((status) => (
            <button
              key={status}
              type="button"
              aria-pressed={task.status === status}
              onClick={() => task.status !== status && void save(() => tasksApi.updateStatus(task.id, status))}
            >
              {status}
            </button>
          ))}
        </div>
      </fieldset>

      <button
        type="button"
        className="task-fields__today"
        aria-pressed={task.in_today}
        onClick={() => void save(() => tasksApi.toggleInToday(task.id, !task.in_today))}
      >
        {task.in_today ? "✓ En Hoy · quitar" : "+ Añadir a Hoy"}
      </button>

      <label className="task-fields__group">
        <span>Prioridad</span>
        <select
          value={task.priority}
          onChange={(e) => {
            const priority = e.target.value as TaskPriority;
            void save(() => tasksApi.update(task.id, { priority }));
          }}
        >
          <option value="Alta">Alta</option>
          <option value="Media">Media</option>
          <option value="Baja">Baja</option>
        </select>
      </label>

      <div className="task-fields__group">
        <span>Proyecto</span>
        <ProjectPicker
          label="Proyecto"
          current={task.project_id === null ? null : { id: task.project_id, name: task.project_name ?? "" }}
          // Al moverla perdería su código y el plan la volvería a crear en su proyecto.
          disabled={task.plan_ref !== null}
          onPick={(project_id) => void save(() => tasksApi.update(task.id, { project_id }))}
        />
        {task.plan_ref && <p>Viene del plan del proyecto: no se puede mover.</p>}
      </div>

      <DueFields task={task} save={save} />
      <PlanFields task={task} save={save} />

      {(waiting || task.status !== "Terminado") && (
        <div className="task-fields__group">
          <span>Espera</span>
          {waiting && !editingWait && <p className="task-waiting">{waiting}</p>}
          {task.status !== "Terminado" &&
            (editingWait ? (
              <WaitingEditor task={task} onClose={() => setEditingWait(false)} />
            ) : (
              <button type="button" className="btn" onClick={() => setEditingWait(true)}>
                {task.waiting_for ? "Cambiar la espera" : "Espera a alguien…"}
              </button>
            ))}
        </div>
      )}
    </div>
  );
}
