"use client";

import { useCallback, useEffect, useState } from "react";
import Modal from "./Modal";
import { useLoadedTrip } from "./TripContext";
import { ErrorLine, useRun } from "./ui";

interface Tracker { url: string | null; setup: string | null; lastAt: string | null }
type Phone = "iphone" | "android";
const STORE = {
  iphone: "https://apps.apple.com/us/app/owntracks/id692424691",
  android: "https://play.google.com/store/apps/details?id=org.owntracks.android",
};

/** Step by step: sharing your location with the phone locked, through the free OwnTracks app. */
export default function TrackerSetup({ onClose }: { onClose: () => void }) {
  const { state, act, me } = useLoadedTrip();
  const { run, err, busy } = useRun();
  const [t, setT] = useState<Tracker | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const [phone, setPhone] = useState<Phone>(() => (/Android/i.test(navigator.userAgent) ? "android" : "iphone"));
  const [onPhone] = useState(() => /Android|iPhone|iPad|iPod/i.test(navigator.userAgent));
  const [copied, setCopied] = useState(false);
  const sharing = !!state.members.find(m => m.user_id === me?.id)?.sharing_location;

  const call = useCallback(async (method: "GET" | "POST" | "DELETE") => {
    const r = await fetch("/api/trip/tracker", { method, cache: "no-store" });
    const d = await r.json().catch(() => null);
    if (!r.ok) throw new Error(d?.message || "That didn't work. Try again.");
    setT(d); setNow(Date.now());
  }, []);
  // Keeps checking while this is open, so the tick shows up as soon as the app gets through.
  useEffect(() => {
    const look = () => { if (document.visibilityState === "visible") call("GET").catch(() => {}); };
    look();
    const every = setInterval(look, 4000);
    document.addEventListener("visibilitychange", look);
    return () => { clearInterval(every); document.removeEventListener("visibilitychange", look); };
  }, [call]);

  const start = () => run(async () => { await call("POST"); await act("location.share", { on: true }); });
  const copy = async () => {
    try { await navigator.clipboard.writeText(t!.url!); setCopied(true); setTimeout(() => setCopied(false), 2000); } catch { /* it's shown to copy by hand */ }
  };
  const mins = t?.lastAt ? Math.max(0, Math.round((now - Date.parse(t.lastAt)) / 60_000)) : null;
  const iphone = phone === "iphone";

  return (
    <Modal title="Share with your phone locked" onClose={onClose} footer={<button className="btn btn-primary" onClick={onClose}>Done</button>}>
      <div className="form-stack">
        <ErrorLine err={err} />
        <p className="settings-hint">OwnTracks is a free app that sends your location and speed to Redline, even with the screen off. Only one phone per car needs it.</p>
        {!t ? <p className="settings-hint">Loading…</p> : !t.url ? (
          <button className="btn btn-primary" disabled={busy} onClick={start}>Start setup</button>
        ) : (
          <>
            <div className={`track-status${mins != null ? " on" : ""}`} role="status">
              {mins == null ? "⏳ Waiting to hear from OwnTracks…" : `✅ Connected. Last update ${mins < 1 ? "just now" : mins < 60 ? `${mins} min ago` : `${Math.floor(mins / 60)} h ago`}.`}
              {!sharing && <> <b>Sharing is off, so nobody sees it.</b> <button type="button" className="btn btn-secondary btn-sm" disabled={busy} onClick={() => run(() => act("location.share", { on: true }))}>Turn sharing on</button></>}
            </div>
            <div className="chip-wrap" role="group" aria-label="Your phone">
              {(["iphone", "android"] as const).map(p => <button key={p} type="button" aria-pressed={phone === p} className={`filter-chip${phone === p ? " filter-chip--active" : ""}`} onClick={() => setPhone(p)}>{p === "iphone" ? "iPhone" : "Android"}</button>)}
            </div>
            {!onPhone && <p className="draft-approx">Open this page on the phone you&apos;re taking. The Connect button only works there.</p>}
            {t.url.startsWith("http://") && <p className="draft-approx">You opened Redline on its home-network address, which won&apos;t work on the road. Open its normal https:// address and do this there.</p>}
            <ol className="track-steps">
              <li><b>Install OwnTracks.</b> <a className="text-link" href={STORE[phone]} target="_blank" rel="noreferrer">Get it from {iphone ? "the App Store" : "Google Play"}</a></li>
              <li><b>Open it once</b> and allow location when it asks.</li>
              <li><b>Let it work in the background.</b> {iphone
                ? <>In iPhone Settings, go to Privacy &amp; Security → Location Services → OwnTracks. Pick <b>Always</b> and turn on <b>Precise Location</b>.</>
                : <>In Android Settings, go to Apps → OwnTracks. Set Location to <b>Allow all the time</b> with precise location on, and Battery to <b>Unrestricted</b>. Names differ a little between phones.</>}</li>
              <li><b>Let Redline set it up.</b> OwnTracks blocks this until you allow it. {iphone
                ? <>In OwnTracks, tap the <b>ⓘ</b> at the top left → <b>Settings</b> → scroll to the bottom → <b>Remote Control</b>. Turn on <b>Allow external configuration</b> and confirm.</>
                : <>In OwnTracks, open the <b>☰</b> menu → <b>Preferences</b> → <b>Remote Control</b>. Turn on <b>Allow external configuration</b> and confirm.</>} Can&apos;t find it? Update OwnTracks, or skip this step.</li>
              <li><b>Connect it.</b> Tap this{iphone ? ", and let it open OwnTracks." : <>, then tap <b>Apply</b> in OwnTracks.</>}
                <a className="btn btn-primary btn-sm track-connect" href={t.setup!}>Connect OwnTracks</a></li>
              <li><b>Check it.</b> In OwnTracks, {iphone ? "tap the button on the map that sends your location now" : <>tap the <b>Report Location</b> button on the map</>}. Come back here, and the box above turns green. Then you can turn <b>Allow external configuration</b> back off.</li>
            </ol>
            <details className="track-more">
              <summary>Connect didn&apos;t work?</summary>
              <ul>
                <li><b>It says configuration is {iphone ? "not allowed" : "disabled"}:</b> do step 4, then tap Connect again.</li>
                <li><b>Nothing happens, or the page can&apos;t be opened:</b> check OwnTracks is installed on this phone. If you opened Redline from a link inside another app, open it in {iphone ? "Safari" : "Chrome"} instead.</li>
                <li><b>It connected, but the box above isn&apos;t green:</b> check step 3 and that the phone has internet, then send your location again.</li>
                <li><b>Still stuck:</b> set it up by hand, below.</li>
              </ul>
            </details>
            <details className="track-more">
              <summary>Set it up by hand</summary>
              <p>Copy your link first:</p>
              <code className="track-url">{t.url}</code>
              <button type="button" className="btn btn-secondary btn-sm" onClick={copy}>{copied ? "Copied" : "Copy link"}</button>
              {iphone ? (
                <ol>
                  <li>In OwnTracks, tap <b>ⓘ</b> → <b>Settings</b>.</li>
                  <li>Set <b>Mode</b> to <b>HTTP</b>. If it warns you about switching, accept.</li>
                  <li>Paste the link into <b>URL</b>, replacing what&apos;s there.</li>
                  <li>Type <b>phone</b> in <b>DeviceID</b>. Leave <b>Authentication</b> off.</li>
                  <li>Under <b>Expert Mode</b>, set <b>monitoring</b> to <b>2</b>, <b>locatorInterval</b> to <b>15</b> and <b>locatorDisplacement</b> to <b>100</b>.</li>
                  <li>Go back to the map and send your location.</li>
                </ol>
              ) : (
                <ol>
                  <li>In OwnTracks, open <b>☰</b> → <b>Preferences</b> → <b>Connection</b>.</li>
                  <li>Set the mode to <b>HTTP</b>.</li>
                  <li>Paste the link into <b>URL</b>.</li>
                  <li>Go back to the map, tap the monitoring mode button and pick <b>Move</b>.</li>
                  <li>Tap <b>Report Location</b>.</li>
                </ol>
              )}
              <p>This link is only for you. Anyone who has it can move your car on the map.</p>
            </details>
            <div className="track-tips">
              <b>On the drive</b>
              <ul>
                <li>Plug the phone in. Live tracking uses about as much battery as a navigation app.</li>
                <li>{iphone ? "Don't swipe OwnTracks away in the app switcher. That stops it until you open it again." : "Leave the OwnTracks notification alone. Android stops the app without it."}</li>
                <li>With no signal it saves your spots and sends them later.</li>
              </ul>
              <b>When the trip&apos;s over</b>
              <ul><li>Tap Stop sharing on the Cars page, then delete OwnTracks or set it to Quiet mode.</li></ul>
            </div>
            <div className="flex gap-2" style={{ flexWrap: "wrap" }}>
              <button type="button" className="btn btn-ghost btn-sm" disabled={busy} onClick={() => { if (confirm("Make a new link? The old one stops working, so you'll have to connect OwnTracks again.")) run(() => call("POST")); }}>New link</button>
              <button type="button" className="btn btn-ghost btn-sm" disabled={busy} onClick={() => { if (confirm("Disconnect OwnTracks from Redline?")) run(() => call("DELETE")); }}>Disconnect</button>
            </div>
          </>
        )}
      </div>
    </Modal>
  );
}
