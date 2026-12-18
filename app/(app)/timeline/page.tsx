"use client";

import { useState } from "react";
import Icon from "@/app/components/Icon";
import Modal from "@/app/components/Modal";
import CalendarLinks from "@/app/components/CalendarLinks";
import StopEditor from "@/app/components/StopEditor";
import { useWeather, WeatherChip } from "@/app/components/Weather";
import { useLoadedTrip } from "@/app/components/TripContext";
import { Empty, ErrorLine, Field, fmtDay, noFill, PageHead, useRun } from "@/app/components/ui";
import { daysBetween, fmtMiles, fmtMinutes } from "@/lib/calc";
import { BOOKING_KINDS, kindOf, type EventItem, type Stop } from "@/lib/types";

type Row =
  | { type: "stop"; time: string; stop: Stop; n: number }
  | { type: "event"; time: string; event: EventItem }
  | { type: "booking"; time: string; title: string; emoji: string; what: string };

/** Day by day: stops, plans like "leave at 7" and check-ins, with the driving for each day. Optional per trip. */
export default function TimelinePage() {
  const { state, route, act } = useLoadedTrip();
  const { trip, perms, stops, events, bookings } = state;
  const { run, err } = useRun();
  const [editStop, setEditStop] = useState<Stop | null>(null);
  const [editEvent, setEditEvent] = useState<EventItem | { day: string } | null>(null);
  const [calendar, setCalendar] = useState(false);
  const weather = useWeather(trip.id, stops);

  if (!trip.timeline_on && !perms.planner) return <div className="page"><Empty title="No timeline for this trip" desc="The planners are keeping this one loose." /></div>;

  const used = new Set<string>([...stops.map(s => s.day), ...events.map(e => e.day), ...bookings.flatMap(b => [b.check_in, b.check_out])].filter((d): d is string => !!d));
  const range = daysBetween(trip.start_date, trip.end_date);
  const days = [...new Set([...range, ...used])].sort();
  const unscheduled = stops.filter(s => !s.day);

  const rowsFor = (day: string): Row[] => {
    const rows: Row[] = [];
    stops.forEach((s, i) => { if (s.day === day) rows.push({ type: "stop", time: s.arrive_time, stop: s, n: i + 1 }); });
    events.forEach(e => { if (e.day === day) rows.push({ type: "event", time: e.time, event: e }); });
    bookings.forEach(b => {
      if (b.status === "cancelled") return;
      const k = BOOKING_KINDS.find(x => x.id === b.kind);
      if (b.check_in === day) rows.push({ type: "booking", time: "", title: b.title, emoji: k?.emoji ?? "📄", what: b.kind === "campsite" || b.kind === "hotel" ? "Check in" : "Booked" });
      if (b.check_out === day && b.check_out !== b.check_in) rows.push({ type: "booking", time: "", title: b.title, emoji: k?.emoji ?? "📄", what: "Check out" });
    });
    // Timed things in order; untimed ones keep the route's order, after the timed ones.
    return rows.sort((a, b) => (a.time && b.time ? a.time.localeCompare(b.time) : a.time ? -1 : b.time ? 1 : 0));
  };

  // A leg counts toward the day you arrive at its end.
  const driveFor = (day: string) => {
    let km = 0, min = 0;
    stops.forEach((s, i) => { if (i > 0 && s.day === day && route?.legs[i - 1]) { km += route.legs[i - 1].km; min += route.legs[i - 1].minutes; } });
    return { km, min };
  };

  return (
    <div className="page page-narrow">
      <PageHead title="Timeline" sub={trip.timeline_on ? "Day by day. Times are optional." : "The timeline is off, so only planners see this page."}>
        {(perms.member || trip.is_public) && days.length > 0 && <button className="btn btn-secondary btn-sm" onClick={() => setCalendar(true)}><Icon name="calendar" size={14} /> Add to calendar</button>}
        {perms.planner && <button className="btn btn-ghost btn-sm" onClick={() => run(() => act("trip.update", { timeline_on: !trip.timeline_on }))}>{trip.timeline_on ? "Turn timeline off" : "Turn timeline on"}</button>}
      </PageHead>
      <ErrorLine err={err} />

      {days.length === 0 && <Empty title="No days yet" desc={perms.planner ? "Set the trip's first and last day (Edit trip on the map page), or give a stop a day." : "The planners haven't set the dates yet."} />}

      <div className="timeline">
        {days.map((day, di) => {
          const rows = rowsFor(day);
          const drive = driveFor(day);
          const outside = range.length > 0 && !range.includes(day);
          return (
            <section key={day} className="tl-day">
              <header className="tl-day-head">
                <div>
                  <span className="tl-day-num">{range.includes(day) ? `Day ${range.indexOf(day) + 1}` : outside ? "Outside the trip dates" : `Day ${di + 1}`}</span>
                  <h2 className="tl-day-title">{fmtDay(day, { weekday: "long", month: "long", day: "numeric", timeZone: "UTC" })}</h2>
                </div>
                {drive.km > 0 && <span className="mini-chip"><Icon name="car" size={12} /> {fmtMiles(drive.km)} · {fmtMinutes(drive.min)}</span>}
              </header>
              {rows.length === 0 && <p className="settings-hint tl-empty">Nothing planned yet.</p>}
              <ul className="tl-rows">
                {rows.map((r, i) => (
                  <li key={i} className={`tl-row tl-${r.type}`}>
                    <span className="tl-time">{r.time || ""}</span>
                    {r.type === "stop" && (
                      <button type="button" className="tl-body" disabled={!perms.planner} onClick={() => setEditStop(r.stop)}>
                        <b>{kindOf(r.stop.kind).emoji} {r.n}. {r.stop.name} <WeatherChip w={weather[r.stop.id]} /></b>
                        <span>{[r.stop.nights ? `${r.stop.nights} night${r.stop.nights === 1 ? "" : "s"}` : "", r.stop.depart_time ? `leave ${r.stop.depart_time}` : "", r.stop.notes].filter(Boolean).join(" · ")}</span>
                      </button>
                    )}
                    {r.type === "event" && (
                      <button type="button" className="tl-body" disabled={!perms.planner} onClick={() => setEditEvent(r.event)}>
                        <b>🕑 {r.event.title}</b>{r.event.notes && <span>{r.event.notes}</span>}
                      </button>
                    )}
                    {r.type === "booking" && <div className="tl-body"><b>{r.emoji} {r.what}: {r.title}</b></div>}
                  </li>
                ))}
              </ul>
              {perms.planner && <button className="btn btn-ghost btn-sm" onClick={() => setEditEvent({ day })}><Icon name="plus" size={14} /> Add a plan</button>}
            </section>
          );
        })}
      </div>

      {unscheduled.length > 0 && (
        <div className="card" style={{ marginTop: 20 }}>
          <h2 className="section-title">Stops without a day</h2>
          <div className="row-list">
            {unscheduled.map(s => (
              <div key={s.id} className="row-card unsched">
                <span className="row-title">{kindOf(s.kind).emoji} {stops.indexOf(s) + 1}. {s.name}</span>
                {perms.planner && days.length > 0 && (
                  <select className="form-select" value="" aria-label={`Day for ${s.name}`} onChange={e => e.target.value && run(() => act("stop.update", { id: s.id, day: e.target.value }))}>
                    <option value="">Pick a day…</option>
                    {days.map((d, i) => <option key={d} value={d}>Day {i + 1}: {fmtDay(d)}</option>)}
                  </select>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {editStop && <StopEditor stop={editStop} onClose={() => setEditStop(null)} />}
      {calendar && <Modal title="Add the trip to your calendar" onClose={() => setCalendar(false)}><CalendarLinks trip={trip} /></Modal>}
      {editEvent && <EventEditor item={editEvent} days={days} onClose={() => setEditEvent(null)} />}
    </div>
  );
}

function EventEditor({ item, days, onClose }: { item: EventItem | { day: string }; days: string[]; onClose: () => void }) {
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
