"use client";

import { useState } from "react";
import Icon from "./Icon";
import Modal from "./Modal";
import type { Route, Stop } from "@/lib/types";

const STYLES = ["https://tiles.openfreemap.org/styles/dark", "https://tiles.openfreemap.org/styles/liberty"];
const PAGES = ["/", "/timeline", "/activities", "/cars", "/bookings", "/costs", "/lists", "/ideas", "/settings"];
const MAX_TILES = 4000;

const tileX = (lng: number, z: number) => Math.floor(((lng + 180) / 360) * 2 ** z);
const tileY = (lat: number, z: number) => {
  const r = (Math.max(-85, Math.min(85, lat)) * Math.PI) / 180;
  return Math.floor(((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * 2 ** z);
};

/** The map pieces along the route (wider zooms for the whole drive, close-ups around each stop). */
function tilesFor(route: Route | null, stops: Stop[]): string[] {
  const set = new Set<string>();
  const line = route?.line?.length ? route.line : stops.map(s => [s.lat, s.lng] as [number, number]);
  const add = (z: number, x: number, y: number, r: number) => {
    const n = 2 ** z;
    for (let dx = -r; dx <= r; dx++) for (let dy = -r; dy <= r; dy++) {
      const yy = y + dy;
      if (yy >= 0 && yy < n) set.add(`${z}/${((x + dx) % n + n) % n}/${yy}`);
    }
  };
  for (let z = 3; z <= 12; z++) for (const [lat, lng] of line) add(z, tileX(lng, z), tileY(lat, z), z >= 11 ? 1 : 0);
  for (const s of stops) for (const z of [13, 14]) add(z, tileX(s.lng, z), tileY(s.lat, z), 1);
  return [...set];
}

async function pool<T>(items: T[], n: number, fn: (t: T) => Promise<void>, tick: () => void) {
  let i = 0;
  await Promise.all(Array.from({ length: n }, async () => {
    while (i < items.length) { const t = items[i++]; await fn(t).catch(() => {}); tick(); }
  }));
}

/** Saves the plan, the pages and the map around the route on this device, for places with no signal. */
export default function OfflineSave({ route, stops }: { route: Route | null; stops: Stop[] }) {
  const [open, setOpen] = useState(false);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [result, setResult] = useState("");
  const [err, setErr] = useState("");
  const tiles = tilesFor(route, stops);
  const supported = typeof navigator !== "undefined" && "serviceWorker" in navigator;

  async function save() {
    setErr(""); setResult("");
    try {
      if (!navigator.serviceWorker.controller) throw new Error("Reload the page once, then try again.");
      // Pages, and the code each one needs.
      const scripts = new Set<string>();
      for (const p of PAGES) {
        const html = await (await fetch(p)).text();
        for (const m of html.matchAll(/\/_next\/static\/[^"'\\\s)]+/g)) scripts.add(m[0]);
      }
      // The map's styles, fonts and icons.
      const extra = new Set<string>();
      let template = "";
      for (const url of STYLES) {
        const style = await (await fetch(url)).json();
        const src = Object.values(style.sources as Record<string, { url?: string; type: string }>).find(s => s.type === "vector" && s.url);
        if (src?.url && !template) template = (await (await fetch(src.url)).json()).tiles?.[0] ?? "";
        const sprites: string[] = typeof style.sprite === "string" ? [style.sprite] : (style.sprite ?? []).map((s: { url: string }) => s.url);
        for (const sp of sprites) for (const sfx of [".json", ".png", "@2x.json", "@2x.png"]) extra.add(sp + sfx);
        const fonts = new Set<string>();
        for (const l of style.layers ?? []) {
          const f = l.layout?.["text-font"];
          if (Array.isArray(f) && f.every((x: unknown) => typeof x === "string")) fonts.add(f.join(","));
        }
        for (const f of fonts) for (const range of ["0-255", "256-511", "8192-8447"]) extra.add(String(style.glyphs).replace("{fontstack}", encodeURIComponent(f)).replace("{range}", range));
      }
      if (!template) throw new Error("Couldn't reach the map server. Try again with a connection.");
      const list = [
        ...[...scripts], ...[...extra],
        ...tiles.slice(0, MAX_TILES).map(t => { const [z, x, y] = t.split("/"); return template.replace("{z}", z).replace("{x}", x).replace("{y}", y); }),
      ];
      let done = 0, bytes = 0;
      setProgress({ done: 0, total: list.length });
      await pool(list, 6, async u => { const r = await fetch(u); if (r.ok) bytes += (await r.blob()).size; }, () => setProgress({ done: ++done, total: list.length }));
      localStorage.setItem("redline-offline-saved", new Date().toISOString());
      setResult(`Saved. ${list.length} pieces, about ${Math.max(1, Math.round(bytes / 1_048_576))} MB. The map, stops, timeline and bookings will open with no signal.`);
    } catch (e) { setErr((e as Error).message); }
    finally { setProgress(null); }
  }

  if (!supported) return null;
  const saved = typeof localStorage !== "undefined" ? localStorage.getItem("redline-offline-saved") : null;
  return (
    <>
      <button className="btn btn-ghost btn-sm" onClick={() => setOpen(true)}><Icon name="download" size={14} /> Save for offline</button>
      {open && (
        <Modal title="Use Redline with no signal" onClose={() => { if (!progress) setOpen(false); }}>
          <div className="form-stack">
            <p className="settings-hint">Saves the trip on this device: the plan, every page, and the map along the whole route (zoomed in around each stop). Do it at home on Wi-Fi before you leave, and again after big changes.</p>
            <p className="settings-hint">With no signal you can still look at everything. Changes need a connection. Satellite view isn&apos;t saved.</p>
            {saved && !result && <p className="settings-hint">Last saved {new Date(saved).toLocaleString()}.</p>}
            {err && <p className="form-error">{err}</p>}
            {result && <p className="settings-hint" style={{ color: "var(--success)" }}>{result}</p>}
            {progress ? (
              <div className="offline-progress"><div style={{ width: `${(100 * progress.done) / Math.max(1, progress.total)}%` }} /><span>{progress.done} / {progress.total}</span></div>
            ) : (
              <button className="btn btn-primary" onClick={save}><Icon name="download" size={14} /> Save the trip ({tiles.length.toLocaleString()} map pieces)</button>
            )}
          </div>
        </Modal>
      )}
    </>
  );
}
