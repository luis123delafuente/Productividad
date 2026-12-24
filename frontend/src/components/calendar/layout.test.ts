import { describe, expect, it } from "vitest";
import type { AgendaEvent, Task } from "../../api/types";
import {
  PX_PER_MINUTE,
  editedTimes,
  layoutDay,
  minutesToOffset,
  offsetToMinutes,
  resizedDuration,
  timedItems,
  type PositionedItem,
} from "./layout";

const DAY = new Date(2026, 9, 22);
const m = (clock: string) => Number(clock.slice(0, 2)) * 60 + Number(clock.slice(3));

function event(id: string, from: string, to: string): AgendaEvent {
  return {
    id, summary: id, start: `2026-10-22T${from}:00`, end: `2026-10-22T${to}:00`, all_day: false,
    calendar_id: "primary", calendar_name: "Principal", color: null,
  };
}

/** [nombre, desde, hasta] -> cajas por nombre. */
function lay(...spec: [string, string, string][]): Record<string, PositionedItem> {
  const boxes = layoutDay(timedItems(spec.map((s) => event(...s)), []), DAY, 7);
  return Object.fromEntries(boxes.map((b) => [b.item.key.split(":")[2], b]));
}

/** Menor ancho a la vista (% del dia) de una caja en cualquier punto de su altura. */
function leastVisible(box: PositionedItem, all: PositionedItem[]): number {
  let least = 100;
  for (let y = box.top + 0.5; y < box.top + box.height; y += 1) {
    const over = all.filter((o) => o.z > box.z && o.top <= y && y < o.top + o.height);
    let seen = 0;
    for (let x = box.left + 0.25; x < box.left + box.width; x += 0.5) {
      if (!over.some((o) => o.left <= x && x < o.left + o.width)) seen += 0.5;
    }
    least = Math.min(least, seen);
  }
  return least;
}

describe("arrastrar (CA4, CA7)", () => {
  it("5 minutos ocupan al menos 6 px", () => expect(5 * PX_PER_MINUTE).toBeGreaterThanOrEqual(6));

  it("se puede dejar a las 9:15 y se ajusta de 5 en 5", () => {
    const at = minutesToOffset(m("09:15"), 7);
    for (const wobble of [-2.9, 0, 2.9]) expect(offsetToMinutes(at + wobble, 7, 22, 60)).toBe(m("09:15"));
    expect(offsetToMinutes(at + 6, 7, 22, 60)).toBe(m("09:20"));
  });

  it("no se sale del día", () => {
    expect(offsetToMinutes(-500, 7, 22, 60)).toBe(m("07:00"));
    expect(offsetToMinutes(99999, 7, 22, 60)).toBe(m("21:55"));
    expect(offsetToMinutes(99999, 7, 24, 60)).toBe(m("23:00"));
  });
});

describe("estirar (CA5)", () => {
  it("la hora de fin cae de 5 en 5, también si empieza a una hora rara", () => {
    expect(resizedDuration(m("09:00"), 60, 31)).toBe(85);
    expect(resizedDuration(m("09:07"), 30, 0.1)).toBe(28); // fin 9:35
  });

  it("respeta 5 minutos, 12 horas y medianoche", () => {
    expect(resizedDuration(m("09:00"), 60, -5000)).toBe(5);
    expect(resizedDuration(m("09:00"), 60, 5000)).toBe(720);
    expect(resizedDuration(m("22:30"), 60, 5000)).toBe(90);
  });
});

describe("horas escritas a mano (CA6)", () => {
  const now = { start: m("09:00"), duration: 60 };

  it("al minuto, y mover el inicio conserva la duración", () => {
    expect(editedTimes(now, "09:07", "10:00")).toEqual({ start: m("09:07"), duration: 60 });
    expect(editedTimes(now, "09:00", "10:23")).toEqual({ start: m("09:00"), duration: 83 });
    expect(editedTimes(now, "09:15", "09:45")).toEqual({ start: m("09:15"), duration: 30 });
  });

  it("explica lo que no vale", () => {
    expect(editedTimes(now, "09:00", "08:30")).toHaveProperty("error");
    expect(editedTimes(now, "09:00", "09:00")).toHaveProperty("error");
    expect(editedTimes(now, "09:00", "09:03")).toHaveProperty("error");
    expect(editedTimes(now, "09:00", "21:30")).toHaveProperty("error");
    expect(editedTimes(now, "23:30", "10:00")).toHaveProperty("error");
  });

  it("a medias no cambia nada, y las 00:00 de fin son medianoche", () => {
    expect(editedTimes(now, "", "")).toEqual(now);
    expect(editedTimes({ start: m("22:00"), duration: 60 }, "22:00", "00:00")).toEqual({ start: m("22:00"), duration: 120 });
  });
});

describe("solapes (CA9, CA10)", () => {
  it("lo que no coincide ocupa todo el ancho", () => {
    const { a, b } = lay(["a", "09:00", "10:00"], ["b", "10:00", "11:00"]);
    expect([a.left, a.width, a.labelWidth, b.left, b.width]).toEqual([0, 100, 100, 0, 100]);
  });

  it("debajo y a todo el ancho lo que más dura; encima y a la derecha lo que menos", () => {
    const { larga, corta } = lay(["corta", "09:30", "10:00"], ["larga", "09:00", "12:00"]);
    expect([larga.left, larga.width]).toEqual([0, 100]);
    expect(corta.left).toBeGreaterThan(0);
    expect(corta.left + corta.width).toBe(100);
    expect(corta.z).toBeGreaterThan(larga.z);
  });

  it("a igual duración, encima la que empieza más tarde", () => {
    const { a, b } = lay(["b", "09:00", "10:00"], ["a", "09:30", "10:30"]);
    expect(a.z).toBeGreaterThan(b.z);
  });

  it("si coinciden del todo, siempre el mismo orden", () => {
    const one = lay(["a", "09:00", "10:00"], ["b", "09:00", "10:00"]);
    const two = lay(["b", "09:00", "10:00"], ["a", "09:00", "10:00"]);
    expect(one.a.z < one.b.z).toBe(two.a.z < two.b.z);
  });

  it("dos cortas seguidas sobre una larga usan el mismo escalón", () => {
    const { b, c } = lay(["a", "09:00", "13:00"], ["b", "09:00", "10:00"], ["c", "10:00", "10:30"]);
    expect(b.left).toBe(c.left);
  });

  it("el nombre se queda en la franja a la vista solo si algo tapa su principio", () => {
    expect(lay(["a", "09:00", "12:00"], ["b", "09:00", "10:00"]).a.labelWidth).toBe(40);
    expect(lay(["a", "09:00", "12:00"], ["b", "11:00", "12:00"]).a.labelWidth).toBe(100);
  });

  it("una de 5 minutos se dibuja más alta y no tapa a la siguiente", () => {
    const { a, b } = lay(["a", "09:00", "09:05"], ["b", "09:05", "10:05"]);
    expect(a.height).toBeCloseTo(18);
    expect(leastVisible(b, [a, b])).toBeGreaterThanOrEqual(30);
  });

  it("una cadena larga de solapes de dos en dos no estrecha las franjas", () => {
    const boxes = Object.values(
      lay(["a", "09:00", "12:00"], ["b", "11:00", "13:30"], ["c", "13:00", "15:00"], ["d", "14:30", "15:30"], ["e", "15:15", "15:45"]),
    );
    for (const box of boxes) expect(leastVisible(box, boxes)).toBeGreaterThanOrEqual(30);
  });

  it("con 2 o 3 a la vez, de cada una se ve al menos un 30 % en toda su altura", () => {
    let seed = 7;
    const random = (n: number) => (seed = (seed * 16807) % 2147483647) % n;
    const clock = (min: number) => `${String(Math.floor(min / 60)).padStart(2, "0")}:${String(min % 60).padStart(2, "0")}`;
    let checked = 0;
    for (let round = 0; round < 1500; round++) {
      const spec = Array.from({ length: 2 + random(6) }, (_, i): [string, string, string] => {
        const start = 480 + random(90) * 5;
        return [`e${i}`, clock(start), clock(start + 5 + random(40) * 5)];
      });
      const boxes = Object.values(lay(...spec));
      const most = Math.max(...boxes.map((a) => boxes.filter((b) => b.top <= a.top && a.top < b.top + b.height).length));
      if (most > 3) continue;
      checked++;
      for (const box of boxes) {
        expect(leastVisible(box, boxes), JSON.stringify(spec)).toBeGreaterThanOrEqual(30);
        expect((box.labelWidth * box.width) / 100).toBeGreaterThanOrEqual(30);
        expect(box.left + box.width).toBeLessThanOrEqual(100.001);
      }
    }
    expect(checked).toBeGreaterThan(300);
  });
});

it("las tareas y los eventos se mezclan por igual", () => {
  const task = { id: 1, planned_start: "2026-10-22T09:15:00", planned_minutes: 30 } as Task;
  const boxes = layoutDay(timedItems([event("larga", "09:00", "12:00")], [task]), DAY, 7);
  expect(boxes.map((b) => b.item.key)).toEqual(["event:primary:larga", "block:1"]);
});
