import { useCategories } from "../hooks/useCategories";
import { useActiveProjects } from "../hooks/useProjects";

/** Desplegable con los proyectos activos, por bloque. Con `current` enseña dónde está la tarea ahora. */
export function ProjectPicker({
  label,
  onPick,
  current = null,
  disabled = false,
}: {
  label: string;
  onPick: (projectId: number) => void;
  current?: { id: number; name: string } | null;
  disabled?: boolean;
}) {
  const { data: categories } = useCategories();
  const { data: projects } = useActiveProjects();

  return (
    <select
      className="project-picker"
      aria-label={label}
      disabled={disabled}
      value={current?.id ?? ""}
      onChange={(e) => onPick(Number(e.target.value))}
      // Elegir con flechas no debe mover el foco por la lista.
      onKeyDown={(e) => e.stopPropagation()}
    >
      <option value="" disabled>
        Llevar a…
      </option>
      {/* Archivado, o la lista aún no ha llegado. */}
      {current && !projects?.some((p) => p.id === current.id) && <option value={current.id}>{current.name}</option>}
      {categories?.map((category) => {
        const own = projects?.filter((p) => p.category_id === category.id) ?? [];
        return own.length === 0 ? null : (
          <optgroup key={category.id} label={category.name}>
            {own.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </optgroup>
        );
      })}
    </select>
  );
}
