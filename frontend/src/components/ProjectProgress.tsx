import type { Project } from "../api/types";
import { activityLabel, openSummary } from "../lib/projects";
import "./ProjectProgress.css";

/** Barra de progreso y una línea con lo que queda, igual en el bloque y en el proyecto. */
export function ProjectProgress({ project }: { project: Project }) {
  const { progress_done: done, progress_total: total } = project;
  if (total === 0) return <p className="project-progress__line">Sin tareas todavía</p>;

  const summary = [openSummary([project]) || "Nada abierto", activityLabel(project)].filter(Boolean).join(" · ");
  return (
    <div className="project-progress">
      <div className="project-progress__top">
        <progress max={total} value={done} aria-label={`Progreso de ${project.name}`} />
        <span title={project.has_plan ? "Tareas del plan del repo" : "Todas sus tareas, archivadas incluidas"}>
          {done} de {total}
        </span>
      </div>
      <p className="project-progress__line">
        {summary}
        {project.stalled && <span className="project-progress__stalled">parado</span>}
      </p>
    </div>
  );
}
