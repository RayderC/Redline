"use client";

import Link from "next/link";
import { fmtMiles, fmtMinutes, fmtMoney, l100ToMpg, perLToGal } from "@/lib/calc";
import { convoy, leaderboard, lineBetween, rangeChecks, type BoardColumn, type BoardRow } from "@/lib/extras";
import { featureOn } from "@/lib/types";
import { CarName } from "./CarIcon";
import Fold from "./Fold";
import { useLoadedTrip } from "./TripContext";
import { nameOf } from "./ui";

type Pt = [number, number];

const ago = (iso: string) => {
  const m = Math.round((Date.now() - Date.parse(iso)) / 60_000);
  return m < 1 ? "just now" : m < 60 ? `${m} min ago` : `${Math.floor(m / 60)} h ${m % 60} min ago`;
};

/** Stretches too long for a car's tank, with a button to find gas along that stretch. */
export function RangeCard({ onFindGas }: { onFindGas?: (line: Pt[], label: string) => void }) {
  const { state, route, tripParam } = useLoadedTrip();
  const { trip, cars, stops, perms } = state;
  if (!featureOn(trip, "range") || !route || stops.length < 2 || !cars.length) return null;
  const checks = rangeChecks(cars, stops, route);
  const problems = checks.filter(c => c.long.length);
  const long = problems.reduce((n, c) => n + c.long.length, 0);
  const noTank = cars.filter(c => !(c.tank > 0));
  if (!problems.length && noTank.length === cars.length && !perms.member) return null;
  return (
    <Fold id="range" title="⛽ Gas range" note={long ? `⚠️ ${long} long stretch${long === 1 ? "" : "es"}` : noTank.length < cars.length ? "All good 👍" : null}>
      {problems.map(c => {
        const car = cars.find(x => x.id === c.car_id)!;
        return c.long.map(s => (
          <div key={`${c.car_id}-${s.from}`} className="range-warn">
            <p><b><CarName car={car} /></b> goes about {fmtMiles(c.rangeKm)} on a tank, but it&apos;s <b>{fmtMiles(s.km)}</b> from {stops[s.from].name} to {stops[s.to].name}{stops[s.to].kind === "fuel" ? "" : " with no gas stop"}.</p>
            {onFindGas && perms.planner && (
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => onFindGas(lineBetween(route.line, stops, s.from, s.to), `${stops[s.from].name} to ${stops[s.to].name}`)}>
                Find gas on this stretch
              </button>
            )}
          </div>
        ));
      })}
      {!problems.length && noTank.length < cars.length && <p className="settings-hint">Every car can make each stretch between gas stops. 👍</p>}
      {noTank.length > 0 && perms.member && (
        <p className="settings-hint">
          {noTank.map(c => c.name).join(", ")} {noTank.length === 1 ? "has" : "have"} no tank size yet. <Link className="text-link" href={`/cars${tripParam ? `?trip=${tripParam}` : ""}`}>Add it on Cars</Link> to check.
        </p>
      )}
    </Fold>
  );
}

/** Where each car is on the route right now, the next stop, and how far behind the one in front it is. */
export function ConvoyCard() {
  const { state, route } = useLoadedTrip();
  const { trip, cars, members, stops, locations } = state;
  if (!featureOn(trip, "convoy") || !route) return null;
  const list = convoy(cars, members, locations, stops, route);
  if (!list.length) return null;
  return (
    <Fold id="convoy" title="🚗 Convoy" note={`${list.length} car${list.length === 1 ? "" : "s"} sharing`}>
      <ol className="convoy-list">
        {list.map((c, i) => {
          const car = cars.find(x => x.id === c.car_id)!;
          const ahead = i > 0 ? cars.find(x => x.id === list[i - 1].car_id) : null;
          return (
            <li key={c.car_id}>
              <div className="convoy-head">
                <b>{i === 0 && list.length > 1 ? "🥇 " : ""}<CarName car={car} /></b>
                <span className="settings-hint">{nameOf(members, c.user_id)} · {ago(c.at)}</span>
              </div>
              {c.offKm > 5
                ? <p className="settings-hint">Off the route ({fmtMiles(c.offKm)} away from it).</p>
                : c.next != null
                  ? <p className="settings-hint">Next: <b>{stops[c.next].name}</b>, {fmtMiles(c.toNextKm)} · about {fmtMinutes(c.toNextMin)}</p>
                  : <p className="settings-hint">Past the last stop. 🏁</p>}
              {ahead && c.gapKm != null && c.offKm <= 5 && <p className="convoy-gap">{fmtMiles(c.gapKm)} (about {fmtMinutes(c.gapMin ?? 0)}) behind <CarName car={ahead} /></p>}
            </li>
          );
        })}
      </ol>
    </Fold>
  );
}

/** Every car side by side: stops reached first, top speed, MPG, people and gas, with a trophy on the best of each. */
export function LeaderboardCard() {
  const { state, route } = useLoadedTrip();
  const { trip, cars, members, arrivals, stops, perms } = state;
  if (!featureOn(trip, "board") || cars.length < 2) return null;
  const b = leaderboard(cars, members, arrivals, route?.km ?? 0, trip);
  const car = (id: number) => cars.find(c => c.id === id);
  const cols: { id: BoardColumn; label: string; show: (r: BoardRow) => string }[] = [
    // Where the cars have been and how fast is for people on the trip.
    ...(perms.member ? [
      { id: "first" as const, label: "First there", show: (r: BoardRow) => (r.first ? `${r.first} stop${r.first === 1 ? "" : "s"}` : "—") },
      { id: "speed" as const, label: "Top speed", show: (r: BoardRow) => (r.speed ? `${Math.round(r.speed * 2.23694)} mph` : "—") },
    ] : []),
    { id: "economy", label: "MPG", show: r => (r.economy ? String(Math.round(l100ToMpg(r.economy))) : "—") },
    { id: "people", label: "People", show: r => String(r.people) },
    { id: "cost", label: "Gas", show: r => (r.cost ? fmtMoney(r.cost) : "—") },
  ];
  const waiting = perms.member && !b.rows.some(r => r.first || r.speed);
  return (
    <div className="card" style={{ marginTop: 20 }}>
      <h2 className="section-title">🏆 Leaderboard</h2>
      <div className="table-wrap">
        <table className="data-table board-table">
          <thead><tr><th>Car</th>{cols.map(c => <th key={c.id}>{c.label}</th>)}</tr></thead>
          <tbody>
            {b.rows.map(r => (
              <tr key={r.car_id}>
                <td><CarName car={car(r.car_id)!} /></td>
                {cols.map(c => { const top = b.best[c.id].includes(r.car_id); return <td key={c.id} data-label={c.label} className={top ? "board-best" : undefined}>{c.show(r)}{top && <span role="img" aria-label="best"> 🏆</span>}</td>; })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="settings-hint" style={{ marginTop: 8 }}>
        Gas is an estimate for the whole trip at {fmtMoney(perLToGal(trip.fuel_price))}/gal{cars.some(c => c.fuel === "diesel") ? ` (diesel ${fmtMoney(perLToGal(trip.diesel_price))})` : ""}.
        {waiting && " First there and top speed fill in while someone in the car shares their live location."}
      </p>
      {b.firsts.length > 0 && (
        <>
          <p className="form-label" style={{ margin: "14px 0 6px" }}>First to arrive</p>
          <ul className="board-firsts">
            {stops.filter(s => b.firsts.some(f => f.stop_id === s.id)).map(s => {
              const f = b.firsts.find(x => x.stop_id === s.id)!; const c = car(f.car_id);
              return <li key={s.id}>{s.name}: <b>{c ? <CarName car={c} /> : "?"}</b> <span className="settings-hint">{new Date(f.at).toLocaleString(undefined, { weekday: "short", hour: "numeric", minute: "2-digit" })}</span></li>;
            })}
          </ul>
        </>
      )}
    </div>
  );
}
