import { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import type { Task, TaskPriority } from "../api/types";
import { useCategories } from "../hooks/useCategories";
import { usePending, usePendingActions, type PendingAction } from "../hooks/usePending";
import { formatDayMonth, parseDateTime, parseISODate, toISODate } from "../lib/dates";
import { isTyping } from "../lib/keyboard";
import { PriorityBadge } from "./PriorityBadge";
import "./PendingPanel.css";

const ALL = "all";
const LOOSE = "loose";
const OLD_DAYS = 60;
const DAY_MS = 86_400_000;

/** Minúsculas y sin acentos, para buscar "reunion" y encontrar "Reunión". */
function normalize(text: string): string {
  return text.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();
}

function ageInDays(task: Task): number {
  return Math.floor((Date.now() - parseDateTime(task.created_at).getTime()) / DAY_MS);
}

function dueLabel(task: Task): string | null {
  if (!task.due_date) return null;
  const due = parseISODate(task.due_date);
  // Redondeo: entre dos medianoches puede haber 23 o 25 horas por el cambio de hora.
  const days = Math.round((due.getTime() - parseISODate(toISODate(new Date())).getTime()) / DAY_MS);
  if (days < -1) return `venció hace ${-days} días`;
  if (days === -1) return "venció ayer";
  if (days === 0) return "vence hoy";
  if (days === 1) return "vence mañana";
  return `vence el ${formatDayMonth(due)}`;
}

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
  const due = dueLabel(task);
  const age = ageInDays(task);

  return (
    <li ref={rowRef} className="pending-row" tabIndex={-1} aria-label={task.name} onKeyDown={onKeyDown}>
      <div className="pending-row__body">
        <span className="pending-row__name">{task.name}</span>
        <div className="pending-row__meta">
          <PriorityBadge priority={task.priority} />
          {task.project_id !== null ? (
            <Link to={`/proyecto/${task.project_id}`} className="pending-row__project">
              {task.project_name}
            </Link>
          ) : (
            <span>Sin proyecto</span>
          )}
          {task.status === "En proceso" && <span className="pending-row__doing">En proceso</span>}
          {due && <span className="pending-row__due">{due}</span>}
          {age > OLD_DAYS && <span>hace {age} días</span>}
        </div>
      </div>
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
  const { data: categories } = useCategories();
  const { hidden, notice, clearNotice, run } = usePendingActions();
  const [text, setText] = useState("");
  const [category, setCategory] = useState(ALL);
  const [project, setProject] = useState(ALL);
  const [priority, setPriority] = useState<TaskPriority | typeof ALL>(ALL);
  const [onlyOld, setOnlyOld] = useState(false);
  const [laterOpen, setLaterOpen] = useState(false);
  const searchRef = useRef<HTMLInputElement | null>(null);
  const rows = useRef(new Map<number, HTMLLIElement>());

  const all = useMemo(() => (data ? [...data.urgentes, ...data.pendientes, ...data.mas_adelante] : []), [data]);

  const projects = useMemo(() => {
    const byId = new Map<number, string>();
    for (const t of all) {
      if (t.project_id !== null && (category === ALL || t.category_id === Number(category))) {
        byId.set(t.project_id, t.project_name ?? "");
      }
    }
    return [...byId.entries()].sort((a, b) => a[1].localeCompare(b[1], "es"));
  }, [all, category]);

  const query = normalize(text.trim());

  function matches(task: Task): boolean {
    if (hidden.has(task.id)) return false;
    if (category !== ALL && task.category_id !== Number(category)) return false;
    if (project === LOOSE && task.project_id !== null) return false;
    if (project !== ALL && project !== LOOSE && task.project_id !== Number(project)) return false;
    if (priority !== ALL && task.priority !== priority) return false;
    if (onlyOld && ageInDays(task) <= OLD_DAYS) return false;
    return query === "" || normalize(`${task.name} ${task.project_name ?? ""}`).includes(query);
  }

  const urgent = data?.urgentes.filter(matches) ?? [];
  const pending = data?.pendientes.filter(matches) ?? [];
  const later = data?.mas_adelante.filter(matches) ?? [];
  const showLater = later.length > 0 && (laterOpen || query !== "");
  const visible = [...urgent, ...pending, ...(showLater ? later : [])];
  const total = urgent.length + pending.length + later.length;

  // "/" lleva a la búsqueda desde cualquier punto de Hoy, salvo si se está escribiendo.
  useEffect(() => {
    function handleSlash(e: KeyboardEvent) {
      if (e.key !== "/" || e.metaKey || e.ctrlKey || e.altKey || isTyping(e.target)) return;
      e.preventDefault();
      searchRef.current?.focus();
    }
    window.addEventListener("keydown", handleSlash);
    return () => window.removeEventListener("keydown", handleSlash);
  }, []);

  function focusRow(index: number) {
    const task = visible[index];
    if (task) rows.current.get(task.id)?.focus();
    else searchRef.current?.focus();
  }

  function act(task: Task, action: PendingAction) {
    // El foco pasa a la siguiente (o a la anterior) antes de que esta desaparezca.
    const index = visible.findIndex((t) => t.id === task.id);
    focusRow(index + 1 < visible.length ? index + 1 : index - 1);
    void run(task, action);
  }

  function handleRowKeyDown(e: React.KeyboardEvent<HTMLLIElement>, task: Task) {
    const index = visible.findIndex((t) => t.id === task.id);
    if (e.key === "ArrowDown") {
      e.preventDefault();
      if (index + 1 < visible.length) focusRow(index + 1);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      focusRow(index - 1);
    } else if (e.key === "Enter" && e.target === e.currentTarget) {
      e.preventDefault();
      // Mantener Intro pulsado no debe vaciar la lista entera.
      if (!e.repeat) act(task, "today");
    }
  }

  function handleSearchKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      if (visible.length > 0) focusRow(0);
    } else if (e.key === "Escape") {
      setText("");
    }
  }

  function renderRows(tasks: Task[]) {
    return (
      <ul className="pending-panel__list">
        {tasks.map((task) => (
          <PendingRow
            key={task.id}
            task={task}
            rowRef={(el) => {
              if (el) rows.current.set(task.id, el);
              else rows.current.delete(task.id);
            }}
            onAction={(action) => act(task, action)}
            onKeyDown={(e) => handleRowKeyDown(e, task)}
          />
        ))}
      </ul>
    );
  }

  return (
    <section id="pendientes" className="pending-panel" aria-label="Pendientes">
      <div className="pending-panel__header">
        <h2 className="pending-panel__title">Pendientes</h2>
        <span className="pending-panel__count">{total}</span>
        <span className="pending-panel__hint">/ buscar · ↑↓ recorrer · Intro añadir</span>
      </div>

      <div className="pending-panel__filters">
        <input
          ref={searchRef}
          type="search"
          autoFocus={focusSearch}
          className="pending-panel__search"
          placeholder="Buscar por tarea o proyecto"
          aria-label="Buscar en las pendientes"
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={handleSearchKeyDown}
        />
        <select
          aria-label="Filtrar por bloque"
          value={category}
          onChange={(e) => {
            setCategory(e.target.value);
            setProject(ALL);
          }}
        >
          <option value={ALL}>Todos los bloques</option>
          {categories
            ?.filter((c) => !c.is_archived)
            .map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
        </select>
        <select aria-label="Filtrar por proyecto" value={project} onChange={(e) => setProject(e.target.value)}>
          <option value={ALL}>Todos los proyectos</option>
          {projects.map(([id, name]) => (
            <option key={id} value={id}>
              {name}
            </option>
          ))}
          {category === ALL && <option value={LOOSE}>Sin proyecto</option>}
        </select>
        <select
          aria-label="Filtrar por prioridad"
          value={priority}
          onChange={(e) => setPriority(e.target.value as TaskPriority | typeof ALL)}
        >
          <option value={ALL}>Toda prioridad</option>
          <option value="Alta">Alta</option>
          <option value="Media">Media</option>
          <option value="Baja">Baja</option>
        </select>
        <button
          type="button"
          className={`pending-panel__old ${onlyOld ? "is-active" : ""}`}
          aria-pressed={onlyOld}
          onClick={() => setOnlyOld((v) => !v)}
          title={`Solo las creadas hace más de ${OLD_DAYS} días`}
        >
          Antiguas
        </button>
      </div>

      {notice && (
        <p className="pending-panel__notice" role="alert">
          {notice}
          <button type="button" onClick={clearNotice} aria-label="Cerrar aviso">
            ×
          </button>
        </p>
      )}

      <div className="pending-panel__scroll">
        {isLoading && <p className="pending-panel__empty">Cargando...</p>}
        {isError && !data && <p className="pending-panel__empty">No se pudieron cargar las pendientes.</p>}
        {data && total === 0 && (
          <p className="pending-panel__empty">
            {all.length === 0 ? "No te queda nada pendiente." : "Ninguna tarea coincide con los filtros."}
          </p>
        )}

        {urgent.length > 0 && (
          <>
            <h3 className="pending-panel__group pending-panel__group--urgent">Urgentes · {urgent.length}</h3>
            {renderRows(urgent)}
          </>
        )}
        {pending.length > 0 && (
          <>
            {urgent.length > 0 && <h3 className="pending-panel__group">El resto · {pending.length}</h3>}
            {renderRows(pending)}
          </>
        )}
        {later.length > 0 && (
          <>
            <h3 className="pending-panel__group">
              <button type="button" aria-expanded={showLater} onClick={() => setLaterOpen((v) => !v)}>
                {showLater ? "▾" : "▸"} Más adelante · {later.length}
              </button>
            </h3>
            {showLater && renderRows(later)}
          </>
        )}
      </div>
    </section>
  );
}
