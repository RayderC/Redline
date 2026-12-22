"use client";

import { useEffect, useMemo, useState } from "react";
import CarIcon, { CarName } from "@/app/components/CarIcon";
import Icon from "@/app/components/Icon";
import Modal from "@/app/components/Modal";
import { shareKey } from "@/app/components/LocationSharer";
import TrackerSetup from "@/app/components/TrackerSetup";
import { useLoadedTrip } from "@/app/components/TripContext";
import { Empty, ErrorLine, Field, nameOf, noFill, PageHead, useMoney, useRun } from "@/app/components/ui";
import { LeaderboardCard } from "@/app/components/TripExtras";
import { carPeople, carStats, fmtMiles, L_PER_GAL, l100ToMpg, mpgToL100, perLToGal } from "@/lib/calc";
import { rangeKm } from "@/lib/extras";
import { CAR_ICONS, carIcon } from "@/lib/carIcons";
import { featureOn, siteOn, tripFeatureOn } from "@/lib/types";
import type { Car, Fuel, Trip } from "@/lib/types";

const COLORS = ["#ef4444", "#f97316", "#facc15", "#22c55e", "#22d3ee", "#3b82f6", "#a855f7", "#ec4899", "#e4e6f0", "#64748b", "#111827", "#7c2d12"];
const RIMS = ["#c7ccd6", "#3f4453", "#d4a24c", "#ef4444", "#22d3ee", "#f8fafc"];
const GROUPS = [...new Set(CAR_ICONS.map(c => c.group))];
/** Tank sizes are for the range warnings and the gas planner: wanted while either is on. */
const usesTank = (t: Trip) => tripFeatureOn(t, "range") && (siteOn(t, "range") || siteOn(t, "gasplan"));

/** The cars: who's in which, each one's gas estimate, a scoreboard, and live location sharing. */
export default function CarsPage() {
  const { state, route, act, me } = useLoadedTrip();
  const { perms, cars, members, trip } = state;
  const money = useMoney(state);
  const { run, err, busy } = useRun();
  const [editing, setEditing] = useState<Car | "new" | null>(null);

  const stats = useMemo(() => carStats(cars, members, route?.km ?? 0, trip), [cars, members, route?.km, trip]);
  const myCar = members.find(m => m.user_id === me?.id)?.car_id ?? null;
  const unseated = members.filter(m => m.car_id == null && !cars.some(c => c.driver_id === m.user_id));
  const canEdit = (c: Car) => perms.admin || c.owner_id === me?.id || c.driver_id === me?.id;

  // Ranks: cheapest per person, and the most people.
  const ranked = [...stats].filter(s => s.people.length).sort((a, b) => a.perPerson - b.perPerson);
  const cheapest = ranked[0]?.car_id;
  const board = featureOn(trip, "board");
  const fullest = [...stats].sort((a, b) => b.people.length - a.people.length)[0];

  return (
    <div className="page">
      <PageHead title="Cars" sub={route?.km ? `Every car drives the whole route: ${fmtMiles(route.km)}.` : "Add stops to see each car's gas."}>
        {perms.member && <button className="btn btn-primary btn-sm" onClick={() => setEditing("new")}><Icon name="plus" size={14} /> Add your car</button>}
      </PageHead>
      <ErrorLine err={err} />

      {perms.member && trip.status === "current" && siteOn(trip, "location") && <ShareLocation />}

      {cars.length === 0 ? (
        <Empty title="No cars yet" desc={perms.member ? "Add the car you're bringing: its fuel use gives everyone a gas estimate." : "Nobody has added a car yet."} />
      ) : (
        <div className="car-grid">
          {cars.map(c => {
            const s = stats.find(x => x.car_id === c.id)!;
            const people = carPeople(c, members);
            const full = people.length >= c.seats;
            const mine = myCar === c.id || c.driver_id === me?.id;
            return (
              <div key={c.id} className="card car-card" style={{ "--car": c.color } as React.CSSProperties}>
                <CarIcon car={c} className="car-big" />
                <div className="car-top">
                  <div style={{ minWidth: 0 }}>
                    <h2 className="car-name">{c.name}</h2>
                    <p className="car-owner">{c.owner_id === me?.id && me ? "Your car" : c.owner_id != null ? `${nameOf(members, c.owner_id)}'s car` : "Nobody's car yet"}</p>
                    <p className="settings-hint">{c.model || "Car"} · {Math.round(l100ToMpg(c.economy))} MPG{c.fuel !== "gas" ? ` · ${c.fuel}` : ""}{usesTank(trip) && rangeKm(c) > 0 ? ` · ${fmtMiles(rangeKm(c))} range` : ""}</p>
                  </div>
                  <div className="car-badges">
                    {board && c.id === cheapest && cars.length > 1 && <span className="badge badge-green" title="Cheapest gas per person">💰 cheapest</span>}
                    {board && fullest && c.id === fullest.car_id && fullest.people.length > 1 && cars.length > 1 && <span className="badge badge-purple" title="Most people">🎉 party car</span>}
                  </div>
                </div>
                <div className="car-people">
                  <span className="car-seat car-driver" title="Driver">🧑‍✈️ {c.driver_id != null ? `${nameOf(members, c.driver_id)} is driving` : "No driver yet"}</span>
                  {people.filter(id => id !== c.driver_id).map(id => <span key={id} className="car-seat">{nameOf(members, id)}</span>)}
                  {Array.from({ length: Math.max(0, c.seats - people.length) }).map((_, i) => <span key={`e${i}`} className="car-seat car-empty">empty seat</span>)}
                </div>
                <div className="car-stats">
                  <div><b>{s.amount ? `${s.amount} gal` : "—"}</b><span>fuel</span></div>
                  <div><b>{s.cost ? money(s.cost) : "—"}</b><span>gas total</span></div>
                  <div><b>{s.cost ? money(s.perPerson) : "—"}</b><span>each ({people.length || 1})</span></div>
                </div>
                {perms.member && (
                  <div className="flex gap-2" style={{ flexWrap: "wrap", marginTop: 12 }}>
                    {!mine && <button className="btn btn-secondary btn-sm" disabled={busy || full} onClick={() => run(() => act("car.join", { car_id: c.id }))}>{full ? "Full" : "Ride in this car"}</button>}
                    {mine && c.driver_id !== me?.id && <button className="btn btn-ghost btn-sm" disabled={busy} onClick={() => run(() => act("car.join", { car_id: null }))}>Leave this car</button>}
                    {mine && c.driver_id == null && <button className="btn btn-ghost btn-sm" disabled={busy} onClick={() => run(() => act("car.update", { id: c.id, driver_id: me!.id }))}>I&apos;ll drive</button>}
                    {canEdit(c) && <button className="btn btn-ghost btn-sm" onClick={() => setEditing(c)}><Icon name="edit" size={14} /> Edit</button>}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {board && stats.length > 1 && (
        <div className="card" style={{ marginTop: 20 }}>
          <h2 className="section-title">Scoreboard</h2>
          <div className="table-wrap">
            <table className="data-table">
              <thead><tr><th>Car</th><th>People</th><th>Fuel</th><th>Gas</th><th>Each</th></tr></thead>
              <tbody>
                {[...stats].sort((a, b) => a.perPerson - b.perPerson).map((s, i) => {
                  const c = cars.find(x => x.id === s.car_id)!;
                  return (
                    <tr key={s.car_id}>
                      <td>{i === 0 ? "🏆 " : ""}<CarName car={c} /></td>
                      <td>{s.people.length}</td>
                      <td>{s.amount} gal</td>
                      <td>{money(s.cost)}</td>
                      <td><b>{money(s.perPerson)}</b></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <p className="settings-hint" style={{ marginTop: 8 }}>Estimates from each car&apos;s fuel use and the trip&apos;s prices ({money(perLToGal(trip.fuel_price))}/gal gas, {money(perLToGal(trip.diesel_price))}/gal diesel).{siteOn(trip, "costs") && " Log what you really spend under Costs."}</p>
        </div>
      )}

      <LeaderboardCard showFirsts />

      {perms.member && unseated.length > 0 && cars.length > 0 && (
        <div className="card" style={{ marginTop: 20 }}>
          <h2 className="section-title">Not in a car yet</h2>
          <div className="chip-wrap">{unseated.map(m => <span key={m.user_id} className="filter-chip">{m.name}</span>)}</div>
          {perms.admin && <p className="settings-hint" style={{ marginTop: 8 }}>Admins can seat people from the car&apos;s Edit window.</p>}
        </div>
      )}

      {editing && <CarEditor car={editing === "new" ? null : editing} onClose={() => setEditing(null)} />}
    </div>
  );
}

function CarEditor({ car, onClose }: { car: Car | null; onClose: () => void }) {
  const { state, act } = useLoadedTrip();
  const { perms, members } = state;
  const { run, err, busy } = useRun();
  const [f, setF] = useState({
    name: car?.name ?? "", model: car?.model ?? "", icon: carIcon(car?.icon).id, rims: car?.rims ?? RIMS[0], owner_id: (car ? car.owner_id : state.me?.id ?? null) as number | null, color: car?.color ?? COLORS[state.cars.length % COLORS.length],
    fuel: (car?.fuel ?? "gas") as Fuel, economy: car ? String(l100ToMpg(car.economy)) : "25", seats: String(car?.seats ?? 5), driver_id: car?.driver_id ?? null as number | null,
    // Gallons on screen, litres in the database.
    tank: car?.tank ? String(Math.round((car.tank / L_PER_GAL) * 10) / 10) : "",
  });
  const set = (k: keyof typeof f, v: unknown) => setF(p => ({ ...p, [k]: v }));

  // The owner (or an admin) says whose car it is; only an admin can add one for someone else.
  const canGive = perms.admin || (!!car && car.owner_id === state.me?.id);

  async function save() {
    // MPG on screen, litres per 100 km in the database (what the gas maths uses).
    const n = Number(f.economy);
    const economy = !(n > 0) ? f.economy : mpgToL100(n);
    const t = Number(f.tank);
    const tank = !f.tank.trim() ? 0 : !(t >= 0) ? f.tank : Math.round(t * L_PER_GAL * 100) / 100;
    const body = { name: f.name, model: f.model, icon: f.icon, rims: f.rims, color: f.color, fuel: f.fuel, economy, tank, seats: f.seats, ...(canGive ? { owner_id: f.owner_id } : {}), ...(car ? { id: car.id, driver_id: f.driver_id } : {}) };
    if (await run(() => act(car ? "car.update" : "car.add", body))) onClose();
  }

  return (
    <Modal title={car ? `Edit ${car.name}` : "Add your car"} onClose={onClose} footer={
      <div className="flex gap-2">
        {car && canGive && <button className="btn btn-danger" onClick={async () => { if (confirm(`Remove ${car.name}? Everyone in it goes back to "not in a car".`) && await run(() => act("car.delete", { id: car.id }))) onClose(); }}>Remove</button>}
        <button className="btn btn-primary" disabled={busy || !f.name.trim()} onClick={save}>{car ? "Save" : "Add car"}</button>
      </div>}>
      <div className="form-stack">
        <ErrorLine err={err} />
        <Field label="Name it" htmlFor="car-name" hint="Something fun: “The Beast”, “Sam's Civic”…"><input id="car-name" className="form-input" {...noFill} autoFocus value={f.name} onChange={e => set("name", e.target.value)} /></Field>
        <Field label="Make and model" htmlFor="car-model"><input id="car-model" className="form-input" {...noFill} value={f.model} onChange={e => set("model", e.target.value)} placeholder="2015 Subaru Outback" /></Field>
        {canGive && (
          <Field label="Whose car is it?" htmlFor="car-owner" hint="It can have a different driver.">
            <select id="car-owner" className="form-select" value={f.owner_id ?? ""} onChange={e => set("owner_id", e.target.value ? Number(e.target.value) : null)}>
              {f.owner_id == null && <option value="">Nobody yet</option>}
              {members.map(m => <option key={m.user_id} value={m.user_id}>{m.name}{m.user_id === state.me?.id ? " (you)" : ""}</option>)}
            </select>
          </Field>
        )}
        <Field label="Look">
          <CarIcon car={f} className="car-preview" />
          <div className="car-pick" role="group" aria-label="Kind of car">
            {GROUPS.map(g => (
              <div key={g} className="car-pick-group">
                <p className="settings-hint">{g}</p>
                <div className="car-pick-grid">
                  {CAR_ICONS.filter(c => c.group === g).map(c => (
                    <button key={c.id} type="button" className={f.icon === c.id ? "on" : ""} aria-pressed={f.icon === c.id} onClick={() => set("icon", c.id)}>
                      <CarIcon car={{ icon: c.id, color: f.color, rims: f.rims }} className="car-thumb" /><span>{c.label}</span>
                    </button>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </Field>
        <Field label="Paint"><ColorPick colors={COLORS} value={f.color} onPick={c => set("color", c)} label="Any paint color" /></Field>
        <Field label="Wheels"><ColorPick colors={RIMS} value={f.rims} onPick={c => set("rims", c)} label="Any wheel color" /></Field>
        <Field label="Fuel">
          <div className="chip-wrap">
            {(["gas", "diesel"] as Fuel[]).map(x => <button key={x} type="button" className={`filter-chip${f.fuel === x ? " filter-chip--active" : ""}`} onClick={() => set("fuel", x)}>{x === "gas" ? "⛽ Gas" : "🛢️ Diesel"}</button>)}
          </div>
        </Field>
        <div className="form-row">
          <Field label="MPG (miles per gallon)" htmlFor="car-eco" hint="Small car ~35, SUV ~24, truck ~18">
            <input id="car-eco" inputMode="decimal" className="form-input" value={f.economy} onChange={e => set("economy", e.target.value)} />
          </Field>
          <Field label="Seats" htmlFor="car-seats"><input id="car-seats" type="number" min={1} max={60} className="form-input" value={f.seats} onChange={e => set("seats", e.target.value)} /></Field>
        </div>
        {usesTank(state.trip) && (
          <Field label="Gas tank (gallons)" htmlFor="car-tank"
            hint="For the range warnings and gas stops. Small car ~12, SUV ~18, truck ~26.">
            <input id="car-tank" inputMode="decimal" className="form-input" value={f.tank} placeholder="Not set" onChange={e => set("tank", e.target.value)} style={{ maxWidth: 160 }} />
          </Field>
        )}
        {car && (
          <Field label="Driver" htmlFor="car-driver">
            <select id="car-driver" className="form-select" value={f.driver_id ?? ""} onChange={e => set("driver_id", e.target.value ? Number(e.target.value) : null)}>
              <option value="">Nobody yet</option>
              {members.map(m => <option key={m.user_id} value={m.user_id}>{m.name}</option>)}
            </select>
          </Field>
        )}
        {car && perms.admin && <SeatPeople car={car} />}
      </div>
    </Modal>
  );
}

/** A few good colors, and a picker for any other. */
function ColorPick({ colors, value, onPick, label }: { colors: string[]; value: string; onPick: (c: string) => void; label: string }) {
  const own = !colors.includes(value);
  return (
    <div className="color-pick">
      {colors.map(c => <button key={c} type="button" aria-label={c} aria-pressed={value === c} className={value === c ? "on" : ""} style={{ background: c }} onClick={() => onPick(c)} />)}
      <label className={`color-any${own ? " on" : ""}`} style={own ? { background: value } : undefined} title={label}>
        <input type="color" aria-label={label} value={value} onChange={e => onPick(e.target.value)} />
      </label>
    </div>
  );
}

/** Admins can put anyone in this car. */
function SeatPeople({ car }: { car: Car }) {
  const { state, act } = useLoadedTrip();
  const { run, err } = useRun();
  return (
    <Field label="Who's riding" hint="Tap to put someone in or take them out.">
      <ErrorLine err={err} />
      <div className="chip-wrap">
        {state.members.map(m => {
          const inIt = m.car_id === car.id;
          return <button key={m.user_id} type="button" className={`filter-chip${inIt ? " filter-chip--active" : ""}`}
            onClick={() => run(() => act("car.join", { user_id: m.user_id, car_id: inIt ? null : car.id }))}>{m.name}</button>;
        })}
      </div>
    </Field>
  );
}

/** Turn on live location for this device. The trip's members see where you are on the map; the public never does. */
function ShareLocation() {
  const { state, act, me } = useLoadedTrip();
  const { run, err, setErr } = useRun();
  const tripId = state.trip.id;
  const serverOn = !!state.members.find(m => m.user_id === me?.id)?.sharing_location;
  const [here, setHere] = useState(false);
  const [tracker, setTracker] = useState(false);
  useEffect(() => { setHere(localStorage.getItem(shareKey(tripId)) === "1"); }, [tripId]);
  const sharers = state.locations.length;

  async function turnOn() {
    if (!("geolocation" in navigator)) { setErr("This browser can't share its location."); return; }
    // Asking for one position first brings up the browser's permission question.
    const ok = await new Promise<boolean>(res => navigator.geolocation.getCurrentPosition(() => res(true), e => {
      setErr(e.code === 1 ? "Location is blocked for this site. Allow it in your browser's site settings, then try again." : "Couldn't get your location. Try again outside or with GPS on.");
      res(false);
    }, { enableHighAccuracy: true, timeout: 20_000 }));
    if (!ok) return;
    localStorage.setItem(shareKey(tripId), "1");
    setHere(true);
    await run(() => act("location.share", { on: true }));
  }
  async function turnOff() {
    localStorage.removeItem(shareKey(tripId));
    setHere(false);
    await run(() => act("location.share", { on: false }));
  }

  return (
    <div className="card share-card">
      <div className="flex items-center gap-2" style={{ justifyContent: "space-between", flexWrap: "wrap" }}>
        <div>
          <h2 className="section-title" style={{ margin: 0 }}>📡 Live location</h2>
          <p className="settings-hint">
            {serverOn && here ? "You're sharing from this device. Keep Redline open on the drive: the screen stays on while you're moving."
              : serverOn ? "You're sharing from OwnTracks or another device."
              : "Show the others where your car is on the map during the trip. Only people on the trip see it."}
            {sharers > 0 && ` ${sharers} ${sharers === 1 ? "person is" : "people are"} sharing right now.`}
          </p>
        </div>
        <div className="flex gap-2" style={{ flexWrap: "wrap" }}>
          {!(serverOn && here) && <button className={`btn btn-sm ${serverOn ? "btn-ghost" : "btn-primary"}`} onClick={turnOn}>{serverOn ? "Share from this device" : "Share my location"}</button>}
          {serverOn && <button className="btn btn-secondary btn-sm" onClick={turnOff}>Stop sharing</button>}
          <button className="btn btn-ghost btn-sm" onClick={() => setTracker(true)}>🔒 Share with the phone locked</button>
        </div>
      </div>
      {tracker && <TrackerSetup onClose={() => setTracker(false)} />}
      <ErrorLine err={err} />
    </div>
  );
}
