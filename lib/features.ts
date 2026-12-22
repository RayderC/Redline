// The switches in Admin that hide parts of Redline from everyone but admins. Kept as a comma list in site_config.
import db, { getSiteConfig, setSiteConfigKey } from "./db";
import { bump } from "./live";
import { SITE_FEATURES, type SiteFeature } from "./types";

const KEY = "features_off";

export function siteOff(): SiteFeature[] {
  const off = (getSiteConfig()[KEY] ?? "").split(",");
  return SITE_FEATURES.map(f => f.id).filter(id => off.includes(id));
}

/** What this person doesn't get. Admins get everything. */
export const hiddenFrom = (viewer: { isAdmin?: boolean } | null | undefined): SiteFeature[] => (viewer?.isAdmin ? [] : siteOff());

export function setSiteOff(list: string[]) {
  setSiteConfigKey(KEY, SITE_FEATURES.map(f => f.id).filter(id => list.includes(id)).join(","));
  // Every open page picks it up straight away.
  for (const t of db.prepare("SELECT id FROM trips").all() as { id: number }[]) bump(t.id);
}

/** Whether people who aren't admins get this kind of notification. */
export function noticesOn(kind: "plan" | "reminders" | "trip"): boolean {
  const off = siteOff();
  return !off.includes("notify") && !off.includes(`notify_${kind}`);
}
