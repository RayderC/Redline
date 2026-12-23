// The key an admin pastes into Claude's app so it can read and change the trip. One each, and only for admins.
import crypto from "crypto";
import db from "./db";
import type { Viewer } from "./trips";

export interface ClaudeKeyInfo { on: boolean; hint: string | null; usedAt: string | null }
const hash = (key: string) => crypto.createHash("sha256").update(key).digest("hex");

export function claudeKeyOf(userId: number): ClaudeKeyInfo {
  const row = db.prepare("SELECT hint, used_at FROM claude_keys WHERE user_id = ?").get(userId) as { hint: string; used_at: string | null } | undefined;
  return { on: !!row, hint: row?.hint ?? null, usedAt: row?.used_at ?? null };
}

/** A new key for this person, shown once. An old one stops working. */
export function newClaudeKey(userId: number): string {
  const key = `redline_${crypto.randomBytes(32).toString("base64url")}`;
  db.prepare("INSERT OR REPLACE INTO claude_keys (user_id, hash, hint) VALUES (?, ?, ?)").run(userId, hash(key), key.slice(-4));
  return key;
}
export function removeClaudeKey(userId: number) {
  db.prepare("DELETE FROM claude_keys WHERE user_id = ?").run(userId);
}

/** Whose key this is. Checked on every request, so it stops the moment someone isn't an admin or is switched off. */
export function viewerByClaudeKey(key: string): Viewer | null {
  if (!/^redline_[\w-]{43}$/.test(key)) return null;
  const row = db.prepare(`SELECT u.id FROM claude_keys k JOIN users u ON u.id = k.user_id
    WHERE k.hash = ? AND u.is_admin = 1 AND u.disabled = 0`).get(hash(key)) as { id: number } | undefined;
  if (!row) return null;
  db.prepare("UPDATE claude_keys SET used_at = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE user_id = ?").run(row.id);
  return { id: row.id, isAdmin: true };
}
