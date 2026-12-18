// Live edits: every change to a trip bumps its version, and open pages hear about it over /api/live
// (Server-Sent Events) and reload the trip. The server is one process, so an in-memory emitter is enough.
import { EventEmitter } from "events";

const g = globalThis as unknown as { __redlineLive?: { bus: EventEmitter; versions: Map<number, number> } };
const live = g.__redlineLive ?? (g.__redlineLive = { bus: new EventEmitter(), versions: new Map() });
live.bus.setMaxListeners(500);

/** Starts at the time the server started, so a restart never looks like "no change" to an open page. */
export function versionOf(tripId: number): number {
  let v = live.versions.get(tripId);
  if (v == null) { v = Date.now(); live.versions.set(tripId, v); }
  return v;
}

export function bump(tripId: number): number {
  const v = Math.max(versionOf(tripId) + 1, Date.now());
  live.versions.set(tripId, v);
  live.bus.emit("change", tripId, v);
  return v;
}

export function onChange(fn: (tripId: number, version: number) => void): () => void {
  live.bus.on("change", fn);
  return () => { live.bus.off("change", fn); };
}
