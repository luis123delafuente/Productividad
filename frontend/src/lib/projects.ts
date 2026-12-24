import type { Project } from "../api/types";
import { parseDateTime, parseISODate, toISODate } from "./dates";

const DAY_MS = 86_400_000;

function count(n: number, one: string, many: string): string[] {
  return n === 0 ? [] : [`${n} ${n === 1 ? one : many}`];
}

/** «3 abiertas · 1 bloqueada». Lo que es cero no se dice. */
export function openSummary(projects: Project[]): string {
  const sum = (key: "task_count" | "blocked_count" | "overdue_count") => projects.reduce((n, p) => n + p[key], 0);
  return [
    ...count(sum("task_count"), "abierta", "abiertas"),
    ...count(sum("blocked_count"), "bloqueada", "bloqueadas"),
    ...count(sum("overdue_count"), "vencida", "vencidas"),
  ].join(" · ");
}

/** Días de calendario desde la última actividad, en palabras. */
export function activityLabel(project: Project, now = new Date()): string | null {
  if (!project.last_activity_at) return null;
  const last = parseISODate(toISODate(parseDateTime(project.last_activity_at)));
  const days = Math.round((parseISODate(toISODate(now)).getTime() - last.getTime()) / DAY_MS);
  if (days <= 0) return "hoy";
  return days === 1 ? "ayer" : `hace ${days} días`;
}
