import type { NextApiRequest, NextApiResponse } from "next";
import { cleanBrands, isBrandKind } from "../../../lib/brands";
import { checkCsrf } from "../../../lib/csrf";
import { FIND_KINDS, findAlong, type FindKind } from "../../../lib/nearby";
import { checkRateLimit } from "../../../lib/rateLimit";
import { viewerOf } from "../../../lib/tripApi";

export const config = { api: { bodyParser: { sizeLimit: "512kb" } } };

const isPt = (p: unknown): p is [number, number] =>
  Array.isArray(p) && p.length === 2 && p.every(n => typeof n === "number" && Number.isFinite(n)) && Math.abs(p[0]) <= 90 && Math.abs(p[1]) <= 180;

/** POST { kind, line: [[lat, lng], …], view?: [west, south, east, north], brands?: ["Buc-ee's", …] }: places of that kind near the route. */
export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== "POST") return res.status(405).end();
  if (!checkCsrf(req)) return res.status(403).json({ message: "Forbidden" });
  const viewer = await viewerOf(req, res);
  if (!viewer) return res.status(401).json({ message: "Sign in to search along the route." });
  if (!checkRateLimit(`nearby:${viewer.id}`, 12, 60_000)) return res.status(429).json({ message: "Too many searches. Wait a moment." });
  const { kind, line, view, brands } = req.body ?? {};
  if (!Object.hasOwn(FIND_KINDS, kind)) return res.status(400).json({ message: "Unknown kind of place." });
  if (!Array.isArray(line) || line.length < 2 || line.length > 20000 || !line.every(isPt)) return res.status(400).json({ message: "Add at least two stops first." });
  const box = Array.isArray(view) && view.length === 4 && view.every((n: unknown) => typeof n === "number" && Number.isFinite(n)) ? view as [number, number, number, number] : undefined;
  try {
    res.json(await findAlong(kind as FindKind, line, box, isBrandKind(kind) ? cleanBrands(brands) : []));
  } catch (e) {
    console.warn("[nearby]", (e as Error).message);
    res.status(502).json({ message: "The map data service is busy. Try again in a minute." });
  }
}
