import type { NextApiRequest, NextApiResponse } from "next";
import db from "../../../lib/db";
import { hiddenFrom } from "../../../lib/features";
import { canView } from "../../../lib/trips";
import { one, tripFrom, viewerOf } from "../../../lib/tripApi";
import { forecasts } from "../../../lib/weather";

// GET ?id=: { [stopId]: forecast } for stops that have a day within the next ~16 days.
export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== "GET") return res.status(405).end();
  const viewer = await viewerOf(req, res);
  const trip = tripFrom(req.query.id === undefined ? undefined : one(req.query.id));
  if (!trip || !canView(viewer, trip)) return res.status(404).json({ message: "There's no trip here." });
  if (hiddenFrom(viewer).includes("weather")) return res.json({});
  const stops = db.prepare("SELECT id, lat, lng, day FROM stops WHERE trip_id = ? AND day IS NOT NULL").all(trip.id) as { id: number; lat: number; lng: number; day: string }[];
  res.setHeader("Cache-Control", "no-store");
  res.json(await forecasts(stops));
}
