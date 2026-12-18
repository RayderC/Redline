"use client";

import Link from "next/link";
import { AddPhotos, PhotoStrip } from "@/app/components/Photos";
import { LeaderboardCard } from "@/app/components/TripExtras";
import TripMap from "@/app/components/TripMap";
import { useLoadedTrip } from "@/app/components/TripContext";
import { fmtDay, PageHead, useMoney } from "@/app/components/ui";
import { carStats, daysBetween, fmtMiles, fmtMinutes } from "@/lib/calc";
import { featureOn, kindOf } from "@/lib/types";

/** The whole trip on one page: the stats, the route, the leaderboard and everyone's photos, stop by stop. */
export default function RecapPage() {
  const { state, route } = useLoadedTrip();
  const { trip, stops, cars, members, photos, perms } = state;
  const money = useMoney(state);
  if (!featureOn(trip, "photos")) {
    return <div className="empty-state"><p className="empty-title">Photos are turned off for this trip.</p><p className="empty-desc"><Link className="text-link" href="/">Back to the map</Link></p></div>;
  }
  const stats = carStats(cars, members, route?.km ?? 0, trip);
  const gas = stats.reduce((s, c) => s + c.cost, 0);
  const days = daysBetween(trip.start_date, trip.end_date).length;
  const loose = photos.filter(p => p.stop_id == null || !stops.some(s => s.id === p.stop_id));

  return (
    <div className="recap">
      <PageHead title={trip.name} sub={trip.start_date ? `${fmtDay(trip.start_date, { month: "short", day: "numeric" })}${trip.end_date ? ` – ${fmtDay(trip.end_date, { month: "short", day: "numeric", year: "numeric" })}` : ""}` : "The trip so far"}>
        {perms.member && <AddPhotos stopId={null} className="btn btn-primary btn-sm" />}
      </PageHead>

      <div className="trip-stats recap-stats">
        <div><b>{route ? fmtMiles(route.km) : "…"}</b><span>driven</span></div>
        <div><b>{route ? fmtMinutes(route.minutes) : "…"}</b><span>on the road</span></div>
        <div><b>{stops.length}</b><span>stops</span></div>
        {days > 0 && <div><b>{days}</b><span>day{days === 1 ? "" : "s"}</span></div>}
        <div><b>{cars.length}</b><span>car{cars.length === 1 ? "" : "s"}</span></div>
        {gas > 0 && <div><b>{money(gas)}</b><span>gas, all cars</span></div>}
        <div><b>{photos.length}</b><span>photo{photos.length === 1 ? "" : "s"}</span></div>
      </div>

      {stops.length > 0 && (
        <div className="recap-map map-pane">
          <TripMap stops={stops} route={route} fitKey={`recap:${trip.id}`} />
        </div>
      )}

      <LeaderboardCard showFirsts />

      <h2 className="section-title" style={{ marginTop: 24 }}>Stop by stop</h2>
      {!photos.length && <p className="settings-hint">No photos yet. {perms.member ? "Add them from here or from any stop on the map, during or after the trip." : ""}</p>}
      <ol className="recap-stops">
        {stops.map((s, i) => {
          const here = photos.filter(p => p.stop_id === s.id);
          const k = kindOf(s.kind);
          return (
            <li key={s.id} className="card recap-stop">
              <div className="recap-stop-head">
                <span className="recap-num" style={{ background: k.color }}>{i + 1}</span>
                <div>
                  <b>{k.emoji} {s.name}</b>
                  {s.day && <span className="settings-hint"> · {fmtDay(s.day)}</span>}
                </div>
                {perms.member && <span style={{ marginLeft: "auto" }}><AddPhotos stopId={s.id} label="Add" /></span>}
              </div>
              {s.notes && <p className="stop-notes">{s.notes}</p>}
              <PhotoStrip photos={here} />
              {route?.legs[i] && i < stops.length - 1 && <p className="leg recap-leg">↓ {fmtMiles(route.legs[i].km)} · {fmtMinutes(route.legs[i].minutes)}</p>}
            </li>
          );
        })}
      </ol>
      {loose.length > 0 && (
        <div className="card" style={{ marginTop: 16 }}>
          <h2 className="section-title">More photos</h2>
          <PhotoStrip photos={loose} />
        </div>
      )}
      {trip.is_public ? <p className="settings-hint" style={{ marginTop: 16 }}>This trip is public, so anyone with the link can see this page and the photos.</p>
        : <p className="settings-hint" style={{ marginTop: 16 }}>Only people on the trip can see these photos. Make the trip public in Edit trip to share this page.</p>}
    </div>
  );
}
