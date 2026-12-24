import { describe, expect, it } from "vitest";
import { splitLinks } from "./links";

const enlaces = (text: string) => splitLinks(text).flatMap((p) => (p.href ? [p.href] : []));

describe("splitLinks", () => {
  it("deja el texto entero, con los enlaces aparte", () => {
    const text = "Mira https://a.es/x?b=1, y\nwww.b.es.";
    expect(splitLinks(text)).toEqual([
      { text: "Mira " },
      { text: "https://a.es/x?b=1", href: "https://a.es/x?b=1" },
      { text: ", y\n" },
      { text: "www.b.es", href: "https://www.b.es" },
      { text: "." },
    ]);
  });

  it("respeta los paréntesis de la dirección y quita los de la frase", () => {
    expect(enlaces("(ver https://a.es/b)")).toEqual(["https://a.es/b"]);
    expect(enlaces("https://es.wikipedia.org/wiki/Mercurio_(planeta)")).toEqual([
      "https://es.wikipedia.org/wiki/Mercurio_(planeta)",
    ]);
  });

  it("no convierte otras cosas en enlaces", () => {
    expect(enlaces("javascript:alert(1) file:///etc a.es https:// www.")).toEqual([]);
    expect(splitLinks("")).toEqual([]);
  });
});
