// Geometria del calendario: rango horario visible, ajuste de minutos y como se
// montan los elementos que se solapan dentro de un dia.

import type { AgendaEvent, Task } from "../../api/types";
import { addDays, addMinutes, minutesSinceMidnight, parseDateTime } from "../../lib/dates";
import { DEFAULT_PLANNED_MINUTES } from "../../lib/planning";

export const SLOT_MINUTES = 30; // lineas de la rejilla
export const PX_PER_MINUTE = 1.2; // 5 min = 6 px: manejable con el raton
export const SLOT_HEIGHT = SLOT_MINUTES * PX_PER_MINUTE;
/** Al arrastrar y al estirar, la hora se ajusta de 5 en 5 minutos. */
export const SNAP_MINUTES = 5;
/** Por debajo no caben el nombre y la linea de datos. */
export const COMPACT_HEIGHT = 40;
export const MIN_DURATION = 5;
export const MAX_DURATION = 12 * 60;
export const DAY_MINUTES = 24 * 60;
/** Nada se dibuja mas bajo que esto, aunque dure menos: tiene que caber su nombre. */
const MIN_VISUAL_MINUTES = 15;
/** Alto que ocupan las primeras lineas de texto de un elemento. */
const LABEL_MINUTES = 30;
export const DEFAULT_FIRST_HOUR = 7;
export const DEFAULT_LAST_HOUR = 22;

export type GridItem =
  | { kind: "event"; key: string; start: Date; end: Date; event: AgendaEvent }
  | { kind: "block"; key: string; start: Date; end: Date; task: Task };

export interface PositionedItem {
  item: GridItem;
  top: number;
  height: number;
  /** En % del ancho del dia. */
  left: number;
  width: number;
  /** Parte del ancho propio (en %) en la que el nombre queda a la vista. */
  labelWidth: number;
  /** Mayor = mas encima. */
  z: number;
}

export function blockInterval(task: Task): { start: Date; end: Date } {
  const start = parseDateTime(task.planned_start!);
  return { start, end: addMinutes(start, task.planned_minutes ?? DEFAULT_PLANNED_MINUTES) };
}

export function timedItems(events: AgendaEvent[], blocks: Task[]): GridItem[] {
  const items: GridItem[] = [];
  for (const event of events) {
    if (event.all_day) continue;
    const start = parseDateTime(event.start);
    const end = event.end ? parseDateTime(event.end) : addMinutes(start, 30);
    items.push({ kind: "event", key: `event:${event.calendar_id}:${event.id}`, start, end, event });
  }
  for (const task of blocks) {
    if (!task.planned_start) continue;
    items.push({ kind: "block", key: `block:${task.id}`, task, ...blockInterval(task) });
  }
  return items;
}

/** Rango de horas visible: 7-22 por defecto, ampliado si algo cae fuera. */
export function visibleHours(items: GridItem[]): { first: number; last: number } {
  let first = DEFAULT_FIRST_HOUR;
  let last = DEFAULT_LAST_HOUR;
  for (const { start, end } of items) {
    first = Math.min(first, start.getHours());
    const endMinutes = end.getDate() !== start.getDate() ? 24 * 60 : minutesSinceMidnight(end);
    last = Math.max(last, Math.ceil(endMinutes / 60));
  }
  return { first, last: Math.min(last, 24) };
}

interface Placed {
  item: GridItem;
  start: number;
  end: number;
  /** Fin de lo que se dibuja, que puede ser mas alto de lo que dura. */
  visualEnd: number;
  duration: number;
  level: number;
}

const overlap = (a: Placed, b: Placed) => a.start < b.visualEnd && b.start < a.visualEnd;

/** De abajo arriba: lo mas largo primero; a igual duracion, lo que empieza
 * antes; y si no, siempre el mismo orden. */
function byDepth(a: Placed, b: Placed): number {
  return b.duration - a.duration || a.start - b.start || (a.item.key < b.item.key ? -1 : 1);
}

/** Elementos que se solapan en cadena, por grupos. */
function clusters(placed: Placed[]): Placed[][] {
  const groups: Placed[][] = [];
  let end = -1;
  for (const it of [...placed].sort((a, b) => a.start - b.start)) {
    if (it.start >= end) groups.push([]);
    groups[groups.length - 1].push(it);
    end = Math.max(end, it.visualEnd);
  }
  return groups;
}

/** Cuantos coinciden como mucho a la vez. */
function concurrency(group: Placed[]): number {
  return Math.max(...group.map((a) => group.filter((b) => b.start <= a.start && a.start < b.visualEnd).length));
}

/** Escalona un grupo: cada uno empieza mas a la derecha que lo que tiene debajo
 * y llega hasta el borde, de modo que de todos queda una franja a la vista. */
function placeCluster(group: Placed[]): { it: Placed; left: number; width: number; z: number }[] {
  const ordered = [...group].sort(byDepth);
  ordered.forEach((it, i) => {
    it.level = Math.max(0, ...ordered.slice(0, i).filter((b) => overlap(it, b)).map((b) => b.level + 1));
  });
  let levels = Math.max(...ordered.map((it) => it.level)) + 1;

  // Una cadena larga (A con B, B con C, C con D...) pide mas escalones que cosas
  // coinciden a la vez, y las franjas quedarian demasiado finas. Entonces cada
  // uno toma el primer escalon libre a su hora, y quien va encima se corta donde
  // empieza la franja de lo que tapa.
  const most = concurrency(group);
  const chained = levels > 3 && levels > most;
  if (chained) {
    levels = most;
    const free: number[] = [];
    for (const it of [...group].sort((a, b) => a.start - b.start || byDepth(a, b))) {
      let level = free.findIndex((end) => end <= it.start);
      if (level === -1) level = free.length;
      free[level] = it.visualEnd;
      it.level = level;
    }
  }

  // La de encima es la mas corta y la que menos alto tiene: se lleva algo mas de ancho.
  const step = levels === 1 ? 0 : levels === 2 ? 40 : levels === 3 ? 30 : 100 / levels;
  return ordered.map((it, z) => {
    const covered = ordered.slice(0, z).filter((b) => overlap(it, b) && b.level > it.level);
    const right = chained && covered.length ? Math.min(...covered.map((b) => b.level)) * step : 100;
    return { it, left: it.level * step, width: right - it.level * step, z };
  });
}

/** Elementos de un dia (recortados a ese dia), con su sitio y su profundidad. */
export function layoutDay(items: GridItem[], day: Date, firstHour: number): PositionedItem[] {
  const dayStart = new Date(day);
  dayStart.setHours(0, 0, 0, 0);
  const dayEnd = addDays(dayStart, 1);

  const placed: Placed[] = items
    .filter((it) => it.start < dayEnd && it.end > dayStart)
    .map((item) => {
      const start = item.start < dayStart ? 0 : minutesSinceMidnight(item.start);
      const end = item.end >= dayEnd ? DAY_MINUTES : minutesSinceMidnight(item.end);
      return {
        item,
        start,
        end,
        visualEnd: Math.max(end, start + MIN_VISUAL_MINUTES),
        duration: item.end.getTime() - item.start.getTime(),
        level: 0,
      };
    });

  return clusters(placed).flatMap((group) => {
    const boxes = placeCluster(group);
    return boxes.map(({ it, left, width, z }) => {
      const above = boxes.filter(
        (b) => b.z > z && b.left > left && b.it.start < it.start + LABEL_MINUTES && overlap(it, b.it),
      );
      const labelEnd = Math.min(left + width, ...above.map((b) => b.left));
      return {
        item: it.item,
        top: minutesToOffset(it.start, firstHour),
        height: (it.visualEnd - it.start) * PX_PER_MINUTE,
        left,
        width,
        labelWidth: ((labelEnd - left) / width) * 100,
        z: z + 1,
      };
    });
  });
}

export function minutesToOffset(minutes: number, firstHour: number): number {
  return (minutes - firstHour * 60) * PX_PER_MINUTE;
}

const snap = (minutes: number) => Math.round(minutes / SNAP_MINUTES) * SNAP_MINUTES;
const clamp = (value: number, min: number, max: number) => Math.min(Math.max(value, min), max);

/** Minuto del dia (de 5 en 5) para un desplazamiento en px dentro de la columna
 * de un dia, sin que lo que se suelta pase de medianoche. */
export function offsetToMinutes(offsetPx: number, firstHour: number, lastHour: number, duration: number): number {
  const latest = Math.min(lastHour * 60 - SNAP_MINUTES, DAY_MINUTES - duration);
  return clamp(snap(firstHour * 60 + offsetPx / PX_PER_MINUTE), firstHour * 60, latest);
}

/** Duracion al mover el borde inferior `deltaPx`: la hora de fin cae de 5 en 5
 * minutos, dentro de los limites y sin pasar de medianoche. */
export function resizedDuration(startMinutes: number, duration: number, deltaPx: number): number {
  const end = snap(startMinutes + duration + deltaPx / PX_PER_MINUTE);
  return clamp(end - startMinutes, MIN_DURATION, Math.min(MAX_DURATION, DAY_MINUTES - startMinutes));
}

/** "HH:MM" -> minutos del dia, o null si esta a medias. */
export function parseClock(text: string): number | null {
  const match = /^(\d{2}):(\d{2})/.exec(text);
  return match ? Number(match[1]) * 60 + Number(match[2]) : null;
}

export function formatClock(minutes: number): string {
  const wrapped = minutes % DAY_MINUTES;
  return `${String(Math.floor(wrapped / 60)).padStart(2, "0")}:${String(wrapped % 60).padStart(2, "0")}`;
}

/** Horas escritas a mano: al cambiar solo el inicio se conserva la duracion.
 * Devuelve lo que hay que guardar, o el motivo por el que no vale. */
export function editedTimes(
  current: { start: number; duration: number },
  startText: string,
  endText: string,
): { start: number; duration: number } | { error: string } {
  const start = parseClock(startText) ?? current.start;
  const typedEnd = parseClock(endText);
  const endChanged = typedEnd !== null && typedEnd !== (current.start + current.duration) % DAY_MINUTES;
  if (!endChanged) {
    if (start !== current.start && start + current.duration > DAY_MINUTES) {
      return { error: "Con esa hora de inicio pasaría de medianoche. Cambia también la de fin." };
    }
    return { start, duration: current.duration };
  }
  const end = typedEnd === 0 ? DAY_MINUTES : typedEnd;
  const duration = end - start;
  if (duration <= 0) return { error: "La hora de fin tiene que ser posterior a la de inicio." };
  if (duration < MIN_DURATION) return { error: `Tiene que durar al menos ${MIN_DURATION} minutos.` };
  if (duration > MAX_DURATION) return { error: "No puede durar más de 12 horas." };
  return { start, duration };
}

/** Dias (YYYY-MM-DD) que cubre un evento de todo el dia (end exclusivo). */
export function allDayCovers(event: AgendaEvent, isoDay: string): boolean {
  const end = event.end ?? event.start;
  return event.start <= isoDay && (isoDay < end || event.start === end);
}
