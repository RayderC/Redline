"use client";

import { useState } from "react";
import { useLoadedTrip } from "@/app/components/TripContext";
import { Empty, ErrorLine, Field, nameOf, noFill, PageHead, useRun } from "@/app/components/ui";

/** Group radio: one Spotify Jam for the whole convoy. Spotify keeps the cars in sync and runs the queue. */
export default function RadioPage() {
  const { state, act } = useLoadedTrip();
  const { trip, perms, members } = state;
  const { run, err, busy } = useRun();
  const [link, setLink] = useState("");
  const [replacing, setReplacing] = useState(false);
  if (!perms.member) return <div className="page"><Empty title="Members only" desc="Sign in to join the group radio." /></div>;

  const since = trip.jam_at ? new Date(trip.jam_at) : null;
  const old = !!since && new Date().getTime() - since.getTime() > 12 * 3600_000;
  const save = async () => { if (await run(() => act("jam.set", { url: link }))) { setLink(""); setReplacing(false); } };
  const form = (
    <div className="form-stack">
      <Field label="Jam link" htmlFor="jam-url" hint="Everyone on the trip gets a notification to join.">
        <input id="jam-url" className="form-input" {...noFill} value={link} onChange={e => setLink(e.target.value)} placeholder="Paste the link from Spotify" onKeyDown={e => { if (e.key === "Enter" && link.trim()) save(); }} />
      </Field>
      <div className="flex gap-2">
        <button className="btn btn-primary" disabled={busy || !link.trim()} onClick={save}>📻 Go live</button>
        {replacing && <button className="btn btn-ghost" onClick={() => setReplacing(false)}>Cancel</button>}
      </div>
    </div>
  );

  return (
    <div className="page page-narrow">
      <PageHead title="Group radio" sub="The same music in every car, and anyone can add songs." />
      <ErrorLine err={err} />
      {trip.jam_url ? (
        <div className="card radio-live">
          <div className="radio-bars" aria-hidden><i /><i /><i /><i /><i /></div>
          <h2 className="section-title">The Jam is on</h2>
          <p className="settings-hint">Started by {nameOf(members, trip.jam_by)}{since ? `, ${since.toLocaleString(undefined, { weekday: "short", hour: "numeric", minute: "2-digit" })}` : ""}</p>
          {old && <p className="draft-approx" style={{ marginTop: 6 }}>This one&apos;s been up a while. If it won&apos;t open, start a new Jam and paste the new link.</p>}
          <a className="btn btn-primary radio-join" href={trip.jam_url} target="_blank" rel="noreferrer">🎧 Join the Jam</a>
          <p className="settings-hint">Add songs in Spotify, inside the Jam. Everyone hears the same queue.</p>
          {replacing ? <div style={{ marginTop: 14 }}>{form}</div> : (
            <div className="flex gap-2 radio-actions">
              <button className="btn btn-ghost btn-sm" onClick={() => setReplacing(true)}>New link</button>
              <button className="btn btn-ghost btn-sm" disabled={busy} onClick={() => { if (confirm("Take the Jam link down for everyone?")) run(() => act("jam.end")); }}>Take it down</button>
            </div>
          )}
        </div>
      ) : (
        <div className="card">
          <h2 className="section-title">Start the radio</h2>
          <ol className="radio-steps">
            <li>In Spotify, play something and start a <b>Jam</b> from the devices or Share menu.</li>
            <li>In the Jam, tap <b>Share link</b> and copy it.</li>
            <li>Paste it here.</li>
          </ol>
          {form}
        </div>
      )}
      <p className="settings-hint" style={{ marginTop: 14 }}>The person starting the Jam needs Spotify Premium, and so does anyone joining from another car. Passengers can add songs so drivers don&apos;t have to.</p>
    </div>
  );
}
