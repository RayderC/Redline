"use client";

import { useEffect, useState } from "react";
import Modal from "./Modal";
import { ErrorLine, useRun } from "./ui";
import { SITE_FEATURES } from "@/lib/types";

const GROUPS = [...new Set(SITE_FEATURES.map(f => f.group))];

/** Admin: turn parts of Redline off for everyone else until they're wanted. */
export default function SiteFeatures({ onChange }: { onChange: () => void }) {
  const [off, setOff] = useState<string[] | null>(null);
  const [open, setOpen] = useState(false);
  const { run, err, busy } = useRun();
  useEffect(() => { fetch("/api/admin/features").then(r => (r.ok ? r.json() : null)).then(d => { if (d) setOff(d.off); }).catch(() => {}); }, []);

  const flip = (id: string, on: boolean) => run(async () => {
    const r = await fetch("/api/admin/features", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id, on }) });
    const d = await r.json().catch(() => null);
    if (!r.ok) throw new Error(d?.message || "Couldn't save that.");
    setOff(d.off);
    onChange();
  });
  const names = SITE_FEATURES.filter(f => off?.includes(f.id)).map(f => f.label);

  return (
    <div className="card admin-card">
      <div className="flex items-center gap-2" style={{ justifyContent: "space-between", flexWrap: "wrap", marginBottom: 6 }}>
        <h2 className="section-title" style={{ margin: 0 }}>Features</h2>
        <button className="btn btn-primary btn-sm" disabled={!off} onClick={() => setOpen(true)}>Turn features on or off</button>
      </div>
      <p className="settings-hint">{!off ? "Loading…" : names.length ? <>Off for everyone but admins: <b>{names.join(", ")}</b></> : "Everything is on."}</p>
      {open && off && (
        <Modal title="Features" onClose={() => setOpen(false)} footer={<button className="btn btn-primary" onClick={() => setOpen(false)}>Done</button>}>
          <div className="form-stack">
            <p className="settings-hint">Turning one off hides it from everyone except admins. Nothing is deleted, and it all comes back when you turn it on. Changes save right away.</p>
            <ErrorLine err={err} />
            {GROUPS.map(g => (
              <fieldset key={g} className="switch-group">
                <legend className="form-label">{g}</legend>
                {SITE_FEATURES.filter(f => f.group === g).map(f => {
                  const main = f.id.startsWith("notify_") && off.includes("notify");
                  return (
                    <label key={f.id} className={`switch-row${main ? " switch-dim" : ""}`}>
                      <span><b>{f.label}</b><small>{f.hint}</small></span>
                      <input type="checkbox" role="switch" className="switch" checked={!off.includes(f.id)} disabled={busy || main} onChange={e => flip(f.id, e.target.checked)} />
                    </label>
                  );
                })}
              </fieldset>
            ))}
          </div>
        </Modal>
      )}
    </div>
  );
}
