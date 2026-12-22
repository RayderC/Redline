"use client";

import { useState } from "react";
import Modal from "./Modal";
import { useLoadedTrip } from "./TripContext";
import { ErrorLine, Field, fmtDay, noFill, useRun } from "./ui";
import type { EventItem } from "@/lib/types";

/** Adds or changes a plan on the timeline: "Leave at 7", "Pick up Sam". */
export default function EventEditor({ item, days, onClose }: { item: EventItem | { day: string }; days: string[]; onClose: () => void }) {
  const { act } = useLoadedTrip();
  const { run, err, busy } = useRun();
  const existing = "id" in item ? item : null;
  const [f, setF] = useState({ day: item.day, time: existing?.time ?? "", title: existing?.title ?? "", notes: existing?.notes ?? "" });
  async function save() {
    const ok = await run(() => act(existing ? "event.update" : "event.add", { ...(existing ? { id: existing.id } : {}), ...f }));
    if (ok) onClose();
  }
  return (
    <Modal title={existing ? "Edit plan" : "Add a plan"} onClose={onClose} footer={
      <div className="flex gap-2">
        {existing && <button className="btn btn-danger" onClick={async () => { if (confirm("Delete this?") && await run(() => act("event.delete", { id: existing.id }))) onClose(); }}>Delete</button>}
        <button className="btn btn-primary" disabled={busy || !f.title.trim()} onClick={save}>Save</button>
      </div>}>
      <div className="form-stack">
        <ErrorLine err={err} />
        <Field label="What's happening" htmlFor="ev-title"><input id="ev-title" className="form-input" {...noFill} autoFocus value={f.title} onChange={e => setF({ ...f, title: e.target.value })} placeholder="Leave town, pick up Sam, sunset at the lookout…" /></Field>
        <div className="form-row">
          <Field label="Day" htmlFor="ev-day">
            <select id="ev-day" className="form-select" value={f.day} onChange={e => setF({ ...f, day: e.target.value })}>
              {days.map(d => <option key={d} value={d}>{fmtDay(d)}</option>)}
            </select>
          </Field>
          <Field label="Time (optional)" htmlFor="ev-time"><input id="ev-time" type="time" className="form-input" value={f.time} onChange={e => setF({ ...f, time: e.target.value })} /></Field>
        </div>
        <Field label="Notes" htmlFor="ev-notes"><textarea id="ev-notes" className="form-textarea" rows={2} value={f.notes} onChange={e => setF({ ...f, notes: e.target.value })} /></Field>
      </div>
    </Modal>
  );
}
