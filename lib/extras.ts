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

export interface Board {
  /** Stops each car got to first, most first. */
  wins: { car_id: number; stops: number }[];
  bestMpg: number | null; greenest: number | null; cheapest: number | null; party: number | null;
  /** Each stop someone reached: who got there first. */
  firsts: { stop_id: number; car_id: number; at: string }[];
}

export function leaderboard(cars: Car[], members: Member[], arrivals: Arrival[], routeKm: number, trip: Pick<Trip, "fuel_price" | "diesel_price" | "kwh_price">): Board {
  const firsts = new Map<number, Arrival>();
  for (const a of arrivals) { const f = firsts.get(a.stop_id); if (!f || a.at < f.at) firsts.set(a.stop_id, a); }
  const count = new Map<number, number>();
  for (const f of firsts.values()) count.set(f.car_id, (count.get(f.car_id) ?? 0) + 1);
  const wins = cars.map(c => ({ car_id: c.id, stops: count.get(c.id) ?? 0 })).sort((a, b) => b.stops - a.stops);
  const stats = carStats(cars, members, routeKm, trip);
  const top = <T,>(list: T[], score: (x: T) => number, id: (x: T) => number) => (list.length < 2 ? null : id([...list].sort((a, b) => score(a) - score(b))[0]));
  const gas = cars.filter(c => c.fuel !== "electric" && c.economy > 0);
  const crowded = stats.filter(s => s.people.length > 0);
  return {
    wins,
    bestMpg: top(gas, c => c.economy, c => c.id),
    greenest: top(stats, s => s.co2lb, s => s.car_id),
    cheapest: top(crowded, s => s.perPerson, s => s.car_id),
    party: crowded.length < 2 ? null : [...crowded].sort((a, b) => b.people.length - a.people.length)[0].car_id,
    firsts: [...firsts.values()].map(f => ({ stop_id: f.stop_id, car_id: f.car_id, at: f.at })),
  };
}
