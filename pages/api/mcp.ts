import type { NextApiRequest, NextApiResponse } from "next";
import { viewerByClaudeKey } from "../../lib/claudeKeys";
import { clientIp } from "../../lib/clientIp";
import { answer } from "../../lib/mcp";
import { checkRateLimit } from "../../lib/rateLimit";
import { one } from "../../lib/tripApi";

export const config = { api: { bodyParser: { sizeLimit: "256kb" } } };

// Where Claude's app reaches Redline (Settings → Plan with Claude). The key in the header says which admin it is; the
// sign-in cookie is never looked at, so another website can't use this through someone's browser.
export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  res.setHeader("Cache-Control", "no-store");
  if (req.method !== "POST") { res.setHeader("Allow", "POST"); return res.status(405).json({ message: "This address is for Claude. Add it there as a custom connector." }); }
  const origin = req.headers.origin;
  if (origin && !/^https:\/\/([a-z0-9-]+\.)?claude\.(ai|com)$/.test(origin)) return res.status(403).json({ message: "Forbidden" });
  const key = /^Bearer\s+(\S+)$/i.exec(req.headers.authorization ?? "")?.[1] ?? (one(req.headers["x-api-key"]) || (req.headers.authorization ?? "")).trim();
  const viewer = viewerByClaudeKey(key);
  if (!viewer) {
    if (!checkRateLimit(`mcp-bad:${clientIp(req)}`, 60, 60_000)) return res.status(429).json({ message: "Too many tries. Wait a moment." });
    res.setHeader("WWW-Authenticate", "Bearer");
    return res.status(401).json({ message: "That key doesn't work. Make a new one in Redline under Settings." });
  }
  if (!checkRateLimit(`mcp:${viewer.id}`, 120, 60_000)) return res.status(429).json({ message: "Too many requests. Wait a moment." });
  const { status, body } = await answer(viewer, req.body, req.headers);
  if (body === undefined) return res.status(status).end();
  res.status(status).json(body);
}
