// Location from the OwnTracks app, for phones that are locked. Each person has a secret link the app posts to; what
// arrives is treated just like their own shared location, and only while they're sharing.
import crypto from "crypto";
import db from "./db";
import { act, FIX_AT } from "./actions";
import { hiddenFrom } from "./features";
import { currentTrip, membership } from "./trips";

const LATEST_MS = 3 * 3600_000;

export interface TrackerInfo { key: string | null; lastAt: string | null }
export function trackerOf(userId: number): TrackerInfo {
  return db.prepare("SELECT tracker_key AS key, tracker_at AS lastAt FROM users WHERE id = ?").get(userId) as TrackerInfo;
}

/** A new link for this person. An old one stops working. */
export function newTracker(userId: number): TrackerInfo {
  db.prepare("UPDATE users SET tracker_key = ?, tracker_at = NULL WHERE id = ?").run(crypto.randomBytes(24).toString("base64url"), userId);
  return trackerOf(userId);
}
export function removeTracker(userId: number) {
  db.prepare("UPDATE users SET tracker_key = NULL, tracker_at = NULL WHERE id = ?").run(userId);
}

/** The settings the app takes in one tap: post to the link, often enough for a convoy. */
export function trackerSetupLink(url: string, name: string): string {
  const config = {
    _type: "configuration", mode: 3, url, auth: false, monitoring: 2, locatorInterval: 15, locatorDisplacement: 100,
    deviceId: "redline", tid: (name.replace(/[^a-z0-9]/gi, "").slice(0, 2) || "RL").toUpperCase(),
  };
  return `owntracks:///config?inline=${encodeURIComponent(Buffer.from(JSON.stringify(config)).toString("base64"))}`;
}

/**
 * One message from the app. false when the link isn't anyone's. Anything that isn't a usable position is accepted and
 * dropped: the app keeps retrying whatever is refused.
 */
export function trackerPoint(key: string, body: unknown, now = Date.now()): boolean {
  if (!/^[\w-]{32}$/.test(key)) return false;
  const user = db.prepare("SELECT id, is_admin FROM users WHERE tracker_key = ? AND disabled = 0").get(key) as { id: number; is_admin: number } | undefined;
  if (!user) return false;
  const p = (body && typeof body === "object" ? body : {}) as Record<string, unknown>;
  const n = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : null);
  const lat = n(p.lat), lng = n(p.lon), tst = n(p.tst);
  if (p._type !== "location" || lat == null || lng == null || Math.abs(lat) > 90 || Math.abs(lng) > 180) return true;
  // Shows the setup page that the app got through, sharing or not.
  db.prepare("UPDATE users SET tracker_at = ? WHERE id = ?").run(new Date(now).toISOString(), user.id);
  const trip = currentTrip();
  if (hiddenFrom({ isAdmin: !!user.is_admin }).includes("location")) return true;
  if (!trip || !membership(trip.id, user.id)?.sharing_location) return true;
  // When the position was taken, not when it got here: with no signal, the app saves them up.
  const at = Math.min(now, tst != null ? tst * 1000 : now);
  if (now - at > LATEST_MS) return true;
  const vel = n(p.vel), acc = n(p.acc), cog = n(p.cog);
  act(trip, { id: user.id, isAdmin: !!user.is_admin }, "location.set", {
    lat, lng, [FIX_AT]: at,
    accuracy: acc != null && acc >= 0 && acc <= 1e6 ? acc : null,
    heading: cog != null && cog >= 0 && cog <= 360 ? cog : null,
    speed: vel != null && vel >= 0 && vel <= 3600 ? vel / 3.6 : null,       // km/h to metres per second
  });
  return true;
}
