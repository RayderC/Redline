"use client";

import { useEffect, useRef, useState } from "react";
import type * as Leaflet from "leaflet";
import { kindOf, type Car, type Idea, type LiveLocation, type Member, type Route, type Stop } from "@/lib/types";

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
  /** When set, a click on the map picks that point (for adding a stop). */
  onPick?: (lat: number, lng: number) => void;
  picking?: boolean;
  /** Changes to this make the map fit everything again. */
  fitKey?: string;
  className?: string;
}

const TILES = {
  // OpenStreetMap's own tiles, darkened in CSS (.tiles-dark): free, and no account or key.
  dark: { url: "https://tile.openstreetmap.org/{z}/{x}/{y}.png", attr: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>' },
  streets: { url: "https://tile.openstreetmap.org/{z}/{x}/{y}.png", attr: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>' },
  satellite: { url: "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}", attr: "Imagery &copy; Esri" },
} as const;
type Layer = keyof typeof TILES;

const esc = (s: string) => s.replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

function ago(iso: string): string {
  const s = Math.max(0, (Date.now() - Date.parse(iso)) / 1000);
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  return `${Math.round(s / 3600)} h ago`;
}

/** The trip on a map: numbered stops, the driving route, ideas and where the cars are right now. */
export default function TripMap(p: MapProps) {
  const el = useRef<HTMLDivElement>(null);
  const L = useRef<typeof Leaflet | null>(null);
  const map = useRef<Leaflet.Map | null>(null);
  const layers = useRef<{ tiles?: Leaflet.TileLayer; stops?: Leaflet.LayerGroup; route?: Leaflet.LayerGroup; ideas?: Leaflet.LayerGroup; cars?: Leaflet.LayerGroup }>({});
  const [ready, setReady] = useState(false);
  const [layer, setLayer] = useState<Layer>("dark");
  const fitted = useRef<string | null>(null);
  const pickRef = useRef(p.onPick);
  const selectRef = useRef(p.onSelect);
  useEffect(() => { pickRef.current = p.picking ? p.onPick : undefined; selectRef.current = p.onSelect; });

  // Leaflet needs `window`, so it loads in the browser only.
  useEffect(() => {
    let gone = false;
    (async () => {
      const mod = await import("leaflet");
      if (gone || !el.current) return;
      L.current = mod;
      const m = mod.map(el.current, { zoomControl: true, worldCopyJump: true, attributionControl: true }).setView([50, -100], 4);
      m.on("click", (e: Leaflet.LeafletMouseEvent) => pickRef.current?.(e.latlng.lat, e.latlng.lng));
      layers.current.route = mod.layerGroup().addTo(m);
      layers.current.ideas = mod.layerGroup().addTo(m);
      layers.current.stops = mod.layerGroup().addTo(m);
      layers.current.cars = mod.layerGroup().addTo(m);
      map.current = m;
      setReady(true);
    })();
    return () => { gone = true; map.current?.remove(); map.current = null; };
  }, []);

  // Tiles.
  useEffect(() => {
    const m = map.current, mod = L.current;
    if (!ready || !m || !mod) return;
    layers.current.tiles?.remove();
    const t = TILES[layer];
    layers.current.tiles = mod.tileLayer(t.url, { attribution: t.attr, maxZoom: 19, className: layer === "dark" ? "tiles-dark" : "" }).addTo(m);
  }, [ready, layer]);

  // The map changes size with the page (side panel, phone rotation).
  useEffect(() => {
    if (!ready || !el.current) return;
    const ro = new ResizeObserver(() => map.current?.invalidateSize());
    ro.observe(el.current);
    return () => ro.disconnect();
  }, [ready]);

  // Stops.
  useEffect(() => {
    const mod = L.current, g = layers.current.stops;
    if (!ready || !mod || !g) return;
    g.clearLayers();
    p.stops.forEach((s, i) => {
      const k = kindOf(s.kind);
      const icon = mod.divIcon({
        className: "",
        html: `<div class="pin${p.selected === s.id ? " pin-on" : ""}" style="--pin:${k.color}"><span class="pin-n">${i + 1}</span><span class="pin-e">${k.emoji}</span></div>`,
        iconSize: [34, 42], iconAnchor: [17, 40], popupAnchor: [0, -36],
      });
      const mk = mod.marker([s.lat, s.lng], { icon, title: s.name, zIndexOffset: p.selected === s.id ? 1000 : 0 });
      mk.bindPopup(`<b>${i + 1}. ${esc(s.name)}</b>${s.address ? `<br><span class="pop-sub">${esc(s.address)}</span>` : ""}${s.day ? `<br><span class="pop-sub">${esc(s.day)}${s.arrive_time ? ` · ${esc(s.arrive_time)}` : ""}</span>` : ""}`);
      mk.on("click", () => selectRef.current?.(s.id));
      mk.addTo(g);
    });
  }, [ready, p.stops, p.selected]);

  // Route.
  useEffect(() => {
    const mod = L.current, g = layers.current.route;
    if (!ready || !mod || !g) return;
    g.clearLayers();
    const line = p.route?.line ?? [];
    if (line.length < 2) return;
    // A soft glow under a bright line, in the theme's colors.
    mod.polyline(line, { color: "#f43f5e", weight: 10, opacity: 0.18, interactive: false }).addTo(g);
    mod.polyline(line, { color: "#fb7185", weight: 4, opacity: 0.95, dashArray: p.route?.straight ? "8 8" : undefined, interactive: false }).addTo(g);
  }, [ready, p.route]);

  // Ideas.
  useEffect(() => {
    const mod = L.current, g = layers.current.ideas;
    if (!ready || !mod || !g) return;
    g.clearLayers();
    if (!p.showIdeas) return;
    for (const i of p.ideas ?? []) {
      if (i.lat == null || i.lng == null || i.stop_id) continue;
      const icon = mod.divIcon({ className: "", html: `<div class="idea-pin">💡</div>`, iconSize: [26, 26], iconAnchor: [13, 13] });
      mod.marker([i.lat, i.lng], { icon, title: i.title, opacity: 0.85 })
        .bindPopup(`<b>💡 ${esc(i.title)}</b><br><span class="pop-sub">${i.votes.length} vote${i.votes.length === 1 ? "" : "s"}</span>`).addTo(g);
    }
  }, [ready, p.ideas, p.showIdeas]);

  // Live cars.
  useEffect(() => {
    const mod = L.current, g = layers.current.cars;
    if (!ready || !mod || !g) return;
    g.clearLayers();
    for (const loc of p.locations ?? []) {
      const m = p.members?.find(x => x.user_id === loc.user_id);
      const car = p.cars?.find(c => c.id === m?.car_id);
      const stale = Date.now() - Date.parse(loc.at) > 15 * 60_000;
      const icon = mod.divIcon({
        className: "",
        html: `<div class="car-pin${stale ? " car-stale" : ""}" style="--car:${car?.color ?? "#22d3ee"}">${car?.emoji ?? "🙂"}</div>`,
        iconSize: [36, 36], iconAnchor: [18, 18],
      });
      mod.marker([loc.lat, loc.lng], { icon, zIndexOffset: 2000 })
        .bindPopup(`<b>${esc(m?.name ?? "Someone")}</b>${car ? ` · ${esc(car.name)}` : ""}<br><span class="pop-sub">${ago(loc.at)}${loc.speed ? ` · ${Math.round(loc.speed * 3.6)} km/h` : ""}</span>`)
        .addTo(g);
    }
  }, [ready, p.locations, p.members, p.cars]);

  // Fit everything in view: at first, and whenever fitKey changes.
  useEffect(() => {
    const m = map.current, mod = L.current;
    if (!ready || !m || !mod) return;
    const key = p.fitKey ?? "";
    if (fitted.current === key) return;
    const pts: [number, number][] = [...p.stops.map(s => [s.lat, s.lng] as [number, number]), ...(p.locations ?? []).map(l => [l.lat, l.lng] as [number, number])];
    if (!pts.length) return;
    fitted.current = key;
    if (pts.length === 1) m.setView(pts[0], 11);
    else m.fitBounds(mod.latLngBounds(pts), { padding: [40, 40], maxZoom: 13 });
  }, [ready, p.fitKey, p.stops, p.locations]);

  // Jump to the selected stop.
  useEffect(() => {
    const m = map.current;
    if (!ready || !m || p.selected == null) return;
    const s = p.stops.find(x => x.id === p.selected);
    if (s) m.panTo([s.lat, s.lng], { animate: true });
  }, [ready, p.selected]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className={`trip-map-wrap ${p.className ?? ""}`}>
      <div ref={el} className={`trip-map${p.picking ? " trip-map-picking" : ""}`} />
      <div className="map-layers" role="group" aria-label="Map style">
        {(Object.keys(TILES) as Layer[]).map(k => (
          <button key={k} type="button" className={layer === k ? "on" : ""} onClick={() => setLayer(k)}>{k === "dark" ? "Dark" : k === "streets" ? "Streets" : "Satellite"}</button>
        ))}
      </div>
    </div>
  );
}
