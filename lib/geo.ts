// Place search (Photon, which finds places as you type; OpenStreetMap's Nominatim as a backup) and driving routes (the public OSRM server). Both are free and need
// no account. Calls go from this server, never with anything about who's asking.
import crypto from "crypto";
import db from "./db";
import type { Route } from "./types";

const UA = "Redline-trip-planner/0.1 (self-hosted)";
const NOMINATIM = process.env.NOMINATIM_URL || "https://nominatim.openstreetmap.org";
const PHOTON = process.env.PHOTON_URL || "https://photon.komoot.io";
const OSRM = process.env.OSRM_URL || "https://router.project-osrm.org";

export interface Place {
  name: string; address: string; lat: number; lng: number; kind?: string;
  /** The street was found but not the house: the pin is on the street, to be dragged to the exact spot. */
  approx?: boolean;
}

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
async function photon(query: string, near?: { lat: number; lng: number }, onlyTowns = false): Promise<Place[]> {
  const url = new URL("/api/", PHOTON);
  url.search = new URLSearchParams({ q: query, limit: "8", lang: "en" }).toString();
  if (onlyTowns) url.searchParams.set("osm_tag", "place");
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
    const address = [road, town !== name ? town : a.county && a.county !== name ? a.county : "", a.state, a.country].filter(Boolean).join(", ");
    const k = `${name}|${address}`;
    if (seen.has(k)) continue;
    seen.add(k);
    out.push({ name, address, lat, lng, kind: guessKind({ category: a.osm_key, type: a.osm_value } as NomRow) });
  }
  return out;
}

// ---------- addresses ----------
// Typed addresses are messy: "12 mian st springfeild ky". OpenStreetMap often has the street but not every
// house, and it doesn't understand "dr" or "ky". So: try as typed; spell the short forms out; try the US Census
// (which knows most US house numbers); and finally find the street, near the town that was typed.

const STREET_WORDS: Record<string, string> = {
  dr: "drive", st: "street", rd: "road", ave: "avenue", av: "avenue", ln: "lane", blvd: "boulevard", ct: "court",
  cir: "circle", hwy: "highway", pkwy: "parkway", pl: "place", trl: "trail", ter: "terrace", cres: "crescent",
  sq: "square", rte: "route", cv: "cove", xing: "crossing", sideroad: "sideroad", conc: "concession",
  n: "north", s: "south", e: "east", w: "west", ne: "northeast", nw: "northwest", se: "southeast", sw: "southwest",
  mt: "mount", ft: "fort",
};
const STREET_TYPES = new Set(["drive", "street", "road", "avenue", "lane", "boulevard", "court", "circle", "highway", "parkway", "place", "trail", "terrace", "crescent", "square", "route", "way", "cove", "crossing", "sideroad", "concession", "line", "pike", "run", "loop", "path", "row"]);
const REGIONS: Record<string, string> = {
  al: "alabama", ak: "alaska", az: "arizona", ar: "arkansas", ca: "california", co: "colorado", ct: "connecticut", de: "delaware",
  fl: "florida", ga: "georgia", hi: "hawaii", id: "idaho", il: "illinois", in: "indiana", ia: "iowa", ks: "kansas", ky: "kentucky",
  la: "louisiana", me: "maine", md: "maryland", ma: "massachusetts", mi: "michigan", mn: "minnesota", ms: "mississippi", mo: "missouri",
  mt: "montana", ne: "nebraska", nv: "nevada", nh: "new hampshire", nj: "new jersey", nm: "new mexico", ny: "new york",
  nc: "north carolina", nd: "north dakota", oh: "ohio", ok: "oklahoma", or: "oregon", pa: "pennsylvania", ri: "rhode island",
  sc: "south carolina", sd: "south dakota", tn: "tennessee", tx: "texas", ut: "utah", vt: "vermont", va: "virginia", wa: "washington",
  wv: "west virginia", wi: "wisconsin", wy: "wyoming", dc: "district of columbia",
  on: "ontario", qc: "quebec", bc: "british columbia", ab: "alberta", sk: "saskatchewan", mb: "manitoba", ns: "nova scotia",
  nb: "new brunswick", nl: "newfoundland and labrador", pe: "prince edward island", yt: "yukon", nt: "northwest territories", nu: "nunavut",
};
const US = new Set(Object.keys(REGIONS).slice(0, 51));

/** "12 mian st springfeild ky 40000" → "12 mian street springfeild kentucky 40000". */
export function expand(q: string): string {
  const words = q.replace(/[.,]/g, " ").split(/\s+/).filter(Boolean);
  // The state or province: the last word, or the one before a zip/postal code.
  let r = words.length - 1;
  if (r > 0 && /^(\d{5}(-\d{4})?|[a-z]\d[a-z])$/i.test(words[r])) r--;
  if (r > 0 && /^[a-z]\d[a-z]$/i.test(words[r + 1] ?? "") && /^\d[a-z]\d$/i.test(words[r + 2] ?? "")) r = words.length - 3;
  return words.map((w, i) => {
    const l = w.toLowerCase();
    if (i === r && i > 0 && REGIONS[l]) return REGIONS[l];
    if (i > 0 && STREET_WORDS[l]) return STREET_WORDS[l];
    return w;
  }).join(" ");
}

/** The US Census address lookup: free, no key, knows most US house numbers. */
async function census(query: string): Promise<Place[]> {
  const url = new URL("https://geocoding.geo.census.gov/geocoder/locations/onelineaddress");
  url.search = new URLSearchParams({ address: query, benchmark: "Public_AR_Current", format: "json" }).toString();
  const r = await fetch(url, { headers: { "User-Agent": UA }, signal: AbortSignal.timeout(8000) });
  if (!r.ok) return [];
  const d = await r.json() as { result?: { addressMatches?: { matchedAddress: string; coordinates: { x: number; y: number } }[] } };
  return (d.result?.addressMatches ?? []).slice(0, 3).map(m => {
    const [street, ...rest] = m.matchedAddress.split(", ");
    const title = street.toLowerCase().replace(/\b\w/g, c => c.toUpperCase());
    return { name: title, address: [title, ...rest.map(x => (x.length > 2 && !/^\d/.test(x) ? x.toLowerCase().replace(/\b\w/g, c => c.toUpperCase()) : x))].join(", "), lat: m.coordinates.y, lng: m.coordinates.x };
  });
}

async function findAddress(query: string, near?: { lat: number; lng: number }): Promise<Place[]> {
  const asTyped = await photon(query, near).catch(() => [] as Place[]);
  if (asTyped.length) return asTyped;
  const full = expand(query);
  if (full.toLowerCase() !== query.toLowerCase()) {
    const spelled = await photon(full, near).catch(() => [] as Place[]);
    if (spelled.length) return spelled;
  }
  const house = full.match(/^(\d+[a-z]?)\s+(.+)$/i);
  if (!house) return [];
  const words = full.split(" ");
  const last = words[words.length - 1].toLowerCase();
  const looksUS = /^\d{5}(-\d{4})?$/.test(last) || Object.entries(REGIONS).some(([k, v]) => US.has(k) && full.toLowerCase().endsWith(v));
  if (looksUS) {
    const c = await census(full).catch(() => [] as Place[]);
    if (c.length) return c;
  }
  // The street without the house number, near the town that was typed after it.
  const rest = house[2].split(" ");
  const typeAt = rest.findIndex(w => STREET_TYPES.has(w.toLowerCase()));
  const streetWords = typeAt >= 0 ? rest.slice(0, typeAt + 1) : rest;
  const placeWords = typeAt >= 0 ? rest.slice(typeAt + 1) : [];
  const region = placeWords.length ? placeWords[placeWords.length - 1] : "";
  // A town name can belong to several places ("Springfield" is dozens), so streets are ranked by the nearest of them.
  const towns = placeWords.length ? (await photon(placeWords.join(" "), undefined, true).catch(() => [] as Place[])).slice(0, 4) : [];
  const nearTown = (p: Place) => towns.reduce<{ t?: Place; km: number }>((best, t) => { const km = kmBetween(p, t); return km < best.km ? { t, km } : best; }, { km: Infinity });
  const streets = await photon([...streetWords, ...placeWords].join(" "), towns[0] ?? near).catch(() => [] as Place[]);
  const list = streets.length || !region ? streets : await photon(`${streetWords.join(" ")} ${region}`, towns[0] ?? near).catch(() => [] as Place[]);
  // Only real streets: a result named like what was typed ("… Drive"), not a shop that happens to match the town.
  const type = typeAt >= 0 ? rest[typeAt].toLowerCase() : "";
  const streetsOnly = type ? list.filter(p => p.name.toLowerCase().split(/\s+/).includes(type)) : list;
  const ranked = streetsOnly.length ? streetsOnly : list;
  if (towns.length) ranked.sort((a, b) => nearTown(a).km - nearTown(b).km);
  return ranked.slice(0, 6).map(p => {
    const n = nearTown(p);
    return { ...p, approx: true, name: `${house[1]} ${p.name}`, address: `${p.address}${n.t && n.km < 15 ? ` (near ${n.t.name})` : ""}` };
  });
}

const kmBetween = (a: { lat: number; lng: number }, b: { lat: number; lng: number }) => haversineKm([a.lat, a.lng], [b.lat, b.lng]);

export async function searchPlaces(q: string, near?: { lat: number; lng: number }): Promise<Place[]> {
  const query = q.trim().slice(0, 200);
  if (query.length < 2) return [];
  const key = `s:${query.toLowerCase()}:${near ? `${near.lat.toFixed(1)},${near.lng.toFixed(1)}` : ""}`;
  const hit = cached(key);
  if (hit) return hit;
  const found = await findAddress(query, near).catch(() => [] as Place[]);
  if (found.length) { remember(key, found); return found; }
  const url = new URL("/search", NOMINATIM);
  url.search = new URLSearchParams({ q: expand(query), format: "jsonv2", addressdetails: "1", limit: "8" }).toString();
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
