"use client";

import { useState } from "react";
import Icon from "@/app/components/Icon";
import Modal from "@/app/components/Modal";
import { useLoadedTrip } from "@/app/components/TripContext";
import { Empty, ErrorLine, Field, nameOf, noFill, PageHead, useRun } from "@/app/components/ui";
import type { List } from "@/lib/types";

const TEMPLATES: { title: string; items: string[] }[] = [
  { title: "Camping gear", items: ["Tent + stakes", "Sleeping bags", "Sleeping pads", "Camp chairs", "Tarp", "Lantern + headlamps", "Stove + fuel", "Pots, pans, utensils", "Cooler + ice", "Water jugs", "Firewood (buy local)", "Lighter / matches", "Axe or saw", "Trash bags", "First aid kit", "Bug spray", "Sunscreen"] },
  { title: "My packing list", items: ["Clothes for each day", "Warm layer", "Rain jacket", "Hiking shoes", "Swimsuit", "Toiletries", "Towel", "Phone charger + car charger", "Medication", "ID + wallet", "Sunglasses"] },
  { title: "Before we leave", items: ["Book the campsites", "Oil change / tire check", "Download offline maps", "Check fire bans", "Get groceries", "Fill up the tanks", "Tell someone the route"] },
  { title: "Groceries", items: ["Breakfast", "Lunch stuff", "Dinners", "Snacks", "Drinks", "Coffee", "S'mores"] },
];

/** Shared checklists anyone on the trip can tick, plus personal ones only their owner sees. */
export default function ListsPage() {
  const { state } = useLoadedTrip();
  const [adding, setAdding] = useState(false);
  if (!state.perms.member) return <div className="page"><Empty title="Members only" desc="Sign in to see the checklists." /></div>;
  const shared = state.lists.filter(l => l.owner_id == null);
  const mine = state.lists.filter(l => l.owner_id != null);
  return (
    <div className="page">
      <PageHead title="Checklists" sub="Packing, to-dos and groceries. Shared lists are for everyone; personal ones only you see.">
        <button className="btn btn-primary btn-sm" onClick={() => setAdding(true)}><Icon name="plus" size={14} /> New list</button>
      </PageHead>
      {state.lists.length === 0 && <Empty title="No lists yet" desc="Start one from scratch or from a ready-made camping list." />}
      {shared.length > 0 && <div className="list-grid">{shared.map(l => <ListCard key={l.id} list={l} />)}</div>}
      {mine.length > 0 && <>
        <h2 className="section-title" style={{ marginTop: 24 }}>Only you</h2>
        <div className="list-grid">{mine.map(l => <ListCard key={l.id} list={l} />)}</div>
      </>}
      {adding && <NewList onClose={() => setAdding(false)} />}
    </div>
  );
}

function ListCard({ list }: { list: List }) {
  const { state, act, me } = useLoadedTrip();
  const { perms, members } = state;
  const { run, err } = useRun();
  const [text, setText] = useState("");
  const [hideDone, setHideDone] = useState(false);
  const done = list.items.filter(i => i.done).length;
  const canManage = list.owner_id != null || perms.planner || list.created_by === me?.id;
  const items = hideDone ? list.items.filter(i => !i.done) : list.items;

  async function add() {
    const t = text.trim();
    if (!t) return;
    setText("");
    await run(() => act("item.add", { list_id: list.id, text: t }));
  }

  return (
    <div className="card list-card">
      <div className="list-head">
        <h2 className="list-title">{list.title}</h2>
        <span className="mini-chip">{done}/{list.items.length}</span>
      </div>
      <div className="progress-bar" style={{ margin: "6px 0 10px" }}><div className="progress-bar-fill" style={{ width: `${list.items.length ? (done / list.items.length) * 100 : 0}%` }} /></div>
      <ErrorLine err={err} />
      <ul className="check-list">
        {items.map(i => (
          <li key={i.id} className={i.done ? "is-done" : ""}>
            <label>
              <input type="checkbox" checked={!!i.done} onChange={e => run(() => act("item.toggle", { id: i.id, done: e.target.checked }))} />
              <span>{i.text}</span>
            </label>
            {list.owner_id == null && (
              <select className="assign" value={i.assigned_to ?? ""} title="Who's bringing it" disabled={!(perms.planner || i.created_by === me?.id)}
                onChange={e => run(() => act("item.update", { id: i.id, assigned_to: e.target.value ? Number(e.target.value) : null }))}>
                <option value="">anyone</option>
                {members.map(m => <option key={m.user_id} value={m.user_id}>{m.name}</option>)}
              </select>
            )}
            {i.done && i.done_by && list.owner_id == null && <span className="done-by">✓ {nameOf(members, i.done_by)}</span>}
            {(list.owner_id != null || perms.planner || i.created_by === me?.id) && (
              <button className="icon-x" aria-label={`Remove ${i.text}`} onClick={() => run(() => act("item.delete", { id: i.id }))}>✕</button>
            )}
          </li>
        ))}
      </ul>
      <div className="add-item">
        <input className="form-input" {...noFill} value={text} placeholder="Add an item…" onChange={e => setText(e.target.value)} onKeyDown={e => { if (e.key === "Enter") { e.preventDefault(); add(); } }} />
        <button className="btn btn-secondary btn-sm" onClick={add} disabled={!text.trim()}>Add</button>
      </div>
      <div className="flex gap-2" style={{ marginTop: 8, flexWrap: "wrap" }}>
        {done > 0 && <button className="btn btn-ghost btn-sm" onClick={() => setHideDone(v => !v)}>{hideDone ? "Show done" : "Hide done"}</button>}
        {canManage && <button className="btn btn-ghost btn-sm" onClick={() => {
          const t = prompt("Rename the list", list.title);
          if (t && t.trim()) run(() => act("list.update", { id: list.id, title: t }));
        }}>Rename</button>}
        {canManage && <button className="btn btn-ghost btn-sm" onClick={() => { if (confirm(`Delete "${list.title}" and everything on it?`)) run(() => act("list.delete", { id: list.id })); }}>Delete</button>}
      </div>
    </div>
  );
}

function NewList({ onClose }: { onClose: () => void }) {
  const { act } = useLoadedTrip();
  const { run, err, busy } = useRun();
  const [title, setTitle] = useState("");
  const [personal, setPersonal] = useState(false);
  async function make(t: string, items: string[] = [], own = personal) {
    if (await run(() => act("list.add", { title: t, items, personal: own }))) onClose();
  }
  return (
    <Modal title="New list" onClose={onClose} footer={<button className="btn btn-primary" disabled={busy || !title.trim()} onClick={() => make(title)}>Make it</button>}>
      <div className="form-stack">
        <ErrorLine err={err} />
        <Field label="Name" htmlFor="nl-title"><input id="nl-title" className="form-input" {...noFill} autoFocus value={title} onChange={e => setTitle(e.target.value)} /></Field>
        <label className="check-row"><input type="checkbox" checked={personal} onChange={e => setPersonal(e.target.checked)} /> Just for me (nobody else sees it)</label>
        <p className="form-label" style={{ marginTop: 8 }}>Or start from one of these</p>
        <div className="chip-wrap">
          {TEMPLATES.map(t => (
            <button key={t.title} type="button" className="filter-chip" disabled={busy} onClick={() => make(t.title, t.items, t.title === "My packing list" ? true : personal)}>
              {t.title} ({t.items.length})
            </button>
          ))}
        </div>
      </div>
    </Modal>
  );
}
