// The maths behind the extras: gas range warnings, the convoy and the leaderboard. Pure functions, used by the
// pages and the tests. Distances in km, like the rest of the data; the pages show miles.
import { carPeople, carStats } from "./calc";
import type { Arrival, Car, LiveLocation, Member, Route, Stop, Trip } from "./types";

type Pt = [number, number];
const kx = (lat: number) => 111.32 * Math.cos((lat * Math.PI) / 180);
/** Distance in km, flat-earth (fine for nearby points). */
const flatKm = (a: Pt, b: Pt) => Math.hypot((a[1] - b[1]) * kx((a[0] + b[0]) / 2), (a[0] - b[0]) * 110.57);

/** Distance from the start of the line to each of its points. */
export function alongKm(line: Pt[]): number[] {
  const out = [0];
  for (let i = 1; i < line.length; i++) out.push(out[i - 1] + flatKm(line[i - 1], line[i]));
  return out;
}

/** The nearest point of the line, searching from `from` on (stops are in route order). */
export function nearestIndex(line: Pt[], p: Pt, from = 0): { i: number; km: number } {
  let best = { i: from, km: Infinity };
  for (let i = from; i < line.length; i++) {
    const d = flatKm(line[i], p);
    if (d < best.km) best = { i, km: d };
  }
  return best;
}

/** Where each stop sits on the route line. */
export function stopIndexes(line: Pt[], stops: Pick<Stop, "lat" | "lng">[]): number[] {
  let from = 0;
  return stops.map(s => { const n = nearestIndex(line, [s.lat, s.lng], from); from = n.i; return n.i; });
}

// ---------- gas range ----------

export interface Stretch { from: number; to: number; km: number }
export interface RangeCheck { car_id: number; rangeKm: number; long: Stretch[] }

/** How far a full tank goes, keeping 15% in reserve. 0 when the tank size isn't set. */
export const rangeKm = (car: Pick<Car, "tank" | "economy">) => (car.tank > 0 && car.economy > 0 ? (car.tank / car.economy) * 100 * 0.85 : 0);

/**
 * Every stretch between places to fill up (the start and gas stops) that's longer than a car's range. Stops are
 * indexes into `stops`; `to` is the next gas stop or the end of the trip.
 */
export function rangeChecks(cars: Car[], stops: Pick<Stop, "kind">[], route: Pick<Route, "legs"> | null): RangeCheck[] {
  if (!route || stops.length < 2 || route.legs.length < stops.length - 1) return [];
  const stretches: Stretch[] = [];
  let from = 0, km = 0;
  for (let i = 1; i < stops.length; i++) {
    km += route.legs[i - 1].km;
    if (stops[i].kind === "fuel" || i === stops.length - 1) { stretches.push({ from, to: i, km }); from = i; km = 0; }
  }
  return cars.map(c => {
    const r = rangeKm(c);
    return { car_id: c.id, rangeKm: r, long: r ? stretches.filter(s => s.km > r) : [] };
  });
}

/** The part of the route line between two stops, to search for gas along it. */
export function lineBetween(line: Pt[], stops: Pick<Stop, "lat" | "lng">[], from: number, to: number): Pt[] {
  const idx = stopIndexes(line, stops);
  return line.slice(idx[from], idx[to] + 1);
}

// ---------- fewest fill-ups ----------

/**
 * Where the next fill-up can go. Starting full at `from` (km along the route) with `range` km per tank: anywhere from
 * `lo` to `hi` keeps the total number of fill-ups as low as it can be. null when the tank reaches the end.
 */
export function nextFill(total: number, from: number, range: number): { lo: number; hi: number; left: number } | null {
  if (!(range > 0) || total - from <= range) return null;
  const hi = from + range;
  // Fill-ups still needed after this one if it's as late as possible.
  const left = Math.max(0, Math.ceil((total - hi) / range - 1e-9) - 1);
  return { lo: Math.max(from, total - (left + 1) * range), hi, left };
}

/** The fewest fill-ups for a trip of `total` km. */
export function fewestFills(total: number, range: number): number {
  let n = 0, at = 0;
  for (let f = nextFill(total, at, range); f; f = nextFill(total, at, range)) { n++; at = f.hi; if (n > 200) break; }
  return n;
}

/** The car that has to stop first (of those with a tank size): the whole group stops when it does. */
export function thirstiest(cars: Car[]): { car: Car; rangeKm: number } | null {
  return cars.filter(c => rangeKm(c) > 0).map(car => ({ car, rangeKm: rangeKm(car) })).sort((a, b) => a.rangeKm - b.rangeKm)[0] ?? null;
}

/** The route line with its distances stretched to the real driving distance. */
export function routeAlong(route: Pick<Route, "line" | "km">): number[] {
  const along = alongKm(route.line);
  const total = along[along.length - 1] || 1;
  const k = route.km > 0 ? route.km / total : 1;
  return along.map(a => a * k);
}

/** The piece of the line between two distances along it. */
export function lineSlice(line: Pt[], along: number[], fromKm: number, toKm: number): Pt[] {
  let a = along.findIndex(x => x >= fromKm); if (a < 0) a = line.length - 1;
  let b = along.findIndex(x => x > toKm); if (b < 0) b = line.length;
  a = Math.max(0, a - 1);
  return line.slice(a, Math.max(b + 1, a + 2));
}

/** How far along the route a place is, looking only between two distances, and how far off it. */
export function placeAlong(line: Pt[], along: number[], p: Pt, fromKm = 0, toKm = Infinity): { km: number; off: number } {
  let best = { km: fromKm, off: Infinity };
  for (let i = 0; i < line.length; i++) {
    if (along[i] < fromKm || along[i] > toKm) continue;
    const d = flatKm(line[i], p);
    if (d < best.off) best = { km: along[i], off: d };
  }
  return best;
}

/** The best station for a fill-up: one that keeps the count lowest if there is one, close to the road, and late. */
export function pickStation<T extends { lat: number; lng: number }>(finds: T[], line: Pt[], along: number[], win: { lo: number; hi: number }, from: number): { find: T; km: number; off: number } | null {
  const list = finds.map(find => ({ find, ...placeAlong(line, along, [find.lat, find.lng], from, win.hi) }))
    .filter(x => x.off < 3 && x.km > from + 1);
  const good = list.filter(x => x.km >= win.lo);
  // Inside the window any station is as good for the count, so an easy one near the road wins. Outside it, the furthest.
  if (good.length) return good.sort((a, b) => Math.round(a.off * 2) - Math.round(b.off * 2) || b.km - a.km)[0];
  return list.sort((a, b) => b.km - a.km)[0] ?? null;
}

// ---------- convoy ----------

export interface ConvoyCar {
  car_id: number; user_id: number; at: string;
  /** km along the route, and how far off it they are. */
  along: number; offKm: number;
  /** The next stop ahead (index into stops), how far, and roughly how long. null past the last stop. */
  next: number | null; toNextKm: number; toNextMin: number;
  /** Behind the car in front: km and minutes. null for the leader. */
  gapKm: number | null; gapMin: number | null;
}

/** Each car with someone sharing their location: where it is on the route, the next stop, and the gaps. */
export function convoy(cars: Car[], members: Member[], locations: LiveLocation[], stops: Stop[], route: Route | null): ConvoyCar[] {
  if (!route || route.line.length < 2 || !locations.length) return [];
  const along = alongKm(route.line);
  const idx = stopIndexes(route.line, stops);
  const stopAlong = idx.map(i => along[i]);
  const speed = route.minutes > 0 ? route.km / route.minutes : 1.2;      // km per minute
  const out: ConvoyCar[] = [];
  for (const car of cars) {
    const people = carPeople(car, members);
    const loc = locations.filter(l => people.includes(l.user_id)).sort((a, b) => b.at.localeCompare(a.at))[0];
    if (!loc) continue;
    const n = nearestIndex(route.line, [loc.lat, loc.lng]);
    const here = along[n.i];
    const next = stopAlong.findIndex(a => a > here + 0.3);
    const toNextKm = next >= 0 ? stopAlong[next] - here : 0;
    const leg = next > 0 ? route.legs[next - 1] : undefined;
    const legSpeed = leg && leg.minutes > 0 ? leg.km / leg.minutes : speed;
    out.push({
      car_id: car.id, user_id: loc.user_id, at: loc.at, along: here, offKm: n.km,
      next: next >= 0 ? next : null, toNextKm, toNextMin: next >= 0 ? toNextKm / legSpeed : 0, gapKm: null, gapMin: null,
    });
  }
  out.sort((a, b) => b.along - a.along);
  out.forEach((c, i) => { if (i > 0) { c.gapKm = out[i - 1].along - c.along; c.gapMin = c.gapKm / speed; } });
  return out;
}

// ---------- leaderboard ----------

export interface BoardRow {
  car_id: number;
  /** Stops it got to before the others. */
  first: number;
  /** Top speed, metres per second. 0: none seen yet. */
  speed: number;
  /** Litres per 100 km: lower is better. */
  economy: number;
  people: number;
  /** Gas for the whole trip, in dollars. */
  cost: number;
}
export type BoardColumn = "first" | "speed" | "economy" | "people" | "cost";
export interface Board {
  /** One row per car: most stops reached first, then top speed, then the cheapest on gas. */
  rows: BoardRow[];
  /** Which cars lead each column. Empty when there's nothing to compare, or every car is level. */
  best: Record<BoardColumn, number[]>;
  /** Each stop someone reached: who got there first. */
  firsts: { stop_id: number; car_id: number; at: string }[];
}

export function leaderboard(cars: Car[], members: Member[], arrivals: Arrival[], routeKm: number, trip: Pick<Trip, "fuel_price" | "diesel_price">): Board {
  const firsts = new Map<number, Arrival>();
  for (const a of arrivals) { const f = firsts.get(a.stop_id); if (!f || a.at < f.at) firsts.set(a.stop_id, a); }
  const count = new Map<number, number>();
  for (const f of firsts.values()) count.set(f.car_id, (count.get(f.car_id) ?? 0) + 1);
  const stats = carStats(cars, members, routeKm, trip);
  const rows: BoardRow[] = cars.map((c, i) => ({
    car_id: c.id, first: count.get(c.id) ?? 0, speed: c.top_speed ?? 0, economy: c.economy, people: stats[i].people.length, cost: stats[i].cost,
  })).sort((a, b) => b.first - a.first || b.speed - a.speed || a.cost - b.cost);
  const lead = (k: BoardColumn, low = false) => {
    const known = rows.filter(r => r[k] > 0);
    const top = (low ? Math.min : Math.max)(...known.map(r => r[k]));
    const ids = known.filter(r => r[k] === top).map(r => r.car_id);
    // For gas and MPG a car with no number is unknown, not worse; for the rest it's simply behind.
    return ids.length === (low ? known : rows).length ? [] : ids;
  };
  return {
    rows,
    best: { first: lead("first"), speed: lead("speed"), economy: lead("economy", true), people: lead("people"), cost: lead("cost", true) },
    firsts: [...firsts.values()].map(f => ({ stop_id: f.stop_id, car_id: f.car_id, at: f.at })),
  };
}
