// Reminders, checked every hour: a week to go, the day before, each morning of the trip, and bookings still
// not booked as the trip gets close. Each goes out once (notices_sent). Times are in TRIP_TIMEZONE.
import db from "./db";
import { siteOff } from "./features";
import { firstTime, notifyTrip } from "./push";
import { currentTrip } from "./trips";
import type { Booking, Stop } from "./types";

const ZONE = process.env.TRIP_TIMEZONE || process.env.TZ || "America/Toronto";

/** Today's date and hour where the trip is. */
function local(now = new Date()): { day: string; hour: number } {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: ZONE, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", hourCycle: "h23" }).formatToParts(now);
  const v = (t: string) => parts.find(p => p.type === t)?.value ?? "";
  return { day: `${v("year")}-${v("month")}-${v("day")}`, hour: Number(v("hour")) };
}

const daysUntil = (from: string, to: string) => Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000);
const nice = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" });

export async function sendReminders(now = new Date()) {
  const trip = currentTrip();
  if (!trip?.start_date) return;
  const { day, hour } = local(now);
  if (hour < 8 || hour > 21) return; // nobody wants a 3 a.m. buzz
  const t = trip.id;
  const toStart = daysUntil(day, trip.start_date);
  const stops = db.prepare("SELECT * FROM stops WHERE trip_id = ? ORDER BY position, id").all(t) as Stop[];
  const send = (key: string, title: string, body: string, url = "/") =>
    firstTime(`rem:${t}:${key}`) ? notifyTrip(t, "reminders", { title, body, url, tag: `rem-${key}` }) : Promise.resolve(0);

  if (toStart === 7) await send("week", `One week until ${trip.name}! 🚗`, `Starts ${nice(trip.start_date)}. Check your car, the packing list and the bookings.`);
  if (toStart === 1) {
    const first = stops.find(s => s.day === trip.start_date && s.arrive_time) ?? stops[0];
    await send("eve", `${trip.name} starts tomorrow`, first ? `First stop: ${first.name}${first.arrive_time ? ` at ${first.arrive_time}` : ""}.` : "Get some sleep!");
  }

  // Each morning of the trip: today's stops.
  const end = trip.end_date ?? trip.start_date;
  if (day >= trip.start_date && day <= end) {
    const today = stops.filter(s => s.day === day);
    if (today.length) {
      const list = today.map(s => `${s.name}${s.arrive_time ? ` (${s.arrive_time})` : ""}`).join(" → ");
      await send(`day:${day}`, `Today on ${trip.name}`, list, "/timeline");
    }
  }

  // Bookings still to do, 14 and 3 days before they're needed.
  if (siteOff().includes("bookings")) return;
  const todo = db.prepare("SELECT * FROM bookings WHERE trip_id = ? AND status = 'todo'").all(t) as Booking[];
  for (const b of todo) {
    const when = b.check_in ?? trip.start_date;
    const left = daysUntil(day, when);
    if (left === 14 || left === 3) await send(`book:${b.id}:${left}`, `Not booked yet: ${b.title}`, `Needed ${nice(when)}, ${left} days from now.`, "/bookings");
  }
}
