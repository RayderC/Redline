"use client";

import { useState } from "react";
import Modal from "./Modal";
import PlaceSearch from "./PlaceSearch";
import { useLoadedTrip } from "./TripContext";
import { ErrorLine, Field, noFill, useRun } from "./ui";
import { STOP_KINDS, type Idea, type StopKind } from "@/lib/types";

/** Adds or changes an idea. Anyone on the trip can. */
export default function IdeaEditor({ idea, onClose }: { idea: Idea | null; onClose: () => void }) {
  const { state, act } = useLoadedTrip();
  const { run, err, busy } = useRun();
  const [f, setF] = useState({
    title: idea?.title ?? "", notes: idea?.notes ?? "", url: idea?.url ?? "", kind: (idea?.kind ?? "sight") as StopKind,
    lat: idea?.lat ?? null as number | null, lng: idea?.lng ?? null as number | null, address: idea?.address ?? "",
  });
  const last = state.stops[state.stops.length - 1];
  async function save() {
    if (await run(() => act(idea ? "idea.update" : "idea.add", { ...(idea ? { id: idea.id } : {}), ...f }))) onClose();
  }
  return (
    <Modal title={idea ? "Edit idea" : "Add an idea"} onClose={onClose} footer={<button className="btn btn-primary" disabled={busy || !f.title.trim()} onClick={save}>Save</button>}>
      <div className="form-stack">
        <ErrorLine err={err} />
        <Field label="Where" hint={f.lat != null ? (f.address || "Place picked") : "Search to put it on the map (needed to add it to the route)."}>
          <PlaceSearch near={last ? { lat: last.lat, lng: last.lng } : null} onPick={p => setF(prev => ({ ...prev, title: prev.title || p.name, lat: p.lat, lng: p.lng, address: p.address, kind: (p.kind as StopKind) || prev.kind }))} />
        </Field>
        <Field label="Idea" htmlFor="id-title"><input id="id-title" className="form-input" {...noFill} value={f.title} onChange={e => setF({ ...f, title: e.target.value })} placeholder="Swim at the falls" /></Field>
        <Field label="Kind">
          <div className="chip-wrap">{STOP_KINDS.filter(k => k.id !== "start" && k.id !== "end").map(k => <button key={k.id} type="button" className={`filter-chip${f.kind === k.id ? " filter-chip--active" : ""}`} onClick={() => setF({ ...f, kind: k.id })}>{k.emoji} {k.label}</button>)}</div>
        </Field>
        <Field label="Why / notes" htmlFor="id-notes"><textarea id="id-notes" className="form-textarea" rows={3} value={f.notes} onChange={e => setF({ ...f, notes: e.target.value })} /></Field>
        <Field label="Link" htmlFor="id-url"><input id="id-url" className="form-input" {...noFill} value={f.url} onChange={e => setF({ ...f, url: e.target.value })} placeholder="https://" /></Field>
      </div>
    </Modal>
  );
}
