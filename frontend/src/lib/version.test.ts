import { describe, expect, it } from "vitest";
import { buildId, hasNewVersion } from "./version";

const index = (js: string, css: string) =>
  `<script type="module" crossorigin src="/assets/${js}"></script><link rel="stylesheet" href="/assets/${css}">`;
const actual = buildId(index("index-A.js", "index-A.css"));

describe("versión nueva", () => {
  it("no avisa si se sirve la misma, aunque cambie el orden", () => {
    expect(hasNewVersion(actual, buildId('<link href="/assets/index-A.css"><script src="/assets/index-A.js">'))).toBe(false);
  });

  it("avisa si cambia el código o solo los estilos", () => {
    expect(hasNewVersion(actual, buildId(index("index-B.js", "index-A.css")))).toBe(true);
    expect(hasNewVersion(actual, buildId(index("index-A.js", "index-B.css")))).toBe(true);
  });

  it("no avisa en desarrollo, sin respuesta o con una que no es la app", () => {
    expect(buildId('<script type="module" src="/src/main.tsx"></script>')).toBeNull();
    expect(hasNewVersion(null, actual)).toBe(false);
    expect(hasNewVersion(actual, undefined)).toBe(false);
    expect(hasNewVersion(actual, buildId("Internal Server Error"))).toBe(false);
  });
});
