import type { NextApiRequest, NextApiResponse } from "next";
import fs from "fs";
import db from "../../../lib/db";
import { checkCsrf } from "../../../lib/csrf";
import { bump } from "../../../lib/live";
import { isJpeg, photoPath, removePhotoFiles, savePhoto } from "../../../lib/photos";
import { checkRateLimit } from "../../../lib/rateLimit";
import { hiddenFrom } from "../../../lib/features";
import { canView, permsFor } from "../../../lib/trips";
import { one, tripFrom, viewerOf } from "../../../lib/tripApi";
import { featureOn } from "../../../lib/types";

export const config = { api: { bodyParser: { sizeLimit: "8mb" } } };

/**
 * GET ?photo=<id>[&small=1]: the picture (people on the trip; everyone on a public trip).
 * POST { tripId, stop_id?, caption?, full, thumb, width, height }: a new photo. full and thumb are base64 JPEGs the
 * browser already shrank.
 */
export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  const viewer = await viewerOf(req, res);
  const site_off = hiddenFrom(viewer).join(",");

  if (req.method === "GET") {
    const row = db.prepare("SELECT p.file, p.trip_id FROM photos p WHERE p.id = ?").get(Number(one(req.query.photo))) as { file: string; trip_id: number } | undefined;
    const trip = row ? tripFrom(row.trip_id) : undefined;
    if (!row || !trip || !featureOn({ ...trip, site_off }, "photos") || !canView(viewer, trip)) return res.status(404).end();
    const p = photoPath(row.file, one(req.query.small) === "1");
    if (!p || !fs.existsSync(p)) return res.status(404).end();
    res.setHeader("Content-Type", "image/jpeg");
    res.setHeader("Cache-Control", trip.is_public ? "public, max-age=604800, immutable" : "private, max-age=604800, immutable");
    res.setHeader("X-Content-Type-Options", "nosniff");
    return res.send(fs.readFileSync(p));
  }

  if (req.method !== "POST") return res.status(405).end();
  if (!checkCsrf(req)) return res.status(403).json({ message: "Forbidden" });
  if (!viewer) return res.status(401).json({ message: "Sign in to add photos." });
  if (!checkRateLimit(`photo:${viewer.id}`, 60, 10 * 60_000)) return res.status(429).json({ message: "That's a lot of photos at once. Wait a few minutes." });
  const body = (req.body ?? {}) as Record<string, unknown>;
  const trip = tripFrom(body.tripId);
  if (!trip) return res.status(404).json({ message: "There's no trip here." });
  if (!permsFor(viewer, trip).member) return res.status(403).json({ message: "Only people on the trip can add photos." });
  if (!featureOn({ ...trip, site_off }, "photos") || !canView(viewer, trip)) return res.status(403).json({ message: "Photos are turned off for this trip." });

  const stopId = body.stop_id == null || body.stop_id === "" ? null : Number(body.stop_id);
  if (stopId != null && !db.prepare("SELECT 1 FROM stops WHERE id = ? AND trip_id = ?").get(stopId, trip.id)) return res.status(400).json({ message: "That stop isn't on this trip." });
  const full = Buffer.from(String(body.full ?? ""), "base64"), thumb = Buffer.from(String(body.thumb ?? ""), "base64");
  if (!isJpeg(full) || !isJpeg(thumb) || full.length > 5_000_000 || thumb.length > 500_000) return res.status(400).json({ message: "That photo couldn't be read. Try a different one." });
  const dim = (v: unknown) => Math.max(0, Math.min(10000, Math.round(Number(v) || 0)));
  const caption = String(body.caption ?? "").trim().slice(0, 300);

  const file = savePhoto(trip.id, full, thumb);
  try {
    const id = Number(db.prepare("INSERT INTO photos (trip_id, stop_id, user_id, file, caption, width, height) VALUES (?, ?, ?, ?, ?, ?, ?)")
      .run(trip.id, stopId, viewer.id, file, caption, dim(body.width), dim(body.height)).lastInsertRowid);
    bump(trip.id);
    res.json({ ok: true, id });
  } catch (e) {
    removePhotoFiles(file);
    console.error("[photos]", e);
    res.status(500).json({ message: "Couldn't save that photo." });
  }
}
