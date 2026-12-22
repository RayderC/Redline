"use client";

import { useState } from "react";
import Modal from "./Modal";
import { useLoadedTrip } from "./TripContext";
import { ErrorLine, useRun } from "./ui";
import type { Report } from "@/lib/types";

const WHY = {
  off: "hasn't turned notifications on",
  muted: "switched off “On the trip” notifications",
  site: "notifications are turned off for them in Admin",
  failed: "their phone's notification service didn't take it",
} as const;

/** Sends a message to everyone's phones, then says who it reached. */
export default function MessageEveryone({ onClose }: { onClose: () => void }) {
  const { act } = useLoadedTrip();
  const { run, err, busy } = useRun();
  const [text, setText] = useState("");
  const [report, setReport] = useState<Report | null>(null);
  const send = () => run(async () => { setReport((await act("trip.announce", { text })).report ?? null); });

  if (report) {
    const total = report.reached.length + report.missed.length;
    return (
      <Modal title="Message everyone" onClose={onClose} footer={<div className="flex gap-2">
        {report.missed.some(m => m.why === "failed") && <button className="btn btn-secondary" disabled={busy} onClick={send}>{busy ? "Sending…" : "Send again to everyone"}</button>}
        <button className="btn btn-primary" onClick={onClose}>Done</button></div>}>
        <div className="form-stack" role="status">
          <ErrorLine err={err} />
          <p><b>{!total ? "Nobody else is on this trip yet." : report.reached.length === total ? `✅ Sent to all ${total === 1 ? "1 person" : `${total} people`}.` : `Sent to ${report.reached.length} of ${total} people.`}</b></p>
          {report.reached.length > 0 && <p className="settings-hint">Got it: {report.reached.join(", ")}</p>}
          {report.missed.length > 0 && <ul className="missed-list">{report.missed.map((m, i) => <li key={i}><b>{m.name}</b>: {WHY[m.why]}</li>)}</ul>}
          {report.missed.some(m => m.why === "off") && <p className="settings-hint">They turn them on in Redline under Settings → Notifications. On iPhone, Redline has to be on the Home Screen first.</p>}
        </div>
      </Modal>
    );
  }
  return (
    <Modal title="Message everyone" onClose={onClose} footer={<button className="btn btn-primary" disabled={busy || !text.trim()} onClick={send}>{busy ? "Sending…" : "Send"}</button>}>
      <div className="form-stack">
        <ErrorLine err={err} />
        <p className="settings-hint">Goes to everyone else&apos;s phone. You&apos;ll see who it reached.</p>
        <textarea className="form-input" rows={3} maxLength={300} autoFocus aria-label="Message" placeholder="Leaving the campsite in 10 minutes!" value={text} onChange={e => setText(e.target.value)} />
        <div className="chip-wrap">
          {["Leaving in 10 minutes 🚗", "Gas stop next exit ⛽", "Food stop soon 🍔", "We're here! 🏕️"].map(t => <button key={t} type="button" className="filter-chip" onClick={() => setText(t)}>{t}</button>)}
        </div>
      </div>
    </Modal>
  );
}
