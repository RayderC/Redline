import type { NextApiRequest, NextApiResponse } from "next";
import db from "../../../lib/db";
import { bump } from "../../../lib/live";
import { requireAdmin } from "../../../lib/opsApi";
import { currentTrip, tripById } from "../../../lib/trips";

export const config = { api: { bodyParser: { sizeLimit: "16kb" } } };

const list = () => db.prepare(`
  SELECT t.id, t.name, t.start_date, t.end_date, t.status, t.is_public, t.created_at,
    (SELECT COUNT(*) FROM stops s WHERE s.trip_id = t.id) AS stops,
    (SELECT COUNT(*) FROM trip_members m WHERE m.trip_id = t.id) AS members
  FROM trips t ORDER BY t.status = 'current' DESC, t.id DESC`).all();

/**
 * GET: every trip. POST { name }: starts a new trip, which becomes the current one; the old one moves to
 * past trips and everyone comes along (planners stay planners). PATCH { id, status?, is_public? }.
 * DELETE ?id=: deletes a past trip and everything on it.
 */
export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (!(await requireAdmin(req, res))) return;
  if (req.method === "GET") return res.json(list());

  if (req.method === "POST") {
    const was = currentTrip()?.id;
    const name = String(req.body?.name ?? "").trim().slice(0, 120);
    if (!name) return res.status(400).json({ message: "Give the trip a name." });
    const id = db.transaction(() => {
      const old = currentTrip();
      db.prepare("UPDATE trips SET status = 'past' WHERE status = 'current'").run();
      const newId = Number(db.prepare("INSERT INTO trips (name, status, currency, fuel_price, diesel_price) VALUES (?, 'current', ?, ?, ?)")
        .run(name, "USD", old?.fuel_price ?? 0.8691, old?.diesel_price ?? 1.0012).lastInsertRowid);
      db.prepare(`INSERT INTO trip_members (trip_id, user_id, role)
        SELECT ?, u.id, CASE WHEN u.is_admin = 1 THEN 'planner' ELSE COALESCE((SELECT role FROM trip_members m WHERE m.trip_id = ? AND m.user_id = u.id), 'member') END
        FROM users u WHERE u.disabled = 0`).run(newId, old?.id ?? -1);
      return newId;
    })();
    bump(id);
    if (was) bump(was);
    return res.json({ ok: true, id, trips: list() });
  }

  if (req.method === "PATCH") {
    const t = tripById(Number(req.body?.id));
    if (!t) return res.status(404).json({ message: "No such trip." });
    const old = currentTrip();
    db.transaction(() => {
      if (req.body.status === "current") {
        db.prepare("UPDATE trips SET status = 'past' WHERE status = 'current' AND id != ?").run(t.id);
        db.prepare("UPDATE trips SET status = 'current' WHERE id = ?").run(t.id);
        // Everyone on the site is on the current trip.
        db.prepare("INSERT OR IGNORE INTO trip_members (trip_id, user_id, role) SELECT ?, id, CASE WHEN is_admin = 1 THEN 'planner' ELSE 'member' END FROM users WHERE disabled = 0").run(t.id);
      } else if (req.body.status === "past") {
        db.prepare("UPDATE trips SET status = 'past' WHERE id = ?").run(t.id);
      }
      if (typeof req.body.is_public === "boolean") db.prepare("UPDATE trips SET is_public = ? WHERE id = ?").run(req.body.is_public ? 1 : 0, t.id);
    })();
    bump(t.id);
    // Open pages are listening to the trip that was current: they move over too.
    if (old && old.id !== t.id) bump(old.id);
    return res.json({ ok: true, trips: list() });
  }

  if (req.method === "DELETE") {
    const t = tripById(Number(req.query.id));
    if (!t) return res.status(404).json({ message: "No such trip." });
    if (t.status === "current") return res.status(400).json({ message: "Start a new trip (or make another one current) before deleting this one." });
    db.prepare("DELETE FROM trips WHERE id = ?").run(t.id);
    return res.json({ ok: true, trips: list() });
  }
  res.status(405).end();
}
