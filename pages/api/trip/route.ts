import type { NextApiRequest, NextApiResponse } from "next";
import db from "../../../lib/db";
import { routeFor } from "../../../lib/geo";
import { canView } from "../../../lib/trips";
import { one, tripFrom, viewerOf } from "../../../lib/tripApi";

// GET ?id=: the driving route through the trip's stops, in order.
export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== "GET") return res.status(405).end();
  const viewer = await viewerOf(req, res);
  const trip = tripFrom(req.query.id === undefined ? undefined : one(req.query.id));
  if (!trip || !canView(viewer, trip)) return res.status(404).json({ message: "There's no trip here." });
  const pts = (db.prepare("SELECT lat, lng FROM stops WHERE trip_id = ? ORDER BY position, id").all(trip.id) as { lat: number; lng: number }[])
    .map(s => [s.lat, s.lng] as [number, number]);
  res.setHeader("Cache-Control", "no-store");
  res.json(await routeFor(pts));
}
