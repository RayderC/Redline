"use client";

import { useState } from "react";
import Icon from "./Icon";

const key = (id: string) => `redline-fold-${id}`;

/** One of the small cards above the stops. Its title opens and closes it; each device remembers. */
export default function Fold({ id, title, note, children }: { id: string; title: string; /** Shown while it's closed. */ note?: React.ReactNode; children: React.ReactNode }) {
  const [open, setOpen] = useState(() => { try { return localStorage.getItem(key(id)) !== "0"; } catch { return true; } });
  const toggle = () => {
    try { localStorage.setItem(key(id), open ? "0" : "1"); } catch { /* private mode */ }
    setOpen(!open);
  };
  return (
    <div className={`extra-card fold${open ? "" : " fold-shut"}`}>
      <h3 className="extra-title">
        <button type="button" className="fold-head" aria-expanded={open} onClick={toggle}>
          <span className={`folder-chev${open ? " on" : ""}`}><Icon name="chevron" size={15} /></span>
          <span>{title}</span>
          {!open && note && <span className="fold-note">{note}</span>}
        </button>
      </h3>
      {/* Kept while closed, so a station search isn't lost. */}
      <div hidden={!open}>{children}</div>
    </div>
  );
}
