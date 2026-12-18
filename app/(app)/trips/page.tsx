"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Empty, fmtRange, PageHead } from "@/app/components/ui";
import type { TripSummary } from "@/lib/types";

/** Every trip this person can open: the current one first, then past trips. */
export default function TripsPage() {
  const [trips, setTrips] = useState<TripSummary[] | null>(null);
  useEffect(() => { fetch("/api/trips").then(r => (r.ok ? r.json() : [])).then(setTrips).catch(() => setTrips([])); }, []);
  return (
    <div className="page page-narrow">
      <PageHead title="All trips" sub="There's one trip at a time; the old ones stay here to look back on." />
      {!trips ? <div className="loading">Loading…</div> : trips.length === 0 ? <Empty title="No trips to show" /> : (
        <div className="row-list">
          {trips.map(t => (
            <Link key={t.id} href={t.status === "current" ? "/" : `/?trip=${t.id}`} className="row-card trip-row">
              <div className="row-top">
                <span className="row-title">{t.name}</span>
                <span className={`badge ${t.status === "current" ? "badge-green" : ""}`}>{t.status === "current" ? "Current" : t.status === "draft" ? "Draft" : "Past"}</span>
              </div>
              <div className="row-stats"><span>{fmtRange(t.start_date, t.end_date)}</span><span>{t.stops} stop{t.stops === 1 ? "" : "s"}</span>{!t.is_public && <span>members only</span>}</div>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
