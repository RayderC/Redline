import type { NextApiRequest, NextApiResponse } from "next";
import db, { adminCount } from "../../../lib/db";
import bcrypt from "bcryptjs";
import { getApiSession } from "../../../lib/auth";
import { checkCsrf } from "../../../lib/csrf";
import { bump } from "../../../lib/live";
import { currentTrip, joinCurrentTrip } from "../../../lib/trips";

export const config = { api: { bodyParser: { sizeLimit: "16kb" } } };

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (!checkCsrf(req)) { res.status(403).json({ message: "Forbidden" }); return; }

  const session = await getApiSession(req, res);
  if (!session.user?.isAdmin) {
    res.status(403).json({ message: "Forbidden" });
    return;
  }

  const id = Number(req.query.id);
  if (!Number.isFinite(id)) {
    res.status(400).json({ message: "Invalid id" });
    return;
  }

  if (req.method === "DELETE") {
    // Atomic check-then-delete so two parallel requests can't both remove the last admin.
    const result = db.transaction(() => {
      const target = db.prepare("SELECT is_admin FROM users WHERE id = ?").get(id) as { is_admin: number } | undefined;
      if (!target) return "not_found";
      if (target.is_admin === 1 && adminCount() <= 1) return "last_admin";
      db.prepare("DELETE FROM users WHERE id = ?").run(id);
      return "ok";
    })();

    if (result === "not_found") { res.status(404).json({ message: "User not found" }); return; }
    if (result === "last_admin") { res.status(400).json({ message: "Cannot delete the last remaining admin" }); return; }
    res.json({ ok: true });
    return;
  }

  if (req.method === "PATCH") {
    const { username, password, isAdmin, email, displayName, disabled, role } = req.body ?? {};
    if (displayName !== undefined && (typeof displayName !== "string" || displayName.trim().length > 40)) {
      res.status(400).json({ message: "Names are 40 characters at most" });
      return;
    }
    if (role !== undefined && role !== "planner" && role !== "member") {
      res.status(400).json({ message: "Role is planner or member" });
      return;
    }
    if (disabled === true && id === session.user.id) {
      res.status(400).json({ message: "You can't switch off your own account" });
      return;
    }

    // Validate and prepare values before entering the transaction (bcrypt is slow).
    let cleanUsername: string | undefined;
    let hashedPassword: string | undefined;
    let cleanEmail: string | undefined;

    if (username && typeof username === "string") {
      cleanUsername = username.trim().toLowerCase();
      if (cleanUsername.length < 2 || cleanUsername.length > 50 || /\s/.test(cleanUsername)) {
        res.status(400).json({ message: "Username must be 2–50 characters, with no spaces" });
        return;
      }
    }

    if (email !== undefined) {
      if (typeof email !== "string" || (email.trim() !== "" && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) || email.length > 200) {
        res.status(400).json({ message: "That email doesn't look right" });
        return;
      }
      cleanEmail = email.trim();
    }

    if (password && typeof password === "string") {
      if (password.length < 8 || password.length > 72) {
        res.status(400).json({ message: "Password must be 8–72 characters" });
        return;
      }
      hashedPassword = bcrypt.hashSync(password, 10);
    }

    if (cleanUsername === undefined && hashedPassword === undefined && typeof isAdmin !== "boolean" && cleanEmail === undefined && displayName === undefined && typeof disabled !== "boolean" && role === undefined) {
      res.status(400).json({ message: "Nothing to update" });
      return;
    }

    // Atomic check-then-update so two parallel requests can't both demote the last admin.
    const result = db.transaction(() => {
      const target = db.prepare("SELECT id, is_admin FROM users WHERE id = ?").get(id) as
        | { id: number; is_admin: number }
        | undefined;
      if (!target) return "not_found";

      if (((typeof isAdmin === "boolean" && !isAdmin) || disabled === true) && target.is_admin === 1 && adminCount() <= 1) {
        return "last_admin";
      }

      // Column names are hardcoded literals, not user input — safe to interpolate.
      const sets: string[] = [];
      const vals: unknown[] = [];
      if (cleanUsername !== undefined) { sets.push("username = ?"); vals.push(cleanUsername); }
      if (hashedPassword !== undefined) { sets.push("password = ?", "token_version = token_version + 1"); vals.push(hashedPassword); }
      if (typeof isAdmin === "boolean") {
        sets.push("is_admin = ?"); vals.push(isAdmin ? 1 : 0);
        // Remembered so a role set in Amethyst earlier doesn't undo this at their next Amethyst sign-in.
        if ((isAdmin ? 1 : 0) !== target.is_admin) { sets.push("role_at = ?"); vals.push(Date.now()); }
      }
      if (cleanEmail !== undefined) { sets.push("email = ?"); vals.push(cleanEmail); }
      if (displayName !== undefined) { sets.push("display_name = ?"); vals.push(String(displayName).trim()); }
      if (typeof disabled === "boolean") {
        sets.push("disabled = ?"); vals.push(disabled ? 1 : 0);
        // Switching an account off signs it out everywhere.
        if (disabled) sets.push("token_version = token_version + 1");
      }
      if (role !== undefined) {
        joinCurrentTrip(id);
        const trip = currentTrip();
        if (trip) db.prepare("UPDATE trip_members SET role = ? WHERE trip_id = ? AND user_id = ?").run(role, trip.id, id);
        // The newest change wins, here or in Amethyst (making someone an admin sets this below).
        if (typeof isAdmin !== "boolean") { sets.push("role_at = ?"); vals.push(Date.now()); }
      }
      // A new admin plans the current trip.
      if (isAdmin === true) {
        joinCurrentTrip(id);
        const trip = currentTrip();
        if (trip) db.prepare("UPDATE trip_members SET role = 'planner' WHERE trip_id = ? AND user_id = ?").run(trip.id, id);
      }

      if (!sets.length) return "ok";
      try {
        db.prepare(`UPDATE users SET ${sets.join(", ")} WHERE id = ?`).run(...vals, id);
      } catch {
        return "username_taken";
      }
      return "ok";
    })();

    if (result === "not_found") { res.status(404).json({ message: "User not found" }); return; }
    if (result === "last_admin") { res.status(400).json({ message: "That's the last admin, so it has to stay an admin and switched on" }); return; }
    const trip = currentTrip();
    if (trip) bump(trip.id);
    if (result === "username_taken") { res.status(400).json({ message: "Username already taken" }); return; }

    // An admin resetting their own password here would otherwise be signed out on their next request.
    if (hashedPassword !== undefined && id === session.user.id) {
      session.user.v = (session.user.v ?? 0) + 1;
      await session.save();
    }

    res.json({ ok: true });
    return;
  }

  res.status(405).end();
}
