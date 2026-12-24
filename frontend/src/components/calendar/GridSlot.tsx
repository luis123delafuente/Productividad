import type { ReactNode } from "react";
import type { PositionedItem } from "./layout";

const LINE_HEIGHT = 16;

interface Props {
  pos: PositionedItem;
  /** Alto mientras se estira; si no, el suyo. */
  height?: number;
  front: boolean;
  selected?: boolean;
  /** Hay linea de datos debajo del nombre. */
  hasMeta: boolean;
  onFront: (key: string) => void;
  children: ReactNode;
}

/** Hueco de un evento o de una tarea en la rejilla. Lo que tiene debajo asoma
 * por la izquierda; al frente, se ve entero. */
export function GridSlot({ pos, height = pos.height, front, selected = false, hasMeta, onFront, children }: Props) {
  const lines = Math.max(1, Math.floor((height - (hasMeta ? 8 : 3)) / LINE_HEIGHT) - (hasMeta ? 1 : 0));
  return (
    <div
      className={`cal-item-slot ${front ? "is-front" : ""} ${selected ? "is-selected" : ""}`}
      style={
        {
          top: pos.top,
          height,
          left: `${pos.left}%`,
          width: `${pos.width}%`,
          zIndex: front || selected ? undefined : pos.z,
          "--label-width": front || selected ? "100%" : `${pos.labelWidth}%`,
          "--name-lines": lines,
        } as React.CSSProperties
      }
      onFocus={() => onFront(pos.item.key)}
    >
      {children}
    </div>
  );
}
