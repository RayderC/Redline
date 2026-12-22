import type { NextApiRequest, NextApiResponse } from "next";
import { checkCsrf } from "../../../lib/csrf";
import { originFrom } from "../../../lib/ssoCore";
import { newTracker, removeTracker, trackerOf, trackerSetupLink } from "../../../lib/tracker";
import { getApiSession } from "../../../lib/auth";

// This person's OwnTracks link. GET: it, if there is one. POST: a new one. DELETE: none.
export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  res.setHeader("Cache-Control", "no-store");
  const { user } = await getApiSession(req, res);
  if (!user) return res.status(401).json({ message: "Sign in first" });
  if (req.method !== "GET" && !checkCsrf(req)) return res.status(403).json({ message: "Forbidden" });
  if (req.method === "DELETE") removeTracker(user.id);
  else if (req.method !== "GET" && req.method !== "POST") return res.status(405).end();
  const t = req.method === "POST" ? newTracker(user.id) : trackerOf(user.id);
  const url = t.key ? `${originFrom(n => req.headers[n])}/api/track/${t.key}` : null;
  res.json({ url, setup: url ? trackerSetupLink(url, user.username) : null, lastAt: t.lastAt });
}
