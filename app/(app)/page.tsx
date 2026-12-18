"use client";

import { useMemo, useState } from "react";
import Icon from "@/app/components/Icon";
import Modal from "@/app/components/Modal";
import PlaceSearch, { type Place } from "@/app/components/PlaceSearch";
import StopEditor from "@/app/components/StopEditor";
import TripMap from "@/app/components/TripMap";
import TripSettings from "@/app/components/TripSettings";
import { useLoadedTrip } from "@/app/components/TripContext";
import { ErrorLine, fmtDay, fmtRange, useMoney, useRun } from "@/app/components/ui";
import { carStats, fmtKm, fmtMinutes } from "@/lib/calc";
import { kindOf, type Stop, type StopKind } from "@/lib/types";

/** The main page: the map, and the stops in order with the drive between each. */
export default function MapPage() {
  const { state, route, act, liveMode } = useLoadedTrip();
  const { trip, perms, stops } = state;
  const money = useMoney(state);
  const { run, err, busy } = useRun();
  const [selected, setSelected] = useState<number | null>(null);
  const [editing, setEditing] = useState<Stop | null>(null);
  const [picking, setPicking] = useState(false);
  const [showIdeas, setShowIdeas] = useState(true);
  const [settings, setSettings] = useState(false);
  const [dragId, setDragId] = useState<number | null>(null);
  const [overId, setOverId] = useState<number | null>(null);
  const [fitKey, setFitKey] = useState("first");

  const gas = useMemo(() => carStats(state.cars, state.members, route?.km ?? 0, trip), [state.cars, state.members, route?.km, trip]);
  const gasTotal = gas.reduce((s, g) => s + g.cost, 0);
  const near = stops.length ? { lat: stops[stops.length - 1].lat, lng: stops[stops.length - 1].lng } : null;

  async function addPlace(p: Place, kindHint?: string) {
    await run(async () => {
      const kind = (stops.length === 0 ? "start" : (kindHint || p.kind || "stop")) as StopKind;
      const out = await act("stop.add", { name: p.name, address: p.address, lat: p.lat, lng: p.lng, kind });
      if (out.id) setSelected(out.id);
    });
  }

  async function pickPoint(lat: number, lng: number) {
    setPicking(false);
    let place: Place = { name: "Dropped pin", address: "", lat, lng };
    try {
      const r = await fetch(`/api/geo?reverse=1&lat=${lat}&lng=${lng}`);
      const d = r.ok ? await r.json() : null;
      if (d?.name) place = { ...d, lat, lng };
    } catch { /* keep the pin */ }
    await addPlace(place);
  }

  function move(id: number, to: number) {
    const ids = stops.map(s => s.id).filter(x => x !== id);
    ids.splice(Math.max(0, Math.min(ids.length, to)), 0, id);
    run(() => act("stop.reorder", { ids }));
  }

  return (
    <div className="map-page">
      <section className="map-pane">
        <TripMap stops={stops} route={route} ideas={state.ideas} showIdeas={showIdeas && perms.member} locations={state.locations}
          members={state.members} cars={state.cars} selected={selected} onSelect={setSelected}
          picking={picking} onPick={pickPoint} fitKey={`${trip.id}:${fitKey}`} />
        {picking && <div className="map-hint">Tap the map where the stop is. <button className="btn btn-ghost btn-sm" onClick={() => setPicking(false)}>Cancel</button></div>}
      </section>

      <aside className="route-pane">
        <div className="trip-head">
          <div className="trip-head-top">
            <h1 className="trip-name">{trip.name}</h1>
            {perms.planner && <button className="btn btn-ghost btn-sm" onClick={() => setSettings(true)} aria-label="Trip settings"><Icon name="edit" size={14} /> Edit trip</button>}
          </div>
          <p className="trip-dates"><Icon name="calendar" size={14} /> {fmtRange(trip.start_date, trip.end_date)}
            {liveMode === "live" && <span className="live-dot" title="Changes show up here as they happen">live</span>}</p>
          {trip.description && <p className="trip-desc">{trip.description}</p>}
          <div className="trip-stats">
            <div><b>{stops.length}</b><span>stops</span></div>
            <div><b>{route ? fmtKm(route.km) : "…"}</b><span>driving</span></div>
            <div><b>{route ? fmtMinutes(route.minutes) : "…"}</b><span>behind the wheel</span></div>
            <div><b>{state.cars.length ? money(gasTotal) : "—"}</b><span>gas, all cars</span></div>
          </div>
          {route?.straight && stops.length > 1 && <p className="settings-hint">The road-routing service didn&apos;t answer, so these are straight lines with rough times. It tries again on the next change.</p>}
        </div>

        <ErrorLine err={err} />

        {perms.planner && (
          <div className="add-stop">
            <PlaceSearch onPick={p => addPlace(p)} near={near} placeholder={stops.length ? "Add a stop: town, campground, gas station…" : "Where does the trip start?"} />
            <div className="flex gap-2" style={{ marginTop: 8, flexWrap: "wrap" }}>
              <button className={`btn btn-sm ${picking ? "btn-primary" : "btn-secondary"}`} onClick={() => setPicking(v => !v)}><Icon name="pin" size={14} /> {picking ? "Tap the map…" : "Pick on the map"}</button>
              {stops.length > 2 && <button className="btn btn-ghost btn-sm" disabled={busy} onClick={() => { if (confirm("Flip the whole route around?")) run(() => act("stop.reverse")); }}><Icon name="swap" size={14} /> Reverse</button>}
              <button className="btn btn-ghost btn-sm" onClick={() => setFitKey(String(Date.now()))}><Icon name="locate" size={14} /> Show all</button>
            </div>
          </div>
        )}
        {!perms.planner && stops.length > 0 && (
          <div className="flex gap-2" style={{ marginBottom: 10 }}>
            <button className="btn btn-ghost btn-sm" onClick={() => setFitKey(String(Date.now()))}><Icon name="locate" size={14} /> Show all</button>
          </div>
        )}
        {perms.member && state.ideas.some(i => i.lat != null && !i.stop_id) && (
          <label className="check-row" style={{ marginBottom: 10 }}><input type="checkbox" checked={showIdeas} onChange={e => setShowIdeas(e.target.checked)} /> Show ideas on the map 💡</label>
        )}

        {stops.length === 0 ? (
          <div className="empty-state" style={{ padding: "28px 12px" }}>
            <p className="empty-title">No stops yet</p>
            <p className="empty-desc">{perms.planner ? "Search for where you're starting, then add campsites, sights and gas stops along the way." : "The planners haven't added any stops yet."}</p>
          </div>
        ) : (
          <ol className="stop-list">
            {stops.map((s, i) => {
              const k = kindOf(s.kind);
              const leg = route?.legs[i];
              const open = selected === s.id;
              return (
                <li key={s.id}>
                  <div className={`stop-row${open ? " stop-open" : ""}${overId === s.id && dragId !== s.id ? " stop-over" : ""}`}
                    draggable={perms.planner}
                    onDragStart={e => { setDragId(s.id); e.dataTransfer.effectAllowed = "move"; }}
                    onDragOver={e => { if (dragId != null) { e.preventDefault(); setOverId(s.id); } }}
                    onDragLeave={() => setOverId(o => (o === s.id ? null : o))}
                    onDrop={e => { e.preventDefault(); if (dragId != null && dragId !== s.id) move(dragId, i); setDragId(null); setOverId(null); }}
                    onDragEnd={() => { setDragId(null); setOverId(null); }}>
                    <button type="button" className="stop-main" onClick={() => setSelected(open ? null : s.id)}>
                      <span className="stop-num" style={{ "--pin": k.color } as React.CSSProperties}>{i + 1}</span>
                      <span className="stop-text">
                        <span className="stop-name">{k.emoji} {s.name}</span>
                        <span className="stop-sub">
                          {s.day && <span className="mini-chip">{fmtDay(s.day)}{s.arrive_time ? ` · ${s.arrive_time}` : ""}</span>}
                          {s.nights > 0 && <span className="mini-chip">{s.nights} night{s.nights === 1 ? "" : "s"}</span>}
                          {!s.day && s.address && <span className="stop-addr">{s.address}</span>}
                        </span>
                      </span>
                    </button>
                    {perms.planner && <span className="stop-drag" title="Drag to reorder"><Icon name="drag" size={16} /></span>}
                  </div>
                  {open && (
                    <div className="stop-detail">
                      {s.address && <p className="stop-addr">{s.address}</p>}
                      {(s.arrive_time || s.depart_time) && <p className="settings-hint">{s.arrive_time && <>Arrive {s.arrive_time}</>}{s.arrive_time && s.depart_time && " · "}{s.depart_time && <>Leave {s.depart_time}</>}</p>}
                      {s.notes && <p className="stop-notes">{s.notes}</p>}
                      {state.bookings.filter(b => b.stop_id === s.id).map(b => (
                        <p key={b.id} className="settings-hint">🎟️ {b.title}: {b.status === "todo" ? "not booked yet" : b.status}{b.site ? ` · site ${b.site}` : ""}</p>
                      ))}
                      <div className="flex gap-2" style={{ flexWrap: "wrap", marginTop: 8 }}>
                        <a className="btn btn-ghost btn-sm" href={`https://www.google.com/maps/dir/?api=1&destination=${s.lat},${s.lng}`} target="_blank" rel="noreferrer"><Icon name="external" size={14} /> Directions</a>
                        {s.url && <a className="btn btn-ghost btn-sm" href={s.url} target="_blank" rel="noreferrer"><Icon name="external" size={14} /> Website</a>}
                        {perms.planner && <>
                          <button className="btn btn-secondary btn-sm" onClick={() => setEditing(s)}><Icon name="edit" size={14} /> Edit</button>
                          <button className="btn btn-ghost btn-sm" disabled={i === 0} onClick={() => move(s.id, i - 1)} aria-label="Move up"><Icon name="up" size={14} /></button>
                          <button className="btn btn-ghost btn-sm" disabled={i === stops.length - 1} onClick={() => move(s.id, i + 1)} aria-label="Move down"><Icon name="down" size={14} /></button>
                          <button className="btn btn-danger btn-sm" onClick={() => { if (confirm(`Remove ${s.name} from the route?`)) run(() => act("stop.delete", { id: s.id })); }}><Icon name="trash" size={14} /></button>
                        </>}
                      </div>
                    </div>
                  )}
                  {leg && i < stops.length - 1 && (
                    <div className="leg"><Icon name="car" size={13} /> {fmtKm(leg.km)} · {fmtMinutes(leg.minutes)}</div>
                  )}
                </li>
              );
            })}
          </ol>
        )}
      </aside>

      {editing && <StopEditor stop={editing} onClose={() => setEditing(null)} />}
      {settings && <Modal title="Trip settings" onClose={() => setSettings(false)}><TripSettings onDone={() => setSettings(false)} /></Modal>}
    </div>
  );
}
