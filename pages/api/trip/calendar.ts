import type { NextApiRequest, NextApiResponse } from "next";
import crypto from "crypto";
import db from "../../../lib/db";
import { tripCalendar } from "../../../lib/ics";
import { canView } from "../../../lib/trips";
import { one, tripFrom } from "../../../lib/tripApi";
import { originFrom } from "../../../lib/ssoCore";
import type { Booking, EventItem, Stop } from "../../../lib/types";

// GET ?id=&token=: the trip as a calendar that phones can subscribe to. Calendar apps can't sign in, so the
// link carries the trip's secret; a public trip's calendar works without it.
export default function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== "GET" && req.method !== "HEAD") return res.status(405).end();
  const trip = tripFrom(one(req.query.id));
  const token = one(req.query.token);
  const tokenOk = !!trip?.calendar_token && token.length === trip.calendar_token.length &&
    crypto.timingSafeEqual(Buffer.from(token), Buffer.from(trip.calendar_token));
  if (!trip || (!tokenOk && !canView(null, trip))) return res.status(404).send("There's no calendar here.");
  const stops = db.prepare("SELECT * FROM stops WHERE trip_id = ? ORDER BY position, id").all(trip.id) as Stop[];
  const events = trip.timeline_on ? db.prepare("SELECT * FROM events WHERE trip_id = ?").all(trip.id) as EventItem[] : [];
  // Bookings (with confirmation numbers) only through the secret link.
  const bookings = tokenOk ? db.prepare("SELECT * FROM bookings WHERE trip_id = ?").all(trip.id) as Booking[] : [];
  const host = new URL(originFrom(n => req.headers[n])).host;
  res.setHeader("Content-Type", "text/calendar; charset=utf-8");
  res.setHeader("Content-Disposition", `inline; filename="${trip.name.replace(/[^\w -]/g, "").trim() || "trip"}.ics"`);
  res.setHeader("Cache-Control", "no-store");
  res.send(tripCalendar(trip, stops, events, bookings, host));
}
