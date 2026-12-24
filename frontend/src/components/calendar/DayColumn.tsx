import { useState } from "react";
import { useDroppable } from "@dnd-kit/core";
import type { AgendaEvent } from "../../api/types";
import { formatTime, toISODate } from "../../lib/dates";
import { colorStyle, useCalendarColors } from "./colors";
import { GridSlot } from "./GridSlot";
import { PlannedBlock, type PopoverSide } from "./PlannedBlock";
import { COMPACT_HEIGHT, PX_PER_MINUTE, SLOT_HEIGHT, SLOT_MINUTES, minutesToOffset, type PositionedItem } from "./layout";

export interface DropPreview {
  isoDay: string;
  minutes: number;
  duration: number;
}

interface Props {
  day: Date;
  items: PositionedItem[];
  firstHour: number;
  lastHour: number;
  nowMinutes: number | null;
  preview: DropPreview | null;
  selectedTaskId: number | null;
  popoverSide: PopoverSide;
  onSelect: (taskId: number | null) => void;
}

interface EventBlockProps {
  event: AgendaEvent;
  pos: PositionedItem;
  front: boolean;
  onFront: (key: string) => void;
}

function EventBlock({ event, pos, front, onFront }: EventBlockProps) {
  const { start, end } = pos.item;
  const color = useCalendarColors().eventColor(event);
  const compact = pos.height < COMPACT_HEIGHT;
  const from = event.calendar_id === "primary" ? "" : ` · ${event.calendar_name}`;
  const label = `${event.summary} · ${formatTime(start)}–${formatTime(end)}${from}`;
  return (
    <GridSlot pos={pos} front={front} hasMeta={!compact} onFront={onFront}>
      <div
        className={`cal-event ${color ? "has-color" : ""} ${compact ? "is-compact" : ""}`}
        style={colorStyle(color)}
        title={label}
        role="group"
        aria-label={label}
        tabIndex={0}
      >
        <div className="cal-event__label">
          <span className="cal-event__name">{event.summary}</span>
          {!compact && (
            <span className="cal-event__meta">
              {formatTime(start)}–{formatTime(end)}
            </span>
          )}
        </div>
      </div>
    </GridSlot>
  );
}

export function DayColumn({
  day,
  items,
  firstHour,
  lastHour,
  nowMinutes,
  preview,
  selectedTaskId,
  popoverSide,
  onSelect,
}: Props) {
  const isoDay = toISODate(day);
  const { setNodeRef, isOver } = useDroppable({ id: `day:${isoDay}`, data: { isoDay } });
  const slots = ((lastHour - firstHour) * 60) / SLOT_MINUTES;
  const [frontKey, setFrontKey] = useState<string | null>(null);

  // Al frente sale lo que esta mas arriba en el reparto original bajo el
  // puntero, no lo que recibe el raton: si no, lo que sale al frente taparia a
  // lo que tiene encima y ya no se podria llegar a ello.
  function bringToFront(e: React.PointerEvent<HTMLDivElement>) {
    if (e.buttons !== 0) return; // arrastrando o estirando
    const box = e.currentTarget.getBoundingClientRect();
    const x = ((e.clientX - box.left) / box.width) * 100;
    const y = e.clientY - box.top;
    const under = items.filter(
      (p) => p.left <= x && x < p.left + p.width && p.top <= y && y < p.top + p.height,
    );
    setFrontKey(under.sort((a, b) => b.z - a.z)[0]?.item.key ?? null);
  }

  return (
    <div
      ref={setNodeRef}
      className={`cal-day ${isOver ? "is-over" : ""}`}
      style={{ height: slots * SLOT_HEIGHT }}
      onPointerMove={bringToFront}
      onPointerLeave={(e) => e.buttons === 0 && setFrontKey(null)}
    >
      {Array.from({ length: slots }, (_, i) => (
        <div key={i} className={`cal-day__slot ${i % 2 === 0 ? "is-hour" : ""}`} style={{ height: SLOT_HEIGHT }} />
      ))}

      {preview && preview.isoDay === isoDay && (
        <div
          className="cal-drop-preview"
          style={{ top: minutesToOffset(preview.minutes, firstHour), height: preview.duration * PX_PER_MINUTE }}
        />
      )}

      {items.map((pos) =>
        pos.item.kind === "event" ? (
          <EventBlock
            key={pos.item.key}
            event={pos.item.event}
            pos={pos}
            front={frontKey === pos.item.key}
            onFront={setFrontKey}
          />
        ) : (
          <PlannedBlock
            key={pos.item.key}
            task={pos.item.task}
            day={day}
            pos={pos}
            front={frontKey === pos.item.key}
            onFront={setFrontKey}
            selected={selectedTaskId === pos.item.task.id}
            popoverSide={popoverSide}
            onSelect={onSelect}
          />
        ),
      )}

      {nowMinutes !== null && nowMinutes >= firstHour * 60 && nowMinutes <= lastHour * 60 && (
        <div className="cal-now" style={{ top: minutesToOffset(nowMinutes, firstHour) }} />
      )}
    </div>
  );
}
