import type { NextApiRequest, NextApiResponse } from "next";
import bcrypt from "bcryptjs";
import db, { userCount } from "../../lib/db";
import { getApiSession } from "../../lib/auth";
import { checkCsrf } from "../../lib/csrf";
import { clientIp } from "../../lib/clientIp";
import { checkRateLimit } from "../../lib/rateLimit";
import { recordSignIn } from "../../lib/signIns";
import { siteOff } from "../../lib/features";
import { joinCurrentTrip } from "../../lib/trips";

export const config = { api: { bodyParser: { sizeLimit: "16kb" } } };

// GET: { open } for the sign-in page. POST { username, name, password }: anyone can make an account, which
// joins the current trip as a member and signs in. Admins can switch accounts off or delete them.
export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method === "GET") return res.json({ open: userCount() > 0 && !siteOff().includes("signup") });
  if (req.method !== "POST") return res.status(405).end();
  if (!checkCsrf(req)) return res.status(403).json({ message: "Forbidden" });
  if (userCount() === 0) return res.status(400).json({ message: "Set up the admin account first." });
  if (siteOff().includes("signup")) return res.status(403).json({ message: "New accounts are turned off right now. Ask an admin to add you." });

  const { username, name, password, website } = req.body ?? {};
  // A field people never see: bots fill it in.
  if (website) return res.status(400).json({ message: "Couldn't make that account." });
  if (!checkRateLimit(`signup:${clientIp(req)}`, 5, 60 * 60_000)) return res.status(429).json({ message: "Too many new accounts from here. Try again later." });

  const clean = typeof username === "string" ? username.trim().toLowerCase() : "";
  if (clean.length < 2 || clean.length > 30 || !/^[a-z0-9_.-]+$/.test(clean)) {
    return res.status(400).json({ message: "Usernames are 2–30 letters, numbers, _ . or -" });
  }
  const display = typeof name === "string" ? name.trim().slice(0, 40) : "";
  if (typeof password !== "string" || password.length < 8 || password.length > 72) {
    return res.status(400).json({ message: "Passwords are 8–72 characters" });
  }
  if (db.prepare("SELECT 1 FROM users WHERE LOWER(username) = ?").get(clean)) return res.status(400).json({ message: "That username is taken" });

  const hash = bcrypt.hashSync(password, 10);
  let id: number;
  try {
    id = Number(db.prepare("INSERT INTO users (username, display_name, password, self_signup) VALUES (?, ?, ?, 1)").run(clean, display || clean, hash).lastInsertRowid);
  } catch {
    return res.status(400).json({ message: "That username is taken" });
  }
  joinCurrentTrip(id);
  const session = await getApiSession(req, res);
  session.user = { id, username: clean, isAdmin: false, v: 0 };
  await session.save();
  recordSignIn(id, req);
  res.json({ ok: true });
}
