import type { NextApiRequest, NextApiResponse } from "next";
import { setSiteConfigKey } from "../../../lib/db";
import { mapbox, mapboxToken } from "../../../lib/geo";
import { requireAdmin } from "../../../lib/opsApi";

const status = () => {
  const t = mapboxToken();
  return { on: !!t, hint: t ? t.slice(-4) : null, fromEnv: !!process.env.MAPBOX_TOKEN };
};

/** GET: on or off. PUT { token } checks the token with one test search, then saves it; PUT { off: true } removes it. */
export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (!(await requireAdmin(req, res))) return;
  if (req.method === "GET") return res.json(status());
  if (req.method !== "PUT") return res.status(405).end();
  const body = req.body ?? {};
  if (body.off) { setSiteConfigKey("mapbox_token", ""); return res.json(status()); }
  const token = String(body.token ?? "").trim();
  if (!/^[a-z]{2}\.[A-Za-z0-9._-]{20,}$/.test(token)) return res.status(400).json({ message: "That doesn't look like a Mapbox token. It starts with pk. and is long." });
  try {
    const found = await mapbox("1600 Pennsylvania Avenue NW, Washington, DC", undefined, token);
    if (!found.length) throw new Error("no results");
  } catch (e) {
    const bad = (e as Error).message === "bad token";
    return res.status(400).json({ message: bad ? "Mapbox refused that token. Copy it again from your Mapbox account (Tokens page)." : "Couldn't reach Mapbox to check the token. Try again in a minute." });
  }
  setSiteConfigKey("mapbox_token", token);
  res.json(status());
}
