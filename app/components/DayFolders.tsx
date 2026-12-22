"use client";

import { useEffect, useState } from "react";
import AddHere from "./AddHere";
import EventEditor from "./EventEditor";
import Icon from "./Icon";
import IdeaEditor from "./IdeaEditor";
import { AddPhotos, PhotoStrip } from "./Photos";
import PlaceLinks from "./PlaceLinks";
import StopEditor from "./StopEditor";
import { useLoadedTrip } from "./TripContext";
import { ErrorLine, fmtDay, useRun } from "./ui";
import { useDrag, type DragItem, type DropSpot } from "./useDrag";
import { WeatherChip, type useWeather } from "./Weather";
import { fmtMiles, fmtMinutes, fmtTime } from "@/lib/calc";
import { planDay, toHm, tripDays, type DayRow } from "@/lib/plan";
import { featureOn, kindOf, siteOn, type EventItem, type Idea, type Stop } from "@/lib/types";

const IDEAS = "ideas";

/** Which folders are closed, remembered on this device. */
export function useFolders(tripId: number) {
  const key = `redline-folders-${tripId}`;
  const [closed, setClosed] = useState<string[]>(() => {
    try { const v = JSON.parse(localStorage.getItem(key) ?? "[]"); return Array.isArray(v) ? v : []; } catch { return []; }
  });
  useEffect(() => { try { localStorage.setItem(key, JSON.stringify(closed)); } catch { /* private mode */ } }, [key, closed]);
  return {
    isOpen: (f: string) => !closed.includes(f),
    toggle: (f: string) => setClosed(c => (c.includes(f) ? c.filter(x => x !== f) : [...c, f])),
    open: (f: string) => setClosed(c => (c.includes(f) ? c.filter(x => x !== f) : c)),
    set: setClosed,
  };
}

/** The route as folders, one per day. Planners drag stops, plans and ideas between them. */
export default function DayFolders({ selected, onSelect, folders, weather }: {
  selected: number | null; onSelect: (id: number | null) => void; folders: ReturnType<typeof useFolders>; weather: ReturnType<typeof useWeather>;
}) {
  const { state, route, act } = useLoadedTrip();
  const { trip, perms, stops, events } = state;
  const { run, err } = useRun();
  const [editing, setEditing] = useState<Stop | null>(null);
  const [editEvent, setEditEvent] = useState<EventItem | { day: string } | null>(null);
  const [editIdea, setEditIdea] = useState<Idea | null>(null);
  const legs = route?.legs ?? [];

  const { days, range } = tripDays(trip, [...stops.map(s => s.day), ...events.map(e => e.day)]);
  const ideas = state.ideas.filter(i => !stops.some(s => s.id === i.stop_id)).sort((a, b) => b.votes.length - a.votes.length);
  const loose = stops.some(s => !s.day);
  const keys = [...days, ...(loose ? [""] : [])];
  const allClosed = keys.every(k => !folders.isOpen(k));

  function drop(item: DragItem, spot: DropSpot) {
    const near = spot.type === "stop" ? stops.find(s => s.id === spot.id) : null;
    if (spot.type === "stop" && !near) return;
    const day = near ? near.day : spot.type === "day" ? spot.day || null : null;
    const place = spot.type === "stop" ? (spot.after ? { after_id: spot.id } : { before_id: spot.id }) : {};
    if (item.kind === "event") {
      if (day && events.find(e => e.id === item.id)?.day !== day) run(() => act("event.update", { id: item.id, day }));
      return;
    }
    run(async () => {
      if (item.kind === "stop") await act("stop.place", { id: item.id, day, ...place });
      else await act("idea.promote", { id: item.id, day, ...(day ? place : near ? { index: stops.indexOf(near) + (spot.type === "stop" && spot.after ? 1 : 0) } : {}) });
    });
    folders.open(day ?? "");
  }
  const { handle, ghost, over, dragging } = useDrag(drop);
  const grip = (item: DragItem) => perms.planner && <span {...handle(item)}><Icon name="drag" size={16} /></span>;

  /** One place up or down the route. Next to a stop of another day, it moves into that day. */
  const nudge = (s: Stop, by: -1 | 1) => {
    const other = stops[stops.indexOf(s) + by];
    if (!other) return;
    const same = other.day === s.day;
    run(() => act("stop.place", { id: s.id, day: other.day, ...((by < 0) === same ? { before_id: other.id } : { after_id: other.id }) }));
  };

  const daySelect = (value: string, onPick: (day: string | null) => void, label: string, empty: string) => days.length > 0 && (
    <select className="form-select day-pick" value={value} aria-label={label} onChange={e => onPick(e.target.value || null)}>
      <option value="">{empty}</option>
      {days.map(d => <option key={d} value={d}>{range.includes(d) ? `Day ${range.indexOf(d) + 1}: ` : ""}{fmtDay(d)}</option>)}
    </select>
  );

  function stopRow(r: DayRow, s: Stop, i: number, first: boolean) {
    const k = kindOf(s.kind);
    const open = selected === s.id;
    const prev = stops[i - 1];
    return (
      <li key={`s${s.id}`} data-drop={`stop:${s.id}`} className={over === `stop:${s.id}:before` ? "drop-before" : over === `stop:${s.id}:after` ? "drop-after" : undefined}>
        {prev && (r.leg || perms.planner) && (
          <div className="leg">
            {r.leg && <span className="leg-info"><Icon name="car" size={13} /> {fmtMiles(r.leg.km)} · {fmtMinutes(r.leg.minutes)}{first && ` from ${prev.name}`}</span>}
            {perms.planner && <AddHere before={s} day={s.day} onAdded={onSelect} label={`Add a stop between ${prev.name} and ${s.name}`} />}
          </div>
        )}
        <div className={`stop-row${open ? " stop-open" : ""}${dragging?.kind === "stop" && dragging.id === s.id ? " is-dragged" : ""}`}>
          <button type="button" className="stop-main" aria-expanded={open} onClick={() => onSelect(open ? null : s.id)}>
            <span className="stop-num" style={{ "--pin": k.color } as React.CSSProperties}>{i + 1}</span>
            <span className="stop-text">
              <span className="stop-name">{k.emoji} {s.name}</span>
              <span className="stop-sub">
                {r.at != null && <span className="mini-chip">{r.est ? "~" : ""}{fmtTime(toHm(r.at))}</span>}
                {s.nights > 0 && <span className="mini-chip">{s.nights} night{s.nights === 1 ? "" : "s"}</span>}
                <WeatherChip w={weather[s.id]} />
                {r.at == null && s.address && <span className="stop-addr">{s.address}</span>}
              </span>
            </span>
          </button>
          {grip({ kind: "stop", id: s.id, label: `${k.emoji} ${s.name}` })}
        </div>
        {open && (
          <div className="stop-detail">
            <PlaceLinks lat={s.lat} lng={s.lng} name={s.name} address={s.address} />
            {weather[s.id]?.warn && <p className="draft-approx">⚠️ {weather[s.id].warn} forecast for this day.</p>}
            {(s.arrive_time || s.depart_time) && <p className="settings-hint">{s.arrive_time && <>Arrive {fmtTime(s.arrive_time)}</>}{s.arrive_time && s.depart_time && " · "}{s.depart_time && <>Leave {fmtTime(s.depart_time)}</>}</p>}
            {s.notes && <p className="stop-notes">{s.notes}</p>}
            {featureOn(trip, "photos") && <PhotoStrip photos={state.photos.filter(p => p.stop_id === s.id)} />}
            {state.bookings.filter(b => b.stop_id === s.id).map(b => (
              <p key={b.id} className="settings-hint">🎟️ {b.title}: {b.status === "todo" ? "not booked yet" : b.status}{b.site ? ` · site ${b.site}` : ""}</p>
            ))}
            <div className="flex gap-2" style={{ flexWrap: "wrap", marginTop: 8 }}>
              {s.url && <a className="btn btn-ghost btn-sm" href={s.url} target="_blank" rel="noreferrer"><Icon name="external" size={14} /> Website</a>}
              {perms.member && featureOn(trip, "photos") && <AddPhotos stopId={s.id} label="Photos" />}
              {perms.planner && <>
                <button className="btn btn-secondary btn-sm" onClick={() => setEditing(s)}><Icon name="edit" size={14} /> Edit</button>
                <button className="btn btn-ghost btn-sm" disabled={i === 0} onClick={() => nudge(s, -1)} aria-label="Move up"><Icon name="up" size={14} /></button>
                <button className="btn btn-ghost btn-sm" disabled={i === stops.length - 1} onClick={() => nudge(s, 1)} aria-label="Move down"><Icon name="down" size={14} /></button>
                <button className="btn btn-danger btn-sm" aria-label={`Remove ${s.name}`} onClick={() => { if (confirm(`Remove ${s.name} from the route?`)) run(() => act("stop.delete", { id: s.id })); }}><Icon name="trash" size={14} /></button>
                {daySelect(s.day ?? "", d => run(() => act("stop.place", { id: s.id, day: d })), `Day for ${s.name}`, "No day")}
              </>}
            </div>
          </div>
        )}
      </li>
    );
  }

  const eventRow = (r: DayRow, e: EventItem) => (
    <li key={`e${e.id}`}>
      <div className={`stop-row plan-row${dragging?.kind === "event" && dragging.id === e.id ? " is-dragged" : ""}`}>
        <button type="button" className="stop-main" disabled={!perms.planner} onClick={() => setEditEvent(e)}>
          <span className="plan-dot">🕑</span>
          <span className="stop-text"><span className="stop-name">{e.title}</span>{r.at != null && <span className="stop-sub"><span className="mini-chip">{fmtTime(e.time)}</span></span>}</span>
        </button>
        {grip({ kind: "event", id: e.id, label: `🕑 ${e.title}` })}
      </div>
    </li>
  );

  return (
    <div className="day-folders">
      <ErrorLine err={err} />
      {keys.length > 1 && (
        <div className="folder-tools">
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => folders.set(allClosed ? [] : keys)}>{allClosed ? "Open all days" : "Close all days"}</button>
          {perms.planner && <span className="settings-hint">Drag by the ⠿ grip</span>}
        </div>
      )}
      {perms.planner && !days.length && stops.length > 0 && <p className="settings-hint" style={{ marginBottom: 8 }}>Set the trip&apos;s first and last day in Edit trip to sort the stops into days.</p>}
      {keys.map(day => {
        const day_ = planDay(day || null, stops, events, legs);
        const plan = { ...day_, last: day_.rows.flatMap(r => (r.item.type === "stop" ? [r.item.stop] : [])).at(-1) };
        const count = plan.rows.filter(r => r.item.type === "stop").length;
        const open = !days.length || folders.isOpen(day);
        return (
          <section key={day || "none"} data-drop={`day:${day}`} className={`${days.length ? "folder" : ""}${over === `day:${day}` ? " folder-over" : ""}`}>
            {days.length > 0 && (
              <button type="button" className="folder-head" aria-expanded={open} onClick={() => folders.toggle(day)}>
                <span className={`folder-chev${open ? " on" : ""}`}><Icon name="chevron" size={16} /></span>
                <span className="folder-title">
                  <b>{day ? fmtDay(day) : "No day yet"}</b>
                  {day && <span>{range.includes(day) ? `Day ${range.indexOf(day) + 1}` : "Outside the trip dates"}</span>}
                </span>
                <span className="folder-sum">
                  {plan.warn.length > 0 && <span title={plan.warn.join(" ")}>⚠️ </span>}
                  {count} stop{count === 1 ? "" : "s"}{plan.km > 0 && <><br />{fmtMiles(plan.km)} · {fmtMinutes(plan.minutes)}</>}
                </span>
              </button>
            )}
            {open && (
              <>
                {plan.warn.map(w => <p key={w} className="day-warn">⚠️ {w}</p>)}
                {plan.rows.length === 0 && <p className="settings-hint folder-empty">{perms.planner ? "Nothing here yet. Drag a stop, plan or idea in." : "Nothing planned yet."}</p>}
                <ol className="stop-list">
                  {plan.rows.map((r, n) => (r.item.type === "stop" ? stopRow(r, r.item.stop, r.item.index, n === plan.rows.findIndex(x => x.item.type === "stop")) : eventRow(r, r.item.event)))}
                </ol>
                {perms.planner && plan.last && plan.last.kind !== "end" && <div className="leg leg-end"><AddHere after={plan.last} day={plan.last.day} onAdded={onSelect} label={`Add a stop after ${plan.last.name}`} /></div>}
                {perms.planner && day && siteOn(trip, "timeline") && <button type="button" className="btn btn-ghost btn-sm folder-add" onClick={() => setEditEvent({ day })}><Icon name="plus" size={13} /> Add a plan</button>}
              </>
            )}
          </section>
        );
      })}

      {perms.member && ideas.length > 0 && (
        <section className="folder folder-ideas">
          <button type="button" className="folder-head" aria-expanded={folders.isOpen(IDEAS)} onClick={() => folders.toggle(IDEAS)}>
            <span className={`folder-chev${folders.isOpen(IDEAS) ? " on" : ""}`}><Icon name="chevron" size={16} /></span>
            <span className="folder-title"><b>💡 Ideas</b>{perms.planner && <span>Drag one into a day to add it to the route</span>}</span>
            <span className="folder-sum">{ideas.length}</span>
          </button>
          {folders.isOpen(IDEAS) && (
            <ol className="stop-list">
              {ideas.map(i => (
                <li key={i.id}>
                  <div className={`stop-row${dragging?.kind === "idea" && dragging.id === i.id ? " is-dragged" : ""}`}>
                    <button type="button" className="stop-main" onClick={() => setEditIdea(i)} title="Edit this idea">
                      <span className="plan-dot">{kindOf(i.kind).emoji}</span>
                      <span className="stop-text"><span className="stop-name">{i.title}</span>
                        <span className="stop-sub"><span className="mini-chip">▲ {i.votes.length}</span>{i.lat == null && <span className="stop-addr">Tap to give it a place</span>}</span></span>
                    </button>
                    {i.lat != null && grip({ kind: "idea", id: i.id, label: `💡 ${i.title}` })}
                  </div>
                </li>
              ))}
            </ol>
          )}
        </section>
      )}

      {ghost}
      {editing && <StopEditor stop={editing} onClose={() => setEditing(null)} />}
      {editEvent && <EventEditor item={editEvent} days={days} onClose={() => setEditEvent(null)} />}
      {editIdea && <IdeaEditor idea={editIdea} onClose={() => setEditIdea(null)} />}
    </div>
  );
}
