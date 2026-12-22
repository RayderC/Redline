"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import Icon from "./Icon";
import { keepPushOn, needsHomeScreen, pushSupported } from "@/lib/pushClient";

const HIDE = "redline-push-nudge";

/** Keeps notifications working on this device, and says so when they're off: messages can't reach it otherwise. */
export default function PushNudge() {
  const [show, setShow] = useState<"" | "off" | "home" | "blocked">("");
  useEffect(() => {
    (async () => {
      if (await keepPushOn().catch(() => false)) return;
      if (localStorage.getItem(HIDE) === "1") return;
      if (needsHomeScreen()) setShow("home");
      else if (pushSupported()) setShow(Notification.permission === "denied" ? "blocked" : "off");
    })().catch(() => {});
  }, []);
  if (!show) return null;
  return (
    <div className="guest-bar push-nudge">
      <span>🔕 {show === "home" ? <>This iPhone won&apos;t get trip messages yet. Tap Share, then &ldquo;Add to Home Screen&rdquo;, open Redline from there and turn on notifications in Settings.</>
        : show === "blocked" ? <>Notifications are blocked for Redline on this device, so trip messages can&apos;t reach it. Allow them in your browser&apos;s site settings.</>
          : <>Notifications are off on this device, so trip messages won&apos;t reach it. <Link href="/settings">Turn them on</Link></>}</span>
      <button type="button" className="btn btn-ghost btn-sm" aria-label="Hide" onClick={() => { localStorage.setItem(HIDE, "1"); setShow(""); }}><Icon name="close" size={14} /></button>
    </div>
  );
}
