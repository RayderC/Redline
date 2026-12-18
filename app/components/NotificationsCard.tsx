"use client";

import { useEffect, useState } from "react";
import { ErrorLine } from "./ui";

type Prefs = { plan: boolean; reminders: boolean; trip: boolean };
const CHOICES: { key: keyof Prefs; label: string; hint: string }[] = [
  { key: "plan", label: "Plan changes", hint: "Stops added, moved or removed, timeline and booking changes." },
  { key: "reminders", label: "Reminders", hint: "A week before, the day before, each morning of the trip, and bookings still not booked." },
  { key: "trip", label: "On the trip", hint: "When a car reaches a stop, and messages from the planners." },
];

const b64ToBytes = (b64: string) => {
  const s = atob((b64 + "=".repeat((4 - (b64.length % 4)) % 4)).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(s, c => c.charCodeAt(0));
};

/** Turn notifications on for this phone or computer, and pick what to hear about. */
export default function NotificationsCard() {
  const [supported, setSupported] = useState<boolean | null>(null);
  const [standaloneNeeded, setStandaloneNeeded] = useState(false);
  const [on, setOn] = useState(false);
  const [prefs, setPrefs] = useState<Prefs | null>(null);
  const [key, setKey] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [msg, setMsg] = useState("");

  useEffect(() => {
    (async () => {
      const ok = "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
      const ios = /iPhone|iPad|iPod/.test(navigator.userAgent);
      const standalone = window.matchMedia("(display-mode: standalone)").matches || (navigator as unknown as { standalone?: boolean }).standalone === true;
      setStandaloneNeeded(ios && !standalone);
      setSupported(ok);
      let endpoint = "";
      if (ok) {
        const reg = await navigator.serviceWorker.ready.catch(() => null);
        endpoint = (await reg?.pushManager.getSubscription().catch(() => null))?.endpoint ?? "";
      }
      const r = await fetch(`/api/push?endpoint=${encodeURIComponent(endpoint)}`);
      const d = await r.json().catch(() => null);
      if (d) { setKey(d.publicKey); setOn(!!d.on && Notification.permission === "granted"); setPrefs(d.prefs); }
    })().catch(() => setSupported(false));
  }, []);

  async function turnOn() {
    setErr(""); setMsg(""); setBusy(true);
    try {
      const perm = await Notification.requestPermission();
      if (perm !== "granted") throw new Error("Notifications are blocked for this site. Allow them in the browser's site settings, then try again.");
      const reg = await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64ToBytes(key) });
      const r = await fetch("/api/push", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(sub.toJSON()) });
      if (!r.ok) throw new Error((await r.json().catch(() => ({}))).message || "That didn't work. Try again.");
      setOn(true);
      setMsg("Notifications are on for this device.");
    } catch (e) { setErr((e as Error).message); }
    finally { setBusy(false); }
  }

  async function turnOff() {
    setErr(""); setMsg(""); setBusy(true);
    try {
      const reg = await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.getSubscription();
      if (sub) {
        await fetch("/api/push", { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ endpoint: sub.endpoint }) });
        await sub.unsubscribe();
      }
      setOn(false);
    } catch (e) { setErr((e as Error).message); }
    finally { setBusy(false); }
  }

  async function choose(k: keyof Prefs, v: boolean) {
    setPrefs(p => (p ? { ...p, [k]: v } : p));
    const r = await fetch("/api/push", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ [k]: v }) });
    const d = await r.json().catch(() => null);
    if (d?.prefs) setPrefs(d.prefs);
  }

  async function test() {
    setErr(""); setMsg("");
    const r = await fetch("/api/push", { method: "PUT" });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) setErr(d.message || "Couldn't send a test.");
    else setMsg(d.sent ? "Sent. It should show up in a few seconds." : "No device got it. Turn notifications off and on again.");
  }

  return (
    <div className="card" style={{ marginBottom: 20 }}>
      <h2 className="section-title">Notifications</h2>
      <p className="settings-hint">Get a notification on this phone or computer, even with Redline closed. Turn it on on each device you want them on.</p>
      <ErrorLine err={err} />
      {msg && <p className="settings-hint" role="status" style={{ color: "var(--success)" }}>{msg}</p>}
      {supported === false && !standaloneNeeded && <p className="form-hint">This browser can&apos;t do notifications.</p>}
      {standaloneNeeded && (
        <p className="form-hint">On iPhone, add Redline to your Home Screen first: tap Share, then &ldquo;Add to Home Screen&rdquo;. Open it from there and turn notifications on.</p>
      )}
      {supported && !standaloneNeeded && (
        <div className="flex gap-2" style={{ flexWrap: "wrap", margin: "10px 0 6px" }}>
          {on
            ? <><button className="btn btn-ghost btn-sm" disabled={busy} onClick={turnOff}>Turn off on this device</button><button className="btn btn-secondary btn-sm" onClick={test}>Send me a test</button></>
            : <button className="btn btn-primary btn-sm" disabled={busy || !key} onClick={turnOn}>🔔 Turn on for this device</button>}
        </div>
      )}
      {prefs && (
        <div className="notify-choices">
          <p className="settings-hint" style={{ marginTop: 6 }}>Tell me about:</p>
          {CHOICES.map(c => (
            <label key={c.key} className="check-row notify-row">
              <input type="checkbox" checked={prefs[c.key]} onChange={e => choose(c.key, e.target.checked)} />
              <span><b>{c.label}</b><small>{c.hint}</small></span>
            </label>
          ))}
        </div>
      )}
    </div>
  );
}
