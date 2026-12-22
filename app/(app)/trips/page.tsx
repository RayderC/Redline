"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import Icon from "@/app/components/Icon";
import Modal from "@/app/components/Modal";
import TripSettings from "@/app/components/TripSettings";
import { useLoadedTrip } from "@/app/components/TripContext";
import { Empty, ErrorLine, fmtRange, PageHead, useRun } from "@/app/components/ui";
import type { Trip, TripState, TripSummary } from "@/lib/types";

async function call<T>(url: string, method = "GET", body?: unknown): Promise<T> {
  const r = await fetch(url, { method, cache: "no-store", headers: body ? { "Content-Type": "application/json" } : undefined, body: body ? JSON.stringify(body) : undefined });
  const d = await r.json().catch(() => null);
  if (!r.ok) throw new Error(d?.message || `Something went wrong (${r.status}).`);
  return d as T;
}

/** Every trip this person can open. Open one just for yourself, edit it, or (admins) make it everyone's current trip. */
export default function TripsPage() {
  const { state, me, reload } = useLoadedTrip();
  const { run, err, busy } = useRun();
  const [trips, setTrips] = useState<TripSummary[] | null>(null);
  const [editing, setEditing] = useState<Trip | null>(null);
  const load = useCallback(() => { call<TripSummary[]>("/api/trips").then(setTrips).catch(() => setTrips(t => t ?? [])); }, []);
  // Again whenever the trip changes, like when an admin swaps it.
  useEffect(() => { load(); }, [load, state.version]);

  const makeCurrent = (t: TripSummary) => {
    if (!confirm(`Make "${t.name}" the current trip for everyone? The one that's current now moves to past trips.`)) return;
    run(async () => { await call("/api/admin/trips", "PATCH", { id: t.id, status: "current" }); reload(); load(); });
  };

  return (
    <div className="page page-narrow">
      <PageHead title="All trips" sub={me?.isAdmin ? "Open one just for you, or make it the current trip for everyone." : "Open an old trip to look back on it. Only you switch."} />
      <ErrorLine err={err} />
      {!trips ? <div className="loading">Loading…</div> : trips.length === 0 ? <Empty title="No trips to show" /> : (
        <div className="row-list">
          {trips.map(t => {
            const current = t.status === "current", here = t.id === state.trip.id;
            return (
              <div key={t.id} className={`row-card${here ? " trip-here" : ""}`}>
                <div className="row-top">
                  <span className="row-title">{t.name}</span>
                  <span className="flex gap-2">
                    {here && <span className="badge badge-cyan">You&apos;re on this one</span>}
                    <span className={`badge ${current ? "badge-green" : ""}`}>{current ? "Current" : t.status === "draft" ? "Draft" : "Past"}</span>
                  </span>
                </div>
                <div className="row-stats"><span>{fmtRange(t.start_date, t.end_date)}</span><span>{t.stops} stop{t.stops === 1 ? "" : "s"}</span>{!t.is_public && <span>members only</span>}</div>
                <div className="flex gap-2" style={{ marginTop: 10, flexWrap: "wrap" }}>
                  <Link className="btn btn-secondary btn-sm" href={current ? "/" : `/?trip=${t.id}`}><Icon name="map" size={14} /> Open</Link>
                  {t.can_edit && <button className="btn btn-ghost btn-sm" disabled={busy} onClick={() => run(async () => setEditing((await call<TripState>(`/api/trip?id=${t.id}`)).trip))}><Icon name="edit" size={14} /> Edit</button>}
                  {me?.isAdmin && !current && <button className="btn btn-ghost btn-sm" disabled={busy} onClick={() => makeCurrent(t)}><Icon name="swap" size={14} /> Make current for everyone</button>}
                </div>
              </div>
            );
          })}
        </div>
      )}
      {me?.isAdmin && <p className="settings-hint" style={{ marginTop: 14 }}>Start a new trip or delete an old one in <Link className="text-link" href="/admin">Admin</Link>.</p>}
      {editing && (
        <Modal title={`Edit ${editing.name}`} onClose={() => setEditing(null)}>
          <TripSettings trip={editing} save={body => call("/api/trip/act", "POST", { ...body, tripId: editing.id, action: "trip.update" })}
            onDone={() => { setEditing(null); reload(); load(); }} />
        </Modal>
      )}
    </div>
  );
}
