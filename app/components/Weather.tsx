"use client";

import { useEffect, useState } from "react";
import type { Stop } from "@/lib/types";

export interface DayWeather { day: string; code: number; max: number; min: number; rain: number; warn: string }

function emoji(code: number): string {
  if (code === 0) return "☀️";
  if (code <= 2) return "⛅";
  if (code === 3) return "☁️";
  if (code === 45 || code === 48) return "🌫️";
  if (code >= 51 && code <= 67) return "🌧️";
  if (code >= 71 && code <= 77) return "🌨️";
  if (code >= 80 && code <= 82) return "🌦️";
  if (code >= 85 && code <= 86) return "🌨️";
  if (code >= 95) return "⛈️";
  return "🌡️";
}

/** The forecast for each stop that has a day in the next couple of weeks. */
export function useWeather(tripId: number, stops: Stop[], on = true): Record<number, DayWeather> {
  const [w, setW] = useState<Record<number, DayWeather>>({});
  const key = !on ? "" : stops.filter(s => s.day).map(s => `${s.id}:${s.day}:${s.lat.toFixed(2)}:${s.lng.toFixed(2)}`).join("|");
  useEffect(() => {
    if (!key) return;
    let gone = false;
    fetch(`/api/trip/weather?id=${tripId}`).then(r => (r.ok ? r.json() : {})).then(d => { if (!gone) setW(d); }).catch(() => {});
    return () => { gone = true; };
  }, [tripId, key]);
  return key ? w : {};
}

export function WeatherChip({ w }: { w?: DayWeather }) {
  if (!w) return null;
  const title = `High ${w.max}°F, low ${w.min}°F, ${w.rain}% chance of rain${w.warn ? `: ${w.warn}` : ""}`;
  return (
    <span className={`mini-chip weather-chip${w.warn ? " weather-warn" : ""}`} title={title}>
      {emoji(w.code)} {w.max}°/{w.min}°{w.rain >= 30 ? ` · ${w.rain}%` : ""}{w.warn ? " ⚠️" : ""}
    </span>
  );
}
