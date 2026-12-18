"use client";

import { useEffect, useRef } from "react";
import { useTrip } from "./TripContext";

/** This device sends its position when its owner turned sharing on here (it's remembered per device). */
export const shareKey = (tripId: number) => `redline-share-${tripId}`;

const MIN_SECONDS = 20;     // at most one update every 20 s…
const MIN_METRES = 75;      // …or sooner after moving this far

function metres(a: { lat: number; lng: number }, b: { lat: number; lng: number }) {
  const R = 6371000, r = Math.PI / 180;
  const h = Math.sin((b.lat - a.lat) * r / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin((b.lng - a.lng) * r / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

/**
 * Runs in the background of every page while the trip is open. Browsers only give a position while the
 * page is open, so drivers keep Redline open on their phone during the drive.
 */
export default function LocationSharer() {
  const { state, me } = useTrip();
  const last = useRef<{ lat: number; lng: number; at: number } | null>(null);
  const tripId = state?.trip.id;
  const serverOn = !!state?.members.find(m => m.user_id === me?.id)?.sharing_location;
  const current = state?.trip.status === "current";

  useEffect(() => {
    if (!tripId || !serverOn || !current || !("geolocation" in navigator)) return;
    if (localStorage.getItem(shareKey(tripId)) !== "1") return;
    const watch = navigator.geolocation.watchPosition(async pos => {
      const here = { lat: pos.coords.latitude, lng: pos.coords.longitude };
      const prev = last.current;
      const secs = prev ? (Date.now() - prev.at) / 1000 : Infinity;
      if (prev && secs < MIN_SECONDS && metres(prev, here) < MIN_METRES) return;
      last.current = { ...here, at: Date.now() };
      await fetch("/api/trip/act", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          tripId, action: "location.set", ...here,
          accuracy: pos.coords.accuracy ?? null,
          heading: pos.coords.heading != null && !isNaN(pos.coords.heading) ? pos.coords.heading : null,
          speed: pos.coords.speed != null && !isNaN(pos.coords.speed) ? pos.coords.speed : null,
        }),
      }).catch(() => {});
    }, () => { /* denied or unavailable: the Cars page explains */ }, { enableHighAccuracy: true, maximumAge: 10_000, timeout: 30_000 });
    return () => navigator.geolocation.clearWatch(watch);
  }, [tripId, serverOn, current]);

  return null;
}
