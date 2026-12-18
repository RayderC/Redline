"use client";

import { useCallback, useMemo, useRef, useState } from "react";
import Icon from "@/app/components/Icon";
import Modal from "@/app/components/Modal";
import OfflineSave from "@/app/components/OfflineSave";
import { AddPhotos, PhotoStrip } from "@/app/components/Photos";
import { ConvoyCard, RangeCard } from "@/app/components/TripExtras";
import { featureOn } from "@/lib/types";
import PlaceLinks from "@/app/components/PlaceLinks";
import { useWeather, WeatherChip } from "@/app/components/Weather";
import PlaceSearch, { type Place } from "@/app/components/PlaceSearch";
import StopEditor from "@/app/components/StopEditor";
import TripMap, { type MapPoint } from "@/app/components/TripMap";
import TripSettings from "@/app/components/TripSettings";
import { useLoadedTrip } from "@/app/components/TripContext";
import { ErrorLine, fmtDay, fmtRange, useMoney, useRun } from "@/app/components/ui";
import { bestSpot, carStats, fmtMiles, fmtMinutes } from "@/lib/calc";
import { kindOf, STOP_KINDS, type Stop, type StopKind } from "@/lib/types";

/** A stop being added: shown on the map and in a card until it is saved or dropped. */
interface Draft { lat: number; lng: number; name: string; address: string; kind: StopKind; index: number; looking: boolean; approx?: boolean }

/** The main page: the map, and the stops in order with the drive between each. */
export default function MapPage() {
  const { state, route, act, liveMode } = useLoadedTrip();
  const { trip, perms, stops } = state;
  const money = useMoney(state);
  const { run, err, busy } = useRun();
  const [selected, setSelected] = useState<number | null>(null);
  const [editing, setEditing] = useState<Stop | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [announce, setAnnounce] = useState<string | null>(null);
  const finder = useFinder(route?.line ?? null);
  const [showIdeas, setShowIdeas] = useState(true);
  const [settings, setSettings] = useState(false);
  const [dragId, setDragId] = useState<number | null>(null);
  const [overId, setOverId] = useState<number | null>(null);
  const [fitKey, setFitKey] = useState("first");

  const weather = useWeather(trip.id, stops);
  const gas = useMemo(() => carStats(state.cars, state.members, route?.km ?? 0, trip), [state.cars, state.members, route?.km, trip]);
  const gasTotal = gas.reduce((s, g) => s + g.cost, 0);
  const near = stops.length ? { lat: stops[stops.length - 1].lat, lng: stops[stops.length - 1].lng } : null;

  // Adding a stop: a search result or a click on the map opens a card; nothing is saved until "Add stop".
  function startDraft(p: { lat: number; lng: number; name?: string; address?: string; kind?: string; approx?: boolean }, lookUp: boolean) {
    const kind = (stops.length === 0 ? "start" : STOP_KINDS.some(k => k.id === p.kind) ? p.kind : "stop") as StopKind;
    setSelected(null);
    setDraft({ lat: p.lat, lng: p.lng, name: p.name ?? "", address: p.address ?? "", kind, index: bestSpot(stops, p), looking: lookUp, approx: p.approx });
    if (!lookUp) return;
    fetch(`/api/geo?reverse=1&lat=${p.lat}&lng=${p.lng}`).then(r => (r.ok ? r.json() : null)).catch(() => null).then((d: Place | null) => {
      setDraft(cur => cur && cur.lat === p.lat && cur.lng === p.lng ? {
        ...cur, looking: false, name: cur.name || d?.name || "Dropped pin", address: d?.address || cur.address,
        kind: cur.kind === "stop" && d?.kind && STOP_KINDS.some(k => k.id === d.kind) ? d.kind as StopKind : cur.kind,
      } : cur);
    });
  }

  async function saveDraft() {
    if (!draft) return;
    const d = draft;
    const ok = await run(async () => {
      const out = await act("stop.add", { name: d.name.trim() || "Dropped pin", address: d.address, lat: d.lat, lng: d.lng, kind: d.kind, index: d.index });
      if (out.id) setSelected(out.id);
    });
    if (ok) setDraft(null);
  }

  function moveStop(id: number, lat: number, lng: number) {
    run(() => act("stop.update", { id, lat, lng }));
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
          members={state.members} cars={state.cars} selected={selected} onSelect={id => { setDraft(null); setSelected(id); }}
          onMapClick={perms.planner ? (p: MapPoint) => startDraft(p, !p.name) : undefined}
          onMoveStop={perms.planner ? moveStop : undefined}
          finds={finder.finds} findEmoji={finder.emoji} onView={finder.setView}
          onPickFind={perms.planner ? id => { const f = finder.finds.find(x => x.id === id); if (f) startDraft({ ...f, address: [f.address, f.note].filter(Boolean).join(" · ") }, false); } : undefined}
          preview={draft} onPreviewMove={(lat, lng) => setDraft(d => (d ? { ...d, lat, lng, approx: false, index: bestSpot(stops, { lat, lng }) } : d))} fitKey={`${trip.id}:${fitKey}`} />
        {draft && (
          <div className="draft-card" role="dialog" aria-label="Add a stop">
            <div className="draft-top">
              <input className="form-input" value={draft.name} placeholder={draft.looking ? "Looking up the place…" : "Name this stop"} aria-label="Stop name"
                onChange={e => setDraft({ ...draft, name: e.target.value })} onKeyDown={e => { if (e.key === "Enter") saveDraft(); if (e.key === "Escape") setDraft(null); }} />
              <button className="btn btn-ghost btn-sm" onClick={() => setDraft(null)} aria-label="Cancel"><Icon name="close" size={16} /></button>
            </div>
            {draft.address && <p className="settings-hint draft-addr">{draft.address}</p>}
            {draft.approx && <p className="draft-approx">The street was found but not the house number. Drag the purple dot to the exact spot.</p>}
            <div className="chip-wrap draft-kinds">
              {STOP_KINDS.map(k => <button key={k.id} type="button" className={`filter-chip${draft.kind === k.id ? " filter-chip--active" : ""}`} onClick={() => setDraft({ ...draft, kind: k.id })}>{k.emoji} {k.label}</button>)}
            </div>
            {stops.length > 0 && (
              <label className="draft-where">Goes
                <select className="form-input" value={draft.index} onChange={e => setDraft({ ...draft, index: Number(e.target.value) })}>
                  {stops.map((s, i) => <option key={i} value={i}>{i === 0 ? `first, before ${s.name}` : `between ${i}. ${stops[i - 1].name} and ${i + 1}. ${s.name}`}</option>)}
                  <option value={stops.length}>last, after {stops.length}. {stops[stops.length - 1].name}</option>
                </select>
              </label>
            )}
            <ErrorLine err={err} />
            <button className="btn btn-primary" style={{ width: "100%" }} disabled={busy} onClick={saveDraft}><Icon name="plus" size={14} /> Add stop</button>
          </div>
        )}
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
            <div><b>{route ? fmtMiles(route.km) : "…"}</b><span>driving</span></div>
            <div><b>{route ? fmtMinutes(route.minutes) : "…"}</b><span>behind the wheel</span></div>
            <div><b>{state.cars.length ? money(gasTotal) : "—"}</b><span>gas, all cars</span></div>
          </div>
          {route?.straight && stops.length > 1 && <p className="settings-hint">The road-routing service didn&apos;t answer, so these are straight lines with rough times. It tries again on the next change.</p>}
        </div>

        <ErrorLine err={err} />

        {perms.planner && (
          <div className="add-stop">
            <PlaceSearch onPick={p => startDraft(p, false)} near={near} placeholder={stops.length ? "Add a stop: town, campground, gas station…" : "Where does the trip start?"} />
            <p className="settings-hint" style={{ marginTop: 6 }}>Or click anywhere on the map, or paste a Google or Apple Maps link. Drag a pin to move a stop.</p>
            {stops.length > 1 && route && <FindAlong finder={finder} />}
            <div className="flex gap-2" style={{ marginTop: 8, flexWrap: "wrap" }}>
              {stops.length > 2 && <button className="btn btn-ghost btn-sm" disabled={busy} onClick={() => { if (confirm("Flip the whole route around?")) run(() => act("stop.reverse")); }}><Icon name="swap" size={14} /> Reverse</button>}
              <button className="btn btn-ghost btn-sm" onClick={() => setFitKey(String(Date.now()))}><Icon name="locate" size={14} /> Show all</button>
              {stops.length > 0 && <OfflineSave route={route} stops={stops} />}
              <button className="btn btn-ghost btn-sm" onClick={() => setAnnounce("")}>📣 Message everyone</button>
            </div>
          </div>
        )}
        {!perms.planner && stops.length > 0 && (
          <div className="flex gap-2" style={{ marginBottom: 10, flexWrap: "wrap" }}>
            <button className="btn btn-ghost btn-sm" onClick={() => setFitKey(String(Date.now()))}><Icon name="locate" size={14} /> Show all</button>
            <OfflineSave route={route} stops={stops} />
          </div>
        )}
        <ConvoyCard />
        <RangeCard onFindGas={(line, label) => finder.run("gas", { line, label })} />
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
                          <WeatherChip w={weather[s.id]} />
                          {!s.day && s.address && <span className="stop-addr">{s.address}</span>}
                        </span>
                      </span>
                    </button>
                    {perms.planner && <span className="stop-drag" title="Drag to reorder"><Icon name="drag" size={16} /></span>}
                  </div>
                  {open && (
                    <div className="stop-detail">
                      <PlaceLinks lat={s.lat} lng={s.lng} name={s.name} address={s.address} />
                      {weather[s.id]?.warn && <p className="draft-approx">⚠️ {weather[s.id].warn} forecast for this day.</p>}
                      {(s.arrive_time || s.depart_time) && <p className="settings-hint">{s.arrive_time && <>Arrive {s.arrive_time}</>}{s.arrive_time && s.depart_time && " · "}{s.depart_time && <>Leave {s.depart_time}</>}</p>}
                      {s.notes && <p className="stop-notes">{s.notes}</p>}
                      {featureOn(trip, "photos") && <PhotoStrip photos={state.photos.filter(p => p.stop_id === s.id)} />}
                      {state.bookings.filter(b => b.stop_id === s.id).map(b => (
                        <p key={b.id} className="settings-hint">🎟️ {b.title}: {b.status === "todo" ? "not booked yet" : b.status}{b.site ? ` · site ${b.site}` : ""}</p>
                      ))}
                      <div className="flex gap-2" style={{ flexWrap: "wrap", marginTop: 8 }}>
                        {s.url && <a className="btn btn-ghost btn-sm" href={s.url} target="_blank" rel="noreferrer"><Icon name="external" size={14} /> Website</a>}
                        {perms.member && featureOn(trip, "photos") && <AddPhotos stopId={s.id} label="Photos" />}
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
                    <div className="leg"><Icon name="car" size={13} /> {fmtMiles(leg.km)} · {fmtMinutes(leg.minutes)}</div>
                  )}
                </li>
              );
            })}
          </ol>
        )}
      </aside>

      {editing && <StopEditor stop={editing} onClose={() => setEditing(null)} />}
      {announce !== null && (
        <Modal title="Message everyone" onClose={() => setAnnounce(null)} footer={
          <button className="btn btn-primary" disabled={busy || !announce.trim()} onClick={async () => { if (await run(() => act("trip.announce", { text: announce }))) setAnnounce(null); }}>Send</button>}>
          <div className="form-stack">
            <p className="settings-hint">Goes to the phones of everyone on the trip who turned on &ldquo;On the trip&rdquo; notifications.</p>
            <textarea className="form-input" rows={3} maxLength={300} autoFocus placeholder="Leaving the campsite in 10 minutes!" value={announce} onChange={e => setAnnounce(e.target.value)} />
            <div className="chip-wrap">
              {["Leaving in 10 minutes 🚗", "Gas stop next exit ⛽", "Food stop soon 🍔", "We're here! 🏕️"].map(t => <button key={t} type="button" className="filter-chip" onClick={() => setAnnounce(t)}>{t}</button>)}
            </div>
          </div>
        </Modal>
      )}
      {settings && <Modal title="Trip settings" onClose={() => setSettings(false)}><TripSettings onDone={() => setSettings(false)} /></Modal>}
    </div>
  );
}

// ---------- Find along the route ----------

const FINDS = [
  { id: "gas", label: "Gas", emoji: "⛽", noun: "gas stations" },
  { id: "camp", label: "Campgrounds", emoji: "⛺", noun: "campgrounds" },
  { id: "food", label: "Food", emoji: "🍔", noun: "places to eat" },
  { id: "rest", label: "Rest areas", emoji: "🅿️", noun: "rest stops" },
] as const;
interface Found { id: string; name: string; address: string; note: string; lat: number; lng: number; kind: string }

function useFinder(line: [number, number][] | null) {
  const [kind, setKind] = useState<(typeof FINDS)[number]["id"] | null>(null);
  const [finds, setFinds] = useState<Found[]>([]);
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);
  const view = useRef<[number, number, number, number] | null>(null);
  const setView = useCallback((b: [number, number, number, number]) => { view.current = b; }, []);
  const run = useCallback(async (k: (typeof FINDS)[number]["id"] | null, stretch?: { line: [number, number][]; label: string }) => {
    setKind(k); setFinds([]); setStatus("");
    const use = stretch?.line ?? line;
    if (!k || !use || use.length < 2) return;
    const meta = FINDS.find(f => f.id === k)!;
    const where = stretch ? `between ${stretch.label}` : `along the route${view.current ? " in view" : ""}`;
    setBusy(true); setStatus(`Looking for ${meta.noun} ${where}…`);
    try {
      const r = await fetch("/api/trip/nearby", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ kind: k, line: use, view: stretch ? null : view.current }) });
      const d = await r.json().catch(() => null);
      if (!r.ok) { setStatus(d?.message || "That search didn't work."); return; }
      setFinds(d.finds);
      setStatus(d.finds.length
        ? `${d.finds.length}${d.more ? "+" : ""} ${meta.noun} ${where}. Tap one on the map to add it.${d.more ? " Zoom in for more." : ""}`
        : `No ${meta.noun} found ${where}.${stretch ? "" : " Zoom out and try again."}`);
    } catch { setStatus("Couldn't reach the server."); }
    finally { setBusy(false); }
  }, [line]);
  const emoji = FINDS.find(f => f.id === kind)?.emoji;
  return { kind, finds, status, busy, run, setView, emoji };
}

function FindAlong({ finder }: { finder: ReturnType<typeof useFinder> }) {
  return (
    <>
      <div className="find-row">
        <span className="find-label">Find along the route:</span>
        {FINDS.map(f => (
          <button key={f.id} type="button" className={`filter-chip${finder.kind === f.id ? " filter-chip--active" : ""}`} disabled={finder.busy}
            onClick={() => finder.run(finder.kind === f.id ? null : f.id)}>{f.emoji} {f.label}</button>
        ))}
      </div>
      {finder.status && <p className="find-status" role="status">{finder.status}{finder.kind && !finder.busy && <> <button type="button" className="text-link" style={{ background: "none", border: 0, padding: 0, cursor: "pointer" }} onClick={() => finder.run(null)}>Clear</button></>}</p>}
    </>
  );
}
