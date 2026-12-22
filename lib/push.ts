// Phone and browser notifications (Web Push). The keys are made once and kept in site_config.
// Each person picks what they get: plan changes, reminders, and on-the-trip alerts.
import * as webpush from "web-push";
import db, { getSiteConfig, setSiteConfigKey } from "./db";
import { noticesOn } from "./features";
import type { Report } from "./types";

// Who's sending, as the push services see it. Apple refuses (403) a made-up address like "@x.invalid", so this is a
// real one: VAPID_SUBJECT if set (Admin or the container), otherwise the same one ComicOrbit and LunarPage use.
const DEFAULT_SUBJECT = "mailto:dev@rayder.xyz";
function vapidSubject(): string {
  const s = (process.env.VAPID_SUBJECT || getSiteConfig().VAPID_SUBJECT || "").trim();
  return /^mailto:[^\s@]+@[^\s@]+\.[a-z]{2,}$/i.test(s) && !/\.(invalid|local|test|example)$/i.test(s) || /^https:\/\//.test(s) ? s : DEFAULT_SUBJECT;
}

export function vapidPublicKey(): string {
  const cfg = getSiteConfig();
  let pub = cfg.VAPID_PUBLIC_KEY, priv = cfg.VAPID_PRIVATE_KEY;
  if (!pub || !priv) {
    const keys = webpush.generateVAPIDKeys();
    pub = keys.publicKey; priv = keys.privateKey;
    setSiteConfigKey("VAPID_PUBLIC_KEY", pub);
    setSiteConfigKey("VAPID_PRIVATE_KEY", priv);
  }
  webpush.setVapidDetails(vapidSubject(), pub, priv);
  return pub;
}

// Only real browser push services, so nobody can make this server send signed requests elsewhere.
const PUSH_HOSTS = ["fcm.googleapis.com", "android.googleapis.com", "push.services.mozilla.com", "notify.windows.com", "push.apple.com"];
export function isPushEndpoint(endpoint: unknown): endpoint is string {
  if (typeof endpoint !== "string" || endpoint.length > 2000) return false;
  try {
    const u = new URL(endpoint);
    const h = u.hostname.toLowerCase();
    return u.protocol === "https:" && PUSH_HOSTS.some(p => h === p || h.endsWith(`.${p}`));
  } catch { return false; }
}

export type NoticeKind = "plan" | "reminders" | "trip";
export type Notice = { title: string; body: string; url?: string; tag?: string; urgent?: boolean };
type Sub = { endpoint: string; p256dh: string; auth: string };

/** Sends to every device of the people on a trip who want this kind of notice. Gone devices are forgotten. */
export async function notifyTrip(tripId: number, kind: NoticeKind, n: Notice, exceptUserId?: number | null): Promise<number> {
  const col = kind === "plan" ? "notify_plan" : kind === "reminders" ? "notify_reminders" : "notify_trip";
  const subs = db.prepare(`
    SELECT p.endpoint, p.p256dh, p.auth FROM push_subscriptions p
    JOIN users u ON u.id = p.user_id
    JOIN trip_members m ON m.user_id = u.id AND m.trip_id = ?
    WHERE u.disabled = 0 AND u.${col} = 1 AND (? IS NULL OR u.id != ?) AND (u.is_admin = 1 OR ? = 1)
  `).all(tripId, exceptUserId ?? null, exceptUserId ?? null, noticesOn(kind) ? 1 : 0) as Sub[];
  return (await send(subs, n)).size;
}

/** Like notifyTrip, but says who it reached: the phone's push service took it for at least one of their devices. */
export async function notifyTripReport(tripId: number, kind: NoticeKind, n: Notice, exceptUserId: number): Promise<Report> {
  const col = kind === "plan" ? "notify_plan" : kind === "reminders" ? "notify_reminders" : "notify_trip";
  const people = db.prepare(`
    SELECT u.id, COALESCE(NULLIF(TRIM(u.display_name), ''), u.username) AS name, u.${col} AS wants, (u.is_admin = 1 OR ? = 1) AS allowed FROM users u
    JOIN trip_members m ON m.user_id = u.id AND m.trip_id = ? WHERE u.disabled = 0 AND u.id != ? ORDER BY name
  `).all(noticesOn(kind) ? 1 : 0, tripId, exceptUserId) as { id: number; name: string; wants: number; allowed: number }[];
  const devices = new Map(people.map(p => [p.id, db.prepare("SELECT endpoint, p256dh, auth FROM push_subscriptions WHERE user_id = ?").all(p.id) as Sub[]]));
  const ok = await send(people.filter(p => p.wants && p.allowed).flatMap(p => devices.get(p.id)!), n);
  const out: Report = { reached: [], missed: [] };
  for (const p of people) {
    const mine = devices.get(p.id)!;
    if (!p.allowed) out.missed.push({ name: p.name, why: "site" });
    else if (!mine.length) out.missed.push({ name: p.name, why: "off" });
    else if (!p.wants) out.missed.push({ name: p.name, why: "muted" });
    else if (mine.some(s => ok.has(s.endpoint))) out.reached.push(p.name);
    else out.missed.push({ name: p.name, why: "failed" });
  }
  return out;
}

export async function notifyUser(userId: number, n: Notice): Promise<number> {
  const subs = db.prepare("SELECT endpoint, p256dh, auth FROM push_subscriptions WHERE user_id = ?").all(userId) as Sub[];
  return (await send(subs, { ...n, urgent: true })).size;
}

/** Waits between tries when a push service is busy or doesn't answer. */
const RETRY_MS = [1000, 3000];
const pause = (ms: number) => new Promise(r => setTimeout(r, ms));

/** Sends to each device, trying again when it's worth it. Returns the endpoints that took it. */
async function send(subs: Sub[], n: Notice): Promise<Set<string>> {
  const sent = new Set<string>();
  if (!subs.length) return sent;
  vapidPublicKey();
  const { urgent, ...notice } = n;
  // "high" wakes a sleeping phone now; "normal" can wait until it's next picked up.
  const opts = { TTL: 12 * 3600, urgency: urgent ? "high" as const : "normal" as const, timeout: 8000 };
  await Promise.all(subs.map(async s => {
    for (let tries = 0; ; tries++) try {
      await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, JSON.stringify(notice), opts);
      sent.add(s.endpoint);
      return;
    } catch (e) {
      const code = (e as { statusCode?: number }).statusCode;
      if ((code === undefined || code === 429 || code >= 500) && tries < RETRY_MS.length) { await pause(RETRY_MS[tries]); continue; }
      if (code === 404 || code === 410) db.prepare("DELETE FROM push_subscriptions WHERE endpoint = ?").run(s.endpoint);
      else {
        let host = "?"; try { host = new URL(s.endpoint).hostname; } catch { /* kept as ? */ }
        const why = String((e as { body?: unknown }).body ?? "").replace(/\s+/g, " ").slice(0, 200);
        console.warn(`[push] ${host} refused (${code ?? "no answer"}): ${why || (e as Error).message}`);
      }
      return;
    }
  }));
  return sent;
}

/** True the first time a key is seen: reminders and arrivals go out once. */
export function firstTime(key: string): boolean {
  return db.prepare("INSERT OR IGNORE INTO notices_sent (key) VALUES (?)").run(key).changes > 0;
}

// ---------- plan changes, grouped ----------

// Edits come in bursts (drag five stops around), so one person's changes are gathered for a minute and a half
// and sent as one notice: "Rayder changed the plan: added Mew Lake, moved Huntsville and 3 more".
const GROUP_MS = 90_000;
const g = globalThis as unknown as { __redlinePlanBatches?: Map<string, { what: string[]; timer: NodeJS.Timeout }> };
const batches = g.__redlinePlanBatches ?? (g.__redlinePlanBatches = new Map());

export function planChanged(tripId: number, tripName: string, userId: number, who: string, what: string) {
  const key = `${tripId}:${userId}`;
  const b = batches.get(key);
  if (b) { if (!b.what.includes(what)) b.what.push(what); return; }
  const timer = setTimeout(() => {
    const done = batches.get(key);
    batches.delete(key);
    if (!done?.what.length) return;
    const list = done.what.length > 3 ? `${done.what.slice(0, 3).join(", ")} and ${done.what.length - 3} more` : done.what.join(", ");
    notifyTrip(tripId, "plan", { title: `${who} changed the plan`, body: `${tripName}: ${list}`, url: "/", tag: `plan-${tripId}` }, userId)
      .catch(e => console.warn("[push] plan notice:", (e as Error).message));
  }, GROUP_MS);
  timer.unref?.();
  batches.set(key, { what: [what], timer });
}
