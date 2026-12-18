// Place search (Photon, which finds places as you type; OpenStreetMap's Nominatim as a backup) and driving routes (the public OSRM server). Both are free and need
// no account. Calls go from this server, never with anything about who's asking.
import crypto from "crypto";
import db from "./db";
import type { Route } from "./types";

const UA = "Redline-trip-planner/0.1 (self-hosted)";
const NOMINATIM = process.env.NOMINATIM_URL || "https://nominatim.openstreetmap.org";
const PHOTON = process.env.PHOTON_URL || "https://photon.komoot.io";
const OSRM = process.env.OSRM_URL || "https://router.project-osrm.org";

export interface Place { name: string; address: string; lat: number; lng: number; kind?: string }

// Nominatim asks for at most one request a second, so calls queue up behind each other.
let chain: Promise<unknown> = Promise.resolve();
let last = 0;
function politely<T>(fn: () => Promise<T>): Promise<T> {
  const run = chain.then(async () => {
    const wait = last + 1100 - Date.now();
    if (wait > 0) await new Promise(r => setTimeout(r, wait));
    last = Date.now();
    return fn();
  });
  chain = run.catch(() => {});
  return run;
}

const cache = new Map<string, { at: number; data: Place[] }>();
function cached(key: string): Place[] | undefined {
  const c = cache.get(key);
  if (c && Date.now() - c.at < 24 * 3600_000) return c.data;
  return undefined;
}
function remember(key: string, data: Place[]) {
  if (cache.size > 2000) cache.delete(cache.keys().next().value!);
  cache.set(key, { at: Date.now(), data });
}

interface NomRow { lat: string; lon: string; name?: string; display_name: string; category?: string; type?: string; address?: Record<string, string> }

function shortAddress(r: NomRow): string {
  const a = r.address ?? {};
  const town = a.city || a.town || a.village || a.hamlet || a.municipality || a.county || "";
  return [a.road, town, a.state || a.province, a.country].filter(Boolean).join(", ") || r.display_name;
}

function guessKind(r: NomRow): string | undefined {
  const t = `${r.category}:${r.type}`;
  if (/camp_site|caravan_site/.test(t)) return "campsite";
  if (/hotel|motel|hostel|chalet|guest_house/.test(t)) return "hotel";
  if (/restaurant|fast_food|cafe|pub|bar/.test(t)) return "food";
  if (/fuel|charging_station/.test(t)) return "fuel";
  if (/viewpoint|attraction|museum|peak|waterfall|beach|park/.test(t)) return "sight";
  return undefined;
}

const toPlace = (r: NomRow): Place => ({
  name: r.name || r.display_name.split(",")[0],
  address: shortAddress(r),
  lat: Number(r.lat),
  lng: Number(r.lon),
  kind: guessKind(r),
});

interface PhotonFeature { geometry: { coordinates: [number, number] }; properties: Record<string, string | undefined> }

/** Photon: made for search-as-you-type, so "algonq" already finds Algonquin Park. */
async function photon(query: string, near?: { lat: number; lng: number }): Promise<Place[]> {
  const url = new URL("/api/", PHOTON);
  url.search = new URLSearchParams({ q: query, limit: "8", lang: "en" }).toString();
  if (near) { url.searchParams.set("lat", String(near.lat)); url.searchParams.set("lon", String(near.lng)); url.searchParams.set("location_bias_scale", "0.3"); url.searchParams.set("zoom", "7"); }
  const r = await fetch(url, { headers: { "User-Agent": UA }, signal: AbortSignal.timeout(6000) });
  if (!r.ok) throw new Error(`Place search answered ${r.status}`);
  const d = (await r.json()) as { features?: PhotonFeature[] };
  const seen = new Set<string>();
  const out: Place[] = [];
  for (const f of d.features ?? []) {
    const a = f.properties;
    const [lng, lat] = f.geometry.coordinates;
    const town = a.city || a.town || a.village || a.district || a.county;
    const name = a.name || [a.housenumber, a.street].filter(Boolean).join(" ") || town;
    if (!name || !Number.isFinite(lat) || !Number.isFinite(lng)) continue;
    const road = a.street ? [a.housenumber, a.street].filter(Boolean).join(" ") : "";
    const address = [road, town !== name ? town : "", a.state, a.country].filter(Boolean).join(", ");
    const k = `${name}|${address}`;
    if (seen.has(k)) continue;
    seen.add(k);
    out.push({ name, address, lat, lng, kind: guessKind({ category: a.osm_key, type: a.osm_value } as NomRow) });
  }
  return out;
}

export async function searchPlaces(q: string, near?: { lat: number; lng: number }): Promise<Place[]> {
  const query = q.trim().slice(0, 200);
  if (query.length < 2) return [];
  const key = `s:${query.toLowerCase()}:${near ? `${near.lat.toFixed(1)},${near.lng.toFixed(1)}` : ""}`;
  const hit = cached(key);
  if (hit) return hit;
  try {
    const found = await photon(query, near);
    if (found.length) { remember(key, found); return found; }
  } catch { /* Photon is down: try Nominatim */ }
  const url = new URL("/search", NOMINATIM);
  url.search = new URLSearchParams({ q: query, format: "jsonv2", addressdetails: "1", limit: "8" }).toString();
  if (near) {
    // Leans results toward where the trip is, without excluding anything.
    const d = 3;
    url.searchParams.set("viewbox", `${near.lng - d},${near.lat + d},${near.lng + d},${near.lat - d}`);
  }
  const rows = await politely(async () => {
    const r = await fetch(url, { headers: { "User-Agent": UA, "Accept-Language": "en" }, signal: AbortSignal.timeout(10_000) });
    if (!r.ok) throw new Error(`Place search answered ${r.status}`);
    return (await r.json()) as NomRow[];
  });
  const places = rows.map(toPlace).filter(p => Number.isFinite(p.lat) && Number.isFinite(p.lng));
  remember(key, places);
  return places;
}

export async function reversePlace(lat: number, lng: number): Promise<Place | null> {
  const key = `r:${lat.toFixed(4)},${lng.toFixed(4)}`;
  const hit = cached(key);
  if (hit) return hit[0] ?? null;
  const url = new URL("/reverse", NOMINATIM);
  url.search = new URLSearchParams({ lat: String(lat), lon: String(lng), format: "jsonv2", addressdetails: "1", zoom: "17" }).toString();
  const row = await politely(async () => {
    const r = await fetch(url, { headers: { "User-Agent": UA, "Accept-Language": "en" }, signal: AbortSignal.timeout(10_000) });
    if (!r.ok) throw new Error(`Place lookup answered ${r.status}`);
    return (await r.json()) as NomRow & { error?: string };
  });
  const place = row && !row.error ? { ...toPlace(row), lat, lng } : null;
  remember(key, place ? [place] : []);
  return place;
}

// ---------- routes ----------

/** Straight-line distance in km. */
export function haversineKm(a: [number, number], b: [number, number]): number {
  const R = 6371, rad = Math.PI / 180;
  const dLat = (b[0] - a[0]) * rad, dLng = (b[1] - a[1]) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a[0] * rad) * Math.cos(b[0] * rad) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

/** Lines straight from stop to stop, with a rough drive time (roads are about 1.3 x longer, at 80 km/h). */
export function straightRoute(points: [number, number][]): Route {
  const legs = points.slice(1).map((p, i) => {
    const km = haversineKm(points[i], p) * 1.3;
    return { km: Math.round(km * 10) / 10, minutes: Math.round(km / 80 * 60) };
  });
  return { line: points, legs, km: legs.reduce((s, l) => s + l.km, 0), minutes: legs.reduce((s, l) => s + l.minutes, 0), straight: true };
}

interface OsrmResp { code: string; routes?: { distance: number; duration: number; geometry: { coordinates: [number, number][] }; legs: { distance: number; duration: number }[] }[] }

async function osrm(points: [number, number][]): Promise<Route> {
  const coords = points.map(([lat, lng]) => `${lng.toFixed(6)},${lat.toFixed(6)}`).join(";");
  const url = `${OSRM}/route/v1/driving/${coords}?overview=full&geometries=geojson&steps=false`;
  const r = await fetch(url, { headers: { "User-Agent": UA }, signal: AbortSignal.timeout(20_000) });
  if (!r.ok) throw new Error(`Routing answered ${r.status}`);
  const d = (await r.json()) as OsrmResp;
  const route = d.routes?.[0];
  if (d.code !== "Ok" || !route) throw new Error(`Routing said ${d.code}`);
  let line = route.geometry.coordinates.map(([lng, lat]) => [lat, lng] as [number, number]);
  // Long trips have tens of thousands of points; a few thousand draw the same.
  if (line.length > 6000) { const step = Math.ceil(line.length / 6000); line = line.filter((_, i) => i % step === 0 || i === line.length - 1); }
  const legs = route.legs.map(l => ({ km: Math.round(l.distance / 100) / 10, minutes: Math.round(l.duration / 60) }));
  return { line, legs, km: route.distance / 1000, minutes: route.duration / 60, straight: false };
}

const routeKey = (points: [number, number][]) =>
  crypto.createHash("sha1").update(points.map(p => `${p[0].toFixed(5)},${p[1].toFixed(5)}`).join(";")).digest("hex");

/**
 * The driving route through the stops in order. Cached by the coordinates, so moving a stop or adding one
 * fetches it again and nothing else does. When the routing server can't be reached, straight lines stand in.
 */
export async function routeFor(points: [number, number][]): Promise<Route> {
  if (points.length < 2) return { line: points, legs: [], km: 0, minutes: 0, straight: false };
  const key = routeKey(points);
  const row = db.prepare("SELECT data FROM route_cache WHERE key = ?").get(key) as { data: string } | undefined;
  if (row) return JSON.parse(row.data) as Route;
  try {
    // The public server takes up to 100 points a request; longer trips go in pieces that share their ends.
    const parts: Route[] = [];
    for (let i = 0; i < points.length - 1; i += 49) parts.push(await osrm(points.slice(i, i + 50)));
    const route: Route = {
      line: parts.flatMap((p, i) => (i ? p.line.slice(1) : p.line)),
      legs: parts.flatMap(p => p.legs),
      km: parts.reduce((s, p) => s + p.km, 0),
      minutes: parts.reduce((s, p) => s + p.minutes, 0),
      straight: false,
    };
    db.prepare("INSERT OR REPLACE INTO route_cache (key, data) VALUES (?, ?)").run(key, JSON.stringify(route));
    db.prepare("DELETE FROM route_cache WHERE key NOT IN (SELECT key FROM route_cache ORDER BY created_at DESC LIMIT 200)").run();
    return route;
  } catch (e) {
    console.warn("[route]", (e as Error).message);
    return straightRoute(points);
  }
}
