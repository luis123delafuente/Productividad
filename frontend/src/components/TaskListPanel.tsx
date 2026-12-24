import { Fragment, useEffect, useRef, useState, type ReactNode } from "react";
import type { Task, TaskPriority } from "../api/types";
import { useCategories } from "../hooks/useCategories";
import { normalize } from "../lib/colors";
import { shortcutsPaused } from "../lib/keyboard";
import { OLD_DAYS, ageInDays, foldSeries, type SeriesRow } from "../lib/pending";
import "./PendingPanel.css";

const ALL = "all";
const LOOSE = "loose";
const NONE: ReadonlySet<number> = new Set();

export interface TaskGroup {
  title: string;
  tasks: Task[];
  urgent?: boolean;
  /** Sin titulo cuando es el primer grupo a la vista. */
  quiet?: boolean;
  /** Plegado hasta que se abre o se busca. */
  folded?: boolean;
  /** Las series salen enteras, sin plegar. */
  whole?: boolean;
}

export interface RowProps {
  rowRef: (el: HTMLLIElement | null) => void;
  onKeyDown: (e: React.KeyboardEvent<HTMLLIElement>) => void;
  /** Pasa el foco a la fila de al lado, antes de que esta desaparezca. */
  moveOn: () => void;
  series: SeriesProps | null;
}

export interface SeriesProps {
  /** Las escondidas bajo esta fila; vacía si la serie está desplegada. */
  rest: Task[];
  onToggle: () => void;
}

function toggled(set: ReadonlySet<string>, item: string): ReadonlySet<string> {
  const next = new Set(set);
  if (!next.delete(item)) next.add(item);
  return next;
}

interface Props {
  id: string;
  title: string;
  hint: ReactNode;
  emptyText: string;
  groups: TaskGroup[];
  isLoading: boolean;
  isError: boolean;
  /** Al abrirse con "/", empezar escribiendo en la búsqueda. */
  focusSearch?: boolean;
  hidden?: ReadonlySet<number>;
  notice?: string | null;
  onClearNotice?: () => void;
  onEnter?: (task: Task, moveOn: () => void) => void;
  renderRow: (task: Task, props: RowProps) => ReactNode;
}

/** Lista de tareas de todos los proyectos con búsqueda, filtros y teclado. La
 * comparten Pendientes (Hoy) y las tareas por colocar (Calendario). */
export function TaskListPanel({
  id,
  title,
  hint,
  emptyText,
  groups,
  isLoading,
  isError,
  focusSearch = false,
  hidden = NONE,
  notice = null,
  onClearNotice,
  onEnter,
  renderRow,
}: Props) {
  const { data: categories } = useCategories();
  const [text, setText] = useState("");
  const [category, setCategory] = useState(ALL);
  const [project, setProject] = useState(ALL);
  const [priority, setPriority] = useState<TaskPriority | typeof ALL>(ALL);
  const [onlyOld, setOnlyOld] = useState(false);
  const [openGroups, setOpenGroups] = useState<ReadonlySet<string>>(new Set());
  const [openSeries, setOpenSeries] = useState<ReadonlySet<string>>(new Set());
  const searchRef = useRef<HTMLInputElement | null>(null);
  const rows = useRef(new Map<number, HTMLLIElement>());

  const all = groups.flatMap((g) => g.tasks);

  const projectNames = new Map<number, string>();
  for (const t of all) {
    if (t.project_id !== null && (category === ALL || t.category_id === Number(category))) {
      projectNames.set(t.project_id, t.project_name ?? "");
    }
  }
  const projects = [...projectNames.entries()].sort((a, b) => a[1].localeCompare(b[1], "es"));

  const query = normalize(text);

  function matches(task: Task): boolean {
    if (hidden.has(task.id)) return false;
    if (category !== ALL && task.category_id !== Number(category)) return false;
    if (project === LOOSE && task.project_id !== null) return false;
    if (project !== ALL && project !== LOOSE && task.project_id !== Number(project)) return false;
    if (priority !== ALL && task.priority !== priority) return false;
    if (onlyOld && ageInDays(task) <= OLD_DAYS) return false;
    return query === "" || normalize(`${task.plan_ref ?? ""} ${task.name} ${task.project_name ?? ""}`).includes(query);
  }

  const shown = groups
    .map((g) => ({ ...g, tasks: g.tasks.filter(matches) }))
    .filter((g) => g.tasks.length > 0)
    .map((g) => ({
      ...g,
      open: !g.folded || query !== "" || openGroups.has(g.title),
      // Buscando salen todas: se puede buscar una clase concreta.
      rows:
        g.whole || g.urgent || query !== ""
          ? g.tasks.map((task): SeriesRow => ({ task, rest: [], head: false }))
          : foldSeries(g.tasks, openSeries),
    }));
  const visible = shown.filter((g) => g.open).flatMap((g) => g.rows.map((r) => r.task));
  const total = shown.reduce((sum, g) => sum + g.tasks.length, 0);

  // "/" lleva a la búsqueda desde cualquier punto de la pantalla, salvo si se está escribiendo.
  useEffect(() => {
    function handleSlash(e: KeyboardEvent) {
      if (e.key !== "/" || e.metaKey || e.ctrlKey || e.altKey || shortcutsPaused(e.target)) return;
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

  /** El foco pasa a la siguiente (o a la anterior) antes de que esta desaparezca. */
  function moveOn(task: Task) {
    const index = visible.findIndex((t) => t.id === task.id);
    focusRow(index + 1 < visible.length ? index + 1 : index - 1);
  }

  function handleRowKeyDown(e: React.KeyboardEvent<HTMLLIElement>, task: Task) {
    const index = visible.findIndex((t) => t.id === task.id);
    if (e.key === "ArrowDown") {
      e.preventDefault();
      if (index + 1 < visible.length) focusRow(index + 1);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      focusRow(index - 1);
    } else if (e.key === "Enter" && e.target === e.currentTarget && onEnter) {
      e.preventDefault();
      // Mantener Intro pulsado no debe vaciar la lista entera.
      if (!e.repeat) onEnter(task, () => moveOn(task));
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

  function renderRows(items: SeriesRow[]) {
    return (
      <ul className="pending-panel__list">
        {items.map(({ task, rest, head }) =>
          renderRow(task, {
            rowRef: (el) => {
              if (el) rows.current.set(task.id, el);
              else rows.current.delete(task.id);
            },
            onKeyDown: (e) => handleRowKeyDown(e, task),
            moveOn: () => moveOn(task),
            series: head ? { rest, onToggle: () => setOpenSeries((prev) => toggled(prev, task.series!.key)) } : null,
          }),
        )}
      </ul>
    );
  }

  return (
    <section id={id} className="pending-panel" aria-label={title}>
      <div className="pending-panel__header">
        <h2 className="pending-panel__title">{title}</h2>
        <span className="pending-panel__count">{total}</span>
        <span className="pending-panel__hint">{hint}</span>
      </div>

      <div className="pending-panel__filters">
        <input
          ref={searchRef}
          type="search"
          autoFocus={focusSearch}
          className="pending-panel__search"
          placeholder="Buscar por tarea o proyecto"
          aria-label={`Buscar en ${title}`}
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
          <button type="button" onClick={onClearNotice} aria-label="Cerrar aviso">
            ×
          </button>
        </p>
      )}

      <div className="pending-panel__scroll">
        {isLoading && <p className="pending-panel__empty">Cargando...</p>}
        {isError && <p className="pending-panel__empty">No se pudieron cargar las tareas.</p>}
        {!isLoading && !isError && total === 0 && (
          <p className="pending-panel__empty">
            {all.length === 0 ? emptyText : "Ninguna tarea coincide con los filtros."}
          </p>
        )}

        {shown.map((group, index) => (
          <Fragment key={group.title}>
            {group.folded ? (
              <h3 className="pending-panel__group">
                <button
                  type="button"
                  aria-expanded={group.open}
                  onClick={() => setOpenGroups((prev) => toggled(prev, group.title))}
                >
                  {group.open ? "▾" : "▸"} {group.title} · {group.tasks.length}
                </button>
              </h3>
            ) : (
              (index > 0 || !group.quiet) && (
                <h3 className={`pending-panel__group ${group.urgent ? "pending-panel__group--urgent" : ""}`}>
                  {group.title} · {group.tasks.length}
                </h3>
              )
            )}
            {group.open && renderRows(group.rows)}
          </Fragment>
        ))}
      </div>
    </section>
  );
}
