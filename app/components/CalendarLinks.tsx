"use client";

import { useState } from "react";
import type { Trip } from "@/lib/types";

/** Ways to put the trip in a phone's calendar. Subscribing keeps it up to date as the plan changes. */
export default function CalendarLinks({ trip }: { trip: Trip }) {
  const [copied, setCopied] = useState(false);
  const url = `${window.location.origin}/api/trip/calendar?id=${trip.id}${trip.calendar_token ? `&token=${trip.calendar_token}` : ""}`;
  const webcal = url.replace(/^https?:/, "webcal:");
  const google = `https://calendar.google.com/calendar/r?cid=${encodeURIComponent(webcal)}`;
  const outlook = `https://outlook.live.com/calendar/0/addfromweb?url=${encodeURIComponent(url)}&name=${encodeURIComponent(trip.name)}`;
  const local = /^https?:\/\/(localhost|127\.|192\.168\.|10\.)/.test(url);

  return (
    <div className="form-stack">
      <p className="settings-hint">Puts the trip days, the stops with a day and time, timeline plans and check-ins in your calendar. Subscribing keeps it updated when the plan changes.</p>
      <a className="btn btn-primary" href={webcal}>📱 iPhone / Mac calendar</a>
      <a className="btn btn-secondary" href={google} target="_blank" rel="noreferrer">Google Calendar</a>
      <a className="btn btn-secondary" href={outlook} target="_blank" rel="noreferrer">Outlook</a>
      <a className="btn btn-ghost" href={url} download={`${trip.name}.ics`}>Download a copy (.ics, won&apos;t update)</a>
      <button type="button" className="btn btn-ghost btn-sm" onClick={async () => { await navigator.clipboard.writeText(url).catch(() => {}); setCopied(true); setTimeout(() => setCopied(false), 1500); }}>
        {copied ? "Link copied" : "Copy the calendar link"}
      </button>
      {local && <p className="form-hint">Google and Outlook need the site&apos;s public address (like example.com) to read the calendar. Open Redline there to subscribe.</p>}
      {trip.calendar_token && <p className="settings-hint">The link is private to people on the trip. It includes bookings and confirmation numbers, so don&apos;t post it publicly.</p>}
    </div>
  );
}
