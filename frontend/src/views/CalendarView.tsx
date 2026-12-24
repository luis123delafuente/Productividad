import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import {
  DndContext,
  DragOverlay,
  type DragEndEvent,
  type DragMoveEvent,
  type DragStartEvent,
  PointerSensor,
  pointerWithin,
  useSensor,
  useSensors,
} from "@dnd-kit/core";
import type { Task } from "../api/types";
import { useAgenda, usePlaceable, useUpdatePlanning, type PlanningVars } from "../hooks/useAgenda";
import { DEFAULT_PLANNED_MINUTES } from "../lib/planning";
import {
  addDays,
  formatDayMonth,
  formatLongDay,
  parseISODate,
  startOfWeek,
  toISODate,
  toLocalDateTime,
} from "../lib/dates";
import { CalendarColorsProvider } from "../components/calendar/CalendarColorsProvider";
import { colorStyle, useCalendarColors } from "../components/calendar/colors";
import { TimeGrid } from "../components/calendar/TimeGrid";
import { PlaceablePanel } from "../components/calendar/PlaceablePanel";
import { PlanningContext } from "../components/calendar/planning";
import { PendingRowBody } from "../components/PendingRowBody";
import type { DropPreview } from "../components/calendar/DayColumn";
import { formatClock, minutesToOffset, offsetToMinutes, timedItems, visibleHours } from "../components/calendar/layout";
import "../components/calendar/Calendar.css";
import "./CalendarView.css";

type ViewMode = "semana" | "dia";

const TRAY_KEY = "calendario.tareas";
// Solo se desplaza la pagina cerca del borde: antes se movia al salir de la lista.
const AUTO_SCROLL = { threshold: { x: 0, y: 0.08 } };

function useNow(): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 60_000);
    return () => clearInterval(id);
  }, []);
  return now;
}

function rangeTitle(mode: ViewMode, days: Date[]): string {
  if (mode === "dia") return formatLongDay(days[0]);
  const first = days[0];
  const last = days[days.length - 1];
  return `${formatDayMonth(first)} – ${formatDayMonth(last)} ${last.getFullYear()}`;
}

function CalendarScreen() {
  const [params, setParams] = useSearchParams();
  const mode: ViewMode = params.get("vista") === "dia" ? "dia" : "semana";
  const anchor = params.get("fecha") ? parseISODate(params.get("fecha")!) : new Date();
  const anchorIso = toISODate(anchor);

  const days = useMemo(() => {
    const base = parseISODate(anchorIso);
    if (mode === "dia") return [base];
    const monday = startOfWeek(base);
    return Array.from({ length: 7 }, (_, i) => addDays(monday, i));
  }, [anchorIso, mode]);

  const { data: agenda, isLoading } = useAgenda(toISODate(days[0]), days.length);
  const { data: placeable } = usePlaceable();
  const [notice, setNotice] = useState<string | null>(null);
  const { mutate } = useUpdatePlanning((task) =>
    setNotice(`No se pudo guardar el cambio en «${task.name}». Se ha quedado como estaba; inténtalo de nuevo.`),
  );
  const planTask = useCallback(
    (vars: PlanningVars) => {
      setNotice(null);
      mutate(vars);
    },
    [mutate],
  );
  const now = useNow();

  const items = useMemo(() => (agenda ? timedItems(agenda.events, agenda.blocks) : []), [agenda]);
  const { first: firstHour, last: lastHour } = useMemo(() => visibleHours(items), [items]);

  const [trayOpen, setTrayOpen] = useState(() => localStorage.getItem(TRAY_KEY) !== "plegado");
  function toggleTray() {
    localStorage.setItem(TRAY_KEY, trayOpen ? "plegado" : "desplegado");
    setTrayOpen(!trayOpen);
  }
  const placeableCount = placeable && Object.values(placeable).reduce((n, tasks) => n + tasks.length, 0);

  // Al abrir, la hora actual queda a la vista. Solo una vez: despues manda quien la usa.
  const scrolled = useRef(false);
  const scrollToNow = useCallback(
    (body: HTMLDivElement | null) => {
      if (!body || scrolled.current) return;
      scrolled.current = true;
      const at = new Date();
      const offset = minutesToOffset(at.getHours() * 60 + at.getMinutes(), firstHour);
      window.scrollTo({ top: body.getBoundingClientRect().top + window.scrollY + offset - window.innerHeight * 0.35 });
    },
    [firstHour],
  );

  const [selectedTaskId, setSelectedTaskId] = useState<number | null>(null);
  const [activeTask, setActiveTask] = useState<Task | null>(null);
  const [fromTray, setFromTray] = useState(false);
  const [preview, setPreview] = useState<DropPreview | null>(null);
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 4 } }));
  const onSelect = useCallback((taskId: number | null) => setSelectedTaskId(taskId), []);

  function navigate(next: { vista?: ViewMode; fecha?: Date }) {
    const vista = next.vista ?? mode;
    const fecha = next.fecha ?? anchor;
    setSelectedTaskId(null);
    setParams({ vista, fecha: toISODate(fecha) }, { replace: true });
  }

  const step = mode === "dia" ? 1 : 7;

  // Dia y minuto donde caeria lo que se arrastra: el borde superior de lo
  // arrastrado, relativo a la columna del dia, de 5 en 5 minutos.
  function dropTarget(event: DragMoveEvent | DragEndEvent): DropPreview | null {
    const { active, over } = event;
    const translated = active.rect.current.translated;
    const isoDay = over?.data.current?.isoDay as string | undefined;
    if (!over || !translated || !isoDay) return null;
    const task = active.data.current?.task as Task;
    const duration = task.planned_minutes ?? DEFAULT_PLANNED_MINUTES;
    return {
      isoDay,
      minutes: offsetToMinutes(translated.top - over.rect.top, firstHour, lastHour, duration),
      duration,
    };
  }

  function handleDragStart(event: DragStartEvent) {
    setSelectedTaskId(null);
    setFromTray(String(event.active.id).startsWith("tray:"));
    setActiveTask((event.active.data.current?.task as Task) ?? null);
  }

  function handleDragEnd(event: DragEndEvent) {
    const task = event.active.data.current?.task as Task | undefined;
    const target = dropTarget(event);
    setActiveTask(null);
    setPreview(null);
    if (!task || !event.over) return;

    if (event.over.id === "tray") {
      if (task.planned_start) planTask({ task, planned_start: null });
      return;
    }
    if (!target) return;
    const start = parseISODate(target.isoDay);
    start.setMinutes(target.minutes);
    const plannedStart = toLocalDateTime(start);
    if (plannedStart !== task.planned_start) planTask({ task, planned_start: plannedStart });
  }

  const google = agenda?.google;
  const { taskColor } = useCalendarColors();

  return (
    <PlanningContext.Provider value={planTask}>
      <div className="calendar-view">
        <div className="main__header calendar-view__header">
          <div>
            <h1 className="main__title">Calendario</h1>
            <p className="main__subtitle calendar-view__range">{rangeTitle(mode, days)}</p>
          </div>
          <div className="calendar-view__controls">
            <div className="calendar-view__nav">
              <button type="button" className="btn btn--ghost" onClick={() => navigate({ fecha: addDays(anchor, -step) })} aria-label="Anterior">
                ‹
              </button>
              <button type="button" className="btn btn--ghost" onClick={() => navigate({ fecha: new Date() })}>
                Hoy
              </button>
              <button type="button" className="btn btn--ghost" onClick={() => navigate({ fecha: addDays(anchor, step) })} aria-label="Siguiente">
                ›
              </button>
            </div>
            <div className="calendar-view__modes" role="group" aria-label="Vista">
              <button
                type="button"
                className={`calendar-view__mode ${mode === "semana" ? "is-active" : ""}`}
                aria-pressed={mode === "semana"}
                onClick={() => navigate({ vista: "semana" })}
              >
                Semana
              </button>
              <button
                type="button"
                className={`calendar-view__mode ${mode === "dia" ? "is-active" : ""}`}
                aria-pressed={mode === "dia"}
                onClick={() => navigate({ vista: "dia" })}
              >
                Día
              </button>
            </div>
            <button type="button" className="btn" aria-expanded={trayOpen} aria-controls="por-colocar" onClick={toggleTray}>
              {trayOpen ? "Plegar tareas" : `Por colocar${placeableCount === undefined ? "" : ` · ${placeableCount}`}`}
            </button>
          </div>
        </div>

        {google && !google.connected && (
          <p className="calendar-view__note">
            Google Calendar no está conectado: solo ves tus tareas. <Link to="/ajustes">Conectar en Ajustes</Link>
          </p>
        )}
        {google?.error && <p className="calendar-view__note">No se pudieron cargar los eventos de Google. Se reintentará al volver a la pantalla.</p>}

        {google && google.failed_calendars.length > 0 && (
          <p className="calendar-view__note" role="status">
            Ahora mismo faltan los eventos de: {google.failed_calendars.join(", ")}. Google no ha respondido; el resto está completo.
          </p>
        )}
        {notice && (
          <p className="calendar-view__alert" role="alert">
            {notice}
            <button type="button" onClick={() => setNotice(null)} aria-label="Cerrar aviso">
              ×
            </button>
          </p>
        )}

        <DndContext
          sensors={sensors}
          collisionDetection={pointerWithin}
          autoScroll={AUTO_SCROLL}
          onDragStart={handleDragStart}
          onDragMove={(event) => setPreview(dropTarget(event))}
          onDragEnd={handleDragEnd}
          onDragCancel={() => {
            setActiveTask(null);
            setPreview(null);
          }}
        >
          <div className={`calendar-view__layout ${trayOpen ? "has-tray" : ""}`}>
            {isLoading || !agenda ? (
              <p className="calendar-view__loading">Cargando calendario...</p>
            ) : (
              <TimeGrid
                days={days}
                agenda={agenda}
                items={items}
                firstHour={firstHour}
                lastHour={lastHour}
                now={now}
                preview={preview}
                selectedTaskId={selectedTaskId}
                onSelect={onSelect}
                bodyRef={scrollToNow}
                onOpenDay={(day) => navigate({ vista: "dia", fecha: day })}
              />
            )}
            {trayOpen && <PlaceablePanel />}
          </div>

          <DragOverlay dropAnimation={null}>
            {activeTask && (
              <div
                className={fromTray ? "cal-tray-card" : "cal-block cal-block--overlay"}
                style={colorStyle(taskColor(activeTask))}
              >
                {preview && (
                  <span className="cal-overlay-time">
                    {formatClock(preview.minutes)}–{formatClock(preview.minutes + preview.duration)}
                  </span>
                )}
                {fromTray ? (
                  <PendingRowBody series={null} task={activeTask} />
                ) : (
                  <span className="cal-block__name">{activeTask.name}</span>
                )}
              </div>
            )}
          </DragOverlay>
        </DndContext>
      </div>
    </PlanningContext.Provider>
  );
}

export function CalendarView() {
  return (
    <CalendarColorsProvider>
      <CalendarScreen />
    </CalendarColorsProvider>
  );
}
