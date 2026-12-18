import type { NextApiRequest, NextApiResponse } from "next";
import db from "../../../lib/db";
import { getApiSession } from "../../../lib/auth";
import { currentTrip } from "../../../lib/trips";

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  const session = await getApiSession(req, res);
  if (!session.user?.isAdmin) {
    res.status(403).json({ message: "Forbidden" });
    return;
  }

  if (req.method === "GET") {
    const trip = currentTrip();
    const users = db
      .prepare(`SELECT id, username, display_name, email, is_admin, disabled, created_at, amethyst_id IS NOT NULL AS amethyst, password LIKE '!sso-%' AS no_password,
                (SELECT role FROM trip_members m WHERE m.user_id = users.id AND m.trip_id = ?) AS role
                FROM users ORDER BY is_admin DESC, created_at DESC`)
      .all(trip?.id ?? -1);
    res.json(users);
    return;
  }

  res.status(405).end();
}
