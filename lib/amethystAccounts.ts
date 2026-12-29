// How Amethyst's Users page reaches Redline's accounts (see accountsCore.ts).
import type { ManagedAccounts } from "./accountsCore";
import db from "./db";
import { bump } from "./live";
import { signOutEverywhere } from "./signIns";
import { accounts, asAccount, COLS, type Row } from "./sso";
import { currentTrip } from "./trips";

type Full = Row & { display_name: string; disabled: number; nopw: number };
/** People with the trip open see the change right away. */
const tell = () => { const t = currentTrip(); if (t) bump(t.id); };

export const managed: ManagedAccounts = {
  ...accounts,
  list: () => (db.prepare(`SELECT ${COLS}, display_name, disabled, password LIKE '!sso-%' AS nopw FROM users ORDER BY id`).all() as Full[])
    .map(r => ({ ...asAccount(r)!, name: r.display_name, disabled: !!r.disabled, hasPassword: !r.nopw })),
  rename(id, username) {
    const name = username.trim().toLowerCase();
    if (!/^[a-z0-9_.-]{2,50}$/.test(name)) throw new Error("Usernames are 2–50 letters, numbers, _ . or -");
    db.prepare("UPDATE users SET username = ? WHERE id = ?").run(name, id);
    tell();
  },
  setPasswordHash: (id, hash) => { db.prepare("UPDATE users SET password = ?, token_version = token_version + 1 WHERE id = ?").run(hash, id); },
  passwordHash: id => (db.prepare("SELECT password FROM users WHERE id = ?").get(id) as { password: string }).password,
  setRole(id, role, roleAt) { accounts.setRole(id, role, roleAt); tell(); },
  signOut: id => { signOutEverywhere(id); },
  remove(id) { db.prepare("DELETE FROM users WHERE id = ?").run(id); tell(); },
  all: fn => db.transaction(fn)(),
};
