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
