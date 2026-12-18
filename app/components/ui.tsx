"use client";

import { useCallback, useEffect, useState } from "react";
import { fmtMoney } from "@/lib/calc";
import type { Member, TripState } from "@/lib/types";

/** Runs a change and keeps its error message (cleared on the next try, or after 8 s). */
export function useRun() {
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (!err) return; const t = setTimeout(() => setErr(""), 8000); return () => clearTimeout(t); }, [err]);
  const run = useCallback(async (fn: () => Promise<unknown>): Promise<boolean> => {
    setErr(""); setBusy(true);
    try { await fn(); return true; }
    catch (e) { setErr((e as Error).message); return false; }
    finally { setBusy(false); }
  }, []);
  return { run, err, setErr, busy };
}

export function ErrorLine({ err }: { err: string }) {
  return err ? <p className="form-error" role="alert" style={{ marginBottom: 12 }}>{err}</p> : null;
}

export const nameOf = (members: Member[], id: number | null | undefined) =>
  id == null ? "Nobody" : members.find(m => m.user_id === id)?.name ?? "Someone who left";

/** Money as US dollars. (Takes the trip so callers don't change if trips ever get their own currency again.) */
export function useMoney(state: TripState) {
  void state;
  return useCallback((n: number) => fmtMoney(n), []);
}

const WEEKDAY: Intl.DateTimeFormatOptions = { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" };
export function fmtDay(day: string | null | undefined, opts: Intl.DateTimeFormatOptions = WEEKDAY): string {
  if (!day) return "";
  const d = new Date(`${day}T12:00:00Z`);
  return isNaN(+d) ? day : d.toLocaleDateString(undefined, opts);
}

export function fmtRange(a: string | null, b: string | null): string {
  if (!a) return "Dates not set";
  if (!b || a === b) return fmtDay(a, { weekday: "short", month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
  return `${fmtDay(a, { month: "short", day: "numeric", timeZone: "UTC" })} – ${fmtDay(b, { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" })}`;
}

export function Field({ label, children, hint, htmlFor }: { label: string; children: React.ReactNode; hint?: string; htmlFor?: string }) {
  return (
    <div className="form-group">
      <label className="form-label" htmlFor={htmlFor}>{label}</label>
      {children}
      {hint && <span className="form-hint">{hint}</span>}
    </div>
  );
}

/** Text inputs that password managers leave alone. */
export const noFill = { "data-bwignore": "true", "data-1p-ignore": "true", "data-lpignore": "true", autoComplete: "off" } as const;

export function PageHead({ title, sub, children }: { title: string; sub?: React.ReactNode; children?: React.ReactNode }) {
  return (
    <div className="dash-header">
      <div><h1 className="dash-title">{title}</h1>{sub && <p className="dash-subtitle">{sub}</p>}</div>
      {children && <div className="flex gap-2" style={{ flexWrap: "wrap" }}>{children}</div>}
    </div>
  );
}

export function Empty({ title, desc, children }: { title: string; desc?: string; children?: React.ReactNode }) {
  return (
    <div className="empty-state">
      <p className="empty-title">{title}</p>
      {desc && <p className="empty-desc">{desc}</p>}
      {children}
    </div>
  );
}
