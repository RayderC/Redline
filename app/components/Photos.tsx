"use client";

import { useRef, useState } from "react";
import type { Photo } from "@/lib/types";
import Icon from "./Icon";
import Modal from "./Modal";
import { useLoadedTrip } from "./TripContext";
import { nameOf } from "./ui";

export const photoSrc = (id: number, small = false) => `/api/trip/photos?photo=${id}${small ? "&small=1" : ""}`;

/** A picture drawn smaller as a JPEG. Drawing it again also leaves out the location and other hidden details. */
async function shrink(file: File, max: number, quality: number): Promise<{ b64: string; w: number; h: number }> {
  let src: CanvasImageSource, w0: number, h0: number;
  try {
    const bmp = await createImageBitmap(file, { imageOrientation: "from-image" } as ImageBitmapOptions);
    src = bmp; w0 = bmp.width; h0 = bmp.height;
  } catch {
    const url = URL.createObjectURL(file);
    try {
      const img = new Image();
      img.src = url;
      await img.decode();
      src = img; w0 = img.naturalWidth; h0 = img.naturalHeight;
    } finally { setTimeout(() => URL.revokeObjectURL(url), 1000); }
  }
  const s = Math.min(1, max / Math.max(w0, h0));
  const w = Math.max(1, Math.round(w0 * s)), h = Math.max(1, Math.round(h0 * s));
  const c = document.createElement("canvas");
  c.width = w; c.height = h;
  c.getContext("2d")!.drawImage(src, 0, 0, w, h);
  const blob = await new Promise<Blob>((ok, no) => c.toBlob(b => (b ? ok(b) : no(new Error("Couldn't read that picture."))), "image/jpeg", quality));
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return { b64: btoa(bin), w, h };
}

/** "Add photos" for a stop (or the trip in general): picks one or more, shrinks and uploads them. */
export function AddPhotos({ stopId, label = "Add photos", className = "btn btn-ghost btn-sm" }: { stopId: number | null; label?: string; className?: string }) {
  const { state, reload } = useLoadedTrip();
  const input = useRef<HTMLInputElement>(null);
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);

  async function upload(files: FileList | null) {
    if (!files?.length) return;
    setBusy(true);
    let done = 0, failed = "";
    for (const file of Array.from(files).slice(0, 30)) {
      setStatus(`Uploading ${done + 1} of ${Math.min(files.length, 30)}…`);
      try {
        const [full, thumb] = [await shrink(file, 2000, 0.85), await shrink(file, 480, 0.75)];
        const r = await fetch("/api/trip/photos", {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ tripId: state.trip.id, stop_id: stopId, full: full.b64, thumb: thumb.b64, width: full.w, height: full.h }),
        });
        if (!r.ok) { failed = (await r.json().catch(() => null))?.message || "An upload failed."; break; }
        done++;
      } catch (e) { failed = (e as Error).message || "Couldn't read that picture."; break; }
    }
    setBusy(false);
    setStatus(failed ? `${done ? `${done} added. ` : ""}${failed}` : `${done} photo${done === 1 ? "" : "s"} added.`);
    setTimeout(() => setStatus(""), 6000);
    if (input.current) input.current.value = "";
    reload();
  }

  return (
    <>
      <button type="button" className={className} disabled={busy} onClick={() => input.current?.click()}><Icon name="image" size={14} /> {busy ? "Uploading…" : label}</button>
      <input ref={input} type="file" accept="image/*" multiple hidden onChange={e => upload(e.target.files)} />
      {status && <span className="photo-status" role="status">{status}</span>}
    </>
  );
}

/** Small pictures in a row; tap one to see it big. */
export function PhotoStrip({ photos }: { photos: Photo[] }) {
  const [open, setOpen] = useState<number | null>(null);
  if (!photos.length) return null;
  return (
    <>
      <div className="photo-strip">
        {photos.map((p, i) => (
          <button key={p.id} type="button" className="photo-thumb" onClick={() => setOpen(i)} aria-label={p.caption || "Photo"}>
            <img src={photoSrc(p.id, true)} alt={p.caption} loading="lazy" />
          </button>
        ))}
      </div>
      {open != null && photos[open] && <PhotoViewer photos={photos} index={open} onIndex={setOpen} onClose={() => setOpen(null)} />}
    </>
  );
}

function PhotoViewer({ photos, index, onIndex, onClose }: { photos: Photo[]; index: number; onIndex: (i: number) => void; onClose: () => void }) {
  const { state, act } = useLoadedTrip();
  const p = photos[index];
  const [caption, setCaption] = useState(p.caption);
  const [shownFor, setShownFor] = useState(p.id);
  if (shownFor !== p.id) { setShownFor(p.id); setCaption(p.caption); }
  const mine = state.perms.planner || (state.me && p.user_id === state.me.id);
  const stop = state.stops.find(s => s.id === p.stop_id);
  const go = (d: number) => onIndex((index + d + photos.length) % photos.length);
  return (
    <Modal title={stop ? stop.name : "Photo"} onClose={onClose}>
      <div className="photo-big">
        <img src={photoSrc(p.id)} alt={p.caption} />
        {photos.length > 1 && <>
          <button type="button" className="photo-nav prev" onClick={() => go(-1)} aria-label="Previous">‹</button>
          <button type="button" className="photo-nav next" onClick={() => go(1)} aria-label="Next">›</button>
        </>}
      </div>
      <p className="settings-hint" style={{ marginTop: 8 }}>
        {p.user_id != null ? `${nameOf(state.members, p.user_id)} · ` : ""}{new Date(p.created_at).toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}
        {photos.length > 1 ? ` · ${index + 1} of ${photos.length}` : ""}
      </p>
      {mine ? (
        <div className="flex gap-2" style={{ marginTop: 8, flexWrap: "wrap" }}>
          <input className="form-input" style={{ flex: "1 1 200px" }} placeholder="Add a caption" maxLength={300} value={caption} onChange={e => setCaption(e.target.value)}
            onBlur={() => { if (caption !== p.caption) act("photo.update", { id: p.id, caption }).catch(() => {}); }} />
          <select className="form-input" style={{ flex: "1 1 160px" }} value={p.stop_id ?? ""} onChange={e => act("photo.update", { id: p.id, stop_id: e.target.value ? Number(e.target.value) : null }).catch(() => {})} aria-label="Stop">
            <option value="">No stop</option>
            {state.stops.map((s, i) => <option key={s.id} value={s.id}>{i + 1}. {s.name}</option>)}
          </select>
          <button type="button" className="btn btn-danger btn-sm" onClick={() => { if (confirm("Delete this photo?")) { act("photo.delete", { id: p.id }).catch(() => {}); onClose(); } }}><Icon name="trash" size={14} /></button>
        </div>
      ) : p.caption && <p style={{ marginTop: 6 }}>{p.caption}</p>}
    </Modal>
  );
}
