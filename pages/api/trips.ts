import type { NextApiRequest, NextApiResponse } from "next";
import { listTrips } from "../../lib/trips";
import { viewerOf } from "../../lib/tripApi";

// GET: the trips this person may open, the current one first.
export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== "GET") return res.status(405).end();
  res.json(listTrips(await viewerOf(req, res)));
}
