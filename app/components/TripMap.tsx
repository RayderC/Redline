"use client";

import { useEffect, useRef, useState } from "react";
import type * as ML from "maplibre-gl";
import { kindOf, type Car, type Idea, type LiveLocation, type Member, type Route, type Stop } from "@/lib/types";

/** Where someone clicked on the map, with the name of the place under the pointer when the map knows it. */
export interface MapPoint { lat: number; lng: number; name?: string; kind?: string }

export interface MapProps {
  stops: Stop[];
  route: Route | null;
  ideas?: Idea[];
  showIdeas?: boolean;
  locations?: LiveLocation[];
  members?: Member[];
  cars?: Car[];
  selected?: number | null;
  onSelect?: (stopId: number) => void;
  /** A click on the map (planners: to add a stop there). */
  onMapClick?: (p: MapPoint) => void;
  /** Lets planners drag a stop's pin to move it. */
  onMoveStop?: (stopId: number, lat: number, lng: number) => void;
  /** A place about to be added, shown as a pulsing pin. */
  preview?: { lat: number; lng: number } | null;
  /** Lets the place about to be added be dragged to the exact spot. */
  onPreviewMove?: (lat: number, lng: number) => void;
  /** Changes to this make the map fit everything again. */
  fitKey?: string;
  /** Places found along the route: tap one to add it. */
  finds?: { id: string; name: string; address: string; note: string; lat: number; lng: number }[];
  findEmoji?: string;
  onPickFind?: (id: string) => void;
  /** The part of the map on screen (west, south, east, north), whenever it changes. */
  onView?: (b: [number, number, number, number]) => void;
  className?: string;
}

// OpenFreeMap: free vector maps from OpenStreetMap data, no account or key. Satellite is Esri's free imagery.
const STYLES = {
  dark: "https://tiles.openfreemap.org/styles/dark",
  streets: "https://tiles.openfreemap.org/styles/liberty",
  satellite: {
    version: 8,
    sources: {
      sat: {
        type: "raster", tileSize: 256, maxzoom: 19,
        tiles: ["https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}"],
        attribution: "Imagery © Esri",
      },
    },
    layers: [{ id: "sat", type: "raster", source: "sat" }],
  } as ML.StyleSpecification,
} as const;
type Layer = keyof typeof STYLES;

const esc = (s: string) => s.replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

function ago(iso: string): string {
  const s = Math.max(0, (Date.now() - Date.parse(iso)) / 1000);
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  return `${Math.round(s / 3600)} h ago`;
}

/** A marker's element. The look goes on an inner box: MapLibre positions the outer one and needs it left alone. */
const div = (cls: string, html: string, style = "") => {
  const outer = document.createElement("div");
  const d = document.createElement("div");
  d.className = cls;
  if (style) d.setAttribute("style", style);
  d.innerHTML = html;
  outer.appendChild(d);
  return outer;
};

/** Guess a stop kind from the map's own label classes (OpenMapTiles). */
function kindFromClass(c: string): string | undefined {
  if (/campsite|camp_site|caravan/.test(c)) return "campsite";
  if (/lodging|hotel|motel|hostel/.test(c)) return "hotel";
  if (/restaurant|fast_food|cafe|bar|beer|ice_cream/.test(c)) return "food";
  if (/fuel|charging/.test(c)) return "fuel";
  if (/attraction|museum|viewpoint|peak|waterfall|beach|park|monument/.test(c)) return "sight";
  return undefined;
}

/** The trip on a map: numbered stops, the driving route, ideas and where the cars are right now. */
export default function TripMap(p: MapProps) {
  const el = useRef<HTMLDivElement>(null);
  const lib = useRef<typeof ML | null>(null);
  const map = useRef<ML.Map | null>(null);
  const marks = useRef<{ stops: ML.Marker[]; ideas: ML.Marker[]; cars: ML.Marker[]; finds: ML.Marker[]; preview?: ML.Marker }>({ stops: [], ideas: [], cars: [], finds: [] });
  const [ready, setReady] = useState(false);
  const [styleGen, setStyleGen] = useState(0);
  const [layer, setLayer] = useState<Layer>("dark");
  const [failed, setFailed] = useState(false);
  const fitted = useRef<string | null>(null);
  const cb = useRef({ click: p.onMapClick, select: p.onSelect, move: p.onMoveStop, preview: p.onPreviewMove, find: p.onPickFind, view: p.onView });
  useEffect(() => { cb.current = { click: p.onMapClick, select: p.onSelect, move: p.onMoveStop, preview: p.onPreviewMove, find: p.onPickFind, view: p.onView }; });

  // MapLibre needs `window` and WebGL, so it loads in the browser only.
  useEffect(() => {
    let gone = false;
    (async () => {
      const mod = (await import("maplibre-gl")).default as unknown as typeof ML;
      if (gone || !el.current) return;
      lib.current = mod;
      let m: ML.Map;
      try {
        m = new mod.Map({ container: el.current, style: STYLES.dark, center: [-85, 47], zoom: 3.4, attributionControl: { compact: true }, dragRotate: false, pitchWithRotate: false });
      } catch { setFailed(true); return; }
      m.touchZoomRotate.disableRotation();
      m.addControl(new mod.NavigationControl({ showCompass: false }), "top-left");
      m.on("style.load", () => setStyleGen(g => g + 1));
      m.on("click", e => {
        if (!cb.current.click) return;
        if ((e.originalEvent.target as HTMLElement | null)?.closest?.(".maplibregl-marker")) return;
        // The name of whatever label is under the pointer: a campground, a town, a lake…
        const box: [ML.PointLike, ML.PointLike] = [[e.point.x - 6, e.point.y - 6], [e.point.x + 6, e.point.y + 6]];
        const hit = m.queryRenderedFeatures(box).find(f => f.layer.type === "symbol" && typeof f.properties?.name === "string" && f.properties.name);
        const props = hit?.properties ?? {};
        const name = (props["name:en"] || props["name_en"] || props.name) as string | undefined;
        const pt = hit && hit.geometry.type === "Point" ? hit.geometry.coordinates : null;
        cb.current.click({
          lat: pt ? pt[1] : e.lngLat.lat, lng: pt ? pt[0] : e.lngLat.lng,
          name, kind: hit ? kindFromClass(`${props.class ?? ""} ${props.subclass ?? ""}`) : undefined,
        });
      });
      const view = () => { const b = m.getBounds(); cb.current.view?.([b.getWest(), b.getSouth(), b.getEast(), b.getNorth()]); };
      m.on("moveend", view);
      m.once("load", view);
      map.current = m;
      setReady(true);
    })();
    return () => { gone = true; map.current?.remove(); map.current = null; };
  }, []);

  // Map style (the first one is set when the map is made).
  const firstStyle = useRef(true);
  useEffect(() => {
    if (!ready) return;
    if (firstStyle.current) { firstStyle.current = false; if (layer === "dark") return; }
    map.current?.setStyle(STYLES[layer]);
  }, [ready, layer]);

  // The map changes size with the page (side panel, phone rotation).
  useEffect(() => {
    if (!ready || !el.current) return;
    const ro = new ResizeObserver(() => map.current?.resize());
    ro.observe(el.current);
    return () => ro.disconnect();
  }, [ready]);

  // The route: a soft glow under a bright line, in the theme's purple. A new style drops its layers, so it's redrawn per style.
  useEffect(() => {
    const m = map.current;
    if (!ready || !m || !styleGen) return;
    const coords = (p.route?.line ?? []).map(([lat, lng]) => [lng, lat]);
    const data: GeoJSON.Feature = { type: "Feature", properties: {}, geometry: { type: "LineString", coordinates: coords.length > 1 ? coords : [] } };
    const src = m.getSource("route") as ML.GeoJSONSource | undefined;
    if (src) src.setData(data);
    else {
      m.addSource("route", { type: "geojson", data });
      m.addLayer({ id: "route-glow", type: "line", source: "route", layout: { "line-join": "round", "line-cap": "round" }, paint: { "line-color": "#a855f7", "line-width": 14, "line-opacity": 0.3, "line-blur": 6 } });
      m.addLayer({ id: "route-line", type: "line", source: "route", layout: { "line-join": "round", "line-cap": "round" }, paint: { "line-color": "#c084fc", "line-width": 4 } });
    }
    m.setPaintProperty("route-line", "line-dasharray", p.route?.straight ? [2, 2] : [1, 0]);
  }, [ready, styleGen, p.route]);

  // Stops.
  const canMove = !!p.onMoveStop;
  useEffect(() => {
    const m = map.current, mod = lib.current;
    if (!ready || !m || !mod) return;
    marks.current.stops.forEach(x => x.remove());
    marks.current.stops = p.stops.map((s, i) => {
      const k = kindOf(s.kind);
      const elm = div(`pin${p.selected === s.id ? " pin-on" : ""}${canMove ? " pin-move" : ""}`, `<span class="pin-n">${i + 1}</span><span class="pin-e">${k.emoji}</span>`, `--pin:${k.color}`);
      elm.title = canMove ? `${s.name} (drag to move)` : s.name;
      const mk = new mod.Marker({ element: elm, anchor: "bottom", draggable: canMove })
        .setLngLat([s.lng, s.lat])
        .setPopup(new mod.Popup({ offset: 40, closeButton: false }).setHTML(`<b>${i + 1}. ${esc(s.name)}</b>${s.address ? `<br><span class="pop-sub">${esc(s.address)}</span>` : ""}${s.day ? `<br><span class="pop-sub">${esc(s.day)}${s.arrive_time ? ` · ${esc(s.arrive_time)}` : ""}</span>` : ""}`))
        .addTo(m);
      elm.addEventListener("click", () => cb.current.select?.(s.id));
      if (canMove) mk.on("dragend", () => { const ll = mk.getLngLat(); cb.current.move?.(s.id, ll.lat, ll.lng); });
      if (p.selected === s.id) mk.getElement().style.zIndex = "5";
      return mk;
    });
  }, [ready, p.stops, p.selected, canMove]);

  // Ideas.
  useEffect(() => {
    const m = map.current, mod = lib.current;
    if (!ready || !m || !mod) return;
    marks.current.ideas.forEach(x => x.remove());
    marks.current.ideas = !p.showIdeas ? [] : (p.ideas ?? []).filter(i => i.lat != null && i.lng != null && !i.stop_id).map(i =>
      new mod.Marker({ element: div("idea-pin", "💡") })
        .setLngLat([i.lng!, i.lat!])
        .setPopup(new mod.Popup({ offset: 16, closeButton: false }).setHTML(`<b>💡 ${esc(i.title)}</b><br><span class="pop-sub">${i.votes.length} vote${i.votes.length === 1 ? "" : "s"}</span>`))
        .addTo(m));
  }, [ready, p.ideas, p.showIdeas]);

  // Places found along the route.
  useEffect(() => {
    const m = map.current, mod = lib.current;
    if (!ready || !m || !mod) return;
    marks.current.finds.forEach(x => x.remove());
    marks.current.finds = (p.finds ?? []).map(f => {
      const el = div("find-pin", p.findEmoji ?? "📍");
      el.title = `${f.name}${f.note ? ` (${f.note})` : ""}`;
      el.addEventListener("click", e => { e.stopPropagation(); cb.current.find?.(f.id); });
      return new mod.Marker({ element: el }).setLngLat([f.lng, f.lat]).addTo(m);
    });
  }, [ready, p.finds, p.findEmoji]);

  // Live cars.
  useEffect(() => {
    const m = map.current, mod = lib.current;
    if (!ready || !m || !mod) return;
    marks.current.cars.forEach(x => x.remove());
    marks.current.cars = (p.locations ?? []).map(loc => {
      const who = p.members?.find(x => x.user_id === loc.user_id);
      const car = p.cars?.find(c => c.id === who?.car_id);
      const stale = Date.now() - Date.parse(loc.at) > 15 * 60_000;
      return new mod.Marker({ element: div(`car-pin${stale ? " car-stale" : ""}`, car?.emoji ?? "🙂", `--car:${car?.color ?? "#22d3ee"}`) })
        .setLngLat([loc.lng, loc.lat])
        .setPopup(new mod.Popup({ offset: 20, closeButton: false }).setHTML(`<b>${esc(who?.name ?? "Someone")}</b>${car ? ` · ${esc(car.name)}` : ""}<br><span class="pop-sub">${ago(loc.at)}${loc.speed ? ` · ${Math.round(loc.speed * 2.23694)} mph` : ""}</span>`))
        .addTo(m);
    });
  }, [ready, p.locations, p.members, p.cars]);

  // The place about to be added.
  const pv = p.preview ? { lat: p.preview.lat, lng: p.preview.lng } : null;
  const pvKey = pv ? `${pv.lat},${pv.lng}` : "";
  useEffect(() => {
    const m = map.current, mod = lib.current;
    if (!ready || !m || !mod) return;
    marks.current.preview?.remove();
    marks.current.preview = undefined;
    if (!pv) return;
    const mk = new mod.Marker({ element: div(`preview-pin${cb.current.preview ? " preview-move" : ""}`, ""), draggable: !!cb.current.preview }).setLngLat([pv.lng, pv.lat]).addTo(m);
    mk.on("dragend", () => { const ll = mk.getLngLat(); cb.current.preview?.(ll.lat, ll.lng); });
    marks.current.preview = mk;
    if (!m.getBounds().contains([pv.lng, pv.lat])) m.flyTo({ center: [pv.lng, pv.lat], zoom: Math.max(m.getZoom(), 9) });
  }, [ready, pvKey]); // eslint-disable-line react-hooks/exhaustive-deps

  // Fit everything in view: at first, and whenever fitKey changes.
  useEffect(() => {
    const m = map.current, mod = lib.current;
    if (!ready || !m || !mod) return;
    const key = p.fitKey ?? "";
    if (fitted.current === key) return;
    const pts: [number, number][] = [...p.stops.map(s => [s.lng, s.lat] as [number, number]), ...(p.locations ?? []).map(l => [l.lng, l.lat] as [number, number])];
    if (!pts.length) return;
    const first = fitted.current === null;
    fitted.current = key;
    if (pts.length === 1) m.jumpTo({ center: pts[0], zoom: 10 });
    else {
      const b = new mod.LngLatBounds(pts[0], pts[0]);
      pts.forEach(x => b.extend(x));
      m.fitBounds(b, { padding: 60, maxZoom: 12, duration: first ? 0 : 600 });
    }
  }, [ready, p.fitKey, p.stops, p.locations]);

  // Glide to the selected stop.
  const sel = p.selected == null ? null : p.stops.find(x => x.id === p.selected) ?? null;
  useEffect(() => {
    if (ready && sel) map.current?.easeTo({ center: [sel.lng, sel.lat], duration: 500 });
  }, [ready, sel?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className={`trip-map-wrap ${p.className ?? ""}`}>
      <div ref={el} className={`trip-map${p.onMapClick ? " trip-map-add" : ""}`} />
      {failed && <div className="map-failed">This browser can&apos;t draw the map (it needs WebGL). The stops are still listed.</div>}
      <div className="map-layers" role="group" aria-label="Map style">
        {(Object.keys(STYLES) as Layer[]).map(k => (
          <button key={k} type="button" className={layer === k ? "on" : ""} onClick={() => setLayer(k)}>{k === "dark" ? "Dark" : k === "streets" ? "Streets" : "Satellite"}</button>
        ))}
      </div>
    </div>
  );
}
