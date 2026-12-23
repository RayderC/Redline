// Trips, who's on them, and what each person may see and do.
import crypto from "crypto";
import db from "./db";
import { hiddenFrom, siteOff } from "./features";
import { versionOf } from "./live";
import type { Arrival, Booking, Car, Cost, EventItem, Fact, Idea, List, ListItem, LiveLocation, Member, Perms, Photo, Role, Stop, Trip, TripState, TripSummary } from "./types";
import { featureOn, siteOn } from "./types";

export interface Viewer { id: number; isAdmin?: boolean }

/** The trip everyone sees first: the one marked current (the newest, if somehow there are two). */
export function currentTrip(): Trip | undefined {
  return db.prepare("SELECT * FROM trips WHERE status = 'current' ORDER BY id DESC LIMIT 1").get() as Trip | undefined;
}

export function tripById(id: number): Trip | undefined {
  return db.prepare("SELECT * FROM trips WHERE id = ?").get(id) as Trip | undefined;
}

/** A fresh install gets one empty trip to start planning in. */
export function ensureTrip(): Trip {
  const t = currentTrip();
  if (t) return t;
  const info = db.prepare("INSERT INTO trips (name, status) VALUES ('Our road trip', 'current')").run();
  const id = Number(info.lastInsertRowid);
  // Admins plan every trip.
  db.prepare("INSERT OR IGNORE INTO trip_members (trip_id, user_id, role) SELECT ?, id, 'planner' FROM users WHERE is_admin = 1 AND disabled = 0").run(id);
  return tripById(id)!;
}

/** Puts someone on the current trip (there's only ever one), unless they're on it already. Admins join as planners. */
export function joinCurrentTrip(userId: number, role?: Role) {
  const trip = ensureTrip();
  const admin = (db.prepare("SELECT is_admin FROM users WHERE id = ?").get(userId) as { is_admin: number } | undefined)?.is_admin === 1;
  db.prepare("INSERT OR IGNORE INTO trip_members (trip_id, user_id, role) VALUES (?, ?, ?)").run(trip.id, userId, role ?? (admin ? "planner" : "member"));
}

export function membership(tripId: number, userId: number): { role: Role; car_id: number | null; sharing_location: number } | undefined {
  return db.prepare("SELECT role, car_id, sharing_location FROM trip_members WHERE trip_id = ? AND user_id = ?").get(tripId, userId) as
    { role: Role; car_id: number | null; sharing_location: number } | undefined;
}

export function permsFor(viewer: Viewer | null | undefined, trip: Trip): Perms {
  if (!viewer) return { signedIn: false, member: false, planner: false, admin: false };
  const m = membership(trip.id, viewer.id);
  const admin = !!viewer.isAdmin;
  return { signedIn: true, member: admin || !!m, planner: admin || m?.role === "planner", admin };
}

/** Whether this person may look at the trip at all. Public trips are open to everyone. */
export function canView(viewer: Viewer | null | undefined, trip: Trip): boolean {
  // "All trips" turned off: only the current one opens, except for admins.
  if (trip.status !== "current" && hiddenFrom(viewer).includes("trips")) return false;
  if (trip.is_public && trip.status !== "draft") return true;
  return permsFor(viewer, trip).member;
}

const nameOf = (r: { display_name: string; username: string }) => r.display_name.trim() || r.username;

/** Everything about one trip that this person may see. */
export function loadTrip(trip: Trip, viewer: Viewer | null | undefined): TripState {
  const perms = permsFor(viewer, trip);
  const id = trip.id;
  trip = { ...trip, site_off: hiddenFrom(viewer).join(",") };
  if (perms.admin) trip.site_hidden = siteOff().join(",");

  const memberRows = db.prepare(`
    SELECT m.user_id, m.role, m.car_id, m.sharing_location, u.username, u.display_name
    FROM trip_members m JOIN users u ON u.id = m.user_id
    WHERE m.trip_id = ? AND u.disabled = 0 ORDER BY m.role = 'planner' DESC, m.joined_at`).all(id) as
    { user_id: number; role: Role; car_id: number | null; sharing_location: number; username: string; display_name: string }[];
  const members: Member[] = memberRows.map(r => perms.member
    ? { user_id: r.user_id, name: nameOf(r), username: r.username, role: r.role, car_id: r.car_id, sharing_location: r.sharing_location }
    : { user_id: r.user_id, name: nameOf(r), role: r.role, car_id: r.car_id });

  const stops = db.prepare("SELECT id, position, name, kind, lat, lng, address, day, arrive_time, depart_time, nights, notes, url, fun FROM stops WHERE trip_id = ? ORDER BY position, id").all(id) as Stop[];
  const events = siteOn(trip, "timeline") && (trip.timeline_on || perms.planner)
    ? db.prepare("SELECT id, day, time, title, notes, stop_id FROM events WHERE trip_id = ? ORDER BY day, time, id").all(id) as EventItem[]
    : [];
  const cars = db.prepare("SELECT id, name, model, emoji, icon, color, rims, fuel, economy, seats, tank, owner_id, driver_id, created_by, top_speed FROM cars WHERE trip_id = ? ORDER BY id").all(id) as Car[];
  if (!perms.member || !featureOn(trip, "board")) cars.forEach(c => { delete c.top_speed; });

  const me = viewer ? db.prepare("SELECT id, username, display_name FROM users WHERE id = ?").get(viewer.id) as { id: number; username: string; display_name: string } | undefined : undefined;

  // The calendar link's secret is for people on the trip only; it's made the first time one of them looks.
  let shown: Trip = { ...trip };
  if (!perms.member) { delete shown.calendar_token; delete shown.jam_url; delete shown.jam_by; delete shown.jam_at; }
  else if (!trip.calendar_token) {
    const token = crypto.randomBytes(18).toString("base64url");
    db.prepare("UPDATE trips SET calendar_token = ? WHERE id = ? AND calendar_token = ''").run(token, id);
    shown = { ...shown, calendar_token: (db.prepare("SELECT calendar_token FROM trips WHERE id = ?").get(id) as { calendar_token: string }).calendar_token };
  }

  if (!siteOn(trip, "radio")) { delete shown.jam_url; delete shown.jam_by; delete shown.jam_at; }

  const state: TripState = {
    trip: shown, version: versionOf(id), perms,
    me: me ? { id: me.id, name: nameOf(me) } : null,
    members, stops, events, cars,
    costs: [], lists: [], ideas: [], bookings: [], locations: [], arrivals: [], photos: [], facts: [],
  };
  if (featureOn(trip, "photos") && (perms.member || trip.is_public)) {
    state.photos = db.prepare("SELECT id, stop_id, user_id, caption, width, height, created_at FROM photos WHERE trip_id = ? ORDER BY created_at, id").all(id) as Photo[];
  }
  if (!perms.member) return state;
  if (perms.admin) state.facts = db.prepare("SELECT id, text FROM facts WHERE trip_id = ? ORDER BY id").all(id) as Fact[];
  if (featureOn(trip, "board")) state.arrivals = db.prepare("SELECT stop_id, car_id, at FROM stop_arrivals WHERE trip_id = ? ORDER BY at").all(id) as Arrival[];

  if (siteOn(trip, "costs")) {
    const shares = db.prepare("SELECT cs.cost_id, cs.user_id FROM cost_shares cs JOIN costs c ON c.id = cs.cost_id WHERE c.trip_id = ?").all(id) as { cost_id: number; user_id: number }[];
    state.costs = (db.prepare("SELECT id, title, amount, category, paid_by, day, stop_id, created_by FROM costs WHERE trip_id = ? ORDER BY COALESCE(day, created_at) DESC, id DESC").all(id) as Omit<Cost, "shares">[])
      .map(c => ({ ...c, shares: shares.filter(s => s.cost_id === c.id).map(s => s.user_id) }));
  }

  if (siteOn(trip, "lists")) {
    const lists = db.prepare("SELECT id, title, owner_id, position, created_by FROM lists WHERE trip_id = ? AND (owner_id IS NULL OR owner_id = ?) ORDER BY owner_id IS NOT NULL, position, id").all(id, viewer!.id) as Omit<List, "items">[];
    const items = lists.length
      ? db.prepare(`SELECT id, list_id, text, done, done_by, assigned_to, position, created_by FROM list_items WHERE list_id IN (${lists.map(() => "?").join(",")}) ORDER BY position, id`).all(...lists.map(l => l.id)) as (ListItem & { list_id: number })[]
      : [];
    state.lists = lists.map(l => ({ ...l, items: items.filter(i => i.list_id === l.id).map(({ list_id: _l, ...i }) => i) }));
  }

  if (siteOn(trip, "ideas")) {
    const votes = db.prepare("SELECT v.idea_id, v.user_id FROM idea_votes v JOIN ideas i ON i.id = v.idea_id WHERE i.trip_id = ?").all(id) as { idea_id: number; user_id: number }[];
    state.ideas = (db.prepare("SELECT id, title, notes, url, kind, lat, lng, address, stop_id, created_by, created_at FROM ideas WHERE trip_id = ? ORDER BY id DESC").all(id) as Omit<Idea, "votes">[])
      .map(i => ({ ...i, votes: votes.filter(v => v.idea_id === i.id).map(v => v.user_id) }));
  }

  if (siteOn(trip, "bookings")) state.bookings = db.prepare("SELECT * FROM bookings WHERE trip_id = ? ORDER BY check_in IS NULL, check_in, id").all(id) as Booking[];

  // Positions from the last 3 hours, of people still sharing.
  if (siteOn(trip, "location")) state.locations = db.prepare(`
    SELECT l.user_id, l.lat, l.lng, l.accuracy, l.heading, l.speed, l.at FROM locations l
    JOIN trip_members m ON m.trip_id = l.trip_id AND m.user_id = l.user_id AND m.sharing_location = 1
    WHERE l.trip_id = ? AND l.at > strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-3 hours')`).all(id) as LiveLocation[];
  return state;
}

/** Trips this person may open: public ones for everyone, plus any they're on. */
export function listTrips(viewer: Viewer | null | undefined): TripSummary[] {
  const rows = db.prepare(`
    SELECT t.id, t.name, t.start_date, t.end_date, t.status, t.is_public,
      (SELECT COUNT(*) FROM stops s WHERE s.trip_id = t.id) AS stops
    FROM trips t ORDER BY t.status = 'current' DESC, COALESCE(t.start_date, t.created_at) DESC`).all() as TripSummary[];
  return rows.flatMap(t => {
    const trip = tripById(t.id)!;
    return viewer?.isAdmin || canView(viewer, trip) ? [{ ...t, can_edit: permsFor(viewer, trip).planner }] : [];
  });
}
