import { DndContext, type DragEndEvent, PointerSensor, useSensor, useSensors } from "@dnd-kit/core";
import { arrayMove, SortableContext, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { useReorderToday, useToday } from "../hooks/useToday";
import { TaskCard } from "../components/TaskCard";
import { PendingPanel } from "../components/PendingPanel";
import { TodayQuickAddForm } from "../components/TodayQuickAddForm";
import "./TodayView.css";

export function TodayView() {
  const { data, isLoading } = useToday();
  const reorderToday = useReorderToday();
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 4 } }));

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
        {data && (
          <p className="today-organized" title="Días en los que has elegido, ordenado o planificado algo">
            Días organizados: {data.organized_days} de los últimos 10 laborables
          </p>
        )}
      </div>

      <div className="today-layout">
        <div className="today-layout__selected">
          <div className="today-layout__quick-add">
            <TodayQuickAddForm />
          </div>

          {isLoading && <p>Cargando...</p>}

          {data && data.selected.length === 0 && (
            <div className="empty-state">
              <p className="empty-state__title">Todavía no has elegido nada para hoy</p>
              <p>Elige de tus pendientes o añade una tarea rápida arriba.</p>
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
        <PendingPanel />
      </div>
    </div>
  );
}
