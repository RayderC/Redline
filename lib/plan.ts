// The trip as days: which stops and plans belong to each, and the time between them. Pure functions, used by the
// map page, the timeline and the tests.
import { daysBetween } from "./calc";
import type { EventItem, Leg, Stop, StopKind, Trip } from "./types";

/** Every day to show: the trip's dates, plus any day something was given outside them. */
export function tripDays(trip: Pick<Trip, "start_date" | "end_date">, used: (string | null | undefined)[]): { days: string[]; range: string[] } {
  const range = daysBetween(trip.start_date, trip.end_date);
  return { range, days: [...new Set([...range, ...used.filter((d): d is string => !!d)])].sort() };
}

/** Minutes people usually spend at a stop, for estimates when no leaving time is set. */
export const DWELL: Record<StopKind, number> = { start: 0, campsite: 30, hotel: 30, food: 60, sight: 45, activity: 120, fuel: 15, stop: 20, end: 0 };

export const toMin = (hm: string): number | null => (/^\d{2}:\d{2}$/.test(hm) ? Number(hm.slice(0, 2)) * 60 + Number(hm.slice(3)) : null);
export const toHm = (min: number): string => { const m = ((Math.round(min) % 1440) + 1440) % 1440; return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`; };

export interface DayRow {
  item: { type: "stop"; stop: Stop; index: number } | { type: "event"; event: EventItem };
  /** Minutes after midnight, and whether it was worked out rather than typed in. null when there's nothing to go on. */
  at: number | null; est: boolean;
  /** The drive that gets you here (stops only). */
  leg: Leg | null;
  /** Spare minutes between the last thing and this one, after the drive. Negative: it doesn't fit. null: not known. */
  free: number | null;
}
export interface DayPlan { rows: DayRow[]; km: number; minutes: number; warn: string[] }

const hours = (min: number) => { const m = Math.round(min), h = Math.floor(m / 60); return !h ? `${m} min` : m % 60 ? `${h} h ${m % 60} min` : `${h} h`; };

/**
 * One day in order. Stops keep their driving order; plans with a time slot in between them. Times that weren't
 * typed in are worked out from the last known time, the drive and a usual stay at each kind of stop.
 */
export function planDay(day: string | null, stops: Stop[], events: EventItem[], legs: Leg[]): DayPlan {
  const mine = stops.map((stop, index) => ({ stop, index })).filter(x => (x.stop.day || null) === day);
  const plans = events.filter(e => e.day === day);
  const timed = plans.filter(e => e.time).sort((a, b) => a.time.localeCompare(b.time));
  const rows: DayRow[] = [], warn: string[] = [];
  let km = 0, minutes = 0, dwell = 0;

  // When you're free to go: known, worked out, or null. Mornings start from when you leave last night's place.
  let clock: number | null = null, est = false;
  const before = mine.length ? stops[mine[0].index - 1] : undefined;
  if (day && before?.day && before.day < day) clock = toMin(before.depart_time);

  const addEvent = (e: EventItem) => {
    const at = toMin(e.time);
    const free = at != null && clock != null ? at - clock : null;
    if (free != null && free < 0) warn.push(`${e.title} is ${hours(-free)} too early for what's before it.`);
    rows.push({ item: { type: "event", event: e }, at, est: false, leg: null, free });
    if (at != null) { clock = at; est = false; }
  };

  for (const { stop, index } of mine) {
    const leg = index > 0 ? legs[index - 1] ?? null : null;
    const drive = leg?.minutes ?? 0;
    const fixed = toMin(stop.arrive_time);
    // Plans that come before this stop. With no time to go on yet, plans go first (but not before the start).
    while (timed.length) {
      const t = toMin(timed[0].time)!;
      const here: number | null = fixed ?? (clock != null ? clock + drive : null);
      if (here != null ? t > here || (t === here && fixed != null) : stop.kind === "start") break;
      addEvent(timed.shift()!);
    }
    if (leg) { km += leg.km; minutes += drive; }
    let at: number | null = fixed, free: number | null = null;
    if (fixed != null) {
      if (clock != null) {
        free = fixed - clock - drive;
        if (free < 0) warn.push(`You'd reach ${stop.name} about ${hours(-free)} late.`);
      }
    } else if (clock != null) { at = clock + drive; est = true; }
    rows.push({ item: { type: "stop", stop, index }, at, est: fixed == null && at != null, leg, free });
    // Staying the night: the leaving time belongs to another morning.
    const leave = stop.nights > 0 ? null : toMin(stop.depart_time);
    dwell += leave != null && at != null && leave > at ? leave - at : DWELL[stop.kind] ?? 20;
    if (leave != null) {
      if (at != null && leave < at) warn.push(`You'd leave ${stop.name} before getting there.`);
      clock = leave; est = false;
    } else if (at != null) { clock = at + (DWELL[stop.kind] ?? 20); est = true; }
  }
  timed.forEach(addEvent);
  plans.filter(e => !e.time).forEach(e => rows.push({ item: { type: "event", event: e }, at: null, est: false, leg: null, free: null }));

  if (day) {
    const latest = Math.max(0, ...rows.map(r => r.at ?? 0));
    if (est && latest >= 1440) warn.push("This day runs past midnight.");
    else if (minutes + dwell > 16 * 60) warn.push(`That's about ${hours(minutes + dwell)} of driving and stops in one day.`);
  }
  return { rows, km, minutes, warn };
}
