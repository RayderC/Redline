import type { NextApiRequest, NextApiResponse } from "next";
import { act, ActionError } from "../../../lib/actions";
import { checkCsrf } from "../../../lib/csrf";
import { checkRateLimit } from "../../../lib/rateLimit";
import { tripFrom, viewerOf } from "../../../lib/tripApi";

export const config = { api: { bodyParser: { sizeLimit: "64kb" } } };

// POST { tripId?, action, ...fields }: one change to a trip. See lib/actions.ts for the list.
export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== "POST") return res.status(405).end();
  if (!checkCsrf(req)) return res.status(403).json({ message: "Forbidden" });
  const viewer = await viewerOf(req, res);
  if (!viewer) return res.status(401).json({ message: "Sign in to make changes." });
  if (!checkRateLimit(`act:${viewer.id}`, 240, 60_000)) return res.status(429).json({ message: "Slow down a little and try again." });
  const body = (req.body && typeof req.body === "object" ? req.body : {}) as Record<string, unknown>;
  const trip = tripFrom(body.tripId);
  if (!trip) return res.status(404).json({ message: "There's no trip here." });
  if (typeof body.action !== "string") return res.status(400).json({ message: "Unknown change." });
  try {
    const { report, ...out } = act(trip, viewer, body.action, body);
    res.json({ ok: true, ...out, ...(report ? { report: await report } : {}) });
  } catch (e) {
    if (e instanceof ActionError) return res.status(e.status).json({ message: e.message });
    console.error("[act]", body.action, e);
    res.status(500).json({ message: "Something went wrong saving that." });
  }
}
