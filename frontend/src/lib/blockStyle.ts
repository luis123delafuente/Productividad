import type { CSSProperties } from "react";

/** Estilo que expone el color de un bloque al CSS como `--block-color` (o nada si no tiene). */
export function blockStyle(color: string | null | undefined): CSSProperties | undefined {
  return color ? ({ "--block-color": color } as CSSProperties) : undefined;
}
