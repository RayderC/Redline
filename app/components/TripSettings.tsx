"use client";

import { useState } from "react";
import { useLoadedTrip } from "./TripContext";
import { ErrorLine, Field, noFill, useRun } from "./ui";

/** The trip's name, dates, who can see it, and the prices the gas estimates use. Planners only. */
export default function TripSettings({ onDone }: { onDone?: () => void }) {
  const { state, act } = useLoadedTrip();
  const t = state.trip;
  const { run, err, busy } = useRun();
  const [f, setF] = useState({
    name: t.name, description: t.description, start_date: t.start_date ?? "", end_date: t.end_date ?? "",
    is_public: !!t.is_public, timeline_on: !!t.timeline_on, currency: t.currency,
    fuel_price: String(t.fuel_price), diesel_price: String(t.diesel_price), kwh_price: String(t.kwh_price),
  });
  const set = (k: keyof typeof f, v: unknown) => setF(prev => ({ ...prev, [k]: v }));

  async function save() {
    if (f.start_date && f.end_date && f.end_date < f.start_date) { await run(async () => { throw new Error("The trip ends before it starts."); }); return; }
    const ok = await run(() => act("trip.update", { ...f, start_date: f.start_date || null, end_date: f.end_date || null }));
    if (ok) onDone?.();
  }

  return (
    <div className="form-stack">
      <ErrorLine err={err} />
      <Field label="Trip name" htmlFor="ts-name"><input id="ts-name" className="form-input" {...noFill} value={f.name} onChange={e => set("name", e.target.value)} /></Field>
      <Field label="About the trip" htmlFor="ts-desc" hint="Shown at the top of the plan."><textarea id="ts-desc" className="form-textarea" rows={3} value={f.description} onChange={e => set("description", e.target.value)} /></Field>
      <div className="form-row">
        <Field label="First day" htmlFor="ts-start"><input id="ts-start" type="date" className="form-input" value={f.start_date} onChange={e => set("start_date", e.target.value)} /></Field>
        <Field label="Last day" htmlFor="ts-end"><input id="ts-end" type="date" className="form-input" value={f.end_date} onChange={e => set("end_date", e.target.value)} /></Field>
      </div>
      <label className="check-row"><input type="checkbox" checked={f.is_public} onChange={e => set("is_public", e.target.checked)} /> Anyone can view the plan (map, stops, timeline and cars). Costs, lists, ideas, bookings and locations stay members-only.</label>
      <label className="check-row"><input type="checkbox" checked={f.timeline_on} onChange={e => set("timeline_on", e.target.checked)} /> Use the day-by-day timeline</label>
      <p className="form-label" style={{ marginTop: 6 }}>Prices for the gas estimates</p>
      <div className="form-row form-row-3">
        <Field label="Gas / L" htmlFor="ts-gas"><input id="ts-gas" inputMode="decimal" className="form-input" value={f.fuel_price} onChange={e => set("fuel_price", e.target.value)} /></Field>
        <Field label="Diesel / L" htmlFor="ts-diesel"><input id="ts-diesel" inputMode="decimal" className="form-input" value={f.diesel_price} onChange={e => set("diesel_price", e.target.value)} /></Field>
        <Field label="Charging / kWh" htmlFor="ts-kwh"><input id="ts-kwh" inputMode="decimal" className="form-input" value={f.kwh_price} onChange={e => set("kwh_price", e.target.value)} /></Field>
      </div>
      <Field label="Currency" htmlFor="ts-cur" hint="3 letters, like CAD or USD."><input id="ts-cur" className="form-input" {...noFill} maxLength={3} value={f.currency} onChange={e => set("currency", e.target.value.toUpperCase())} style={{ maxWidth: 120 }} /></Field>
      <div><button className="btn btn-primary" disabled={busy || !f.name.trim()} onClick={save}>{busy ? "Saving…" : "Save"}</button></div>
    </div>
  );
}
