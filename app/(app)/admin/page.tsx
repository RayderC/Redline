"use client";

import { useCallback, useEffect, useState } from "react";
import { AdminsOnly } from "@/app/components/AdminsOnly";
import Icon from "@/app/components/Icon";
import Modal from "@/app/components/Modal";
import { BackupsCard, MapboxSetup, SsoSetup, UpdateNotice } from "@/app/components/OpsCards";
import SiteFeatures from "@/app/components/SiteFeatures";
import { useTrip } from "@/app/components/TripContext";
import { ErrorLine, Field, fmtRange, noFill, PageHead } from "@/app/components/ui";

type AdminUser = {
  id: number; username: string; display_name: string; email: string; is_admin: number; disabled: number; created_at: string;
  amethyst?: number; no_password?: number; role: "planner" | "member" | null;
};
type AdminTrip = { id: number; name: string; start_date: string | null; end_date: string | null; status: string; is_public: number; stops: number; members: number };

async function send<T = unknown>(url: string, method: string, body?: unknown): Promise<T> {
  const r = await fetch(url, { method, headers: body ? { "Content-Type": "application/json" } : undefined, body: body ? JSON.stringify(body) : undefined });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(d?.message || `Failed (${r.status})`);
  return d as T;
}

const joined = (iso: string) => new Date(iso.includes("T") ? iso : `${iso.replace(" ", "T")}Z`).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });

/** People, trips, Amethyst sign-in and backups. */
export default function AdminPage() {
  const { me, reload: reloadTrip } = useTrip();
  const [users, setUsers] = useState<AdminUser[] | null>(null);
  const [trips, setTrips] = useState<AdminTrip[] | null>(null);
  const [err, setErr] = useState("");
  const [editing, setEditing] = useState<AdminUser | "new" | null>(null);
  const [filter, setFilter] = useState("");

  const reload = useCallback(() => {
    fetch("/api/users").then(r => (r.ok ? r.json() : [])).then(setUsers).catch(() => setUsers([]));
    fetch("/api/admin/trips").then(r => (r.ok ? r.json() : [])).then(setTrips).catch(() => setTrips([]));
  }, []);
  useEffect(() => { if (me?.isAdmin) reload(); }, [me?.isAdmin, reload]);
  if (!me?.isAdmin) return <AdminsOnly />;

  async function act(fn: () => Promise<unknown>) {
    setErr("");
    try { await fn(); reload(); reloadTrip(); } catch (e) { setErr((e as Error).message); }
  }

  const shown = (users ?? []).filter(u => !filter || `${u.username} ${u.display_name}`.toLowerCase().includes(filter.toLowerCase()));

  return (
    <div className="page page-narrow">
      <PageHead title="Admin" sub="People, trips and the server" />
      <UpdateNotice />
      <ErrorLine err={err} />

      <SiteFeatures onChange={reloadTrip} />

      <div className="card admin-card">
        <div className="flex items-center gap-2" style={{ justifyContent: "space-between", flexWrap: "wrap", marginBottom: 10 }}>
          <h2 className="section-title" style={{ margin: 0 }}>People ({users?.length ?? "…"})</h2>
          <button className="btn btn-primary btn-sm" onClick={() => setEditing("new")}><Icon name="plus" size={14} /> New account</button>
        </div>
        <p className="settings-hint">Anyone can sign up, and they join the current trip as a member. Make your trip buddies <b>planners</b> so they can change the route, timeline and bookings. Switching an account off signs it out and keeps what they added.</p>
        {(users?.length ?? 0) > 6 && <input className="form-input" {...noFill} placeholder="Find someone…" value={filter} onChange={e => setFilter(e.target.value)} style={{ margin: "10px 0" }} />}
        {!users ? <div className="loading">Loading…</div> : (
          <div className="row-list" style={{ marginTop: 10 }}>
            {shown.map(u => {
              const self = u.id === me.id;
              return (
                <div key={u.id} className={`row-card${u.disabled ? " is-cancelled" : ""}`}>
                  <div className="row-top">
                    <span className="row-title">{u.display_name || u.username} <span className="row-sub">@{u.username}{self ? " (you)" : ""}</span></span>
                    <span className="flex gap-2" style={{ flexWrap: "wrap" }}>
                      {u.is_admin === 1 && <span className="badge badge-purple">Admin</span>}
                      {u.role === "planner" && <span className="badge badge-cyan">Planner</span>}
                      {u.disabled === 1 && <span className="badge badge-off">Switched off</span>}
                      {u.amethyst === 1 && <span className="badge badge-green" title="Linked to an Amethyst account">Amethyst</span>}
                      {u.no_password === 1 && <span className="badge" title="Signs in through Amethyst only">No password</span>}
                    </span>
                  </div>
                  <div className="row-stats"><span>Joined {joined(u.created_at)}</span>{u.email && <span>{u.email}</span>}</div>
                  <div className="flex gap-2" style={{ marginTop: 10, flexWrap: "wrap" }}>
                    {!u.disabled && u.is_admin !== 1 && (
                      <button className="btn btn-secondary btn-sm" onClick={() => act(() => send(`/api/users/${u.id}`, "PATCH", { role: u.role === "planner" ? "member" : "planner" }))}>
                        {u.role === "planner" ? "Make member" : "Make planner"}
                      </button>
                    )}
                    <button className="btn btn-ghost btn-sm" onClick={() => setEditing(u)}><Icon name="edit" size={14} /> Edit</button>
                    {!self && <button className="btn btn-ghost btn-sm" onClick={() => act(() => send(`/api/users/${u.id}`, "PATCH", { disabled: !u.disabled }))}>{u.disabled ? "Switch on" : "Switch off"}</button>}
                    {!self && <button className="btn btn-danger btn-sm" onClick={() => {
                      if (confirm(`Delete ${u.display_name || u.username}? Their cars, lists and ideas stay; costs they paid lose their payer. This can't be undone.`)) act(() => send(`/api/users/${u.id}`, "DELETE"));
                    }}>Delete</button>}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      <TripsCard trips={trips} act={act} />
      <MapboxSetup />
      <SsoSetup appName="Redline" />
      <BackupsCard />

      {editing && <UserEditor user={editing === "new" ? null : editing} self={editing !== "new" && editing.id === me.id}
        onClose={() => setEditing(null)} onDone={() => { setEditing(null); reload(); reloadTrip(); }} />}
    </div>
  );
}

function TripsCard({ trips, act }: { trips: AdminTrip[] | null; act: (fn: () => Promise<unknown>) => void }) {
  const [name, setName] = useState("");
  const [starting, setStarting] = useState(false);
  return (
    <div className="card admin-card">
      <div className="flex items-center gap-2" style={{ justifyContent: "space-between", flexWrap: "wrap", marginBottom: 10 }}>
        <h2 className="section-title" style={{ margin: 0 }}>Trips</h2>
        <button className="btn btn-primary btn-sm" onClick={() => setStarting(true)}><Icon name="plus" size={14} /> Start a new trip</button>
      </div>
      <p className="settings-hint">One trip is current at a time; everyone is on it. Starting a new one moves the current trip to past trips, and everyone comes along to the new one.</p>
      {!trips ? <div className="loading">Loading…</div> : (
        <div className="row-list" style={{ marginTop: 10 }}>
          {trips.map(t => (
            <div key={t.id} className="row-card">
              <div className="row-top">
                <span className="row-title">{t.name}</span>
                <span className="flex gap-2">
                  {t.status === "current" ? <span className="badge badge-green">Current</span> : <span className="badge">Past</span>}
                  <span className="badge">{t.is_public ? "Public" : "Members only"}</span>
                </span>
              </div>
              <div className="row-stats"><span>{fmtRange(t.start_date, t.end_date)}</span><span>{t.stops} stops</span><span>{t.members} people</span></div>
              <div className="flex gap-2" style={{ marginTop: 10, flexWrap: "wrap" }}>
                {t.status !== "current" && <button className="btn btn-secondary btn-sm" onClick={() => { if (confirm(`Make "${t.name}" the current trip again?`)) act(() => send("/api/admin/trips", "PATCH", { id: t.id, status: "current" })); }}>Make current</button>}
                <button className="btn btn-ghost btn-sm" onClick={() => act(() => send("/api/admin/trips", "PATCH", { id: t.id, is_public: !t.is_public }))}>{t.is_public ? "Make members-only" : "Make public"}</button>
                {t.status !== "current" && <button className="btn btn-danger btn-sm" onClick={() => { if (confirm(`Delete "${t.name}" and everything on it? This can't be undone.`)) act(() => send(`/api/admin/trips?id=${t.id}`, "DELETE")); }}>Delete</button>}
              </div>
            </div>
          ))}
        </div>
      )}
      {starting && (
        <Modal title="Start a new trip" onClose={() => setStarting(false)} footer={<button className="btn btn-primary" disabled={!name.trim()} onClick={() => { act(() => send("/api/admin/trips", "POST", { name })); setStarting(false); setName(""); }}>Start it</button>}>
          <div className="form-stack">
            <Field label="Name" htmlFor="nt-name"><input id="nt-name" className="form-input" {...noFill} autoFocus value={name} onChange={e => setName(e.target.value)} placeholder="Summer 2027: the coast" /></Field>
            <p className="settings-hint">The current trip moves to past trips, where everyone can still look at it.</p>
          </div>
        </Modal>
      )}
    </div>
  );
}

function UserEditor({ user, self, onClose, onDone }: { user: AdminUser | null; self: boolean; onClose: () => void; onDone: () => void }) {
  const [f, setF] = useState({ username: user?.username ?? "", displayName: user?.display_name ?? "", password: "", email: user?.email ?? "", isAdmin: user?.is_admin === 1 });
  const [err, setErr] = useState("");
  async function save() {
    setErr("");
    try {
      if (!user) await send("/api/register", "POST", { username: f.username.trim().toLowerCase(), displayName: f.displayName, password: f.password, isAdmin: f.isAdmin });
      else {
        const body: Record<string, unknown> = { displayName: f.displayName, isAdmin: f.isAdmin };
        if (f.username.trim() && f.username.trim() !== user.username) body.username = f.username.trim();
        if (f.password) body.password = f.password;
        if (f.email.trim() !== (user.email ?? "")) body.email = f.email.trim();
        if (self) delete body.isAdmin;
        await send(`/api/users/${user.id}`, "PATCH", body);
      }
      onDone();
    } catch (e) { setErr((e as Error).message); }
  }
  const pwOk = user ? f.password.length === 0 || f.password.length >= 8 : f.password.length >= 8;
  return (
    <Modal title={user ? `Edit ${user.display_name || user.username}` : "New account"} onClose={onClose}
      footer={<button className="btn btn-primary" onClick={save} disabled={f.username.trim().length < 2 || !pwOk}>{user ? "Save" : "Create"}</button>}>
      <div className="form-stack">
        <ErrorLine err={err} />
        <Field label="Name people see" htmlFor="eu-dn"><input id="eu-dn" className="form-input" {...noFill} value={f.displayName} onChange={e => setF({ ...f, displayName: e.target.value })} /></Field>
        <Field label="Username" htmlFor="eu-name"><input id="eu-name" className="form-input" {...noFill} autoCapitalize="none" value={f.username} onChange={e => setF({ ...f, username: e.target.value })} /></Field>
        <Field label={user ? "New password" : "Password"} htmlFor="eu-pw" hint={user ? "Leave empty to keep the current one. 8 or more characters." : "8 or more characters."}>
          <input id="eu-pw" type="password" className="form-input" {...noFill} autoComplete="new-password" value={f.password} onChange={e => setF({ ...f, password: e.target.value })} />
        </Field>
        {user && <Field label="Email" htmlFor="eu-email"><input id="eu-email" type="email" className="form-input" {...noFill} placeholder="None" value={f.email} onChange={e => setF({ ...f, email: e.target.value })} /></Field>}
        {!self && <label className="check-row"><input type="checkbox" checked={f.isAdmin} onChange={e => setF({ ...f, isAdmin: e.target.checked })} /> Admin (manages people and trips, and plans every trip)</label>}
      </div>
    </Modal>
  );
}
