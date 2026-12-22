import type { NextApiRequest, NextApiResponse } from "next";
import { checkRateLimit } from "../../../lib/rateLimit";
import { one } from "../../../lib/tripApi";
import { trackerPoint } from "../../../lib/tracker";

export const config = { api: { bodyParser: false } };

/** The app doesn't always say it's sending JSON, and sometimes sends nothing at all, so the body is read by hand. */
async function read(req: NextApiRequest): Promise<unknown> {
  const parts: Buffer[] = [];
  let size = 0;
  for await (const c of req) { size += (c as Buffer).length; if (size > 32_768) return null; parts.push(c as Buffer); }
  try { return JSON.parse(Buffer.concat(parts).toString("utf8")); } catch { return null; }
}

// POST from the OwnTracks app (HTTP mode). The secret in the address says who it is: the app can't sign in.
export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  res.setHeader("Cache-Control", "no-store");
  if (req.method !== "POST") return res.status(405).json({ message: "This address is for the OwnTracks app. Paste it there." });
  const key = one(req.query.key);
  // Room for a pile of saved-up positions after a stretch with no signal; the app sends the rest again later.
  if (!checkRateLimit(`track:${key.slice(0, 64)}`, 300, 60_000)) return res.status(429).json([]);
  const body = await read(req);
  if (!trackerPoint(key, body)) return res.status(404).json([]);
  res.json([]);
}
