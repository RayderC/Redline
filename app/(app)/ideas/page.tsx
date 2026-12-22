"use client";

import { useState } from "react";
import Icon from "@/app/components/Icon";
import IdeaEditor from "@/app/components/IdeaEditor";
import PlaceLinks from "@/app/components/PlaceLinks";
import { useLoadedTrip } from "@/app/components/TripContext";
import { Empty, ErrorLine, nameOf, PageHead, useRun } from "@/app/components/ui";
import { kindOf, type Idea } from "@/lib/types";

/** The maybe pile: anyone adds places and votes; a planner puts the winners on the route. */
export default function IdeasPage() {
  const { state, act, me } = useLoadedTrip();
  const { perms, members, ideas, stops } = state;
  const { run, err } = useRun();
  const [editing, setEditing] = useState<Idea | "new" | null>(null);
  const [showUsed, setShowUsed] = useState(false);

  if (!perms.member) return <div className="page"><Empty title="Members only" desc="Sign in to see and add ideas." /></div>;

  const onRoute = (i: Idea) => !!i.stop_id && stops.some(s => s.id === i.stop_id);
  const open = ideas.filter(i => !onRoute(i)).sort((a, b) => b.votes.length - a.votes.length);
  const used = ideas.filter(onRoute);

  return (
    <div className="page">
      <PageHead title="Ideas" sub="Places someone wants to go. Vote, and the planners add the favorites to the route.">
        <button className="btn btn-primary btn-sm" onClick={() => setEditing("new")}><Icon name="plus" size={14} /> Add an idea</button>
      </PageHead>
      <ErrorLine err={err} />
      {open.length === 0 && <Empty title="No ideas waiting" desc="Seen a cool lake, a diner or a hike? Drop it here." />}
      <div className="idea-grid">
        {open.map(i => {
          const voted = me ? i.votes.includes(me.id) : false;
          return (
            <div key={i.id} className="card idea-card">
              <div className="idea-top">
                <span className="idea-emoji">{kindOf(i.kind).emoji}</span>
                <div style={{ minWidth: 0, flex: 1 }}>
                  <h2 className="idea-title">{i.title}</h2>
                  <p className="settings-hint">{i.lat == null ? "No place on the map yet · " : ""}from {nameOf(members, i.created_by)}</p>
                </div>
                <button className={`vote${voted ? " on" : ""}`} onClick={() => run(() => act("idea.vote", { id: i.id, on: !voted }))} aria-pressed={voted} title={i.votes.map(v => nameOf(members, v)).join(", ")}>
                  ▲ <b>{i.votes.length}</b>
                </button>
              </div>
              {i.lat != null && i.lng != null && <PlaceLinks compact lat={i.lat} lng={i.lng} name={i.title} address={i.address} />}
              {i.notes && <p className="idea-notes">{i.notes}</p>}
              <div className="flex gap-2" style={{ flexWrap: "wrap", marginTop: 10 }}>
                {i.url && <a className="btn btn-ghost btn-sm" href={i.url} target="_blank" rel="noreferrer"><Icon name="external" size={14} /> Link</a>}
                {perms.planner && <button className="btn btn-secondary btn-sm" disabled={i.lat == null} title={i.lat == null ? "Give it a place first" : undefined}
                  onClick={() => run(() => act("idea.promote", { id: i.id }))}><Icon name="map" size={14} /> Add to route</button>}
                <button className="btn btn-ghost btn-sm" onClick={() => setEditing(i)}><Icon name="edit" size={14} /> Edit</button>
                {(perms.planner || i.created_by === me?.id) && <>
                  <button className="btn btn-ghost btn-sm" onClick={() => { if (confirm(`Delete "${i.title}"?`)) run(() => act("idea.delete", { id: i.id })); }}><Icon name="trash" size={14} /></button>
                </>}
              </div>
            </div>
          );
        })}
      </div>
      {used.length > 0 && (
        <div style={{ marginTop: 24 }}>
          <button className="btn btn-ghost btn-sm" onClick={() => setShowUsed(v => !v)}>{showUsed ? "Hide" : "Show"} {used.length} already on the route</button>
          {showUsed && <ul className="used-ideas">{used.map(i => <li key={i.id}>✅ {i.title} <span className="settings-hint">({i.votes.length} votes)</span></li>)}</ul>}
        </div>
      )}
      {editing && <IdeaEditor idea={editing === "new" ? null : editing} onClose={() => setEditing(null)} />}
    </div>
  );
}
