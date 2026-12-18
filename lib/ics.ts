// The trip as a calendar (iCalendar): the trip days, stops with a day, timeline plans and check-ins.
// Times are "floating" (no time zone), so 8:00 stays 8:00 wherever the phone is.
import type { Booking, EventItem, Stop, Trip } from "./types";

const esc = (s: string) => s.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");
const ymd = (d: string) => d.replace(/-/g, "");
const nextDay = (d: string) => new Date(Date.parse(`${d}T12:00:00Z`) + 86_400_000).toISOString().slice(0, 10);
const hm = (t: string) => t.replace(":", "").padEnd(4, "0").slice(0, 4) + "00";
const plusHour = (t: string) => { const [h, m] = t.split(":").map(Number); const x = Math.min(23 * 60 + 59, h * 60 + (m || 0) + 60); return `${String(Math.floor(x / 60)).padStart(2, "0")}:${String(x % 60).padStart(2, "0")}`; };

/** Lines longer than 75 bytes are folded, as the format asks. */
function fold(line: string): string {
  const out: string[] = [];
  let cur = "";
  for (const ch of line) {
    if (Buffer.byteLength(cur + ch) > 73) { out.push(cur); cur = " "; }
    cur += ch;
  }
  out.push(cur);
  return out.join("\r\n");
}

export function tripCalendar(trip: Trip, stops: Stop[], events: EventItem[], bookings: Booking[], host: string): string {
  const stamp = new Date().toISOString().replace(/[-:]/g, "").replace(/\.\d+/, "");
  const lines: string[] = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Redline//Trip planner//EN", "CALSCALE:GREGORIAN", "METHOD:PUBLISH",
    `X-WR-CALNAME:${esc(trip.name)}`, "REFRESH-INTERVAL;VALUE=DURATION:PT1H", "X-PUBLISHED-TTL:PT1H"];
  const ev = (uid: string, summary: string, when: { day: string; time?: string; end?: string; endDay?: string }, extra: { location?: string; geo?: [number, number]; desc?: string } = {}) => {
    lines.push("BEGIN:VEVENT", `UID:${uid}@${host}`, `DTSTAMP:${stamp}`, `SUMMARY:${esc(summary)}`);
    if (when.time) {
      lines.push(`DTSTART:${ymd(when.day)}T${hm(when.time)}`, `DTEND:${ymd(when.day)}T${hm(when.end && when.end > when.time ? when.end : plusHour(when.time))}`);
    } else {
      lines.push(`DTSTART;VALUE=DATE:${ymd(when.day)}`, `DTEND;VALUE=DATE:${ymd(nextDay(when.endDay ?? when.day))}`);
    }
    if (extra.location) lines.push(`LOCATION:${esc(extra.location)}`);
    if (extra.geo) lines.push(`GEO:${extra.geo[0].toFixed(5)};${extra.geo[1].toFixed(5)}`);
    if (extra.desc) lines.push(`DESCRIPTION:${esc(extra.desc)}`);
    lines.push("END:VEVENT");
  };

  if (trip.start_date) ev(`trip-${trip.id}`, `🚗 ${trip.name}`, { day: trip.start_date, endDay: trip.end_date ?? trip.start_date }, { desc: trip.description });
  stops.forEach((s, i) => {
    if (!s.day) return;
    const where = s.address || `${s.lat.toFixed(5)}, ${s.lng.toFixed(5)}`;
    const desc = [s.notes, `Google Maps: https://www.google.com/maps/search/?api=1&query=${s.lat},${s.lng}`].filter(Boolean).join("\n");
    ev(`stop-${s.id}`, `${i + 1}. ${s.name}`, { day: s.day, time: s.arrive_time || undefined, end: s.depart_time || undefined }, { location: where, geo: [s.lat, s.lng], desc });
  });
  for (const e of events) ev(`event-${e.id}`, e.title, { day: e.day, time: e.time || undefined }, { desc: e.notes });
  for (const b of bookings) {
    if (b.status === "cancelled" || !b.check_in) continue;
    const stop = stops.find(s => s.id === b.stop_id);
    const desc = [b.confirmation && `Confirmation: ${b.confirmation}`, b.site && `Site ${b.site}`, b.phone, b.notes].filter(Boolean).join("\n");
    ev(`booking-${b.id}`, `${b.kind === "campsite" || b.kind === "hotel" ? "Check in" : "Booked"}: ${b.title}`, { day: b.check_in },
      { location: stop ? stop.address || stop.name : undefined, geo: stop ? [stop.lat, stop.lng] : undefined, desc });
  }
  lines.push("END:VCALENDAR");
  return lines.map(fold).join("\r\n") + "\r\n";
}
