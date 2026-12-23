// "Find along the route": gas stations, campgrounds, food and rest areas near the driving line, from
// OpenStreetMap through the free Overpass service. Calls go from this server with nothing about who's asking.
import { brandPattern } from "./brands";
import { haversineKm } from "./geo";

const UA = "Redline-trip-planner/0.1 (self-hosted)";
const SERVERS = (process.env.OVERPASS_URL || "https://overpass-api.de/api/interpreter,https://overpass.private.coffee/api/interpreter,https://overpass.kumi.systems/api/interpreter,https://maps.mail.ru/osm/tools/overpass/api/interpreter").split(",");

export const FIND_KINDS = {
  gas: { label: "Gas", emoji: "⛽", kind: "fuel", radius: 1500, tags: ['nwr["amenity"="fuel"]'] },
  camp: { label: "Campgrounds", emoji: "⛺", kind: "campsite", radius: 15000, tags: ['nwr["tourism"~"^(camp_site|caravan_site)$"]'] },
  food: { label: "Food", emoji: "🍔", kind: "food", radius: 1200, tags: ['nwr["amenity"~"^(restaurant|fast_food|cafe)$"]'] },
  rest: { label: "Rest areas", emoji: "🅿️", kind: "stop", radius: 1000, tags: ['nwr["highway"~"^(rest_area|services)$"]', 'nwr["amenity"="toilets"]["access"!~"private|customers"]'] },
} as const;
export type FindKind = keyof typeof FIND_KINDS;

export interface Find { id: string; name: string; address: string; lat: number; lng: number; kind: string; note: string }

type Pt = [number, number];
const MAX_RESULTS = 250;
/** Looking for certain brands: worth a slightly longer detour, about 3 miles. */
const BRAND_RADIUS = 5000;

/** A few points along the line, at least `stepKm` apart, at most 120 of them: enough for "near the route". */
export function thinLine(line: Pt[], maxPoints = 120): Pt[] {
  if (line.length < 3) return line;
  let total = 0;
  for (let i = 1; i < line.length; i++) total += haversineKm(line[i - 1], line[i]);
  const step = Math.max(1, total / maxPoints);
  const out: Pt[] = [line[0]];
  let since = 0;
  for (let i = 1; i < line.length; i++) {
    since += haversineKm(line[i - 1], line[i]);
    if (since >= step) { out.push(line[i]); since = 0; }
  }
  if (out[out.length - 1] !== line[line.length - 1]) out.push(line[line.length - 1]);
  return out.slice(0, maxPoints + 2);
}

/** "south,west,north,east" boxes around each part of the line, widened by `km`, about 25 km long each. */
export function segmentBoxes(pts: Pt[], km: number): string[] {
  const out: string[] = [];
  let start = 0;
  const box = (a: number, b: number) => {
    const part = pts.slice(a, b + 1);
    const lats = part.map(p => p[0]), lngs = part.map(p => p[1]);
    const dLat = km / 111, dLng = km / (111 * Math.max(0.2, Math.cos((lats[0] * Math.PI) / 180)));
    out.push([Math.min(...lats) - dLat, Math.min(...lngs) - dLng, Math.max(...lats) + dLat, Math.max(...lngs) + dLng].map(n => n.toFixed(4)).join(","));
  };
  let run = 0;
  for (let i = 1; i < pts.length; i++) {
    run += haversineKm(pts[i - 1], pts[i]);
    if (run >= 25 || i === pts.length - 1) { box(start, i); start = i; run = 0; }
  }
  return out.slice(0, 80);
}

/** How far a point is from the nearest part of the line, in km (flat-earth maths, fine at this scale). */
export function kmFromLine(pts: Pt[], p: Pt): number {
  const kx = 111.32 * Math.cos((p[0] * Math.PI) / 180), ky = 110.57;
  let best = Infinity;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i], b = pts[i + 1] ?? pts[i];
    const ax = (a[1] - p[1]) * kx, ay = (a[0] - p[0]) * ky, bx = (b[1] - p[1]) * kx, by = (b[0] - p[0]) * ky;
    const dx = bx - ax, dy = by - ay, len = dx * dx + dy * dy;
    const t = len ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / len)) : 0;
    best = Math.min(best, Math.hypot(ax + t * dx, ay + t * dy));
  }
  return best;
}

interface OsmEl { type: string; id: number; lat?: number; lon?: number; center?: { lat: number; lon: number }; tags?: Record<string, string> }

/**
 * The free servers are often busy, so the next one is asked when the last has failed or taken 5 seconds, and the
 * first good answer wins.
 */
async function askOverpass(query: string): Promise<OsmEl[]> {
  const done = new AbortController();
  const ask = async (server: string) => {
    const r = await fetch(server, { method: "POST", body: new URLSearchParams({ data: query }), headers: { "User-Agent": UA }, signal: AbortSignal.any([done.signal, AbortSignal.timeout(20_000)]) });
    if (!r.ok) throw new Error(`${new URL(server).host} answered ${r.status}`);
    // A busy or broken server can answer 200 with an error page instead of data.
    if (!(r.headers.get("content-type") ?? "").includes("json")) throw new Error(`${new URL(server).host} sent an error page`);
    const d = (await r.json()) as { elements?: OsmEl[]; remark?: string };
    if (d.remark && /error|timed out/i.test(d.remark) && !d.elements?.length) throw new Error(d.remark.slice(0, 120));
    return d.elements ?? [];
  };
  const tries: Promise<OsmEl[]>[] = [];
  try {
    for (const server of SERVERS) {
      const t = ask(server);
      t.catch(() => {});
      tries.push(t);
      const first = await Promise.race([Promise.any(tries).catch(() => null), new Promise<null>(r => setTimeout(() => r(null), 5000))]);
      if (first) return first;
    }
    return await Promise.any(tries);
  } catch (e) {
    throw e instanceof AggregateError ? new Error(e.errors.map(x => (x as Error).message).join("; ").slice(0, 300)) : e;
  } finally { done.abort(); }
}

const cache = new Map<string, { at: number; data: { finds: Find[]; more: boolean } }>();

/**
 * What's near the line. `view` (west, south, east, north) keeps it to the part of the map on screen, and `brands`
 * to places with one of those names.
 */
export async function findAlong(kind: FindKind, line: Pt[], view?: [number, number, number, number], brands: string[] = []): Promise<{ finds: Find[]; more: boolean }> {
  const k = FIND_KINDS[kind];
  const radius = brands.length ? BRAND_RADIUS : k.radius;
  const pattern = brands.length ? brandPattern(brands) : "";
  const wanted = pattern ? new RegExp(pattern, "i") : null;
  const inView = (p: Pt) => !view || (p[1] >= view[0] && p[0] >= view[1] && p[1] <= view[2] && p[0] <= view[3]);
  let pts = line.filter(inView);
  if (pts.length < 2) pts = line;
  pts = thinLine(pts);
  const key = `${kind}:${pts.map(p => `${p[0].toFixed(2)},${p[1].toFixed(2)}`).join(";")}:${view?.map(v => v.toFixed(2)).join(",") ?? ""}:${pattern}`;
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < 3_600_000) return hit.data;

  // Small boxes along the line are quick for the server (a search around a long line isn't); the exact distance
  // check happens here afterwards.
  const boxes = segmentBoxes(pts, radius / 1000);
  // The names are checked by the map service, so a rare brand is never crowded out by everything else.
  const only = pattern ? `[~"^(brand|name|operator)$"~"${pattern}",i]` : "";
  const query = `[out:json][timeout:25];(${boxes.flatMap(bx => k.tags.map(t => `${t}${only}(${bx});`)).join("")});out center ${MAX_RESULTS * 4};`;
  const els = await askOverpass(query);

  const seen = new Set<string>();
  let finds: Find[] = [];
  for (const e of els) {
    const lat = e.lat ?? e.center?.lat, lng = e.lon ?? e.center?.lon;
    if (lat == null || lng == null) continue;
    const t = e.tags ?? {};
    if (wanted && ![t.brand, t.name, t.operator].some(n => n && wanted.test(n))) continue;
    const toilets = t.amenity === "toilets";
    const name = t.name || t.brand || t.operator || (toilets ? "Public toilets" : { gas: "Gas station", camp: "Campground", food: "Place to eat", rest: "Rest area" }[kind]);
    const where = `${name}|${lat.toFixed(3)},${lng.toFixed(3)}`;
    if (seen.has(where)) continue;
    seen.add(where);
    const street = [t["addr:housenumber"], t["addr:street"]].filter(Boolean).join(" ");
    const address = [street, t["addr:city"], t["addr:state"]].filter(Boolean).join(", ");
    const note = [
      kind === "gas" && t.brand && t.brand !== name ? t.brand : "",
      kind === "gas" && (t["fuel:diesel"] === "yes") ? "diesel" : "",
      t.amenity === "fast_food" ? "fast food" : t.amenity === "cafe" ? "café" : "",
      t.cuisine ? t.cuisine.replace(/_/g, " ").split(";")[0] : "",
      t.tourism === "caravan_site" ? "RV park" : "",
      kind === "camp" && t.fee === "no" ? "free" : "",
      t.opening_hours === "24/7" ? "open 24/7" : "",
    ].filter(Boolean).join(" · ");
    finds.push({ id: `${e.type[0]}${e.id}`, name: name.slice(0, 120), address, lat, lng, kind: k.kind, note });
  }
  finds = finds.filter(f => inView([f.lat, f.lng]) && kmFromLine(pts, [f.lat, f.lng]) <= radius / 1000);
  const more = finds.length > MAX_RESULTS;
  if (more) {
    // Too many to show: keep an even spread along the route rather than whichever came first.
    const along = (f: Find) => { let best = 0, d = Infinity; pts.forEach((p, i) => { const x = haversineKm(p, [f.lat, f.lng]); if (x < d) { d = x; best = i; } }); return best; };
    const sorted = finds.map(f => ({ f, i: along(f) })).sort((a, b) => a.i - b.i).map(x => x.f);
    finds = Array.from({ length: MAX_RESULTS }, (_, i) => sorted[Math.floor((i * sorted.length) / MAX_RESULTS)]);
  }
  const data = { finds, more };
  if (cache.size > 100) cache.clear();
  cache.set(key, { at: Date.now(), data });
  return data;
}
