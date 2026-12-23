"use client";

import { useEffect, useState } from "react";
import ClaudeCard from "@/app/components/ClaudeCard";
import ClaudeMemory from "@/app/components/ClaudeMemory";
import NotificationsCard from "@/app/components/NotificationsCard";
import { SignInsCard } from "@/app/components/OpsCards";
import { useTrip } from "@/app/components/TripContext";
import { Empty, ErrorLine, Field, noFill, PageHead } from "@/app/components/ui";
import { siteOn } from "@/lib/types";

/** Your name on the trip, your password, and where you're signed in. */
export default function SettingsPage() {
  const { me, state, reload } = useTrip();
  const [name, setName] = useState("");
  const [username, setUsername] = useState("");
  const [noPassword, setNoPassword] = useState(false);
  const [cur, setCur] = useState("");
  const [pw, setPw] = useState("");
  const [pw2, setPw2] = useState("");
  const [msg, setMsg] = useState<{ text: string; ok: boolean } | null>(null);

  useEffect(() => {
    fetch("/api/profile").then(r => (r.ok ? r.json() : null)).then(d => {
      if (!d) return;
      setName(d.display_name || ""); setUsername(d.username || ""); setNoPassword(!!d.no_password);
    }).catch(() => {});
  }, []);

  if (!me) return <div className="page"><Empty title="Sign in to change your settings" /></div>;

  async function save(body: Record<string, string>, ok: string) {
    setMsg(null);
    const r = await fetch("/api/profile", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const d = await r.json().catch(() => ({}));
    setMsg(r.ok ? { text: ok, ok: true } : { text: d.message || "Couldn't save that.", ok: false });
    if (r.ok) { setCur(""); setPw(""); setPw2(""); reload(); }
  }

  return (
    <div className="page page-narrow">
      <PageHead title="Settings" sub={`Signed in as ${username}`} />
      {msg && (msg.ok ? <p className="settings-hint" role="status" style={{ marginBottom: 12 }}>{msg.text}</p> : <ErrorLine err={msg.text} />)}

      {state && siteOn(state.trip, "notify") && <NotificationsCard />}
      {me.isAdmin && <ClaudeCard />}
      {state?.perms.admin && <ClaudeMemory />}

      <div className="card" style={{ marginBottom: 20 }}>
        <h2 className="section-title">Your name</h2>
        <p className="settings-hint">What everyone sees on the trip: in cars, costs and lists.</p>
        <div className="add-item" style={{ marginTop: 10 }}>
          <input className="form-input" {...noFill} value={name} maxLength={40} onChange={e => setName(e.target.value)} />
          <button className="btn btn-primary btn-sm" onClick={() => save({ displayName: name }, "Name saved.")}>Save</button>
        </div>
      </div>

      <div className="card" style={{ marginBottom: 20 }}>
        <h2 className="section-title">Password</h2>
        {noPassword ? <p className="settings-hint">You sign in through Amethyst. An admin can give this account a password if you want one here too.</p> : (
          <div className="form-stack" style={{ marginTop: 10 }}>
            <Field label="Current password" htmlFor="pw-cur"><input id="pw-cur" type="password" className="form-input" autoComplete="current-password" value={cur} onChange={e => setCur(e.target.value)} /></Field>
            <Field label="New password" htmlFor="pw-new" hint="8 or more characters."><input id="pw-new" type="password" className="form-input" autoComplete="new-password" value={pw} onChange={e => setPw(e.target.value)} /></Field>
            <Field label="New password again" htmlFor="pw-new2"><input id="pw-new2" type="password" className="form-input" autoComplete="new-password" value={pw2} onChange={e => setPw2(e.target.value)} /></Field>
            <div><button className="btn btn-primary btn-sm" disabled={!cur || pw.length < 8 || pw !== pw2} onClick={() => save({ currentPassword: cur, password: pw }, "Password changed. Other devices were signed out.")}>Change password</button></div>
            {pw2 && pw !== pw2 && <p className="form-hint">The new passwords don&apos;t match.</p>}
          </div>
        )}
      </div>

      <SignInsCard />
    </div>
  );
}
