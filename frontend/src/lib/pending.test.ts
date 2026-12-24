import { describe, expect, it } from "vitest";
import type { Project, Task } from "../api/types";
import { toISODate } from "./dates";
import { foldSeries, waitingLabel } from "./pending";
import { activityLabel, openSummary } from "./projects";

function task(name: string, extra: Partial<Task> = {}): Task {
  return { name, blocked: false, blocked_by: [], series: null, waiting_for: null, ...extra } as Task;
}

const clase = (n: number, key = "1:clase") => task(`Clase ${n}`, { series: { key, number: n, done: 0, total: 4 } });
const CERRADAS = new Set<string>();

describe("foldSeries", () => {
  const lista = [task("a"), clase(10), clase(2), task("b"), clase(3)];
  const nombres = (abiertas: ReadonlySet<string>) => foldSeries(lista, abiertas).map((r) => r.task.name);

  it("deja la de número más bajo, en el sitio de la primera, con las demás detrás", () => {
    expect(nombres(CERRADAS)).toEqual(["a", "Clase 2", "b"]);
    const fila = foldSeries(lista, CERRADAS)[1];
    expect(fila.head).toBe(true);
    expect(fila.rest.map((t) => t.name)).toEqual(["Clase 3", "Clase 10"]);
  });

  it("desplegada sale entera, por número y sin repetir", () => {
    expect(nombres(new Set(["1:clase"]))).toEqual(["a", "Clase 2", "Clase 3", "Clase 10", "b"]);
  });

  it("no mezcla proyectos ni pliega una serie con una sola tarea en la lista", () => {
    const filas = foldSeries([clase(1), clase(1, "2:clase"), clase(2)], CERRADAS);
    expect(filas.map((r) => [r.task.series!.key, r.head, r.rest.length])).toEqual([
      ["1:clase", true, 1],
      ["2:clase", false, 0],
    ]);
  });
});

describe("waitingLabel", () => {
  it("dice qué, de quién y cuándo, o de qué tareas depende", () => {
    const espera = { blocked: true, waiting_for: "el catálogo", waiting_on: "Ana" };
    expect(waitingLabel(task("t"))).toBeNull();
    expect(waitingLabel(task("t", espera))).toBe("Espera: el catálogo · de Ana");
    expect(waitingLabel(task("t", { ...espera, follow_up_date: toISODate(new Date()) }))).toContain("toca reclamarlo");
    expect(waitingLabel(task("t", { ...espera, follow_up_date: "2099-01-08" }))).toContain("reclamar el");
    const una = { ref: "T1", name: "Datos" };
    expect(waitingLabel(task("t", { blocked: true, blocked_by: [una] }))).toBe("Espera a T1, Datos");
    expect(waitingLabel(task("t", { blocked: true, blocked_by: [una, { ref: "T2", name: "x" }] }))).toBe("Espera a T1, T2");
  });
});

describe("resumen de proyectos", () => {
  const p = (extra: Partial<Project>) => ({ task_count: 0, blocked_count: 0, overdue_count: 0, ...extra }) as Project;

  it("suma y calla lo que es cero", () => {
    expect(openSummary([p({ task_count: 2, blocked_count: 1 }), p({ task_count: 1 })])).toBe("3 abiertas · 1 bloqueada");
    expect(openSummary([p({})])).toBe("");
  });

  it("cuenta días de calendario, no de 24 horas", () => {
    const now = new Date(2026, 11, 24, 0, 5);
    expect(activityLabel(p({ last_activity_at: "2026-12-23T23:55:00" }), now)).toBe("ayer");
    expect(activityLabel(p({ last_activity_at: "2026-12-10T08:00:00" }), now)).toBe("hace 14 días");
    expect(activityLabel(p({ last_activity_at: null }), now)).toBeNull();
  });
});
