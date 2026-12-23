"use client";

import { useCallback, useEffect, useState } from "react";
import { ErrorLine, useRun } from "./ui";

interface Info { on: boolean; hint: string | null; usedAt: string | null; url: string; key?: string }

function Copy({ label, text }: { label: string; text: string }) {
  const [done, setDone] = useState(false);
  const copy = async () => { try { await navigator.clipboard.writeText(text); setDone(true); setTimeout(() => setDone(false), 2000); } catch { /* it's shown to copy by hand */ } };
  return <><code className="track-url">{text}</code><button type="button" className="btn btn-secondary btn-sm" onClick={copy}>{done ? "Copied" : label}</button></>;
}

/** Admins: lets Claude's own app read and change the trip, on their own Claude plan. */
export default function ClaudeCard() {
  const { run, err, busy } = useRun();
  const [info, setInfo] = useState<Info | null>(null);
  const [key, setKey] = useState("");       // only known right after it's made
  const call = useCallback(async (method: "GET" | "POST" | "DELETE") => {
    const r = await fetch("/api/admin/claude", { method, cache: "no-store" });
    const d = await r.json().catch(() => null);
    if (!r.ok) throw new Error(d?.message || "That didn't work. Try again.");
    setInfo(d);
    if (method !== "GET") setKey(d.key ?? "");
  }, []);
  useEffect(() => { call("GET").catch(() => {}); }, [call]);
  // While the key is on screen, watches for Claude getting through.
  useEffect(() => {
    if (!key) return;
    const t = setInterval(() => { if (document.visibilityState === "visible") call("GET").catch(() => {}); }, 4000);
    return () => clearInterval(t);
  }, [key, call]);
  if (!info) return null;
  const used = info.usedAt ? new Date(info.usedAt).toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }) : "";

  return (
    <div className="card" style={{ marginBottom: 20 }} id="claude">
      <div className="ops-head"><h2 className="section-title" style={{ margin: 0 }}>Plan with Claude</h2><span className={`ops-badge${info.usedAt ? " on" : ""}`}>{info.usedAt ? "Connected" : info.on ? "Waiting" : "Off"}</span></div>
      <p className="settings-hint">Chat about the trip in Claude&apos;s own app, on your own Claude plan. Claude can read the current trip, look for places and change the plan. It asks before each change unless you tell it to always allow them. Admins only, and each admin connects their own Claude.</p>
      <ErrorLine err={err} />
      {!info.on && <button className="btn btn-primary btn-sm" style={{ marginTop: 10 }} disabled={busy} onClick={() => run(() => call("POST"))}>Connect Claude</button>}
      {key && (
        <>
          {info.url.startsWith("http://") && <p className="draft-approx">You opened Redline on its home-network address, which Claude can&apos;t reach. Open its normal https:// address and do this there.</p>}
          <ol className="track-steps" style={{ marginTop: 10 }}>
            <li>Open <a className="text-link" href="https://claude.ai/customize/connectors" target="_blank" rel="noreferrer">Claude&apos;s connectors page</a> and pick <b>Add</b> → <b>Add custom connector</b>.</li>
            <li>Paste this address and press <b>Continue</b>. <Copy label="Copy address" text={info.url} /></li>
            <li>For the sign-in method, pick <b>API key</b>, send it as <b>Authorization: Bearer</b>, and paste this key. It&apos;s only shown now. <Copy label="Copy key" text={key} /></li>
            <li>Press <b>Add</b>. In a new chat, tap <b>+</b> → <b>Connectors</b>, turn Redline on, and ask it something like &quot;What does our trip look like?&quot;</li>
          </ol>
          <p className="settings-hint">Keep the key to yourself: whoever has it can change the trip as you. What Claude reads (names, stops, notes, ideas, costs) goes to Anthropic. Live locations and booking confirmation numbers don&apos;t.</p>
        </>
      )}
      {info.on && (
        <>
          <p className="settings-hint" role="status" style={{ marginTop: 10 }}>{used ? `✅ Claude last used it ${used}.` : "⏳ Claude hasn't used it yet."} Key ending in {info.hint}.</p>
          <div className="flex gap-2" style={{ flexWrap: "wrap", marginTop: 8 }}>
            <button type="button" className="btn btn-ghost btn-sm" disabled={busy} onClick={() => { if (confirm("Make a new key? The old one stops working, so you'll have to paste the new one into Claude.")) run(() => call("POST")); }}>New key</button>
            <button type="button" className="btn btn-ghost btn-sm" disabled={busy} onClick={() => { if (confirm("Disconnect Claude from Redline?")) run(() => call("DELETE")); }}>Disconnect</button>
          </div>
        </>
      )}
    </div>
  );
}
