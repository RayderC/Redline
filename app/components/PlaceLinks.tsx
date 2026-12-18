"use client";

import { useState } from "react";
import Icon from "./Icon";

/** A place's plain address (tap to copy), and buttons to open it in Google Maps or Apple Maps. */
export default function PlaceLinks({ lat, lng, name, address, compact }: { lat: number; lng: number; name?: string; address?: string; compact?: boolean }) {
  const [copied, setCopied] = useState(false);
  const text = address || `${lat.toFixed(5)}, ${lng.toFixed(5)}`;
  const q = encodeURIComponent(name && address ? `${name}, ${address}` : address || `${lat},${lng}`);
  const google = `https://www.google.com/maps/search/?api=1&query=${lat},${lng}`;
  const googleGo = `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}`;
  const apple = `https://maps.apple.com/?ll=${lat},${lng}&q=${encodeURIComponent(name || address || "Stop")}&daddr=${lat},${lng}&dirflg=d`;

  async function copy() {
    try { await navigator.clipboard.writeText(text); }
    catch {
      const t = document.createElement("textarea"); t.value = text; document.body.appendChild(t); t.select();
      try { document.execCommand("copy"); } finally { t.remove(); }
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  }

  return (
    <div className={`place-links${compact ? " place-links-compact" : ""}`}>
      <button type="button" className="place-addr" onClick={copy} title="Copy the address">
        <Icon name="pin" size={13} /> <span>{text}</span> <em>{copied ? "Copied" : "Copy"}</em>
      </button>
      <div className="place-apps">
        <a className="btn btn-ghost btn-sm" href={googleGo} target="_blank" rel="noreferrer" title="Directions in Google Maps" data-q={q}><span className="map-logo map-logo-g">G</span> Google Maps</a>
        <a className="btn btn-ghost btn-sm" href={apple} target="_blank" rel="noreferrer" title="Directions in Apple Maps"><span className="map-logo map-logo-a"></span> Apple Maps</a>
        {!compact && <a className="btn btn-ghost btn-sm" href={google} target="_blank" rel="noreferrer" title="Look around it in Google Maps"><Icon name="external" size={13} /> Look around</a>}
      </div>
    </div>
  );
}
