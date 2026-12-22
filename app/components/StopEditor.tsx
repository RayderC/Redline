"use client";

import { useState } from "react";
import Modal from "./Modal";
import PlaceSearch from "./PlaceSearch";
import { useLoadedTrip } from "./TripContext";
import { ErrorLine, Field, fmtDay, noFill, useRun } from "./ui";
import { daysBetween } from "@/lib/calc";
import { isFun, STOP_KINDS, type Stop } from "@/lib/types";

/** Everything about one stop: name, kind, day and times, nights, notes, link, and moving it. */
export default function StopEditor({ stop, onClose }: { stop: Stop; onClose: () => void }) {
  const { state, act } = useLoadedTrip();
  const { run, err, busy } = useRun();
  const [f, setF] = useState({ ...stop, notes: stop.notes ?? "", url: stop.url ?? "" });
  const set = (k: keyof Stop, v: unknown) => setF(prev => ({ ...prev, [k]: v }));
  const now = state.stops.findIndex(s => s.id === stop.id) + 1;
  const [number, setNumber] = useState<number | null>(null);
  const setDay = (day: string | null) => { setNumber(null); set("day", day); };
  // Taking another stop's place also takes its day, so the days stay in driving order.
  const pickNumber = (n: number) => { setNumber(n === now ? null : n); set("day", n === now ? stop.day : state.stops[n - 1].day); };
  const days = daysBetween(state.trip.start_date, state.trip.end_date);

  async function save() {
    const ok = await run(() => act("stop.update", {
      id: stop.id, name: f.name, kind: f.kind, address: f.address, lat: f.lat, lng: f.lng, day: f.day || null,
      arrive_time: f.arrive_time, depart_time: f.depart_time, nights: f.nights || 0, notes: f.notes, url: f.url,
      ...(f.fun !== stop.fun ? { fun: f.fun } : {}),
      ...(number != null ? { number } : {}),
    }));
    if (ok) onClose();
  }

  return (
    <Modal title="Edit stop" onClose={onClose} footer={<button className="btn btn-primary" disabled={busy || !f.name.trim()} onClick={save}>{busy ? "Saving…" : "Save"}</button>}>
      <div className="form-stack">
        <ErrorLine err={err} />
        <Field label="Name" htmlFor="st-name"><input id="st-name" className="form-input" {...noFill} value={f.name} onChange={e => set("name", e.target.value)} /></Field>
        <Field label="Kind of stop">
          <div className="chip-wrap">
            {STOP_KINDS.map(k => (
              <button key={k.id} type="button" className={`filter-chip${f.kind === k.id ? " filter-chip--active" : ""}`} onClick={() => set("kind", k.id)}>{k.emoji} {k.label}</button>
            ))}
          </div>
        </Field>
        <label className="check-row"><input type="checkbox" checked={isFun(f)} onChange={e => set("fun", e.target.checked ? 1 : 0)} /> Show on the Activities page</label>
        {state.stops.length > 1 && (
          <Field label="Stop number" htmlFor="st-num" hint={number != null && f.day !== stop.day ? `This also moves it to ${f.day ? fmtDay(f.day) : "“No day yet”"}.` : undefined}>
            <select id="st-num" className="form-select" value={number ?? now} onChange={e => pickNumber(Number(e.target.value))}>
              {state.stops.map((s, i) => <option key={s.id} value={i + 1}>{i + 1}{i + 1 === now ? " (now)" : `, where ${s.name} is`}</option>)}
            </select>
          </Field>
        )}
        <div className="form-row">
          <Field label="Day" htmlFor="st-day">
            {days.length ? (
              <select id="st-day" className="form-select" value={f.day ?? ""} onChange={e => setDay(e.target.value || null)}>
                <option value="">Not set</option>
                {days.map((d, i) => <option key={d} value={d}>Day {i + 1}: {fmtDay(d)}</option>)}
                {f.day && !days.includes(f.day) && <option value={f.day}>{fmtDay(f.day)}</option>}
              </select>
            ) : <input id="st-day" type="date" className="form-input" value={f.day ?? ""} onChange={e => setDay(e.target.value || null)} />}
          </Field>
          <Field label="Nights here" htmlFor="st-nights"><input id="st-nights" type="number" min={0} max={60} className="form-input" value={f.nights} onChange={e => set("nights", Number(e.target.value))} /></Field>
        </div>
        <div className="form-row">
          <Field label="Arrive" htmlFor="st-arr"><input id="st-arr" type="time" className="form-input" value={f.arrive_time} onChange={e => set("arrive_time", e.target.value)} /></Field>
          <Field label="Leave" htmlFor="st-dep"><input id="st-dep" type="time" className="form-input" value={f.depart_time} onChange={e => set("depart_time", e.target.value)} /></Field>
        </div>
        <Field label="Notes" htmlFor="st-notes"><textarea id="st-notes" className="form-textarea" rows={3} value={f.notes} onChange={e => set("notes", e.target.value)} placeholder="Site 14 by the lake, bring quarters for showers…" /></Field>
        <Field label="Website" htmlFor="st-url"><input id="st-url" className="form-input" {...noFill} value={f.url} onChange={e => set("url", e.target.value)} placeholder="https://" /></Field>
        <Field label="Location" hint={f.address || `${f.lat.toFixed(5)}, ${f.lng.toFixed(5)}`}>
          <PlaceSearch near={{ lat: f.lat, lng: f.lng }} placeholder="Move it: search for the right place" onPick={p => setF(prev => ({ ...prev, lat: p.lat, lng: p.lng, address: p.address }))} />
        </Field>
      </div>
    </Modal>
  );
}
