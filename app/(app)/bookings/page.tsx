"use client";

import { useState } from "react";
import Icon from "@/app/components/Icon";
import PlaceLinks from "@/app/components/PlaceLinks";
import Modal from "@/app/components/Modal";
import { useLoadedTrip } from "@/app/components/TripContext";
import { Empty, ErrorLine, Field, fmtDay, noFill, PageHead, useMoney, useRun } from "@/app/components/ui";
import { BOOKING_KINDS, BOOKING_STATUS, type Booking, type BookingKind, type BookingStatus } from "@/lib/types";

const STATUS_CLASS: Record<BookingStatus, string> = { todo: "badge-todo", booked: "badge-cyan", paid: "badge-green", cancelled: "badge-off" };

/** Campsites and other reservations: what still needs booking, confirmation numbers, sites and check-in days. */
export default function BookingsPage() {
  const { state, act } = useLoadedTrip();
  const { perms, bookings, stops } = state;
  const money = useMoney(state);
  const { run, err } = useRun();
  const [editing, setEditing] = useState<Booking | "new" | null>(null);

  if (!perms.member) return <div className="page"><Empty title="Members only" desc="Sign in to see the bookings." /></div>;

  const todo = bookings.filter(b => b.status === "todo").length;
  const total = bookings.filter(b => b.status !== "cancelled").reduce((s, b) => s + (b.cost ?? 0), 0);

  return (
    <div className="page page-narrow">
      <PageHead title="Bookings & campsites" sub={bookings.length ? `${todo ? `${todo} still to book · ` : "Everything's booked · "}${money(total)} in total` : "Campsites, cabins, tickets and rentals."}>
        {perms.planner && <button className="btn btn-primary btn-sm" onClick={() => setEditing("new")}><Icon name="plus" size={14} /> Add a booking</button>}
      </PageHead>
      <ErrorLine err={err} />
      {bookings.length === 0 && <Empty title="Nothing booked yet" desc={perms.planner ? "Add each campsite, even before you book it, so you can see what's left." : "The planners haven't added any bookings."} />}
      <div className="row-list">
        {bookings.map(b => {
          const k = BOOKING_KINDS.find(x => x.id === b.kind);
          const stop = stops.find(s => s.id === b.stop_id);
          const nights = b.check_in && b.check_out ? Math.round((Date.parse(b.check_out) - Date.parse(b.check_in)) / 86_400_000) : 0;
          return (
            <div key={b.id} className={`row-card booking${b.status === "cancelled" ? " is-cancelled" : ""}`}>
              <div className="row-top">
                <span className="row-title">{k?.emoji} {b.title}</span>
                <span className={`badge ${STATUS_CLASS[b.status]}`}>{BOOKING_STATUS.find(s => s.id === b.status)?.label}</span>
              </div>
              <div className="row-stats">
                {b.check_in && <span>{fmtDay(b.check_in)}{b.check_out && b.check_out !== b.check_in ? ` → ${fmtDay(b.check_out)}` : ""}{nights > 0 ? ` (${nights} night${nights === 1 ? "" : "s"})` : ""}</span>}
                {b.site && <span>Site {b.site}</span>}
                {b.hookups && <span>{b.hookups}</span>}
                {b.people != null && <span>{b.people} people</span>}
                {b.vehicles != null && <span>{b.vehicles} vehicle{b.vehicles === 1 ? "" : "s"}</span>}
                {b.cost != null && <span>{money(b.cost)}</span>}
              </div>
              {stop && <PlaceLinks compact lat={stop.lat} lng={stop.lng} name={b.title} address={stop.address || stop.name} />}
              {b.confirmation && <p className="booking-conf">Confirmation <code>{b.confirmation}</code></p>}
              {b.notes && <p className="row-body">{b.notes}</p>}
              <div className="flex gap-2" style={{ flexWrap: "wrap", marginTop: 8 }}>
                {b.url && <a className="btn btn-ghost btn-sm" href={b.url} target="_blank" rel="noreferrer"><Icon name="external" size={14} /> Website</a>}
                {b.phone && <a className="btn btn-ghost btn-sm" href={`tel:${b.phone.replace(/[^\d+]/g, "")}`}>📞 {b.phone}</a>}
                {perms.planner && b.status === "todo" && <button className="btn btn-secondary btn-sm" onClick={() => setEditing({ ...b, status: "booked" })}>Mark booked</button>}
                {perms.planner && <button className="btn btn-ghost btn-sm" onClick={() => setEditing(b)}><Icon name="edit" size={14} /> Edit</button>}
                {perms.planner && <button className="btn btn-ghost btn-sm" onClick={() => { if (confirm(`Delete "${b.title}"?`)) run(() => act("booking.delete", { id: b.id })); }}><Icon name="trash" size={14} /></button>}
              </div>
            </div>
          );
        })}
      </div>
      {editing && <BookingEditor booking={editing === "new" ? null : editing} onClose={() => setEditing(null)} />}
    </div>
  );
}

function BookingEditor({ booking, onClose }: { booking: Booking | null; onClose: () => void }) {
  const { state, act } = useLoadedTrip();
  const { run, err, busy } = useRun();
  const s = (v: unknown) => (v == null ? "" : String(v));
  const [f, setF] = useState({
    kind: (booking?.kind ?? "campsite") as BookingKind, title: booking?.title ?? "", stop_id: s(booking?.stop_id), status: (booking?.status ?? "todo") as BookingStatus,
    confirmation: booking?.confirmation ?? "", check_in: s(booking?.check_in), check_out: s(booking?.check_out), site: booking?.site ?? "", hookups: booking?.hookups ?? "",
    people: s(booking?.people), vehicles: s(booking?.vehicles), cost: s(booking?.cost), url: booking?.url ?? "", phone: booking?.phone ?? "", notes: booking?.notes ?? "",
  });
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF(p => ({ ...p, [k]: e.target.value }));

  // Picking the stop fills in the name and dates when they're empty.
  function pickStop(id: string) {
    const st = state.stops.find(x => String(x.id) === id);
    setF(p => {
      const next = { ...p, stop_id: id };
      if (st) {
        if (!p.title) next.title = st.name;
        if (!p.check_in && st.day) next.check_in = st.day;
        if (!p.check_out && st.day && st.nights) next.check_out = new Date(Date.parse(`${st.day}T12:00:00Z`) + st.nights * 86_400_000).toISOString().slice(0, 10);
        if (st.kind === "hotel") next.kind = "hotel";
      }
      return next;
    });
  }

  async function save() {
    const body = { ...f, stop_id: f.stop_id || null, check_in: f.check_in || null, check_out: f.check_out || null, people: f.people || null, vehicles: f.vehicles || null, cost: f.cost || null };
    if (await run(() => act(booking?.id ? "booking.update" : "booking.add", booking?.id ? { id: booking.id, ...body } : body))) onClose();
  }

  const camp = f.kind === "campsite";
  return (
    <Modal title={booking?.id ? "Edit booking" : "Add a booking"} onClose={onClose} footer={<button className="btn btn-primary" disabled={busy || !f.title.trim()} onClick={save}>Save</button>}>
      <div className="form-stack">
        <ErrorLine err={err} />
        <Field label="Kind"><div className="chip-wrap">{BOOKING_KINDS.map(k => <button key={k.id} type="button" className={`filter-chip${f.kind === k.id ? " filter-chip--active" : ""}`} onClick={() => setF({ ...f, kind: k.id })}>{k.emoji} {k.label}</button>)}</div></Field>
        <Field label="Stop on the route" htmlFor="b-stop">
          <select id="b-stop" className="form-select" value={f.stop_id} onChange={e => pickStop(e.target.value)}>
            <option value="">None</option>
            {state.stops.map((st, i) => <option key={st.id} value={st.id}>{i + 1}. {st.name}</option>)}
          </select>
        </Field>
        <Field label="Name" htmlFor="b-title"><input id="b-title" className="form-input" {...noFill} value={f.title} onChange={set("title")} placeholder="Lake Louise Campground" /></Field>
        <Field label="Status"><div className="chip-wrap">{BOOKING_STATUS.map(st => <button key={st.id} type="button" className={`filter-chip${f.status === st.id ? " filter-chip--active" : ""}`} onClick={() => setF({ ...f, status: st.id })}>{st.label}</button>)}</div></Field>
        <div className="form-row">
          <Field label={camp || f.kind === "hotel" ? "Check in" : "Date"} htmlFor="b-in"><input id="b-in" type="date" className="form-input" value={f.check_in} onChange={set("check_in")} /></Field>
          <Field label={camp || f.kind === "hotel" ? "Check out" : "Until"} htmlFor="b-out"><input id="b-out" type="date" className="form-input" value={f.check_out} onChange={set("check_out")} /></Field>
        </div>
        <div className="form-row">
          <Field label="Confirmation #" htmlFor="b-conf"><input id="b-conf" className="form-input" {...noFill} value={f.confirmation} onChange={set("confirmation")} /></Field>
          <Field label={camp ? "Site #" : "Room / seat"} htmlFor="b-site"><input id="b-site" className="form-input" {...noFill} value={f.site} onChange={set("site")} /></Field>
        </div>
        {camp && <Field label="Hookups / type" htmlFor="b-hook"><input id="b-hook" className="form-input" {...noFill} value={f.hookups} onChange={set("hookups")} placeholder="Tent pad, 30 amp, water, no pets…" /></Field>}
        <div className="form-row form-row-3">
          <Field label="People" htmlFor="b-ppl"><input id="b-ppl" type="number" min={0} className="form-input" value={f.people} onChange={set("people")} /></Field>
          {camp && <Field label="Vehicles" htmlFor="b-veh"><input id="b-veh" type="number" min={0} className="form-input" value={f.vehicles} onChange={set("vehicles")} /></Field>}
          <Field label="Cost" htmlFor="b-cost"><input id="b-cost" inputMode="decimal" className="form-input" value={f.cost} onChange={set("cost")} /></Field>
        </div>
        <div className="form-row">
          <Field label="Website" htmlFor="b-url"><input id="b-url" className="form-input" {...noFill} value={f.url} onChange={set("url")} placeholder="https://" /></Field>
          <Field label="Phone" htmlFor="b-phone"><input id="b-phone" className="form-input" {...noFill} value={f.phone} onChange={set("phone")} /></Field>
        </div>
        <Field label="Notes" htmlFor="b-notes" hint="To split the cost, add it under Costs once someone pays."><textarea id="b-notes" className="form-textarea" rows={2} value={f.notes} onChange={set("notes")} /></Field>
      </div>
    </Modal>
  );
}
