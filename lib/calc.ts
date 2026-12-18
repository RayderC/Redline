// Trip maths: gas for each car, and who owes whom. Pure functions, used by the pages and the tests.
import type { Car, Cost, Member, Trip } from "./types";

const round2 = (n: number) => Math.round(n * 100) / 100;

/** Kilograms of CO2 from burning one litre. */
const CO2_PER_LITRE: Record<string, number> = { gas: 2.31, diesel: 2.68, electric: 0 };

export interface CarStats {
  car_id: number;
  people: number[];          // driver first, then passengers
  km: number;
  amount: number;            // US gallons, or kWh for electric
  unit: "gal" | "kWh";
  cost: number;
  perPerson: number;
  co2lb: number;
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
    const used = Math.max(0, routeKm) * Math.max(0, car.economy) / 100;   // litres, or kWh
    const price = car.fuel === "electric" ? trip.kwh_price : car.fuel === "diesel" ? trip.diesel_price : trip.fuel_price;
    const cost = used * price;
    const amount = car.fuel === "electric" ? used : used / L_PER_GAL;
    return {
      car_id: car.id,
      people,
      km: round2(routeKm),
      amount: round2(amount),
      unit: car.fuel === "electric" ? "kWh" : "gal",
      cost: round2(cost),
      perPerson: round2(cost / Math.max(1, people.length)),
      co2lb: round2(used * (CO2_PER_LITRE[car.fuel] ?? CO2_PER_LITRE.gas) * 2.20462),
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

/** Distances are kept in km; everyone sees miles. */
export const KM_PER_MI = 1.609344;
/** Litres in a US gallon. Prices are kept per litre; everyone sees them per gallon. */
export const L_PER_GAL = 3.785411784;
export const kmToMi = (km: number) => km / KM_PER_MI;

export function fmtMiles(km: number): string {
  const mi = kmToMi(km);
  return mi >= 100 ? `${Math.round(mi).toLocaleString("en-US")} mi` : `${mi.toFixed(1)} mi`;
}

export function fmtMinutes(min: number): string {
  const m = Math.round(min);
  const h = Math.floor(m / 60);
  return h ? `${h} h ${String(m % 60).padStart(2, "0")} min` : `${m} min`;
}

/** All money is US dollars. */
export function fmtMoney(n: number): string {
  return new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(n);
}

/** Electric use is kept as kWh per 100 km; shown per 100 miles. */
export const kwhKmToMi = (v: number) => Math.round(v * KM_PER_MI * 10) / 10;
export const kwhMiToKm = (v: number) => Math.round((v / KM_PER_MI) * 100) / 100;
export const perLToGal = (p: number) => Math.round(p * L_PER_GAL * 100) / 100;
export const perGalToL = (p: number) => Math.round((p / L_PER_GAL) * 10000) / 10000;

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
