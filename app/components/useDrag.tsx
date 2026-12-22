"use client";

import { useCallback, useEffect, useRef, useState } from "react";

export interface DragItem { kind: "stop" | "event" | "idea"; id: number; label: string }
/** Where something was dropped: next to a stop, or in a day ("" is the "no day" folder). */
export type DropSpot = { type: "stop"; id: number; after: boolean } | { type: "day"; day: string };

const spotKey = (s: DropSpot | null) => (!s ? "" : s.type === "stop" ? `stop:${s.id}:${s.after ? "after" : "before"}` : `day:${s.day}`);

/** The nearest thing that scrolls: the side panel on a computer, the page on a phone. */
function scrollerOf(el: Element | null): Element {
  for (let e = el?.parentElement; e && e !== document.body; e = e.parentElement) {
    if (e.scrollHeight > e.clientHeight + 4 && /(auto|scroll)/.test(getComputedStyle(e).overflowY)) return e;
  }
  return document.scrollingElement ?? document.documentElement;
}

/**
 * Dragging that works the same with a mouse and a finger (the browser's own drag and drop doesn't on phones).
 * Put `handle(item)` on a grip, and data-drop="stop:<id>" or data-drop="day:<YYYY-MM-DD>" on the places to drop.
 */
export function useDrag(onDrop: (item: DragItem, spot: DropSpot) => void) {
  const [drag, setDrag] = useState<{ item: DragItem; x: number; y: number } | null>(null);
  const [over, setOver] = useState("");
  const drop = useRef(onDrop);
  useEffect(() => { drop.current = onDrop; });
  const stop = useRef<(() => void) | null>(null);
  useEffect(() => () => stop.current?.(), []);

  const start = useCallback((e: React.PointerEvent, item: DragItem) => {
    if (e.button !== 0 || stop.current) return;
    e.preventDefault();
    const scroller = scrollerOf(e.currentTarget);
    const page = scroller === (document.scrollingElement ?? document.documentElement);
    let x = e.clientX, y = e.clientY, spot: DropSpot | null = null, frame = 0;
    const pointer = e.pointerId;

    const look = () => {
      const el = document.elementFromPoint(x, y)?.closest<HTMLElement>("[data-drop]");
      const [type, ...rest] = (el?.dataset.drop ?? "").split(":");
      if (el && type === "stop") {
        const id = Number(rest[0]), box = el.getBoundingClientRect();
        spot = item.kind === "stop" && item.id === id ? null : { type, id, after: y > box.top + box.height / 2 };
      } else spot = el && type === "day" ? { type, day: rest.join(":") } : null;
      setOver(spotKey(spot));
    };
    // Near the top or bottom edge, the list scrolls along.
    let last = performance.now();
    const tick = (now: number) => {
      const step = Math.min(60, (now - last) * 0.6);
      last = now;
      const box = page ? { top: 0, bottom: window.innerHeight - 64 } : scroller.getBoundingClientRect();
      const by = y < box.top + 60 ? -step : y > box.bottom - 60 ? step : 0;
      if (by) { scroller.scrollBy({ top: by, behavior: "instant" }); look(); }
      frame = requestAnimationFrame(tick);
    };
    const move = (ev: PointerEvent) => { if (ev.pointerId !== pointer) return; x = ev.clientX; y = ev.clientY; setDrag({ item, x, y }); look(); };
    const end = () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", cancel);
      window.removeEventListener("keydown", key);
      document.body.classList.remove("dragging");
      stop.current = null;
      setDrag(null); setOver("");
    };
    const up = (ev: PointerEvent) => { if (ev.pointerId !== pointer) return; const s = spot; end(); if (s) drop.current(item, s); };
    const cancel = (ev: PointerEvent) => { if (ev.pointerId === pointer) end(); };
    const key = (ev: KeyboardEvent) => { if (ev.key === "Escape") end(); };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", cancel);
    window.addEventListener("keydown", key);
    document.body.classList.add("dragging");
    stop.current = end;
    setDrag({ item, x, y });
    frame = requestAnimationFrame(tick);
  }, []);

  const handle = (item: DragItem) => ({ onPointerDown: (e: React.PointerEvent) => start(e, item), className: "drag-grip", title: "Drag to another spot or day" });
  const ghost = drag && <div className="drag-ghost" style={{ left: drag.x, top: drag.y }}>{drag.item.label}</div>;
  return { handle, ghost, over, dragging: drag?.item ?? null };
}
