import type { NextApiRequest, NextApiResponse } from "next";
import db from "../../../lib/db";
import { getApiSession } from "../../../lib/auth";
import { checkCsrf } from "../../../lib/csrf";
import { hiddenFrom } from "../../../lib/features";
import { isPushEndpoint, notifyUser, vapidPublicKey } from "../../../lib/push";
import { checkRateLimit } from "../../../lib/rateLimit";

export const config = { api: { bodyParser: { sizeLimit: "8kb" } } };

/**
 * Notifications on this device, and what this person wants to hear about.
 * GET ?endpoint=: the key to subscribe with, whether this device is on, and the choices.
 * POST { endpoint, keys }: turn this device on. DELETE { endpoint }: off.
 * PATCH { plan?, reminders?, trip? }: the choices. PUT: send a test to this person's devices.
 */
export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  const session = await getApiSession(req, res);
  if (!session.user) return res.status(401).json({ message: "Sign in first" });
  const uid = session.user.id;
  const prefs = () => db.prepare("SELECT notify_plan AS plan, notify_reminders AS reminders, notify_trip AS trip FROM users WHERE id = ?").get(uid) as { plan: number; reminders: number; trip: number };

  if (req.method === "GET") {
    const ep = typeof req.query.endpoint === "string" ? req.query.endpoint : "";
    const on = !!ep && !!db.prepare("SELECT 1 FROM push_subscriptions WHERE endpoint = ? AND user_id = ?").get(ep, uid);
    const devices = (db.prepare("SELECT COUNT(*) c FROM push_subscriptions WHERE user_id = ?").get(uid) as { c: number }).c;
    const p = prefs();
    return res.json({ publicKey: vapidPublicKey(), on, devices, prefs: { plan: !!p.plan, reminders: !!p.reminders, trip: !!p.trip } });
  }
  if (!checkCsrf(req)) return res.status(403).json({ message: "Forbidden" });
  const { endpoint, keys } = req.body ?? {};
  if (req.method === "POST") {
    if (!isPushEndpoint(endpoint)) return res.status(400).json({ message: "This browser's notification service isn't supported." });
    if (typeof keys?.p256dh !== "string" || typeof keys?.auth !== "string" || keys.p256dh.length > 300 || keys.auth.length > 300) {
      return res.status(400).json({ message: "That didn't work. Try again." });
    }
    db.prepare("INSERT OR REPLACE INTO push_subscriptions (endpoint, user_id, p256dh, auth) VALUES (?, ?, ?, ?)").run(endpoint, uid, keys.p256dh, keys.auth);
    return res.json({ ok: true });
  }
  if (req.method === "DELETE") {
    if (typeof endpoint === "string") db.prepare("DELETE FROM push_subscriptions WHERE endpoint = ? AND user_id = ?").run(endpoint, uid);
    return res.json({ ok: true });
  }
  if (req.method === "PATCH") {
    const b = req.body ?? {};
    for (const [k, col] of [["plan", "notify_plan"], ["reminders", "notify_reminders"], ["trip", "notify_trip"]] as const) {
      if (typeof b[k] === "boolean") db.prepare(`UPDATE users SET ${col} = ? WHERE id = ?`).run(b[k] ? 1 : 0, uid);
    }
    const p = prefs();
    return res.json({ prefs: { plan: !!p.plan, reminders: !!p.reminders, trip: !!p.trip } });
  }
  if (req.method === "PUT") {
    if (hiddenFrom(session.user).includes("notify")) return res.status(403).json({ message: "An admin has notifications turned off right now." });
    if (!checkRateLimit(`push-test:${uid}`, 5, 10 * 60_000)) return res.status(429).json({ message: "Enough tests for now." });
    const sent = await notifyUser(uid, { title: "Redline 🚗", body: "Notifications work on this device.", url: "/settings", tag: "test" });
    return res.json({ sent });
  }
  res.status(405).end();
}
