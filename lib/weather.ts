// The forecast for each stop on its day, from Open-Meteo (free, no key). Forecasts reach about 16 days ahead,
// so stops further out just say when the forecast will show up. Nothing about who's asking is sent.
export interface DayWeather { day: string; code: number; max: number; min: number; rain: number; warn: string }

const URL_BASE = process.env.WEATHER_URL || "https://api.open-meteo.com";
const cache = new Map<string, { at: number; data: DayWeather | null }>();
const FRESH = 60 * 60_000;

/** What a weather code is, as a word, and whether it deserves a warning. */
export function describe(code: number): { label: string; warn: boolean } {
  if (code === 0) return { label: "Clear", warn: false };
  if (code <= 2) return { label: "Partly cloudy", warn: false };
  if (code === 3) return { label: "Cloudy", warn: false };
  if (code === 45 || code === 48) return { label: "Fog", warn: false };
  if (code >= 51 && code <= 57) return { label: "Drizzle", warn: false };
  if (code >= 61 && code <= 67) return { label: code >= 65 ? "Heavy rain" : "Rain", warn: code >= 65 };
  if (code >= 71 && code <= 77) return { label: "Snow", warn: true };
  if (code >= 80 && code <= 82) return { label: "Showers", warn: code === 82 };
  if (code >= 85 && code <= 86) return { label: "Snow showers", warn: true };
  if (code >= 95) return { label: "Thunderstorms", warn: true };
  return { label: "", warn: false };
}

const key = (lat: number, lng: number, day: string) => `${lat.toFixed(2)},${lng.toFixed(2)},${day}`;

/** Forecasts for many (place, day) pairs at once. Days outside the forecast window come back missing. */
export async function forecasts(want: { id: number; lat: number; lng: number; day: string }[]): Promise<Record<number, DayWeather>> {
  const out: Record<number, DayWeather> = {};
  const today = new Date().toISOString().slice(0, 10);
  const last = new Date(Date.now() + 15 * 86_400_000).toISOString().slice(0, 10);
  const need: typeof want = [];
  for (const w of want) {
    if (w.day < today || w.day > last) continue;
    const hit = cache.get(key(w.lat, w.lng, w.day));
    if (hit && Date.now() - hit.at < FRESH) { if (hit.data) out[w.id] = hit.data; }
    else need.push(w);
  }
  // Open-Meteo takes many places in one call; days are asked as a range per call.
  for (let i = 0; i < need.length; i += 50) {
    const chunk = need.slice(i, i + 50);
    const days = chunk.map(c => c.day).sort();
    const url = new URL("/v1/forecast", URL_BASE);
    url.search = new URLSearchParams({
      latitude: chunk.map(c => c.lat.toFixed(3)).join(","), longitude: chunk.map(c => c.lng.toFixed(3)).join(","),
      daily: "weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max",
      temperature_unit: "fahrenheit",
      timezone: "auto", start_date: days[0], end_date: days[days.length - 1],
    }).toString();
    try {
      const r = await fetch(url, { headers: { "User-Agent": "Redline-trip-planner (self-hosted)" }, signal: AbortSignal.timeout(8000) });
      if (!r.ok) throw new Error(`weather answered ${r.status}`);
      const d = await r.json() as unknown;
      const list = (Array.isArray(d) ? d : [d]) as { daily?: { time: string[]; weather_code: number[]; temperature_2m_max: number[]; temperature_2m_min: number[]; precipitation_probability_max: (number | null)[] } }[];
      chunk.forEach((c, j) => {
        const daily = list[j]?.daily;
        const at = daily?.time.indexOf(c.day) ?? -1;
        let data: DayWeather | null = null;
        if (daily && at >= 0 && daily.weather_code[at] != null) {
          const code = daily.weather_code[at], rain = daily.precipitation_probability_max[at] ?? 0;
          const d = describe(code);
          data = {
            day: c.day, code, max: Math.round(daily.temperature_2m_max[at]), min: Math.round(daily.temperature_2m_min[at]), rain,
            warn: d.warn ? d.label : rain >= 70 ? `${rain}% chance of rain` : "",
          };
        }
        cache.set(key(c.lat, c.lng, c.day), { at: Date.now(), data });
        if (data) out[c.id] = data;
      });
    } catch (e) {
      console.warn("[weather]", (e as Error).message);
    }
  }
  if (cache.size > 5000) for (const k of [...cache.keys()].slice(0, 1000)) cache.delete(k);
  return out;
}
