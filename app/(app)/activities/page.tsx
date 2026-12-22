"use client";

import Link from "next/link";
import { useState } from "react";
import Icon from "@/app/components/Icon";
import PlaceLinks from "@/app/components/PlaceLinks";
import StopEditor from "@/app/components/StopEditor";
import { useWeather, WeatherChip } from "@/app/components/Weather";
import { useLoadedTrip } from "@/app/components/TripContext";
import { Empty, ErrorLine, fmtDay, PageHead, useRun } from "@/app/components/ui";
import { fmtTime } from "@/lib/calc";
import { planDay, toHm, tripDays } from "@/lib/plan";
import { isFun, kindOf, type Stop } from "@/lib/types";

/** Everything fun on the trip, day by day: the sights and activities, plus any other stop a planner adds. */
export default function ActivitiesPage() {
  const { state, route, act, tripParam } = useLoadedTrip();
  const { trip, perms, stops, events } = state;
  const { run, err, busy } = useRun();
  const [edit, setEdit] = useState<Stop | null>(null);
  const weather = useWeather(trip.id, stops);

  const fun = stops.filter(isFun);
  const others = stops.filter(s => !isFun(s));
  const { range } = tripDays(trip, stops.map(s => s.day));
  const days = [...new Set(fun.map(s => s.day))].sort((a, b) => (a ?? "9999").localeCompare(b ?? "9999"));

  /** "~1:15 PM" when it's worked out from the drive, "1:15 PM" when it's set. */
  const times = new Map<number, string>();
  for (const day of days) {
    if (!day) continue;
    for (const r of planDay(day, stops, events, route?.legs ?? []).rows) {
      if (r.item.type === "stop" && r.at != null) times.set(r.item.stop.id, `${r.est ? "~" : ""}${fmtTime(toHm(r.at))}`);
    }
  }

  return (
    <div className="page page-narrow">
      <PageHead title="Activities" sub={fun.length ? `${fun.length} fun thing${fun.length === 1 ? "" : "s"} on this trip.` : "Everything fun on the trip."} />
      {perms.planner && others.length > 0 && (
        <select className="form-select act-add" value="" disabled={busy} aria-label="Add a stop to Activities" onChange={e => e.target.value && run(() => act("stop.update", { id: Number(e.target.value), fun: true }))}>
          <option value="">+ Add one of our stops…</option>
          {others.map(s => <option key={s.id} value={s.id}>{stops.indexOf(s) + 1}. {s.name}{s.day ? ` (${fmtDay(s.day)})` : ""}</option>)}
        </select>
      )}
      <ErrorLine err={err} />

      {fun.length === 0 && (
        <Empty title="Nothing fun yet" desc={perms.planner ? "Sights and activities you add to the route show up here." : "The planners haven't added any yet."}>
          <Link className="btn btn-secondary btn-sm" href={tripParam ? `/?trip=${tripParam}` : "/"}>Open the map</Link>
        </Empty>
      )}

      {days.map(day => (
        <section key={day ?? "none"} className="act-day">
          <header className="tl-day-head">
            <div>
              {day && range.includes(day) && <span className="tl-day-num">Day {range.indexOf(day) + 1}</span>}
              <h2 className="tl-day-title">{day ? fmtDay(day, { weekday: "long", month: "long", day: "numeric", timeZone: "UTC" }) : "No day yet"}</h2>
            </div>
          </header>
          {fun.filter(s => s.day === day).map(s => (
            <article key={s.id} className="card act-card">
              <div className="act-head">
                <h3 className="act-name">{kindOf(s.kind).emoji} {s.name}</h3>
                {perms.planner && <button className="btn btn-ghost btn-sm" onClick={() => setEdit(s)} aria-label={`Edit ${s.name}`}><Icon name="edit" size={14} /> Edit</button>}
              </div>
              <div className="act-meta">
                {times.has(s.id) && <span className="mini-chip"><Icon name="clock" size={12} /> {times.get(s.id)}</span>}
                <WeatherChip w={weather[s.id]} />
                {s.url && <a className="text-link" href={s.url} target="_blank" rel="noreferrer">Website</a>}
              </div>
              {s.notes && <p className="act-notes">{s.notes}</p>}
              <PlaceLinks compact lat={s.lat} lng={s.lng} name={s.name} address={s.address} />
            </article>
          ))}
        </section>
      ))}

      {edit && <StopEditor stop={edit} onClose={() => setEdit(null)} />}
    </div>
  );
}
