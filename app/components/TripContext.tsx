"use client";

import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import type { Report, Route, TripState } from "@/lib/types";

export type Me = { id: number; username: string; isAdmin: boolean } | null;

interface Ctx {
  me: Me;
  /** null while loading; check `error` when it stays null. */
  state: TripState | null;
  route: Route | null;
  error: string;
  /** ?trip=<id> when looking at a past trip, else "" (the current trip). */
  tripParam: string;
  /** Sends one change (see lib/actions.ts). Throws with a readable message when it's refused. */
  act: (action: string, body?: Record<string, unknown>) => Promise<{ id?: number; report?: Report }>;
  reload: () => void;
  /** "live" when changes stream in; "polling" when the stream can't get through. */
  liveMode: "live" | "polling" | "off";
}

const TripCtx = createContext<Ctx | null>(null);

export function useTrip(): Ctx {
  const v = useContext(TripCtx);
  if (!v) throw new Error("useTrip outside TripProvider");
  return v;
}

/** Same as useTrip, once the trip has loaded. */
export function useLoadedTrip(): Ctx & { state: TripState } {
  const v = useTrip();
  if (!v.state) throw new Error("trip not loaded");
  return v as Ctx & { state: TripState };
}

async function json<T>(r: Response): Promise<T> {
  const d = await r.json().catch(() => null);
  if (!r.ok) throw new Error(d?.message || `Something went wrong (${r.status}).`);
  return d as T;
}

/**
 * Loads the trip, keeps it fresh and gives every page `act`. Changes made anywhere arrive over /api/live
 * within a second; if that stream can't connect (some proxies block it), the page checks every 5 seconds.
 */
export function TripProvider({ me, tripParam, children }: { me: Me; tripParam: string; children: React.ReactNode }) {
  const [state, setState] = useState<TripState | null>(null);
  const [route, setRoute] = useState<Route | null>(null);
  const [error, setError] = useState("");
  const [liveMode, setLiveMode] = useState<"live" | "polling" | "off">("off");
  const version = useRef(0);
  const stopsKey = useRef("");
  const loading = useRef<Promise<void> | null>(null);
  const again = useRef(false);
  const q = tripParam ? `?id=${encodeURIComponent(tripParam)}` : "";

  const loadRoute = useCallback(async (s: TripState) => {
    const key = s.stops.map(p => `${p.lat.toFixed(5)},${p.lng.toFixed(5)}`).join(";");
    if (key === stopsKey.current) return;
    stopsKey.current = key;
    if (s.stops.length < 2) { setRoute({ line: s.stops.map(p => [p.lat, p.lng]), legs: [], km: 0, minutes: 0, straight: false }); return; }
    try {
      const r = await json<Route>(await fetch(`/api/trip/route${q || `?id=${s.trip.id}`}`, { cache: "no-store" }));
      if (stopsKey.current === key) setRoute(r);
    } catch { /* keeps the last route */ }
  }, [q]);

  const loadRef = useRef<() => Promise<void>>(async () => {});
  const load = useCallback(async (): Promise<void> => {
    // One load at a time; a change that lands mid-load triggers one more.
    if (loading.current) { again.current = true; return loading.current; }
    loading.current = (async () => {
      try {
        const s = await json<TripState>(await fetch(`/api/trip${q}`, { cache: "no-store" }));
        version.current = s.version;
        setState(s);
        setError("");
        loadRoute(s);
      } catch (e) {
        setError((e as Error).message);
      } finally {
        loading.current = null;
        if (again.current) { again.current = false; loadRef.current(); }
      }
    })();
    return loading.current;
  }, [q, loadRoute]);

  useEffect(() => { loadRef.current = load; load(); }, [load]);

  // Live updates.
  const tripId = state?.trip.id;
  useEffect(() => {
    if (!tripId) return;
    let es: EventSource | null = null;
    let poll: ReturnType<typeof setInterval> | null = null;
    let failures = 0;
    let closed = false;
    const startPolling = () => {
      if (poll) return;
      setLiveMode("polling");
      poll = setInterval(() => { if (document.visibilityState === "visible") load(); }, 5000);
    };
    let retry: ReturnType<typeof setTimeout> | null = null;
    const connect = () => {
      if (closed || es || document.visibilityState !== "visible") return;
      const src = new EventSource(`/api/live?id=${tripId}`);
      es = src;
      src.onopen = () => { failures = 0; setLiveMode("live"); if (poll) { clearInterval(poll); poll = null; } };
      src.onmessage = (e) => { if (Number(e.data) !== version.current) load(); };
      src.onerror = () => {
        src.close();
        if (es === src) es = null;
        failures++;
        if (failures >= 3) startPolling();
        retry = setTimeout(connect, Math.min(30_000, 1000 * 2 ** failures));
      };
    };
    const disconnect = () => { es?.close(); es = null; if (retry) { clearTimeout(retry); retry = null; } };
    connect();
    // Tabs in the background let go of their stream: browsers allow only 6 open connections to a site over
    // plain HTTP, and a pile of hidden tabs would use them all up. Coming back catches up straight away.
    const onVisible = () => {
      if (document.visibilityState === "visible") { load(); connect(); }
      else disconnect();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => { closed = true; disconnect(); if (poll) clearInterval(poll); document.removeEventListener("visibilitychange", onVisible); };
  }, [tripId, load]);

  const act = useCallback(async (action: string, body: Record<string, unknown> = {}) => {
    if (typeof navigator !== "undefined" && !navigator.onLine) throw new Error("No connection right now. Try again when you have signal.");
    const r = await fetch("/api/trip/act", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...body, tripId: tripId ?? undefined, action }),
    });
    const out = await json<{ id?: number; report?: Report }>(r);
    await load();
    return out;
  }, [tripId, load]);

  return (
    <TripCtx.Provider value={{ me, state, route, error, tripParam, act, reload: load, liveMode }}>
      {children}
    </TripCtx.Provider>
  );
}
