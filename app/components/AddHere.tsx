"use client";

import { useState } from "react";
import Icon from "./Icon";
import PlaceSearch, { type Place } from "./PlaceSearch";
import { useLoadedTrip } from "./TripContext";
import { ErrorLine, useRun } from "./ui";
import { STOP_KINDS, type Stop } from "@/lib/types";

/** The + between two stops: search right there, and the new stop goes in that spot, on that day. */
export default function AddHere({ before, after, day, onAdded, label }: {
  /** The stop it goes in front of, or else the one it goes behind. */
  before?: Stop; after?: Stop; day: string | null; onAdded: (id: number) => void; label: string;
}) {
  const { state, act } = useLoadedTrip();
  const { run, err, busy } = useRun();
  const [open, setOpen] = useState(false);
  const by = after ?? before;

  const add = (p: Place) => run(async () => {
    // Looked up now, in case someone moved things while the search was open.
    const at = state.stops.findIndex(s => s.id === (before ?? after)?.id);
    if (at < 0) throw new Error("That stop just got removed. Try another spot.");
    const out = await act("stop.add", {
      name: p.name, address: p.address, lat: p.lat, lng: p.lng, kind: STOP_KINDS.some(k => k.id === p.kind) ? p.kind : "stop",
      index: before ? at : at + 1, day,
    });
    setOpen(false);
    if (out.id) onAdded(out.id);
  });

  if (!open) return <button type="button" className="add-here" onClick={() => setOpen(true)} title={label} aria-label={label}><Icon name="plus" size={13} /></button>;
  return (
    <div className="add-here-box" onKeyDown={e => { if (e.key === "Escape") setOpen(false); }}>
      <div className="add-here-row">
        <PlaceSearch autoFocus onPick={add} near={by ? { lat: by.lat, lng: by.lng } : null} placeholder={busy ? "Adding…" : "Add a stop here…"} />
        <button type="button" className="btn btn-ghost btn-sm" aria-label="Cancel" onClick={() => setOpen(false)}><Icon name="close" size={14} /></button>
      </div>
      <ErrorLine err={err} />
    </div>
  );
}
