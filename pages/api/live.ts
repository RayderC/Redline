import type { NextApiRequest, NextApiResponse } from "next";
import { onChange, versionOf } from "../../lib/live";
import { canView } from "../../lib/trips";
import { one, tripFrom, viewerOf } from "../../lib/tripApi";

export const config = { api: { responseLimit: false } };

// GET ?id=: a stream that sends the trip's version whenever anyone changes it (Server-Sent Events).
export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== "GET") return res.status(405).end();
  const viewer = await viewerOf(req, res);
  const trip = tripFrom(req.query.id === undefined ? undefined : one(req.query.id));
  if (!trip || !canView(viewer, trip)) return res.status(404).end();
  res.writeHead(200, {
    "Content-Type": "text/event-stream; charset=utf-8",
    "Cache-Control": "no-store, no-transform",
    Connection: "keep-alive",
    // Tells proxies (nginx, Cloudflare) not to hold the stream back.
    "X-Accel-Buffering": "no",
  });
  const send = (v: number) => res.write(`data: ${v}\n\n`);
  send(versionOf(trip.id));
  const off = onChange((id, v) => { if (id === trip.id) send(v); });
  // A comment line every 20 s keeps idle connections open through proxies.
  const ping = setInterval(() => res.write(": ping\n\n"), 20_000);
  // Pages reconnect on their own; ending after 10 minutes clears out ones left open in sleeping tabs.
  const stop = setTimeout(() => res.end(), 10 * 60_000);
  req.on("close", () => { off(); clearInterval(ping); clearTimeout(stop); });
}
