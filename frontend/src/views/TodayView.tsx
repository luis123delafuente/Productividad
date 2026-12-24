import { useEffect, useState } from "react";
import { DndContext, type DragEndEvent, PointerSensor, useSensor, useSensors } from "@dnd-kit/core";
import { arrayMove, SortableContext, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { usePending } from "../hooks/usePending";
import { useReorderToday, useToday } from "../hooks/useToday";
import { shortcutsPaused } from "../lib/keyboard";
import { TaskCard } from "../components/TaskCard";
import { PendingPanel } from "../components/PendingPanel";
import { TodayQuickAddForm } from "../components/TodayQuickAddForm";
import "./TodayView.css";

const PANEL_KEY = "hoy.pendientes";

export function TodayView() {
  const { data, isLoading } = useToday();
  const reorderToday = useReorderToday();
  const { data: pending } = usePending();
  // Plegadas para centrarse en el día; se despliegan para elegirlo y se recuerda la última elección.
  const [panelOpen, setPanelOpen] = useState(() => localStorage.getItem(PANEL_KEY) === "desplegado");
  const [focusSearch, setFocusSearch] = useState(false);
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 4 } }));

  function togglePanel(open: boolean, focus = false) {
    localStorage.setItem(PANEL_KEY, open ? "desplegado" : "plegado");
    setFocusSearch(focus);
    setPanelOpen(open);
  }

  // Con las pendientes plegadas, "/" las despliega y empieza a buscar.
  useEffect(() => {
    if (panelOpen) return;
    function handleSlash(e: KeyboardEvent) {
      if (e.key !== "/" || e.metaKey || e.ctrlKey || e.altKey || shortcutsPaused(e.target)) return;
      e.preventDefault();
      togglePanel(true, true);
    }
    window.addEventListener("keydown", handleSlash);
    return () => window.removeEventListener("keydown", handleSlash);
  }, [panelOpen]);

  const urgentCount = pending?.urgentes.length ?? 0;
  const pendingCount = pending ? urgentCount + pending.pendientes.length + pending.mas_adelante.length : null;

  function handleDragEnd(event: DragEndEvent) {
    const { active, over } = event;
    if (!over || !data || active.id === over.id) return;
    const ids = data.selected.map((t) => t.id);
    const oldIndex = ids.indexOf(Number(active.id));
    const newIndex = ids.indexOf(Number(over.id));
    if (oldIndex === -1 || newIndex === -1) return;
    reorderToday.mutate(arrayMove(ids, oldIndex, newIndex));
  }

  return (
    <div>
      <div className="main__header">
        <div>
          <h1 className="main__title">Hoy</h1>
          <p className="main__subtitle">Lo que tú decides que importa hoy. Nada más.</p>
        </div>
        <div className="today-header__side">
          {data && (
            <p className="today-organized" title="Días en los que has elegido, ordenado o planificado algo">
              Días organizados: {data.organized_days} de los últimos 10 laborables
            </p>
          )}
          <button
            type="button"
            className="btn"
            aria-expanded={panelOpen}
            aria-controls="pendientes"
            onClick={() => togglePanel(!panelOpen)}
          >
            {panelOpen ? "Plegar pendientes" : `Pendientes${pendingCount === null ? "" : ` · ${pendingCount}`}`}
            {!panelOpen && urgentCount > 0 && (
              <span className="today-header__urgent">
                {urgentCount} {urgentCount === 1 ? "urgente" : "urgentes"}
              </span>
            )}
          </button>
        </div>
      </div>

      <div className={`today-layout ${panelOpen ? "is-split" : ""}`}>
        <div className="today-layout__selected">
          <div className="today-layout__quick-add">
            <TodayQuickAddForm />
          </div>

          {isLoading && <p>Cargando...</p>}

          {data && data.selected.length === 0 && (
            <div className="empty-state">
              <p className="empty-state__title">Todavía no has elegido nada para hoy</p>
              <p>Elige de tus pendientes o añade una tarea rápida arriba.</p>
              {!panelOpen && (
                <button type="button" className="btn btn--primary today-empty__pick" onClick={() => togglePanel(true)}>
                  Elegir tareas
                </button>
              )}
            </div>
          )}

          {data && data.selected.length > 0 && (
            <DndContext sensors={sensors} onDragEnd={handleDragEnd}>
              <SortableContext items={data.selected.map((t) => t.id)} strategy={verticalListSortingStrategy}>
                <div>
                  {data.selected.map((task) => (
                    <TaskCard key={task.id} task={task} showChecklist showProjectTag />
                  ))}
                </div>
              </SortableContext>
            </DndContext>
          )}
        </div>
        {panelOpen && <PendingPanel focusSearch={focusSearch} />}
      </div>
    </div>
  );
}
