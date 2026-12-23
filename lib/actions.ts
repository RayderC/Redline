// Every change to a trip goes through here: one place that checks the input and who's allowed.
// Planners change the plan. Members change their own things: costs they paid, lists. Anyone can edit an idea.
// Someone else's car is for admins only.
import db from "./db";
import { CAR_ICONS, carIcon } from "./carIcons";
import { hiddenFrom } from "./features";
import { bump } from "./live";
import { kmBetween } from "./calc";
import { firstTime, notifyTrip, notifyTripReport, planChanged } from "./push";
import { membership, permsFor, type Viewer } from "./trips";
import { removePhotoFiles } from "./photos";
import { BOOKING_KINDS, BOOKING_STATUS, COST_CATEGORIES, FEATURES, SITE_FEATURES, STOP_KINDS, type SiteFeature, type Trip } from "./types";

export class ActionError extends Error {
  status: number;
  constructor(message: string, status = 400) { super(message); this.status = status; }
}

/** When a position was taken (ms), for ones that arrive late. A symbol, so a request from outside can't set it. */
export const FIX_AT = Symbol("fix-at");
type Body = Record<string, unknown> & { [FIX_AT]?: number };

// ---------- input checks ----------
const str = (v: unknown, max: number, field: string, required = false): string => {
  const s = typeof v === "string" ? v.trim() : v == null ? "" : String(v).trim();
  if (required && !s) throw new ActionError(`${field} can't be empty.`);
  if (s.length > max) throw new ActionError(`${field} is too long (${max} characters at most).`);
  return s;
};
const num = (v: unknown, field: string, min = -Infinity, max = Infinity): number => {
  const n = typeof v === "number" ? v : Number(String(v ?? "").replace(",", "."));
  if (!Number.isFinite(n) || n < min || n > max) throw new ActionError(`${field} doesn't look right.`);
  return n;
};
const optNum = (v: unknown, field: string, min = -Infinity, max = Infinity): number | null =>
  v === null || v === undefined || v === "" ? null : num(v, field, min, max);
const int = (v: unknown, field: string): number => {
  const n = num(v, field);
  if (!Number.isInteger(n)) throw new ActionError(`${field} doesn't look right.`);
  return n;
};
const optId = (v: unknown): number | null => (v === null || v === undefined || v === "" ? null : int(v, "id"));
const date = (v: unknown, field: string): string | null => {
  if (v === null || v === undefined || v === "") return null;
  const s = String(v);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s) || isNaN(Date.parse(s))) throw new ActionError(`${field} isn't a date.`);
  return s;
};
const time = (v: unknown, field: string): string => {
  const s = v == null ? "" : String(v).trim();
  if (s && !/^([01]\d|2[0-3]):[0-5]\d$/.test(s)) throw new ActionError(`${field} isn't a time.`);
  return s;
};
const oneOf = <T extends string>(v: unknown, list: readonly { id: T }[], field: string, fallback?: T): T => {
  if ((v === undefined || v === "") && fallback) return fallback;
  const hit = list.find(x => x.id === v);
  if (!hit) throw new ActionError(`${field} isn't one of the choices.`);
  return hit.id;
};
const url = (v: unknown): string => {
  const s = str(v, 1000, "Link");
  if (!s) return "";
  const full = /^https?:\/\//i.test(s) ? s : `https://${s}`;
  try { const u = new URL(full); if (u.protocol !== "http:" && u.protocol !== "https:") throw 0; return u.href; }
  catch { throw new ActionError("That link doesn't look right."); }
};
/** A Spotify Jam link, as Spotify's Share button gives it. */
const jamLink = (v: unknown): string => {
  // Sharing from a phone copies a sentence with the link in it.
  const hit = /https:\/\/[^\s<>"]+/i.exec(str(v, 2000, "The link", true));
  try {
    const u = new URL(hit?.[0] ?? "");
    if (!["open.spotify.com", "spotify.link", "spotify.app.link"].includes(u.hostname)) throw 0;
    return u.href;
  } catch { throw new ActionError("That isn't a Spotify link. In Spotify, open the Jam, tap Share link, copy it and paste it here."); }
};
const color = (v: unknown): string => {
  const s = String(v ?? "");
  if (!/^#[0-9a-f]{6}$/i.test(s)) throw new ActionError("Pick a color.");
  return s.toLowerCase();
};
const icon = (v: unknown) => oneOf(v, CAR_ICONS, "The car's picture", "sedan");
const lat = (v: unknown) => num(v, "Latitude", -90, 90);
const lng = (v: unknown) => num(v, "Longitude", -180, 180);
const bool = (v: unknown) => v === true || v === 1 || v === "1" || v === "true";

/** Only the keys present in the body: lets an update change one field without sending the rest. */
function pick(body: Body, fields: Record<string, (v: unknown) => unknown>): [string[], unknown[]] {
  const cols: string[] = [], vals: unknown[] = [];
  for (const [k, fn] of Object.entries(fields)) {
    if (k in body) { cols.push(`${k} = ?`); vals.push(fn(body[k])); }
  }
  return [cols, vals];
}

function own<T extends { trip_id: number }>(table: string, id: unknown, tripId: number, what: string): T & { id: number } {
  const row = db.prepare(`SELECT * FROM ${table} WHERE id = ?`).get(int(id, "id")) as (T & { id: number }) | undefined;
  if (!row || row.trip_id !== tripId) throw new ActionError(`That ${what} isn't on this trip any more.`, 404);
  return row;
}

const memberIds = (tripId: number) =>
  new Set((db.prepare("SELECT user_id FROM trip_members WHERE trip_id = ?").all(tripId) as { user_id: number }[]).map(r => r.user_id));

/** Which switch in Admin each kind of change belongs to. */
const SWITCH: Record<string, SiteFeature> = {
  cost: "costs", list: "lists", item: "lists", idea: "ideas", booking: "bookings", event: "timeline", jam: "radio", photo: "photos", location: "location",
};
/** Refuses changes to a part of Redline that's turned off for this person. Turning your own location off always works. */
function checkSwitch(trip: Trip, viewer: Viewer, action: string, body: Body) {
  const off = hiddenFrom(viewer);
  if (!off.length || (action === "location.share" && !bool(body.on))) return;
  const need = action === "trip.announce" ? (off.includes("notify") ? "notify" : "notify_trip") : SWITCH[action.split(".")[0]];
  const id = need && off.includes(need) ? need : trip.status !== "current" && off.includes("trips") ? "trips" : null;
  if (id) throw new ActionError(`${SITE_FEATURES.find(f => f.id === id)!.label}: an admin has this turned off right now.`, 403);
}

/**
 * Runs one change. Returns the new row's id when something was added. Throws ActionError with a
 * message meant for the person, and status 403 when they aren't allowed.
 */
export function runAction(trip: Trip, viewer: Viewer, action: string, body: Body): { id?: number; announce?: string } {
  const p = permsFor(viewer, trip);
  if (!p.member) throw new ActionError("You're not on this trip.", 403);
  checkSwitch(trip, viewer, action, body);
  const me = viewer.id;
  const T = trip.id;
  const planner = () => { if (!p.planner) throw new ActionError("Only the trip's planners can change that.", 403); };
  const mine = (row: { created_by?: number | null }, ...also: (number | null | undefined)[]) => {
    if (!p.planner && row.created_by !== me && !also.includes(me)) throw new ActionError("You can only change things you added.", 403);
  };
  // Someone else's car: admins only, not planners.
  const myCar = (row: { owner_id: number | null; driver_id?: number | null }) => {
    if (!p.admin && row.owner_id !== me && row.driver_id !== me) throw new ActionError("Only an admin can change someone else's car.", 403);
  };
  const touch = () => db.prepare("UPDATE trips SET updated_at = datetime('now') WHERE id = ?").run(T);

  const result = db.transaction((): { id?: number; announce?: string } => {
    switch (action) {
      // ---------- the trip ----------
      case "trip.update": {
        planner();
        const [cols, vals] = pick(body, {
          name: v => str(v, 120, "The trip's name", true),
          description: v => str(v, 4000, "The description"),
          start_date: v => date(v, "The start date"),
          end_date: v => date(v, "The end date"),
          is_public: v => (bool(v) ? 1 : 0),
          timeline_on: v => (bool(v) ? 1 : 0),
          currency: () => "USD",
          fuel_price: v => num(v, "Gas price", 0, 20),
          diesel_price: v => num(v, "Diesel price", 0, 20),
          features_off: v => {
            const list = (Array.isArray(v) ? v : String(v ?? "").split(",")).map(x => String(x).trim()).filter(Boolean);
            if (list.some(x => !FEATURES.some(f => f.id === x))) throw new ActionError("Unknown extra.");
            return [...new Set(list)].join(",");
          },
        });
        if (cols.length) db.prepare(`UPDATE trips SET ${cols.join(", ")} WHERE id = ?`).run(...vals, T);
        return {};
      }

      // ---------- stops ----------
      case "stop.add": {
        planner();
        const name = str(body.name, 200, "The stop's name", true);
        const kind = oneOf(body.kind, STOP_KINDS, "The kind of stop", "stop");
        const stops = db.prepare("SELECT id, kind, position FROM stops WHERE trip_id = ? ORDER BY position, id").all(T) as { id: number; kind: string; position: number }[];
        // New stops go before the finish, if there is one, unless a place was asked for.
        let at = stops.length;
        if (body.index !== undefined && body.index !== null) at = Math.max(0, Math.min(stops.length, int(body.index, "Position")));
        else if (kind !== "end" && stops.length && stops[stops.length - 1].kind === "end") at = stops.length - 1;
        const info = db.prepare(`INSERT INTO stops (trip_id, position, name, kind, lat, lng, address, day, arrive_time, nights, notes, url, created_by)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(T, at, name, kind, lat(body.lat), lng(body.lng), str(body.address, 400, "The address"),
          date(body.day, "The day"), time(body.arrive_time, "The time"), int(body.nights ?? 0, "Nights"), str(body.notes, 4000, "Notes"), url(body.url), me);
        const id = Number(info.lastInsertRowid);
        const order = stops.map(s => s.id);
        order.splice(at, 0, id);
        const set = db.prepare("UPDATE stops SET position = ? WHERE id = ?");
        order.forEach((sid, i) => set.run(i, sid));
        touch();
        return { id };
      }
      case "stop.update": {
        planner();
        const row = own<{ trip_id: number }>("stops", body.id, T, "stop");
        const oldDay = (row as unknown as { day: string | null }).day;
        const [cols, vals] = pick(body, {
          name: v => str(v, 200, "The stop's name", true),
          kind: v => oneOf(v, STOP_KINDS, "The kind of stop"),
          lat, lng,
          address: v => str(v, 400, "The address"),
          day: v => date(v, "The day"),
          arrive_time: v => time(v, "The arrival time"),
          depart_time: v => time(v, "The leaving time"),
          nights: v => { const n = int(v || 0, "Nights"); if (n < 0 || n > 60) throw new ActionError("Nights doesn't look right."); return n; },
          notes: v => str(v, 4000, "Notes"),
          url,
          fun: v => (v == null ? null : bool(v) ? 1 : 0),
        });
        if (cols.length) db.prepare(`UPDATE stops SET ${cols.join(", ")} WHERE id = ?`).run(...vals, row.id);
        const day = "day" in body ? date(body.day, "The day") : oldDay;
        // A number picked by hand wins; otherwise a new day moves it among that day's stops.
        if (body.number != null) {
          const ids = (db.prepare("SELECT id FROM stops WHERE trip_id = ? ORDER BY position, id").all(T) as { id: number }[]).map(s => s.id);
          const to = int(body.number, "The stop number");
          if (to < 1 || to > ids.length) throw new ActionError(`Pick a stop number from 1 to ${ids.length}.`);
          ids.splice(ids.indexOf(row.id), 1);
          ids.splice(to - 1, 0, row.id);
          const set = db.prepare("UPDATE stops SET position = ? WHERE id = ?");
          ids.forEach((sid, i) => set.run(i, sid));
        } else if (day && day !== oldDay) placeStop(T, row.id, day, {}, true);
        touch();
        return {};
      }
      // Dropped into a day (and next to another stop, when one is given): sets the day and the driving order together.
      case "stop.place": {
        planner();
        const row = own<{ trip_id: number }>("stops", body.id, T, "stop");
        const day = date(body.day, "The day");
        db.prepare("UPDATE stops SET day = ? WHERE id = ?").run(day, row.id);
        placeStop(T, row.id, day, { before: optId(body.before_id), after: optId(body.after_id) });
        touch();
        return {};
      }
      case "stop.delete": {
        planner();
        const row = own<{ trip_id: number }>("stops", body.id, T, "stop");
        db.prepare("DELETE FROM stops WHERE id = ?").run(row.id);
        const rest = db.prepare("SELECT id FROM stops WHERE trip_id = ? ORDER BY position, id").all(T) as { id: number }[];
        const set = db.prepare("UPDATE stops SET position = ? WHERE id = ?");
        rest.forEach((s, i) => set.run(i, s.id));
        touch();
        return {};
      }
      case "stop.reorder": {
        planner();
        const ids = Array.isArray(body.ids) ? body.ids.map(v => int(v, "id")) : [];
        const have = (db.prepare("SELECT id FROM stops WHERE trip_id = ?").all(T) as { id: number }[]).map(r => r.id);
        if (ids.length !== have.length || !have.every(id => ids.includes(id))) throw new ActionError("The stops changed while you were moving them. Try again.", 409);
        const set = db.prepare("UPDATE stops SET position = ? WHERE id = ?");
        ids.forEach((sid, i) => set.run(i, sid));
        touch();
        return {};
      }
      case "stop.reverse": {
        planner();
        const rows = db.prepare("SELECT id FROM stops WHERE trip_id = ? ORDER BY position DESC, id DESC").all(T) as { id: number }[];
        const set = db.prepare("UPDATE stops SET position = ? WHERE id = ?");
        rows.forEach((s, i) => set.run(i, s.id));
        return {};
      }

      // ---------- timeline events ----------
      case "event.add": {
        planner();
        const info = db.prepare("INSERT INTO events (trip_id, day, time, title, notes, stop_id, created_by) VALUES (?, ?, ?, ?, ?, ?, ?)")
          .run(T, date(body.day, "The day") ?? (() => { throw new ActionError("Pick a day."); })(), time(body.time, "The time"),
            str(body.title, 200, "What's happening", true), str(body.notes, 2000, "Notes"), optId(body.stop_id), me);
        return { id: Number(info.lastInsertRowid) };
      }
      case "event.update": {
        planner();
        const row = own<{ trip_id: number }>("events", body.id, T, "plan");
        const [cols, vals] = pick(body, {
          day: v => date(v, "The day") ?? (() => { throw new ActionError("Pick a day."); })(),
          time: v => time(v, "The time"),
          title: v => str(v, 200, "What's happening", true),
          notes: v => str(v, 2000, "Notes"),
        });
        if (cols.length) db.prepare(`UPDATE events SET ${cols.join(", ")} WHERE id = ?`).run(...vals, row.id);
        return {};
      }
      case "event.delete": {
        planner();
        const row = own<{ trip_id: number }>("events", body.id, T, "plan");
        db.prepare("DELETE FROM events WHERE id = ?").run(row.id);
        return {};
      }

      // ---------- cars ----------
      case "car.add": {
        // An admin can add a friend's car for them.
        const owner = optId(body.owner_id) ?? me;
        if (owner !== me && !p.admin) throw new ActionError("Only an admin can add someone else's car.", 403);
        if (owner !== me && !memberIds(T).has(owner)) throw new ActionError("The owner has to be on the trip.");
        const pic = icon(body.icon);
        const info = db.prepare("INSERT INTO cars (trip_id, name, model, icon, emoji, color, rims, fuel, economy, seats, tank, owner_id, driver_id, created_by) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)")
          .run(T, str(body.name, 60, "The car's name", true), str(body.model, 100, "Make and model"), pic, carIcon(pic).emoji,
            color(body.color ?? "#a855f7"), color(body.rims ?? "#c7ccd6"), oneOf(body.fuel, [{ id: "gas" }, { id: "diesel" }] as const, "Fuel", "gas"),
            num(body.economy ?? 9, "Fuel use", 0.5, 80), int(body.seats ?? 5, "Seats"), num(body.tank ?? 0, "Tank size", 0, 500), owner, owner, me);
        const id = Number(info.lastInsertRowid);
        // A new car has its owner in it, as the driver.
        db.prepare("UPDATE trip_members SET car_id = ? WHERE trip_id = ? AND user_id = ?").run(id, T, owner);
        return { id };
      }
      case "car.update": {
        const row = own<{ trip_id: number; owner_id: number | null; driver_id: number | null }>("cars", body.id, T, "car");
        // A car without a driver: someone riding in it can take the wheel.
        const takingWheel = row.driver_id == null && Number(body.driver_id) === me && membership(T, me)?.car_id === row.id
          && Object.keys(body).every(k => ["id", "driver_id", "tripId", "action"].includes(k));
        if (!takingWheel) myCar(row);
        if ("owner_id" in body && optId(body.owner_id) !== row.owner_id && !p.admin && row.owner_id !== me) throw new ActionError("Only the car's owner or an admin can change whose it is.", 403);
        const members = memberIds(T);
        const [cols, vals] = pick(body, {
          name: v => str(v, 60, "The car's name", true),
          model: v => str(v, 100, "Make and model"),
          icon, color, rims: color,
          fuel: v => oneOf(v, [{ id: "gas" }, { id: "diesel" }] as const, "Fuel"),
          economy: v => num(v, "Fuel use", 0.5, 80),
          tank: v => num(v ?? 0, "Tank size", 0, 500),
          seats: v => { const n = int(v, "Seats"); if (n < 1 || n > 60) throw new ActionError("Seats doesn't look right."); return n; },
          owner_id: v => { const id = optId(v); if (id != null && !members.has(id)) throw new ActionError("The owner has to be on the trip."); return id; },
          driver_id: v => { const id = optId(v); if (id != null && !members.has(id)) throw new ActionError("The driver has to be on the trip."); return id; },
        });
        if ("icon" in body) { cols.push("emoji = ?"); vals.push(carIcon(icon(body.icon)).emoji); }
        if (cols.length) db.prepare(`UPDATE cars SET ${cols.join(", ")} WHERE id = ?`).run(...vals, row.id);
        if ("driver_id" in body && body.driver_id != null) db.prepare("UPDATE trip_members SET car_id = ? WHERE trip_id = ? AND user_id = ?").run(row.id, T, int(body.driver_id, "id"));
        return {};
      }
      case "car.delete": {
        const row = own<{ trip_id: number; owner_id: number | null }>("cars", body.id, T, "car");
        myCar({ owner_id: row.owner_id });   // not just the driver
        db.prepare("DELETE FROM cars WHERE id = ?").run(row.id);
        return {};
      }
      case "car.join": {
        // Pick the car you're riding in (or none). Admins can seat other people too.
        const who = body.user_id != null ? int(body.user_id, "id") : me;
        if (who !== me && !p.admin) throw new ActionError("Only an admin can move other people between cars.", 403);
        if (!membership(T, who)) throw new ActionError("They're not on this trip.");
        const carId = optId(body.car_id);
        if (carId != null) {
          const car = own<{ trip_id: number; seats: number; driver_id: number | null }>("cars", carId, T, "car");
          const riding = (db.prepare("SELECT COUNT(*) n FROM trip_members WHERE trip_id = ? AND car_id = ? AND user_id != ?").get(T, car.id, who) as { n: number }).n;
          const driverRiding = car.driver_id != null && car.driver_id !== who
            && !(db.prepare("SELECT 1 FROM trip_members WHERE trip_id = ? AND user_id = ? AND car_id = ?").get(T, car.driver_id, car.id));
          if (riding + (driverRiding ? 1 : 0) >= car.seats) throw new ActionError("That car is full.");
        }
        db.prepare("UPDATE trip_members SET car_id = ? WHERE trip_id = ? AND user_id = ?").run(carId, T, who);
        // Leaving the car you drive leaves it without a driver.
        db.prepare("UPDATE cars SET driver_id = NULL WHERE trip_id = ? AND driver_id = ? AND id IS NOT ?").run(T, who, carId);
        return {};
      }

      // ---------- costs ----------
      case "cost.add":
      case "cost.update": {
        const members = memberIds(T);
        const paidBy = body.paid_by === undefined ? me : optId(body.paid_by);
        if (paidBy != null && !members.has(paidBy)) throw new ActionError("Whoever paid has to be on the trip.");
        if (!p.planner && paidBy !== me && action === "cost.add") throw new ActionError("You can add what you paid; a planner can add costs for others.", 403);
        const shares = Array.isArray(body.shares) ? [...new Set(body.shares.map(v => int(v, "id")))] : undefined;
        if (shares?.some(id => !members.has(id))) throw new ActionError("Everyone sharing a cost has to be on the trip.");
        const fields = {
          title: (v: unknown) => str(v, 200, "What it was for", true),
          amount: (v: unknown) => num(v, "The amount", 0, 1_000_000),
          category: (v: unknown) => oneOf(v, COST_CATEGORIES, "The category", "other"),
          day: (v: unknown) => date(v, "The day"),
          stop_id: (v: unknown) => { const id = optId(v); if (id != null) own("stops", id, T, "stop"); return id; },
        };
        let id: number;
        if (action === "cost.add") {
          const info = db.prepare("INSERT INTO costs (trip_id, title, amount, category, paid_by, day, stop_id, created_by) VALUES (?, ?, ?, ?, ?, ?, ?, ?)")
            .run(T, fields.title(body.title), fields.amount(body.amount), fields.category(body.category), paidBy, fields.day(body.day), fields.stop_id(body.stop_id), me);
          id = Number(info.lastInsertRowid);
        } else {
          const row = own<{ trip_id: number; created_by: number | null; paid_by: number | null }>("costs", body.id, T, "cost");
          mine(row, row.paid_by);
          id = row.id;
          const [cols, vals] = pick(body, fields);
          if ("paid_by" in body) {
            if (!p.planner && paidBy !== me) throw new ActionError("Only a planner can say someone else paid.", 403);
            cols.push("paid_by = ?"); vals.push(paidBy);
          }
          if (cols.length) db.prepare(`UPDATE costs SET ${cols.join(", ")} WHERE id = ?`).run(...vals, id);
        }
        if (shares) {
          db.prepare("DELETE FROM cost_shares WHERE cost_id = ?").run(id);
          // Everyone on the trip is the same as no list, which keeps including people who join later.
          if (shares.length && shares.length < members.size) {
            const ins = db.prepare("INSERT INTO cost_shares (cost_id, user_id) VALUES (?, ?)");
            for (const u of shares) ins.run(id, u);
          }
        }
        return action === "cost.add" ? { id } : {};
      }
      case "cost.delete": {
        const row = own<{ trip_id: number; created_by: number | null; paid_by: number | null }>("costs", body.id, T, "cost");
        mine(row, row.paid_by);
        db.prepare("DELETE FROM costs WHERE id = ?").run(row.id);
        return {};
      }

      // ---------- checklists ----------
      case "list.add": {
        const personal = bool(body.personal);
        const pos = (db.prepare("SELECT COALESCE(MAX(position), -1) + 1 p FROM lists WHERE trip_id = ?").get(T) as { p: number }).p;
        const info = db.prepare("INSERT INTO lists (trip_id, title, owner_id, position, created_by) VALUES (?, ?, ?, ?, ?)")
          .run(T, str(body.title, 100, "The list's name", true), personal ? me : null, pos, me);
        const id = Number(info.lastInsertRowid);
        if (Array.isArray(body.items)) {
          const ins = db.prepare("INSERT INTO list_items (list_id, text, position, created_by) VALUES (?, ?, ?, ?)");
          body.items.slice(0, 200).forEach((t, i) => { const s = str(t, 300, "An item"); if (s) ins.run(id, s, i, me); });
        }
        return { id };
      }
      case "list.update":
      case "list.delete": {
        const row = own<{ trip_id: number; created_by: number | null; owner_id: number | null }>("lists", body.id, T, "list");
        if (row.owner_id != null && row.owner_id !== me) throw new ActionError("That's someone else's list.", 403);
        if (row.owner_id == null) mine(row);
        if (action === "list.delete") db.prepare("DELETE FROM lists WHERE id = ?").run(row.id);
        else db.prepare("UPDATE lists SET title = ? WHERE id = ?").run(str(body.title, 100, "The list's name", true), row.id);
        return {};
      }
      case "item.add": {
        const list = own<{ trip_id: number; owner_id: number | null }>("lists", body.list_id, T, "list");
        if (list.owner_id != null && list.owner_id !== me) throw new ActionError("That's someone else's list.", 403);
        const pos = (db.prepare("SELECT COALESCE(MAX(position), -1) + 1 p FROM list_items WHERE list_id = ?").get(list.id) as { p: number }).p;
        const assigned = optId(body.assigned_to);
        if (assigned != null && !memberIds(T).has(assigned)) throw new ActionError("They're not on this trip.");
        const info = db.prepare("INSERT INTO list_items (list_id, text, assigned_to, position, created_by) VALUES (?, ?, ?, ?, ?)")
          .run(list.id, str(body.text, 300, "The item", true), assigned, pos, me);
        return { id: Number(info.lastInsertRowid) };
      }
      case "item.update":
      case "item.toggle":
      case "item.delete": {
        const item = db.prepare("SELECT i.*, l.trip_id, l.owner_id FROM list_items i JOIN lists l ON l.id = i.list_id WHERE i.id = ?").get(int(body.id, "id")) as
          { id: number; trip_id: number; owner_id: number | null; created_by: number | null; done: number } | undefined;
        if (!item || item.trip_id !== T) throw new ActionError("That item isn't on this trip any more.", 404);
        if (item.owner_id != null && item.owner_id !== me) throw new ActionError("That's someone else's list.", 403);
        if (action === "item.toggle") {
          // Anyone on the trip can tick things off a shared list.
          const done = "done" in body ? bool(body.done) : !item.done;
          db.prepare("UPDATE list_items SET done = ?, done_by = ? WHERE id = ?").run(done ? 1 : 0, done ? me : null, item.id);
        } else if (action === "item.delete") {
          if (item.owner_id == null) mine(item);
          db.prepare("DELETE FROM list_items WHERE id = ?").run(item.id);
        } else {
          if (item.owner_id == null) mine(item);
          const members = memberIds(T);
          const [cols, vals] = pick(body, {
            text: v => str(v, 300, "The item", true),
            assigned_to: v => { const id = optId(v); if (id != null && !members.has(id)) throw new ActionError("They're not on this trip."); return id; },
          });
          if (cols.length) db.prepare(`UPDATE list_items SET ${cols.join(", ")} WHERE id = ?`).run(...vals, item.id);
        }
        return {};
      }

      // ---------- what Claude remembers ----------
      case "fact.add":
      case "fact.update":
      case "fact.delete": {
        // Claude trusts these, so only the people who can connect it may write them.
        if (!p.admin) throw new ActionError("Only an admin can change what Claude remembers.", 403);
        if (action === "fact.add") {
          const text = str(body.text, 500, "The detail", true);
          if ((db.prepare("SELECT COUNT(*) n FROM facts WHERE trip_id = ?").get(T) as { n: number }).n >= 100) throw new ActionError("That's 100 details already. Remove or combine some first.");
          return { id: Number(db.prepare("INSERT INTO facts (trip_id, text, created_by) VALUES (?, ?, ?)").run(T, text, me).lastInsertRowid) };
        }
        const row = own<{ trip_id: number }>("facts", body.id, T, "detail");
        if (action === "fact.delete") db.prepare("DELETE FROM facts WHERE id = ?").run(row.id);
        else db.prepare("UPDATE facts SET text = ? WHERE id = ?").run(str(body.text, 500, "The detail", true), row.id);
        return {};
      }

      // ---------- ideas ----------
      case "idea.add": {
        const hasPlace = body.lat != null && body.lng != null && body.lat !== "" && body.lng !== "";
        const info = db.prepare("INSERT INTO ideas (trip_id, title, notes, url, kind, lat, lng, address, created_by) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)")
          .run(T, str(body.title, 200, "The idea", true), str(body.notes, 4000, "Notes"), url(body.url), oneOf(body.kind, STOP_KINDS, "The kind", "sight"),
            hasPlace ? lat(body.lat) : null, hasPlace ? lng(body.lng) : null, str(body.address, 400, "The address"), me);
        const id = Number(info.lastInsertRowid);
        db.prepare("INSERT OR IGNORE INTO idea_votes (idea_id, user_id) VALUES (?, ?)").run(id, me);
        return { id };
      }
      case "idea.update": {
        // Anyone on the trip can improve an idea; only its owner or a planner can delete it.
        const row = own<{ trip_id: number }>("ideas", body.id, T, "idea");
        const [cols, vals] = pick(body, {
          title: v => str(v, 200, "The idea", true),
          notes: v => str(v, 4000, "Notes"),
          url,
          kind: v => oneOf(v, STOP_KINDS, "The kind"),
          lat: v => (v == null || v === "" ? null : lat(v)),
          lng: v => (v == null || v === "" ? null : lng(v)),
          address: v => str(v, 400, "The address"),
        });
        if (cols.length) db.prepare(`UPDATE ideas SET ${cols.join(", ")} WHERE id = ?`).run(...vals, row.id);
        return {};
      }
      case "idea.delete": {
        const row = own<{ trip_id: number; created_by: number | null }>("ideas", body.id, T, "idea");
        mine(row);
        db.prepare("DELETE FROM ideas WHERE id = ?").run(row.id);
        return {};
      }
      case "idea.vote": {
        const row = own<{ trip_id: number }>("ideas", body.id, T, "idea");
        const on = "on" in body ? bool(body.on) : !db.prepare("SELECT 1 FROM idea_votes WHERE idea_id = ? AND user_id = ?").get(row.id, me);
        if (on) db.prepare("INSERT OR IGNORE INTO idea_votes (idea_id, user_id) VALUES (?, ?)").run(row.id, me);
        else db.prepare("DELETE FROM idea_votes WHERE idea_id = ? AND user_id = ?").run(row.id, me);
        return {};
      }
      case "idea.promote": {
        planner();
        const idea = own<{ trip_id: number; title: string; kind: string; lat: number | null; lng: number | null; address: string; notes: string; url: string; stop_id: number | null }>("ideas", body.id, T, "idea");
        if (idea.lat == null || idea.lng == null) throw new ActionError("Give the idea a place on the map first.");
        if (idea.stop_id && db.prepare("SELECT 1 FROM stops WHERE id = ?").get(idea.stop_id)) throw new ActionError("That idea is on the route already.");
        const { id } = runInner(trip, viewer, "stop.add", { name: idea.title, kind: idea.kind, lat: idea.lat, lng: idea.lng, address: idea.address, notes: idea.notes, url: idea.url, index: body.index });
        const day = date(body.day, "The day");
        if (day) {
          db.prepare("UPDATE stops SET day = ? WHERE id = ?").run(day, id);
          placeStop(T, id!, day, { before: optId(body.before_id), after: optId(body.after_id) });
        }
        db.prepare("UPDATE ideas SET stop_id = ? WHERE id = ?").run(id, idea.id);
        return { id };
      }

      // ---------- bookings ----------
      case "booking.add":
      case "booking.update": {
        planner();
        const fields = {
          kind: (v: unknown) => oneOf(v, BOOKING_KINDS, "The kind", "campsite"),
          title: (v: unknown) => str(v, 200, "The name", true),
          stop_id: (v: unknown) => { const id = optId(v); if (id != null) own("stops", id, T, "stop"); return id; },
          status: (v: unknown) => oneOf(v, BOOKING_STATUS, "The status", "todo"),
          confirmation: (v: unknown) => str(v, 200, "The confirmation number"),
          check_in: (v: unknown) => date(v, "Check-in"),
          check_out: (v: unknown) => date(v, "Check-out"),
          site: (v: unknown) => str(v, 100, "The site"),
          hookups: (v: unknown) => str(v, 200, "Hookups"),
          people: (v: unknown) => optNum(v, "People", 0, 500),
          vehicles: (v: unknown) => optNum(v, "Vehicles", 0, 100),
          cost: (v: unknown) => optNum(v, "The cost", 0, 1_000_000),
          url,
          phone: (v: unknown) => str(v, 50, "The phone number"),
          notes: (v: unknown) => str(v, 4000, "Notes"),
        };
        if (action === "booking.add") {
          const keys = Object.keys(fields) as (keyof typeof fields)[];
          const info = db.prepare(`INSERT INTO bookings (trip_id, ${keys.join(", ")}, created_by) VALUES (?, ${keys.map(() => "?").join(", ")}, ?)`)
            .run(T, ...keys.map(k => fields[k](body[k])), me);
          return { id: Number(info.lastInsertRowid) };
        }
        const row = own<{ trip_id: number }>("bookings", body.id, T, "booking");
        const [cols, vals] = pick(body, fields);
        if (cols.length) db.prepare(`UPDATE bookings SET ${cols.join(", ")} WHERE id = ?`).run(...vals, row.id);
        return {};
      }
      case "booking.delete": {
        planner();
        const row = own<{ trip_id: number }>("bookings", body.id, T, "booking");
        db.prepare("DELETE FROM bookings WHERE id = ?").run(row.id);
        return {};
      }

      // ---------- a message to everyone's phones ----------
      case "trip.announce": {
        planner();
        return { announce: str(body.text, 300, "The message", true) };
      }

      // ---------- group radio: the Spotify Jam everyone joins ----------
      case "jam.set": {
        db.prepare("UPDATE trips SET jam_url = ?, jam_by = ?, jam_at = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id = ?").run(jamLink(body.url), me, T);
        return {};
      }
      case "jam.end": {
        db.prepare("UPDATE trips SET jam_url = '', jam_by = NULL, jam_at = NULL WHERE id = ?").run(T);
        return {};
      }

      // ---------- live location ----------
      case "location.share": {
        const on = bool(body.on);
        db.prepare("UPDATE trip_members SET sharing_location = ? WHERE trip_id = ? AND user_id = ?").run(on ? 1 : 0, T, me);
        if (!on) db.prepare("DELETE FROM locations WHERE trip_id = ? AND user_id = ?").run(T, me);
        return {};
      }
      // ---------- photos (uploaded through /api/trip/photos) ----------
      case "photo.update": {
        const row = own<{ trip_id: number; user_id: number | null }>("photos", body.id, T, "photo");
        mine({ created_by: row.user_id });
        const stops = new Set((db.prepare("SELECT id FROM stops WHERE trip_id = ?").all(T) as { id: number }[]).map(s => s.id));
        const [cols, vals] = pick(body, {
          caption: v => str(v, 300, "The caption"),
          stop_id: v => { const id = optId(v); if (id != null && !stops.has(id)) throw new ActionError("That stop isn't on this trip."); return id; },
        });
        if (cols.length) db.prepare(`UPDATE photos SET ${cols.join(", ")} WHERE id = ?`).run(...vals, row.id);
        return {};
      }
      case "photo.delete": {
        const row = own<{ trip_id: number; user_id: number | null; file: string }>("photos", body.id, T, "photo");
        mine({ created_by: row.user_id });
        db.prepare("DELETE FROM photos WHERE id = ?").run(row.id);
        removePhotoFiles(row.file);
        return {};
      }

      case "location.set": {
        const m = membership(T, me);
        if (!m?.sharing_location) throw new ActionError("Turn on location sharing first.");
        db.prepare(`INSERT INTO locations (trip_id, user_id, lat, lng, accuracy, heading, speed, at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
          ON CONFLICT(trip_id, user_id) DO UPDATE SET lat = excluded.lat, lng = excluded.lng, accuracy = excluded.accuracy, heading = excluded.heading, speed = excluded.speed, at = excluded.at
          WHERE excluded.at > locations.at`)
          .run(T, me, lat(body.lat), lng(body.lng), optNum(body.accuracy, "Accuracy", 0, 1e6), optNum(body.heading, "Heading", 0, 360), optNum(body.speed, "Speed", 0, 1000), new Date(body[FIX_AT] ?? Date.now()).toISOString());
        topSpeed(T, me, body);
        return {};
      }

      default:
        throw new ActionError("Unknown change.", 400);
    }
  })();
  return result;
}

/**
 * Puts a stop in the driving order to match its day: next to `before`/`after` when given, otherwise at the end of that
 * day's stops, or between the days around it. `gentle` leaves it alone when it already sits between the right days.
 */
function placeStop(tripId: number, id: number, day: string | null, near: { before?: number | null; after?: number | null }, gentle = false) {
  const all = db.prepare("SELECT id, day, kind FROM stops WHERE trip_id = ? ORDER BY position, id").all(tripId) as { id: number; day: string | null; kind: string }[];
  const was = all.findIndex(s => s.id === id);
  const rest = all.filter(s => s.id !== id);
  let at = -1;
  if (near.before != null) at = rest.findIndex(s => s.id === near.before);
  else if (near.after != null) { const i = rest.findIndex(s => s.id === near.after); at = i < 0 ? -1 : i + 1; }
  if (at < 0) {
    if (!day) return;
    if (gentle && rest.slice(0, was).every(s => !s.day || s.day <= day) && rest.slice(was).every(s => !s.day || s.day >= day)) return;
    const last = rest.findLastIndex(s => !!s.day && s.day <= day);
    if (last >= 0) at = last + 1;
    else {
      const next = rest.findIndex(s => !!s.day && s.day > day);
      at = next < 0 ? was : next;
    }
    // An undated start stays first, and the finish stays last.
    if (at === 0 && rest[0]?.kind === "start") at = 1;
    if (at === rest.length && rest.length > 1 && rest[at - 1].kind === "end") at--;
  }
  rest.splice(at, 0, all[was]);
  const set = db.prepare("UPDATE stops SET position = ? WHERE id = ?");
  rest.forEach((s, i) => set.run(i, s.id));
}

/** The car someone's in: the one they picked, or the one they drive. */
function carOf(tripId: number, userId: number) {
  return (db.prepare("SELECT c.id, c.name, c.emoji FROM trip_members m JOIN cars c ON c.id = m.car_id WHERE m.trip_id = ? AND m.user_id = ?").get(tripId, userId)
    ?? db.prepare("SELECT id, name, emoji FROM cars WHERE trip_id = ? AND driver_id = ? LIMIT 1").get(tripId, userId)) as { id: number; name: string; emoji: string } | undefined;
}

/** Keeps each car's fastest speed for the leaderboard. Shaky GPS readings and impossible speeds don't count. */
function topSpeed(tripId: number, userId: number, body: Body) {
  const speed = Number(body.speed ?? 0), accuracy = body.accuracy == null || body.accuracy === "" ? Infinity : Number(body.accuracy);
  if (!(speed > 4.5) || speed > 90 || !(accuracy <= 50)) return;     // 10 to 200 mph
  const car = carOf(tripId, userId);
  if (car) db.prepare("UPDATE cars SET top_speed = ?, top_speed_at = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id = ? AND top_speed < ?").run(speed, car.id, speed);
}

/** One action inside another (it's already in a transaction; better-sqlite3 nests them as savepoints). */
function runInner(trip: Trip, viewer: Viewer, action: string, body: Body) {
  return runAction(trip, viewer, action, body);
}

/** Runs a change, then tells every open page about it, and the phones of people who want to know. */
export function act(trip: Trip, viewer: Viewer, action: string, body: Body) {
  // Names have to be read before a delete takes them away.
  const before = action === "stop.delete" ? nameOf("stops", body.id) : action === "booking.delete" ? nameOf("bookings", body.id, "title") : null;
  const out = runAction(trip, viewer, action, body) as Record<string, unknown>;
  bump(trip.id);
  try { notices(trip, viewer, action, body, out, before); }
  catch (e) { console.warn("[push] notice:", (e as Error).message); }
  return out;
}

function nameOf(table: "stops" | "bookings", id: unknown, col: "name" | "title" = "name"): string {
  const row = db.prepare(`SELECT ${col} AS n FROM ${table} WHERE id = ?`).get(Number(id)) as { n: string } | undefined;
  return row?.n ?? "";
}

function whoIs(userId: number): string {
  const u = db.prepare("SELECT username, display_name FROM users WHERE id = ?").get(userId) as { username: string; display_name: string } | undefined;
  return u ? u.display_name || u.username : "Someone";
}

/** What a change means for people's phones: a line in the "changed the plan" notice, a message, or an arrival. */
function notices(trip: Trip, viewer: Viewer, action: string, body: Body, out: Record<string, unknown>, before: string | null) {
  const me = viewer.id;
  const fail = (e: unknown) => console.warn("[push]", (e as Error).message);
  if (action === "trip.announce") {
    // The sender waits for this one, to see who it reached.
    out.report = notifyTripReport(trip.id, "trip", { title: `📣 ${whoIs(me)}`, body: String(out.announce), url: "/", tag: `msg-${Date.now()}`, urgent: true }, me);
    delete out.announce;
    return;
  }
  if (action === "jam.set") {
    notifyTrip(trip.id, "trip", { title: `🎵 ${whoIs(me)} started the group radio`, body: "Tap to join the Jam.", url: "/radio", tag: `jam-${trip.id}`, urgent: true }, me).catch(fail);
    return;
  }
  if (action === "location.set") return arrivals(trip, me, body);

  let what = "";
  switch (action) {
    case "stop.add": what = `added ${String(body.name ?? "a stop")}`; break;
    case "stop.update": {
      const n = nameOf("stops", body.id);
      const keys = Object.keys(body).filter(k => !["id", "action", "tripId"].includes(k));
      what = keys.every(k => k === "lat" || k === "lng") ? `moved ${n} on the map` : `changed ${n}`;
      break;
    }
    case "stop.place": {
      const d = (db.prepare("SELECT day FROM stops WHERE id = ?").get(Number(body.id)) as { day: string | null } | undefined)?.day;
      what = `moved ${nameOf("stops", body.id)}${d ? ` to ${new Date(`${d}T12:00:00Z`).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" })}` : ""}`;
      break;
    }
    case "stop.delete": what = `removed ${before || "a stop"}`; break;
    case "stop.reorder": case "stop.reverse": what = "changed the order of the stops"; break;
    case "idea.promote": what = "added an idea to the route"; break;
    case "event.add": what = `added "${String(body.title ?? "a plan")}" to the timeline`; break;
    case "event.update": case "event.delete": what = "changed the timeline"; break;
    case "booking.add": what = `added the booking ${String(body.title ?? "")}`.trim(); break;
    case "booking.update": what = body.status === "booked" || body.status === "paid" ? `booked ${nameOf("bookings", body.id, "title")}` : "updated the bookings"; break;
    case "booking.delete": what = `removed the booking ${before ?? ""}`.trim(); break;
    case "trip.update": what = "changed the trip details"; break;
  }
  // Tidying up an old trip doesn't buzz anyone.
  if (what && trip.status === "current") planChanged(trip.id, trip.name, me, whoIs(me), what);
}

/** "The Beast reached Mew Lake": once per car (or person) per stop, when they come within half a km of it. */
function arrivals(trip: Trip, userId: number, body: Body) {
  const here = { lat: Number(body.lat), lng: Number(body.lng) };
  if (!Number.isFinite(here.lat) || !Number.isFinite(here.lng)) return;
  const stops = db.prepare("SELECT id, name, lat, lng FROM stops WHERE trip_id = ? AND kind != 'start'").all(trip.id) as { id: number; name: string; lat: number; lng: number }[];
  const at = stops.find(s => kmBetween(s, here) < 0.5);
  if (!at) return;
  const car = carOf(trip.id, userId);
  // The leaderboard's record: the first time each car gets there.
  if (car && db.prepare("INSERT OR IGNORE INTO stop_arrivals (stop_id, car_id, trip_id, user_id, at) VALUES (?, ?, ?, ?, ?)").run(at.id, car.id, trip.id, userId, new Date(body[FIX_AT] ?? Date.now()).toISOString()).changes) bump(trip.id);
  const key = car ? `arrive:${trip.id}:car${car.id}:${at.id}` : `arrive:${trip.id}:u${userId}:${at.id}`;
  if (!firstTime(key)) return;
  // Old news from a stretch with no signal: it counts for the leaderboard, but nobody needs a buzz about it.
  if (Date.now() - (body[FIX_AT] ?? Date.now()) > 15 * 60_000) return;
  const who = car ? `${car.emoji} ${car.name}` : whoIs(userId);
  notifyTrip(trip.id, "trip", { title: `${who} made it to ${at.name}`, body: trip.name, url: "/", tag: `arrive-${at.id}`, urgent: true }, userId)
    .catch(e => console.warn("[push]", (e as Error).message));
}
