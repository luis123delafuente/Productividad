import type { Task } from "../api/types";
import { formatDayMonth, parseDateTime, parseISODate, toISODate } from "./dates";

export const OLD_DAYS = 60;
const DAY_MS = 86_400_000;

export function ageInDays(task: Task): number {
  return Math.floor((Date.now() - parseDateTime(task.created_at).getTime()) / DAY_MS);
}

export function dueLabel(task: Task): string | null {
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

/** Qué la tiene parada, en una línea. null = no está bloqueada. */
/** Ya ha pasado el día. */
export function isOverdue(task: Task): boolean {
  return task.due_date !== null && task.due_date < toISODate(new Date());
}

export function waitingLabel(task: Task): string | null {
  if (!task.blocked) return null;
  const parts: string[] = [];
  if (task.waiting_for) {
    parts.push(`Espera: ${task.waiting_for}`);
    if (task.waiting_on) parts.push(`de ${task.waiting_on}`);
    if (task.follow_up_date) parts.push(followUpLabel(task.follow_up_date));
  }
  if (task.blocked_by.length === 1) parts.push(`Espera a ${task.blocked_by[0].ref}, ${task.blocked_by[0].name}`);
  else if (task.blocked_by.length > 1) parts.push(`Espera a ${task.blocked_by.map((b) => b.ref).join(", ")}`);
  return parts.join(" · ");
}

function followUpLabel(date: string): string {
  return date <= toISODate(new Date()) ? "toca reclamarlo" : `reclamar el ${formatDayMonth(parseISODate(date))}`;
}

export interface SeriesRow {
  task: Task;
  /** Las demás de su serie en la misma lista, escondidas bajo esta. */
  rest: Task[];
  /** Es la primera de una serie que se puede plegar o desplegar. */
  head: boolean;
}

/** De cada serie deja solo la siguiente, en el sitio de la primera que aparezca.
 * Las desplegadas (`open`) salen enteras y por orden de número. */
export function foldSeries(tasks: Task[], open: ReadonlySet<string>): SeriesRow[] {
  const members = new Map<string, Task[]>();
  for (const task of tasks) {
    if (task.series) members.set(task.series.key, [...(members.get(task.series.key) ?? []), task]);
  }
  const rows: SeriesRow[] = [];
  const seen = new Set<string>();
  for (const task of tasks) {
    const key = task.series?.key;
    const family = key ? members.get(key)! : [task];
    if (!key || family.length === 1) {
      rows.push({ task, rest: [], head: false });
      continue;
    }
    if (seen.has(key)) continue;
    seen.add(key);
    const [first, ...rest] = [...family].sort((a, b) => a.series!.number - b.series!.number);
    if (open.has(key)) {
      rows.push({ task: first, rest: [], head: true }, ...rest.map((t) => ({ task: t, rest: [], head: false })));
    } else {
      rows.push({ task: first, rest, head: true });
    }
  }
  return rows;
}
