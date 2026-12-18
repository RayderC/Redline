import type { NextApiRequest, NextApiResponse } from "next";
import { reversePlace, searchPlaces } from "../../lib/geo";
import { checkRateLimit } from "../../lib/rateLimit";
import { one, viewerOf } from "../../lib/tripApi";

// GET ?q=…[&lat&lng to lean toward]: places matching a search. GET ?lat&lng&reverse=1: what's at a point.
// Signed-in people only, so the free search service isn't open to the whole internet through us.
export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== "GET") return res.status(405).end();
  const viewer = await viewerOf(req, res);
  if (!viewer) return res.status(401).json({ message: "Sign in to search for places." });
  if (!checkRateLimit(`geo:${viewer.id}`, 60, 60_000)) return res.status(429).json({ message: "Too many searches. Wait a moment." });
  const lat = Number(one(req.query.lat)), lng = Number(one(req.query.lng));
  const hasPoint = one(req.query.lat) !== "" && Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180;
  try {
    if (one(req.query.reverse)) {
      if (!hasPoint) return res.status(400).json({ message: "No point given." });
      return res.json(await reversePlace(lat, lng));
    }
    res.json(await searchPlaces(one(req.query.q), hasPoint ? { lat, lng } : undefined));
  } catch (e) {
    console.warn("[geo]", (e as Error).message);
    res.status(502).json({ message: "The place search isn't answering right now. Try again in a minute." });
  }
}
