import type { NextApiRequest, NextApiResponse } from "next";
import { canView, loadTrip } from "../../../lib/trips";
import { one, tripFrom, viewerOf } from "../../../lib/tripApi";

// GET ?id=: the whole trip, as much of it as this person may see. No id: the current trip.
export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== "GET") return res.status(405).end();
  const viewer = await viewerOf(req, res);
  const trip = tripFrom(req.query.id === undefined ? undefined : one(req.query.id));
  if (!trip || !canView(viewer, trip)) return res.status(404).json({ message: "There's no trip here." });
  res.setHeader("Cache-Control", "no-store");
  res.json(loadTrip(trip, viewer));
}
