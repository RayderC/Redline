// "Sign in with Amethyst": settings, and the two halves of the sign-in (off to Amethyst, back with a pass).
import crypto from "crypto";
import type { NextApiRequest, NextApiResponse } from "next";
import db, { getSiteConfig, setSiteConfigKey } from "./db";
import { getApiSession } from "./auth";
import { recordSignIn } from "./signIns";
import { siteOff } from "./features";
import { currentTrip, joinCurrentTrip } from "./trips";
import { accountForPass, amethystOrigin, checkedVia, isGoodSecret, noPassword, originFrom, verifyPass, type SsoAccount, type SsoAccounts, type SsoPass } from "./ssoCore";

export const SSO_APP = "redline";
const COOKIE = "redline_sso_state";

export function ssoConfig(): { url: string; secret: string; fromEnv: boolean } | null {
  const envUrl = process.env.AMETHYST_URL, envSecret = process.env.AMETHYST_SSO_SECRET;
  const envOrigin = amethystOrigin(envUrl);
  if (envOrigin && isGoodSecret(envSecret)) return { url: envOrigin, secret: envSecret.trim(), fromEnv: true };
  const c = getSiteConfig();
  return c.sso_url && isGoodSecret(c.sso_secret) ? { url: c.sso_url, secret: c.sso_secret.trim(), fromEnv: false } : null;
}

export function saveSsoConfig(v: { url: string; secret: string } | null) {
  setSiteConfigKey("sso_url", v ? v.url : "");
  setSiteConfigKey("sso_secret", v ? v.secret : "");
}

const originOf = (req: NextApiRequest) => originFrom(n => req.headers[n]);
const cookie = (value: string, origin: string, maxAge: number) =>
  `${COOKIE}=${value}; Path=/api/sso; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${origin.startsWith("https:") ? "; Secure" : ""}`;

export function startSso(req: NextApiRequest, res: NextApiResponse) {
  const cfg = ssoConfig();
  const origin = originOf(req);
  if (!cfg) return res.redirect(302, "/login?sso_error=Sign+in+with+Amethyst+isn%27t+set+up");
  const state = crypto.randomBytes(24).toString("base64url");
  // A Hub link says where Amethyst is now, signed with the shared secret: follow it if it moved.
  const via = checkedVia(cfg.secret, req.query.via, req.query.vsig);
  if (via && via !== cfg.url && !cfg.fromEnv) saveSsoConfig({ url: via, secret: cfg.secret });
  const to = new URL("/sso", via ?? cfg.url);
  to.search = new URLSearchParams({ app: SSO_APP, return: `${origin}/api/sso/callback`, state }).toString();
  res.setHeader("Set-Cookie", cookie(state, origin, 600));
  res.redirect(302, to.toString());
}

export type Row = { id: number; username: string; is_admin: number; amethyst_id: string | null; role_at: number; self_signup: number; planner: number };
/** Planner is a role on a trip, so it's read from the current one. */
export const COLS = `id, username, is_admin, amethyst_id, role_at, self_signup, EXISTS (SELECT 1 FROM trip_members m
  WHERE m.user_id = users.id AND m.role = 'planner' AND m.trip_id = (SELECT MAX(id) FROM trips WHERE status = 'current')) AS planner`;
export const asAccount = (r: Row | undefined): SsoAccount | undefined =>
  r && { id: r.id, username: r.username, role: r.is_admin ? "admin" : r.planner ? "planner" : "user", ext: r.amethyst_id, roleAt: r.role_at, selfMade: !!r.self_signup };

/** Redline's accounts, for the Amethyst sign-in (see accountForPass). */
export const accounts: SsoAccounts = {
  app: "Redline",
  roles: ["user", "planner", "admin"],
  byExt: ext => asAccount(db.prepare(`SELECT ${COLS} FROM users WHERE amethyst_id = ?`).get(ext) as Row | undefined),
  byName: name => asAccount(db.prepare(`SELECT ${COLS} FROM users WHERE LOWER(username) = ?`).get(name.toLowerCase()) as Row | undefined),
  create(name, role, roleAt, byAdmin) {
    if (!byAdmin && role !== "admin" && siteOff().includes("signup")) throw new Error("New accounts are turned off right now. Ask an admin to add you.");
    const username = name.trim().toLowerCase();
    if (username.length < 2 || username.length > 50 || /\s/.test(username)) throw new Error(`"${username}" won't work as a Redline username.`);
    try {
      const info = db.prepare("INSERT INTO users (username, display_name, password, is_admin, role_at) VALUES (?, ?, ?, ?, ?)").run(username, name.trim(), noPassword(), role === "admin" ? 1 : 0, roleAt);
      joinCurrentTrip(Number(info.lastInsertRowid), role === "user" ? "member" : "planner");
      return asAccount(db.prepare(`SELECT ${COLS} FROM users WHERE id = ?`).get(info.lastInsertRowid) as Row)!;
    } catch { throw new Error(`There's already a Redline account named "${username}".`); }
  },
  link: (id, ext) => db.transaction(() => {
    if (ext) db.prepare("UPDATE users SET amethyst_id = NULL WHERE amethyst_id = ? AND id != ?").run(ext, id);
    db.prepare("UPDATE users SET amethyst_id = ? WHERE id = ?").run(ext, id);
  })(),
  setRole: (id, role, roleAt) => db.transaction(() => {
    db.prepare("UPDATE users SET is_admin = ?, role_at = ? WHERE id = ?").run(role === "admin" ? 1 : 0, roleAt, id);
    // Admins plan too, as when they're made on the Admin page.
    joinCurrentTrip(id);
    const trip = currentTrip();
    if (trip) db.prepare("UPDATE trip_members SET role = ? WHERE trip_id = ? AND user_id = ?").run(role === "user" ? "member" : "planner", trip.id, id);
  })(),
  otherAdmin: id => !!db.prepare("SELECT 1 FROM users WHERE is_admin = 1 AND disabled = 0 AND id != ?").get(id),
};

export async function finishSso(req: NextApiRequest, res: NextApiResponse) {
  const origin = originOf(req);
  const fail = (msg: string) => {
    res.setHeader("Set-Cookie", cookie("", origin, 0));
    res.redirect(302, `/login?sso_error=${encodeURIComponent(msg)}`);
  };
  const cfg = ssoConfig();
  if (!cfg) return fail("Sign in with Amethyst isn't set up here.");
  const saved = req.cookies[COOKIE] ?? "";
  const state = typeof req.query.state === "string" ? req.query.state : "";
  if (!saved || saved !== state) return fail("That sign-in didn't start here. Try again.");
  let pass: SsoPass;
  try { pass = verifyPass(cfg.secret, req.query.token, { aud: origin, nonce: saved, app: SSO_APP }); }
  catch (e) { return fail((e as Error).message); }
  if (pass.iss && pass.iss !== cfg.url && !cfg.fromEnv) saveSsoConfig({ url: pass.iss, secret: cfg.secret });
  let id: number;
  try { id = accountForPass(pass, accounts).id; }
  catch (e) { return fail((e as Error).message); }
  const user = db.prepare("SELECT id, username, is_admin, token_version, disabled FROM users WHERE id = ?").get(id) as
    { id: number; username: string; is_admin: number; token_version: number; disabled: number } | undefined;
  if (!user) return fail("That account went away. Try again.");
  if (user.disabled) return fail("This account has been switched off. Ask an admin.");
  const session = await getApiSession(req, res);
  session.user = { id: user.id, username: user.username, isAdmin: user.is_admin === 1, v: user.token_version };
  await session.save();
  recordSignIn(user.id, req);
  // iron-session set its cookie already; add ours (cleared) alongside it.
  const prev = res.getHeader("Set-Cookie");
  res.setHeader("Set-Cookie", [...(Array.isArray(prev) ? prev : prev ? [String(prev)] : []), cookie("", origin, 0)]);
  res.redirect(302, "/");
}
