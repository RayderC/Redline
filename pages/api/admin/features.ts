import type { NextApiRequest, NextApiResponse } from "next";
import { setSiteOff, siteOff } from "../../../lib/features";
import { requireAdmin } from "../../../lib/opsApi";
import { SITE_FEATURES } from "../../../lib/types";

export const config = { api: { bodyParser: { sizeLimit: "4kb" } } };

// What's turned off for everyone but admins. GET: { off }. PATCH { id, on }: one switch.
export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (!(await requireAdmin(req, res))) return;
  if (req.method === "PATCH") {
    const { id, on } = req.body ?? {};
    if (!SITE_FEATURES.some(f => f.id === id) || typeof on !== "boolean") return res.status(400).json({ message: "Unknown switch." });
    setSiteOff(on ? siteOff().filter(x => x !== id) : [...siteOff(), id]);
  } else if (req.method !== "GET") return res.status(405).end();
  res.json({ off: siteOff() });
}
