"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Icon from "@/app/components/Icon";
import Modal from "@/app/components/Modal";
import OfflineSave from "@/app/components/OfflineSave";
import DayFolders, { useFolders } from "@/app/components/DayFolders";
import GasPlan from "@/app/components/GasPlan";
import MessageEveryone from "@/app/components/MessageEveryone";
import { ConvoyCard, RangeCard } from "@/app/components/TripExtras";
import { useWeather } from "@/app/components/Weather";
import PlaceSearch, { type Place } from "@/app/components/PlaceSearch";
import TripMap, { type MapPoint } from "@/app/components/TripMap";
import TripSettings from "@/app/components/TripSettings";
import { useLoadedTrip } from "@/app/components/TripContext";
import { ErrorLine, fmtRange, noFill, useMoney, useRun } from "@/app/components/ui";
import { BRANDS, cleanBrands, isBrandKind, sameBrand, type BrandKind } from "@/lib/brands";
import { bestSpot, carStats, fmtMiles, fmtMinutes } from "@/lib/calc";
import { siteOn, STOP_KINDS, type StopKind } from "@/lib/types";

/** A stop being added: shown on the map and in a card until it is saved or dropped. */
interface Draft { lat: number; lng: number; name: string; address: string; kind: StopKind; index: number; looking: boolean; approx?: boolean }

/** The main page: the map, and the stops in order with the drive between each. */
export default function MapPage() {
  const { state, route, act, liveMode } = useLoadedTrip();
  const { trip, perms, stops } = state;
  const money = useMoney(state);
  const { run, err, busy } = useRun();
  const [selected, setSelected] = useState<number | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [announce, setAnnounce] = useState(false);
  const folders = useFolders(trip.id);
  const finder = useFinder(route?.line ?? null);
  const [showIdeas, setShowIdeas] = useState(true);
  const [settings, setSettings] = useState(false);
  const [fitKey, setFitKey] = useState("first");

  const weather = useWeather(trip.id, stops, siteOn(trip, "weather"));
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
      const out = await act("stop.add", { name: d.name.trim() || "Dropped pin", address: d.address, lat: d.lat, lng: d.lng, kind: d.kind, index: d.index,
        // It joins the day it's driven on: the next stop's, or the last one's at the end.
        day: stops[d.index]?.day ?? stops[d.index - 1]?.day ?? null });
      if (out.id) setSelected(out.id);
    });
    if (ok) setDraft(null);
  }

  // Only the street was found: the next tap on the map says where on it, and the rest stays as it was.
  function tapMap(p: MapPoint) {
    if (draft?.approx) setDraft({ ...draft, lat: p.lat, lng: p.lng, approx: false, index: bestSpot(stops, p) });
    else startDraft(p, !p.name);
  }

  return (
    <div className="map-page">
      <section className="map-pane">
        <TripMap stops={stops} route={route} ideas={state.ideas} showIdeas={showIdeas && perms.member} locations={state.locations}
          members={state.members} cars={state.cars} selected={selected} onSelect={id => { setDraft(null); setSelected(id); folders.open(stops.find(s => s.id === id)?.day ?? ""); }}
          onMapClick={perms.planner ? tapMap : undefined}
          finds={finder.finds} findEmoji={finder.emoji} onView={finder.setView}
          onPickFind={perms.planner ? id => { const f = finder.finds.find(x => x.id === id); if (f) startDraft({ ...f, address: [f.address, f.note].filter(Boolean).join(" · ") }, false); } : undefined}
          preview={draft} fitKey={`${trip.id}:${fitKey}`} />
        {draft && (
          <div className="draft-card" role="dialog" aria-label="Add a stop">
            <div className="draft-top">
              <input className="form-input" value={draft.name} placeholder={draft.looking ? "Looking up the place…" : "Name this stop"} aria-label="Stop name"
                onChange={e => setDraft({ ...draft, name: e.target.value })} onKeyDown={e => { if (e.key === "Enter") saveDraft(); if (e.key === "Escape") setDraft(null); }} />
              <button className="btn btn-ghost btn-sm" onClick={() => setDraft(null)} aria-label="Cancel"><Icon name="close" size={16} /></button>
            </div>
            {draft.address && <p className="settings-hint draft-addr">{draft.address}</p>}
            {draft.approx && <p className="draft-approx">The street was found but not the house number. Tap the exact spot on the map if you want it closer.</p>}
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
            <p className="settings-hint" style={{ marginTop: 6 }}>Or click anywhere on the map, or paste a Google or Apple Maps link.{stops.length > 1 && " The + between two stops adds one right there."}</p>
            {stops.length > 1 && route && <FindAlong finder={finder} />}
            <div className="flex gap-2" style={{ marginTop: 8, flexWrap: "wrap" }}>
              {stops.length > 2 && <button className="btn btn-ghost btn-sm" disabled={busy} onClick={() => { if (confirm("Flip the whole route around?")) run(() => act("stop.reverse")); }}><Icon name="swap" size={14} /> Reverse</button>}
              <button className="btn btn-ghost btn-sm" onClick={() => setFitKey(String(Date.now()))}><Icon name="locate" size={14} /> Show all</button>
              {stops.length > 0 && <OfflineSave route={route} stops={stops} />}
              {siteOn(trip, "notify") && siteOn(trip, "notify_trip") && <button className="btn btn-ghost btn-sm" onClick={() => setAnnounce(true)}>📣 Message everyone</button>}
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
        <GasPlan />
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
          <DayFolders selected={selected} onSelect={setSelected} folders={folders} weather={weather} />
        )}
      </aside>

      {announce && <MessageEveryone onClose={() => setAnnounce(false)} />}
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

type FindId = (typeof FINDS)[number]["id"];
type Stretch = { line: [number, number][]; label: string };
type Picks = Record<BrandKind, string[]>;

/** The brands this device looks for: picked once, used every time. */
function loadPicks(): Picks {
  try {
    const d = JSON.parse(localStorage.getItem("redline-brands") ?? "{}");
    return { gas: cleanBrands(d?.gas), food: cleanBrands(d?.food) };
  } catch { return { gas: [], food: [] }; }
}
const orList = (names: string[]) => (names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} or ${names[names.length - 1]}`);

function useFinder(line: [number, number][] | null) {
  const [kind, setKind] = useState<FindId | null>(null);
  const [finds, setFinds] = useState<Found[]>([]);
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);
  const [picks, setPicks] = useState<Picks>(loadPicks);
  const view = useRef<[number, number, number, number] | null>(null);
  const setView = useCallback((b: [number, number, number, number]) => { view.current = b; }, []);
  const stretchRef = useRef<Stretch | undefined>(undefined);
  const latest = useRef(0);     // only the newest search counts
  const soon = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (soon.current) clearTimeout(soon.current); }, []);

  const search = useCallback(async (k: FindId | null, brands: string[], stretch?: Stretch) => {
    const mine = ++latest.current;
    if (soon.current) { clearTimeout(soon.current); soon.current = null; }
    stretchRef.current = stretch;
    setKind(k); setFinds([]); setStatus(""); setBusy(false);
    const use = stretch?.line ?? line;
    if (!k || !use || use.length < 2) return;
    const meta = FINDS.find(f => f.id === k)!;
    const noun = brands.length ? orList(brands) : meta.noun;
    const where = stretch ? `between ${stretch.label}` : `along the route${view.current ? " in view" : ""}`;
    setBusy(true); setStatus(`Looking for ${noun} ${where}…`);
    try {
      const r = await fetch("/api/trip/nearby", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ kind: k, line: use, view: stretch ? null : view.current, brands }) });
      const d = await r.json().catch(() => null);
      if (mine !== latest.current) return;
      if (!r.ok) { setStatus(d?.message || "That search didn't work."); return; }
      setFinds(d.finds);
      const n = `${d.finds.length}${d.more ? "+" : ""}`;
      setStatus(d.finds.length
        ? `${brands.length ? `Found ${n}: ${orList(brands)},` : `${n} ${meta.noun}`} ${where}. Tap one on the map to add it.${d.more ? " Zoom in for more." : ""}`
        : `No ${noun} found ${where}.${stretch ? "" : " Zoom out and try again."}`);
    } catch { if (mine === latest.current) setStatus("Couldn't reach the server."); }
    finally { if (mine === latest.current) setBusy(false); }
  }, [line]);

  const run = useCallback((k: FindId | null, stretch?: Stretch) => search(k, isBrandKind(k) ? picks[k] : [], stretch), [search, picks]);
  /** Changes which brands to look for, remembers it, and searches again once you've stopped tapping. */
  const setBrands = (k: BrandKind, list: string[]) => {
    const next = { ...picks, [k]: cleanBrands(list) };
    setPicks(next);
    try { localStorage.setItem("redline-brands", JSON.stringify(next)); } catch { /* private mode */ }
    if (soon.current) clearTimeout(soon.current);
    soon.current = setTimeout(() => search(k, next[k], stretchRef.current), 900);
  };
  const emoji = FINDS.find(f => f.id === kind)?.emoji;
  return { kind, finds, status, busy, run, setView, emoji, picks, setBrands };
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
      {isBrandKind(finder.kind) && <BrandPicker key={finder.kind} kind={finder.kind} picked={finder.picks[finder.kind]} onChange={list => finder.setBrands(finder.kind as BrandKind, list)} />}
      {finder.status && <p className="find-status" role="status">{finder.status}{finder.kind && !finder.busy && <> <button type="button" className="text-link" style={{ background: "none", border: 0, padding: 0, cursor: "pointer" }} onClick={() => finder.run(null)}>Clear</button></>}</p>}
    </>
  );
}

/** Which gas stations or restaurants to show. Nothing picked shows them all. */
function BrandPicker({ kind, picked, onChange }: { kind: BrandKind; picked: string[]; onChange: (list: string[]) => void }) {
  const [more, setMore] = useState(false);
  const [other, setOther] = useState("");
  const { names, shown } = BRANDS[kind];
  const on = (n: string) => picked.some(p => sameBrand(p, n));
  const typed = picked.filter(p => !names.some(n => sameBrand(n, p)));
  const list = [...names.filter((n, i) => more || i < shown || on(n)), ...typed];
  const add = () => { if (cleanBrands([other]).length) onChange([...picked, names.find(n => sameBrand(n, other)) ?? other]); setOther(""); };
  return (
    <div className="find-brands" role="group" aria-label={kind === "gas" ? "Which gas stations" : "Which places to eat"}>
      <span className="find-label">Only:</span>
      <button type="button" aria-pressed={!picked.length} className={`filter-chip${picked.length ? "" : " filter-chip--active"}`} onClick={() => onChange([])}>All</button>
      {list.map(n => (
        <button key={n} type="button" aria-pressed={on(n)} className={`filter-chip${on(n) ? " filter-chip--active" : ""}`}
          onClick={() => onChange(on(n) ? picked.filter(p => !sameBrand(p, n)) : [...picked, n])}>{n}</button>
      ))}
      <button type="button" className="filter-chip" aria-expanded={more} onClick={() => setMore(!more)}>{more ? "Less" : "More…"}</button>
      {more && (
        <span className="find-other">
          <input className="form-input" {...noFill} value={other} maxLength={40} placeholder="Another name" aria-label="Another name" onChange={e => setOther(e.target.value)} onKeyDown={e => { if (e.key === "Enter") add(); }} />
          <button type="button" className="btn btn-secondary btn-sm" disabled={!other.trim()} onClick={add}>Add</button>
        </span>
      )}
    </div>
  );
}
