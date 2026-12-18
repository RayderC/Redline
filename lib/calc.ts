// Trip maths: gas for each car, and who owes whom. Pure functions, used by the pages and the tests.
import type { Car, Cost, Member, Trip } from "./types";

const round2 = (n: number) => Math.round(n * 100) / 100;

/** Kilograms of CO2 from burning one litre. */
const CO2_PER_LITRE: Record<string, number> = { gas: 2.31, diesel: 2.68, electric: 0 };

export interface CarStats {
  car_id: number;
  people: number[];          // driver first, then passengers
  km: number;
  amount: number;            // litres, or kWh for electric
  unit: "L" | "kWh";
  cost: number;
  perPerson: number;
  co2kg: number;
}

/** Everyone in a car: the driver plus whoever picked it. */
export function carPeople(car: Car, members: Member[]): number[] {
  const inCar = members.filter(m => m.car_id === car.id).map(m => m.user_id);
  const people = car.driver_id != null ? [car.driver_id, ...inCar.filter(id => id !== car.driver_id)] : inCar;
  return people;
}

/** Every car drives the whole route, so each one's estimate is just its economy over the trip's distance. */
export function carStats(cars: Car[], members: Member[], routeKm: number, trip: Pick<Trip, "fuel_price" | "diesel_price" | "kwh_price">): CarStats[] {
  return cars.map(car => {
    const people = carPeople(car, members);
    const amount = Math.max(0, routeKm) * Math.max(0, car.economy) / 100;
    const price = car.fuel === "electric" ? trip.kwh_price : car.fuel === "diesel" ? trip.diesel_price : trip.fuel_price;
    const cost = amount * price;
    return {
      car_id: car.id,
      people,
      km: round2(routeKm),
      amount: round2(amount),
      unit: car.fuel === "electric" ? "kWh" : "L",
      cost: round2(cost),
      perPerson: round2(cost / Math.max(1, people.length)),
      co2kg: round2(amount * (CO2_PER_LITRE[car.fuel] ?? CO2_PER_LITRE.gas)),
    };
  });
}

export interface Balance { user_id: number; paid: number; share: number; net: number }
export interface Transfer { from: number; to: number; amount: number }

/**
 * What each person paid, their share of everything, and the difference (positive: they're owed money).
 * A cost with no share list is split between everyone on the trip. Costs nobody paid yet are left out.
 */
export function balances(costs: Cost[], memberIds: number[]): Balance[] {
  const map = new Map<number, Balance>();
  const get = (id: number) => {
    let b = map.get(id);
    if (!b) { b = { user_id: id, paid: 0, share: 0, net: 0 }; map.set(id, b); }
    return b;
  };
  memberIds.forEach(get);
  for (const c of costs) {
    if (c.paid_by == null || !(c.amount > 0)) continue;
    const who = c.shares.length ? c.shares : memberIds;
    if (!who.length) continue;
    get(c.paid_by).paid += c.amount;
    const each = c.amount / who.length;
    for (const id of who) get(id).share += each;
  }
  return [...map.values()].map(b => ({ ...b, paid: round2(b.paid), share: round2(b.share), net: round2(b.paid - b.share) }));
}

/** The fewest simple payments that even things out: whoever owes most pays whoever is owed most, and so on. */
export function settleUp(list: Balance[]): Transfer[] {
  const owed = list.filter(b => b.net > 0.005).map(b => ({ id: b.user_id, left: b.net })).sort((a, b) => b.left - a.left);
  const owing = list.filter(b => b.net < -0.005).map(b => ({ id: b.user_id, left: -b.net })).sort((a, b) => b.left - a.left);
  const out: Transfer[] = [];
  let i = 0, j = 0;
  while (i < owing.length && j < owed.length) {
    const amount = Math.min(owing[i].left, owed[j].left);
    if (amount > 0.005) out.push({ from: owing[i].id, to: owed[j].id, amount: round2(amount) });
    owing[i].left -= amount;
    owed[j].left -= amount;
    if (owing[i].left <= 0.005) i++;
    if (owed[j].left <= 0.005) j++;
  }
  return out;
}

/** Every day from start to end, inclusive (YYYY-MM-DD). Capped at 120 days. */
export function daysBetween(start: string | null, end: string | null): string[] {
  if (!start) return [];
  const s = new Date(`${start}T12:00:00Z`);
  const e = new Date(`${end || start}T12:00:00Z`);
  if (isNaN(+s) || isNaN(+e) || e < s) return isNaN(+s) ? [] : [start];
  const out: string[] = [];
  for (let d = s; d <= e && out.length < 120; d = new Date(+d + 86_400_000)) out.push(d.toISOString().slice(0, 10));
  return out;
}

export function fmtKm(km: number): string {
  return km >= 100 ? `${Math.round(km).toLocaleString()} km` : `${km.toFixed(1)} km`;
}

export function fmtMinutes(min: number): string {
  const m = Math.round(min);
  const h = Math.floor(m / 60);
  return h ? `${h} h ${String(m % 60).padStart(2, "0")} min` : `${m} min`;
}

export function fmtMoney(n: number, currency = "CAD"): string {
  try { return new Intl.NumberFormat(undefined, { style: "currency", currency }).format(n); }
  catch { return `$${n.toFixed(2)}`; }
}

/** Fuel use is stored as litres per 100 km; people enter and see miles per (US) gallon. */
const MPG_L100 = 235.215;
export const mpgToL100 = (mpg: number) => Math.round((MPG_L100 / mpg) * 100) / 100;
export const l100ToMpg = (l100: number) => Math.round((MPG_L100 / l100) * 10) / 10;

const rad = (d: number) => (d * Math.PI) / 180;
/** Straight-line distance in km. */
export function kmBetween(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const h = Math.sin(rad(b.lat - a.lat) / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(rad(b.lng - a.lng) / 2) ** 2;
  return 12742 * Math.asin(Math.min(1, Math.sqrt(h)));
}

/**
 * Where a new stop fits best: the spot in the route that adds the least extra distance. Never before the start or
 * after the finish. Returns the index to insert at (0 = first).
 */
export function bestSpot(stops: { lat: number; lng: number; kind: string }[], p: { lat: number; lng: number }): number {
  const n = stops.length;
  if (!n) return 0;
  let best = n, cost = Infinity;
  for (let i = 0; i <= n; i++) {
    if (i === 0 && stops[0].kind === "start") continue;
    if (i === n && stops[n - 1].kind === "end") continue;
    const before = stops[i - 1], after = stops[i];
    const c = before && after ? kmBetween(before, p) + kmBetween(p, after) - kmBetween(before, after)
      : before ? kmBetween(before, p) : kmBetween(p, after);
    if (c < cost) { cost = c; best = i; }
  }
  return best;
}
