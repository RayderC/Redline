"use client";

import { useState } from "react";
import Icon from "@/app/components/Icon";
import Modal from "@/app/components/Modal";
import CalendarLinks from "@/app/components/CalendarLinks";
import EventEditor from "@/app/components/EventEditor";
import StopEditor from "@/app/components/StopEditor";
import { useWeather, WeatherChip } from "@/app/components/Weather";
import { useLoadedTrip } from "@/app/components/TripContext";
import { Empty, ErrorLine, fmtDay, PageHead, useRun } from "@/app/components/ui";
import { fmtMiles, fmtMinutes, fmtTime } from "@/lib/calc";
import { planDay, toHm, tripDays, type DayRow } from "@/lib/plan";
import { BOOKING_KINDS, kindOf, type EventItem, type Stop } from "@/lib/types";

/** Day by day: stops, plans like "leave at 7" and check-ins, with the drive and spare time in between. Optional per trip. */
export default function TimelinePage() {
  const { state, route, act } = useLoadedTrip();
  const { trip, perms, stops, events, bookings } = state;
  const { run, err } = useRun();
  const [editStop, setEditStop] = useState<Stop | null>(null);
  const [editEvent, setEditEvent] = useState<EventItem | { day: string } | null>(null);
  const [calendar, setCalendar] = useState(false);
  const weather = useWeather(trip.id, stops);

  if (!trip.timeline_on && !perms.planner) return <div className="page"><Empty title="No timeline for this trip" desc="The planners are keeping this one loose." /></div>;

  const { days, range } = tripDays(trip, [...stops.map(s => s.day), ...events.map(e => e.day), ...bookings.flatMap(b => [b.check_in, b.check_out])]);
  const unscheduled = stops.filter(s => !s.day);
  const legs = route?.legs ?? [];

  const bookingsFor = (day: string) => bookings.filter(b => b.status !== "cancelled").flatMap(b => {
    const emoji = BOOKING_KINDS.find(x => x.id === b.kind)?.emoji ?? "📄";
    const stay = b.kind === "campsite" || b.kind === "hotel";
    return [
      ...(b.check_out === day && b.check_out !== b.check_in ? [`${emoji} Check out: ${b.title}`] : []),
      ...(b.check_in === day ? [`${emoji} ${stay ? "Check in" : "Booked"}: ${b.title}`] : []),
    ];
  });

  return (
    <div className="page page-narrow">
      <PageHead title="Timeline" sub={trip.timeline_on ? "Day by day. Times are optional." : "The timeline is off, so only planners see this page."}>
        {(perms.member || trip.is_public) && days.length > 0 && <button className="btn btn-secondary btn-sm" onClick={() => setCalendar(true)}><Icon name="calendar" size={14} /> Add to calendar</button>}
        {perms.planner && <button className="btn btn-ghost btn-sm" onClick={() => run(() => act("trip.update", { timeline_on: !trip.timeline_on }))}>{trip.timeline_on ? "Turn timeline off" : "Turn timeline on"}</button>}
      </PageHead>
      <ErrorLine err={err} />

      {days.length === 0
        ? <Empty title="No days yet" desc={perms.planner ? "Set the trip's first and last day (Edit trip on the map page), or give a stop a day." : "The planners haven't set the dates yet."} />
        : <p className="settings-hint" style={{ marginBottom: 12 }}>Times with a ~ are worked out from the drive and a usual stay (15 min for gas, an hour for food). Set when you arrive or leave to pin them down.</p>}

      <div className="timeline">
        {days.map((day, di) => {
          const plan = planDay(day, stops, events, legs);
          const booked = bookingsFor(day);
          const inRange = range.includes(day);
          return (
            <section key={day} className="tl-day">
              <header className="tl-day-head">
                <div>
                  <span className="tl-day-num">{inRange ? `Day ${range.indexOf(day) + 1}` : range.length ? "Outside the trip dates" : `Day ${di + 1}`}</span>
                  <h2 className="tl-day-title">{fmtDay(day, { weekday: "long", month: "long", day: "numeric", timeZone: "UTC" })}</h2>
                </div>
                {plan.km > 0 && <span className="mini-chip"><Icon name="car" size={12} /> {fmtMiles(plan.km)} · {fmtMinutes(plan.minutes)}</span>}
              </header>
              {plan.warn.map(w => <p key={w} className="day-warn">⚠️ {w}</p>)}
              {plan.rows.length === 0 && booked.length === 0 && <p className="settings-hint tl-empty">Nothing planned yet.</p>}
              <ul className="tl-rows">
                {booked.map(b => <li key={b} className="tl-row tl-booking"><span className="tl-time" /><div className="tl-body"><b>{b}</b></div></li>)}
                {plan.rows.map((r, i) => (
                  <li key={`${r.item.type}-${r.item.type === "stop" ? r.item.stop.id : r.item.event.id}`}>
                    <Between row={r} first={i === 0} />
                    <div className={`tl-row tl-${r.item.type}`}>
                      <span className="tl-time">{r.at != null ? `${r.est ? "~" : ""}${fmtTime(toHm(r.at))}` : ""}</span>
                      {r.item.type === "stop"
                        ? <StopBody stop={r.item.stop} n={r.item.index + 1} weather={<WeatherChip w={weather[r.item.stop.id]} />} onEdit={perms.planner ? setEditStop : undefined} />
                        : <EventBody event={r.item.event} onEdit={perms.planner ? setEditEvent : undefined} />}
                    </div>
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

/** What's between two things: the drive, and how much time is left over (or missing). */
function Between({ row, first }: { row: DayRow; first: boolean }) {
  const late = row.free != null && row.free < 0;
  const spare = row.free != null && row.free >= 5 ? `${fmtMinutes(row.free)} free` : "";
  if (!row.leg && !late && !spare) return null;
  return (
    <div className={`tl-gap${late ? " tl-gap-late" : ""}`}>
      {row.leg && <span><Icon name="car" size={12} /> {fmtMinutes(row.leg.minutes)} · {fmtMiles(row.leg.km)}</span>}
      {spare && !(first && !row.leg) && <span className="tl-free">{spare}</span>}
      {late && <span>⚠️ {fmtMinutes(-row.free!)} short</span>}
    </div>
  );
}

function StopBody({ stop: s, n, weather, onEdit }: { stop: Stop; n: number; weather: React.ReactNode; onEdit?: (s: Stop) => void }) {
  return (
    <button type="button" className="tl-body" disabled={!onEdit} onClick={() => onEdit?.(s)}>
      <b>{kindOf(s.kind).emoji} {n}. {s.name} {weather}</b>
      <span>{[s.nights ? `${s.nights} night${s.nights === 1 ? "" : "s"}` : "", s.depart_time ? `leave ${fmtTime(s.depart_time)}` : "", s.notes].filter(Boolean).join(" · ")}</span>
    </button>
  );
}

function EventBody({ event: e, onEdit }: { event: EventItem; onEdit?: (e: EventItem) => void }) {
  return <button type="button" className="tl-body" disabled={!onEdit} onClick={() => onEdit?.(e)}><b>🕑 {e.title}</b>{e.notes && <span>{e.notes}</span>}</button>;
}
