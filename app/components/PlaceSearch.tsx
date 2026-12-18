"use client";

import { useEffect, useRef, useState } from "react";

export interface Place { name: string; address: string; lat: number; lng: number; kind?: string; approx?: boolean }

/** Type a place, pick it from the list. Searches OpenStreetMap through /api/geo, leaning toward `near`. */
export default function PlaceSearch({ onPick, near, placeholder = "Search for a place, town or campground…", autoFocus }: {
  onPick: (p: Place) => void; near?: { lat: number; lng: number } | null; placeholder?: string; autoFocus?: boolean;
}) {
  const [q, setQ] = useState("");
  const [results, setResults] = useState<Place[]>([]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [open, setOpen] = useState(false);
  const seq = useRef(0);

  useEffect(() => {
    const query = q.trim();
    if (query.length < 2) { setResults([]); setErr(""); return; }
    const n = ++seq.current;
    const t = setTimeout(async () => {
      setBusy(true);
      try {
        const params = new URLSearchParams({ q: query });
        if (near) { params.set("lat", String(near.lat)); params.set("lng", String(near.lng)); }
        const r = await fetch(`/api/geo?${params}`);
        const d = await r.json().catch(() => null);
        if (n !== seq.current) return;
        if (!r.ok) { setErr(d?.message || "Search failed."); setResults([]); }
        else { setErr(""); setResults(Array.isArray(d) ? d : []); setOpen(true); }
      } catch { if (n === seq.current) setErr("Couldn't reach the server."); }
      finally { if (n === seq.current) setBusy(false); }
    }, 250);
    return () => clearTimeout(t);
  }, [q, near?.lat, near?.lng]); // eslint-disable-line react-hooks/exhaustive-deps

  function pick(p: Place) {
    onPick(p);
    setQ(""); setResults([]); setOpen(false);
  }

  return (
    <div className="place-search">
      <input data-bwignore="true" data-1p-ignore="true" data-lpignore="true" autoComplete="off" className="form-input" value={q} placeholder={placeholder} autoFocus={autoFocus}
        onChange={e => setQ(e.target.value)} onFocus={() => setOpen(true)}
        onKeyDown={e => { if (e.key === "Enter") { e.preventDefault(); if (results[0]) pick(results[0]); } if (e.key === "Escape") setOpen(false); }} />
      {busy && <span className="place-busy">Searching…</span>}
      {err && <p className="form-error" style={{ marginTop: 6 }}>{err}</p>}
      {open && results.length > 0 && (
        <ul className="place-results" role="listbox">
          {results.map((r, i) => (
            <li key={`${r.lat},${r.lng},${i}`}>
              <button type="button" onClick={() => pick(r)}>
                <b>{r.name}</b>
                <span>{r.address}{r.approx ? " · street only, drag to the house" : ""}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {open && !busy && !err && q.trim().length >= 2 && results.length === 0 && <p className="settings-hint" style={{ marginTop: 6 }}>Nothing found. Try adding the town or province, or tap the map.</p>}
    </div>
  );
}
