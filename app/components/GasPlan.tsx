"use client";

import Link from "next/link";
import { useState } from "react";
import { CarName } from "./CarIcon";
import Fold from "./Fold";
import { useLoadedTrip } from "./TripContext";
import { ErrorLine, useRun } from "./ui";
import { fmtMiles } from "@/lib/calc";
import { fewestFills, lineSlice, nextFill, pickStation, routeAlong, stopIndexes, thirstiest } from "@/lib/extras";
import { siteOn, tripFeatureOn } from "@/lib/types";

interface Found { id: string; name: string; address: string; note: string; lat: number; lng: number }
/** One fill-up: a gas stop already on the route, a station to add, or just the area when no station turned up. */
interface Fill { km: number; stopId?: number; find?: Found }

/** Pumps you need a store membership for. */
const MEMBERS_ONLY = /costco|sam.?s club|\bbj.?s\b/i;
const CHUNK = 80;   // km of road searched at a time

/** The fewest times the whole group has to fill up, set by the car that runs out first, and where to do it. */
export default function GasPlan() {
  const { state, route, act, tripParam } = useLoadedTrip();
  const { trip, cars, stops, perms } = state;
  const { run, err, busy } = useRun();
  const [plan, setPlan] = useState<{ key: string; fills: Fill[] } | null>(null);
  const [status, setStatus] = useState("");
  const thirsty = thirstiest(cars);
  if (!tripFeatureOn(trip, "range") || !siteOn(trip, "gasplan") || !route || route.straight || route.line.length < 2 || stops.length < 2 || !thirsty) return null;
  const { car, rangeKm } = thirsty;
  const total = route.km;
  const least = fewestFills(total, rangeKm);
  const key = `${rangeKm.toFixed(1)}|${stops.map(s => `${s.id}:${s.kind}:${s.lat},${s.lng}`).join("|")}`;
  const fills = plan?.key === key ? plan.fills : null;

  async function work() {
    const along = routeAlong(route!);
    const where = stopIndexes(route!.line, stops).map(i => along[i]);
    const out: Fill[] = [];
    let from = 0;
    setPlan(null);
    for (let win = nextFill(total, from, rangeKm); win && out.length < 40; win = nextFill(total, from, rangeKm)) {
      const { lo, hi } = win;
      // A gas stop you already have, if stopping there keeps the count down.
      const have = stops.map((s, i) => ({ s, km: where[i] })).filter(x => x.s.kind === "fuel" && x.km >= lo && x.km <= hi && x.km > from + 1).pop();
      if (have) { out.push({ km: have.km, stopId: have.s.id }); from = have.km; continue; }
      setStatus(`Looking for gas station ${out.length + 1}… The free map service can take a minute.`);
      let hit: ReturnType<typeof pickStation<Found>> = null;
      for (let end = hi, tries = 0; !hit && end > from + 1 && tries < 3; end -= CHUNK, tries++) {
        const line = lineSlice(route!.line, along, Math.max(from, end - CHUNK), end);
        const r = await fetch("/api/trip/nearby", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ kind: "gas", line }) });
        const d = await r.json().catch(() => null);
        if (!r.ok) throw new Error(d?.message || "The gas station search didn't work. Try again in a minute.");
        hit = pickStation<Found>((d.finds as Found[]).filter(x => !MEMBERS_ONLY.test(x.name)), route!.line, along, win, from);
      }
      out.push(hit ? { km: hit.km, find: hit.find } : { km: hi });
      from = hit ? hit.km : hi;
      setPlan({ key, fills: [...out] });   // shown as they're found: the free map servers can be slow
    }
    setPlan({ key, fills: out });
  }

  async function add(list: Fill[]) {
    const along = routeAlong(route!);
    const where = stopIndexes(route!.line, stops).map(i => along[i]);
    // Last one first, so the earlier positions still count.
    for (const f of [...list].sort((a, b) => b.km - a.km)) {
      if (!f.find) continue;
      const next = where.findIndex((km, i) => i > 0 && km > f.km);
      const index = next < 0 ? stops.length - 1 : next;
      await act("stop.add", { name: f.find.name, address: f.find.address, lat: f.find.lat, lng: f.find.lng, kind: "fuel", index, day: stops[index]?.day ?? stops[index - 1]?.day ?? null });
    }
  }

  const extra = fills ? stops.filter(s => s.kind === "fuel" && !fills.some(f => f.stopId === s.id)) : [];
  const toAdd = fills?.filter(f => f.find) ?? [];
  return (
    <Fold id="gasplan" title="⛽ Fewest gas stops" note={least === 0 ? "One tank does it" : `${least} fill-up${least === 1 ? "" : "s"}`}>
      <p className="settings-hint">
        {least === 0 ? <>Everyone can do the whole trip on one tank. 🎉</>
          : <><b className="gas-count">{least} fill-up{least === 1 ? "" : "s"}</b> if everyone starts full and fills up together. <CarName car={car} /> sets the pace: about {fmtMiles(rangeKm)} a tank with some to spare.</>}
      </p>
      <ErrorLine err={err} />
      {busy && status && <p className="find-status" role="status">{status}</p>}
      {fills && (
        <ol className="gas-list">
          {fills.map((f, i) => {
            const s = f.stopId ? stops.find(x => x.id === f.stopId) : null;
            return (
              <li key={i}>
                <span className="gas-at">{fmtMiles(f.km)}</span>
                <span>{s ? <><b>{s.name}</b><small>Already on the route ✅</small></>
                  : f.find ? <><b>{f.find.name}</b><small>{[f.find.address, f.find.note].filter(Boolean).join(" · ") || "Right by the route"}</small></>
                    : <><b>Fill up before here</b><small>No station found nearby on the map. Check this stretch.</small></>}</span>
              </li>
            );
          })}
        </ol>
      )}
      {fills && !busy && fills.length > least && <p className="settings-hint">That&apos;s {fills.length}, not {least}, because of where the stations are.</p>}
      {!busy && extra.length > 0 && <p className="settings-hint">You could skip: {extra.map(s => s.name).join(", ")}.</p>}
      {perms.planner && (least > 0 || fills) && (
        <div className="flex gap-2" style={{ flexWrap: "wrap", marginTop: 8 }}>
          {!busy && toAdd.length > 0 && <button className="btn btn-primary btn-sm" disabled={busy} onClick={() => { setStatus("Adding…"); run(() => add(toAdd)); }}>Add {toAdd.length === 1 ? "it" : `all ${toAdd.length}`} to the route</button>}
          {(busy || !toAdd.length) && <button className="btn btn-secondary btn-sm" disabled={busy} onClick={() => run(work)}>{busy ? "Working…" : fills ? "Check again" : "Pick the stations"}</button>}
          {fills && !busy && <button className="btn btn-ghost btn-sm" disabled={busy} onClick={() => setPlan(null)}>Hide</button>}
        </div>
      )}
      {perms.member && cars.some(c => !(c.tank > 0)) && <p className="settings-hint" style={{ marginTop: 6 }}>Leaves out {cars.filter(c => !(c.tank > 0)).map(c => c.name).join(", ")}: no tank size yet. <Link className="text-link" href={`/cars${tripParam ? `?trip=${tripParam}` : ""}`}>Add it on Cars</Link></p>}
    </Fold>
  );
}
