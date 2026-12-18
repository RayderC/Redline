"use client";

import { useState } from "react";
import Icon from "@/app/components/Icon";
import Modal from "@/app/components/Modal";
import { useLoadedTrip } from "@/app/components/TripContext";
import { Empty, ErrorLine, Field, fmtDay, nameOf, noFill, PageHead, useMoney, useRun } from "@/app/components/ui";
import { balances, settleUp } from "@/lib/calc";
import { COST_CATEGORIES, type Cost, type CostCategory } from "@/lib/types";

/** What everyone spent, each person's share, and who should pay whom to even it out. Members only. */
export default function CostsPage() {
  const { state, act, me } = useLoadedTrip();
  const { perms, members, costs } = state;
  const money = useMoney(state);
  const { run, err } = useRun();
  const [editing, setEditing] = useState<Cost | "new" | null>(null);
  const [cat, setCat] = useState<CostCategory | "">("");

  const ids = members.map(m => m.user_id);
  const bal = balances(costs, ids);
  const moves = settleUp(bal);
  const total = costs.reduce((s, c) => s + c.amount, 0);
  const byCat = COST_CATEGORIES.map(c => ({ ...c, sum: costs.filter(x => x.category === c.id).reduce((s, x) => s + x.amount, 0) })).filter(c => c.sum > 0);
  const shown = cat ? costs.filter(c => c.category === cat) : costs;
  const canEdit = (c: Cost) => perms.planner || c.created_by === me?.id || c.paid_by === me?.id;

  if (!perms.member) return <div className="page"><Empty title="Members only" desc="Sign in to see the trip's costs." /></div>;

  return (
    <div className="page page-narrow">
      <PageHead title="Costs" sub={costs.length ? `${money(total)} spent so far` : "Log what you pay; Redline works out who owes whom."}>
        <button className="btn btn-primary btn-sm" onClick={() => setEditing("new")}><Icon name="plus" size={14} /> Add a cost</button>
      </PageHead>
      <ErrorLine err={err} />

      {costs.length > 0 && (
        <div className="card">
          <h2 className="section-title">Who owes whom</h2>
          {moves.length === 0 ? <p className="settings-hint">Everyone&apos;s even. 🎉</p> : (
            <ul className="settle-list">
              {moves.map((t, i) => (
                <li key={i}><b>{nameOf(members, t.from)}</b> pays <b>{nameOf(members, t.to)}</b> <span className="settle-amt">{money(t.amount)}</span></li>
              ))}
            </ul>
          )}
          <div className="table-wrap" style={{ marginTop: 12 }}>
            <table className="data-table">
              <thead><tr><th>Person</th><th>Paid</th><th>Their share</th><th>Balance</th></tr></thead>
              <tbody>
                {bal.filter(b => b.paid || b.share).sort((a, b) => b.net - a.net).map(b => (
                  <tr key={b.user_id}>
                    <td>{nameOf(members, b.user_id)}{b.user_id === me?.id ? " (you)" : ""}</td>
                    <td>{money(b.paid)}</td>
                    <td>{money(b.share)}</td>
                    <td className={b.net > 0.005 ? "pos" : b.net < -0.005 ? "neg" : ""}>{b.net > 0.005 ? `gets ${money(b.net)}` : b.net < -0.005 ? `owes ${money(-b.net)}` : "even"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {byCat.length > 1 && (
        <div className="chip-wrap" style={{ margin: "16px 0" }}>
          <button className={`filter-chip${cat === "" ? " filter-chip--active" : ""}`} onClick={() => setCat("")}>All · {money(total)}</button>
          {byCat.map(c => <button key={c.id} className={`filter-chip${cat === c.id ? " filter-chip--active" : ""}`} onClick={() => setCat(c.id)}>{c.emoji} {c.label} · {money(c.sum)}</button>)}
        </div>
      )}

      {costs.length === 0 ? <Empty title="No costs yet" desc="Campsite fees, groceries, gas: add them as you pay and split them with everyone or just some people." /> : (
        <div className="row-list" style={{ marginTop: 16 }}>
          {shown.map(c => {
            const k = COST_CATEGORIES.find(x => x.id === c.category);
            return (
              <div key={c.id} className="row-card">
                <div className="row-top">
                  <span className="row-title">{k?.emoji} {c.title}</span>
                  <span className="row-amt">{money(c.amount)}</span>
                </div>
                <div className="row-stats">
                  <span>Paid by {nameOf(members, c.paid_by)}</span>
                  <span>{c.shares.length ? `Split ${c.shares.length} ways: ${c.shares.map(id => nameOf(members, id)).join(", ")}` : `Split with everyone (${members.length})`}</span>
                  {c.day && <span>{fmtDay(c.day)}</span>}
                </div>
                {canEdit(c) && (
                  <div className="flex gap-2" style={{ marginTop: 8 }}>
                    <button className="btn btn-ghost btn-sm" onClick={() => setEditing(c)}><Icon name="edit" size={14} /> Edit</button>
                    <button className="btn btn-ghost btn-sm" onClick={() => { if (confirm(`Delete "${c.title}"?`)) run(() => act("cost.delete", { id: c.id })); }}><Icon name="trash" size={14} /></button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {editing && <CostEditor cost={editing === "new" ? null : editing} onClose={() => setEditing(null)} />}
    </div>
  );
}

function CostEditor({ cost, onClose }: { cost: Cost | null; onClose: () => void }) {
  const { state, act, me } = useLoadedTrip();
  const { perms, members } = state;
  const { run, err, busy } = useRun();
  const [f, setF] = useState({
    title: cost?.title ?? "", amount: cost ? String(cost.amount) : "", category: (cost?.category ?? "other") as CostCategory,
    paid_by: cost?.paid_by ?? me?.id ?? null, day: cost?.day ?? new Date().toISOString().slice(0, 10),
  });
  const [everyone, setEveryone] = useState(!cost || cost.shares.length === 0);
  const [picked, setPicked] = useState(new Set(cost?.shares.length ? cost.shares : members.map(m => m.user_id)));

  async function save() {
    const shares = everyone ? [] : [...picked];
    if (!everyone && shares.length === 0) { await run(async () => { throw new Error("Pick at least one person to split it with."); }); return; }
    const body: Record<string, unknown> = { title: f.title, amount: f.amount, category: f.category, day: f.day || null, shares };
    if (perms.planner || cost) body.paid_by = f.paid_by;
    if (await run(() => act(cost ? "cost.update" : "cost.add", cost ? { id: cost.id, ...body } : body))) onClose();
  }

  return (
    <Modal title={cost ? "Edit cost" : "Add a cost"} onClose={onClose} footer={<button className="btn btn-primary" disabled={busy || !f.title.trim() || !f.amount} onClick={save}>Save</button>}>
      <div className="form-stack">
        <ErrorLine err={err} />
        <div className="form-row">
          <Field label="What for" htmlFor="c-title"><input id="c-title" className="form-input" {...noFill} autoFocus value={f.title} onChange={e => setF({ ...f, title: e.target.value })} placeholder="Campsite, groceries…" /></Field>
          <Field label="Amount" htmlFor="c-amt"><input id="c-amt" inputMode="decimal" className="form-input" value={f.amount} onChange={e => setF({ ...f, amount: e.target.value })} placeholder="0.00" /></Field>
        </div>
        <Field label="Category">
          <div className="chip-wrap">{COST_CATEGORIES.map(c => <button key={c.id} type="button" className={`filter-chip${f.category === c.id ? " filter-chip--active" : ""}`} onClick={() => setF({ ...f, category: c.id })}>{c.emoji} {c.label}</button>)}</div>
        </Field>
        <div className="form-row">
          <Field label="Paid by" htmlFor="c-paid">
            <select id="c-paid" className="form-select" value={f.paid_by ?? ""} disabled={!perms.planner} onChange={e => setF({ ...f, paid_by: e.target.value ? Number(e.target.value) : null })}>
              {members.map(m => <option key={m.user_id} value={m.user_id}>{m.name}</option>)}
            </select>
          </Field>
          <Field label="Day" htmlFor="c-day"><input id="c-day" type="date" className="form-input" value={f.day ?? ""} onChange={e => setF({ ...f, day: e.target.value })} /></Field>
        </div>
        <Field label="Split between">
          <label className="check-row"><input type="checkbox" checked={everyone} onChange={e => setEveryone(e.target.checked)} /> Everyone on the trip, including people who join later</label>
          {!everyone && (
            <div className="chip-wrap" style={{ marginTop: 6 }}>
              {members.map(m => <button key={m.user_id} type="button" className={`filter-chip${picked.has(m.user_id) ? " filter-chip--active" : ""}`}
                onClick={() => setPicked(p => { const n = new Set(p); if (n.has(m.user_id)) n.delete(m.user_id); else n.add(m.user_id); return n; })}>{m.name}</button>)}
            </div>
          )}
        </Field>
      </div>
    </Modal>
  );
}
