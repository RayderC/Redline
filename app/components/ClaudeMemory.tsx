"use client";

import { useState } from "react";
import type { Fact } from "@/lib/types";
import Icon from "./Icon";
import { useLoadedTrip } from "./TripContext";
import { ErrorLine, noFill, useRun } from "./ui";

/** Admins: details about the trip that Claude reads in every chat. Claude adds to the same list. */
export default function ClaudeMemory() {
  const { state, act } = useLoadedTrip();
  const { run, err, busy } = useRun();
  const [text, setText] = useState("");
  const [editing, setEditing] = useState<Fact | null>(null);

  const add = async () => { if (text.trim() && await run(() => act("fact.add", { text }))) setText(""); };
  const save = async () => { if (editing?.text.trim() && await run(() => act("fact.update", { ...editing }))) setEditing(null); };

  return (
    <div className="card" style={{ marginBottom: 20 }} id="claude-memory">
      <h2 className="section-title">What Claude remembers</h2>
      <p className="settings-hint">Details about {state.trip.name} that Claude keeps in mind in every chat. Add them here, or just tell Claude and it saves them. Only admins see this list, and Claude reads the current trip&apos;s.</p>
      <ErrorLine err={err} />
      {state.facts.length > 0 && (
        <ul className="check-list" style={{ marginTop: 8 }}>
          {state.facts.map(f => editing?.id === f.id ? (
            <li key={f.id}>
              <form className="add-item" style={{ flex: 1, margin: 0 }} onSubmit={e => { e.preventDefault(); save(); }}>
                <input className="form-input" {...noFill} autoFocus aria-label="Detail" maxLength={500} value={editing.text} onChange={e => setEditing({ ...editing, text: e.target.value })} onKeyDown={e => { if (e.key === "Escape") setEditing(null); }} />
                <button className="btn btn-primary btn-sm" disabled={busy || !editing.text.trim()}>Save</button>
              </form>
            </li>
          ) : (
            <li key={f.id}>
              <span style={{ flex: 1, minWidth: 0, fontSize: 14.5, overflowWrap: "anywhere" }}>{f.text}</span>
              <button type="button" className="btn btn-ghost btn-sm" aria-label={`Edit: ${f.text}`} onClick={() => setEditing(f)}><Icon name="edit" size={14} /></button>
              <button type="button" className="btn btn-ghost btn-sm" aria-label={`Forget: ${f.text}`} disabled={busy} onClick={() => { if (confirm(`Forget "${f.text}"?`)) run(() => act("fact.delete", { id: f.id })); }}><Icon name="trash" size={14} /></button>
            </li>
          ))}
        </ul>
      )}
      <form className="add-item" onSubmit={e => { e.preventDefault(); add(); }}>
        <input className="form-input" {...noFill} aria-label="New detail" placeholder="12 people might come, plus 2 kids" maxLength={500} value={text} onChange={e => setText(e.target.value)} />
        <button className="btn btn-primary btn-sm" disabled={busy || !text.trim()}>Add</button>
      </form>
    </div>
  );
}
