import type { NextApiRequest, NextApiResponse } from "next";
import { claudeKeyOf, newClaudeKey, removeClaudeKey } from "../../../lib/claudeKeys";
import { requireAdmin } from "../../../lib/opsApi";
import { originFrom } from "../../../lib/ssoCore";

// This admin's connection to Claude's app. GET: whether there's a key. POST: a new one, shown this once. DELETE: none.
export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  res.setHeader("Cache-Control", "no-store");
  const session = await requireAdmin(req, res);
  if (!session) return;
  const id = session.user!.id;
  let key: string | undefined;
  if (req.method === "POST") key = newClaudeKey(id);
  else if (req.method === "DELETE") removeClaudeKey(id);
  else if (req.method !== "GET") return res.status(405).end();
  res.json({ ...claudeKeyOf(id), url: `${originFrom(n => req.headers[n])}/api/mcp`, ...(key ? { key } : {}) });
}
