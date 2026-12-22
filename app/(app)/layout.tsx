"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { Fragment, Suspense, useEffect, useState } from "react";
import Icon from "@/app/components/Icon";
import LocationSharer from "@/app/components/LocationSharer";
import PushNudge from "@/app/components/PushNudge";
import { TripProvider, useTrip, type Me } from "@/app/components/TripContext";
import { siteConfig } from "@/lib/siteConfig";
import { featureOn, siteOn, type SiteFeature } from "@/lib/types";

type NavItem = { href: string; label: string; icon: string; show?: "member" | "signedIn" | "admin" | "timeline" | "photos"; feature?: SiteFeature };

const NAV: NavItem[] = [
  { href: "/", label: "Map & route", icon: "map" },
  { href: "/timeline", label: "Timeline", icon: "calendar", show: "timeline", feature: "timeline" },
  { href: "/activities", label: "Activities", icon: "star", feature: "activities" },
  { href: "/cars", label: "Cars", icon: "car" },
  { href: "/bookings", label: "Bookings", icon: "tent", show: "member", feature: "bookings" },
  { href: "/radio", label: "Group radio", icon: "music", show: "member", feature: "radio" },
  { href: "/costs", label: "Costs", icon: "money", show: "member", feature: "costs" },
  { href: "/lists", label: "Checklists", icon: "check", show: "member", feature: "lists" },
  { href: "/ideas", label: "Ideas", icon: "bulb", show: "member", feature: "ideas" },
  { href: "/recap", label: "Photos & recap", icon: "image", show: "photos", feature: "photos" },
  { href: "/trips", label: "All trips", icon: "layers", feature: "trips" },
  { href: "/settings", label: "Settings", icon: "settings", show: "signedIn" },
  { href: "/admin", label: "Admin", icon: "admin", show: "admin" },
];

function isActive(path: string, href: string) {
  if (href === "/") return path === "/";
  return path === href || path.startsWith(href + "/");
}

export default function AppLayout({ children }: { children: React.ReactNode }) {
  return <Suspense fallback={<div className="loading" style={{ minHeight: "100vh" }}>Loading…</div>}><Shell>{children}</Shell></Suspense>;
}

function Shell({ children }: { children: React.ReactNode }) {
  const [me, setMe] = useState<Me | undefined>(undefined);
  const params = useSearchParams();
  const tripParam = params?.get("trip") ?? "";

  useEffect(() => {
    fetch("/api/user").then(r => (r.ok ? r.json() : null)).then(u => {
      setMe(u?.id ? { id: u.id, username: u.username, isAdmin: !!u.isAdmin } : null);
    }).catch(() => setMe(null));
  }, []);

  if (me === undefined) return <div className="loading" style={{ minHeight: "100vh" }}>Loading…</div>;
  return (
    <TripProvider me={me} tripParam={tripParam}>
      <Frame>{children}</Frame>
    </TripProvider>
  );
}

/** The same shell as the other apps: a sidebar on big screens, a tab bar and a More menu on phones. */
function Frame({ children }: { children: React.ReactNode }) {
  const path = usePathname() ?? "/";
  const { me, state, tripParam, error } = useTrip();
  const [open, setOpen] = useState(false);
  useEffect(() => { setOpen(false); }, [path]);

  const perms = state?.perms;
  const q = tripParam ? `?trip=${tripParam}` : "";
  const isOff = (n: NavItem) => !!n.feature && !!state && !siteOn(state.trip, n.feature);
  const visible = (n: NavItem) => {
    if (isOff(n)) return false;
    if (n.show === "member") return !!perms?.member;
    if (n.show === "signedIn") return !!me;
    if (n.show === "admin") return !!me?.isAdmin;
    if (n.show === "photos") return !!state && featureOn(state.trip, "photos") && (!!perms?.member || !!state.trip.is_public);
    if (n.show === "timeline") return !!state && (!!state.trip.timeline_on || !!perms?.planner);
    return true;
  };
  const items = NAV.filter(visible);
  // Activities gets a spot in the phone's bar when one of the others isn't there; otherwise it's under More.
  const tabs = ["/", "/timeline", "/cars", "/recap", "/activities"].flatMap(h => items.filter(n => n.href === h)).slice(0, 4);
  // The trip you opened stays open while you move around, until you swap back.
  const href = (h: string) => `${h}${q}`;
  const here = NAV.find(n => isActive(path, n.href));
  const canJoin = !!state && siteOn(state.trip, "signup");

  // The menu shrinks to its icons on big screens; each device remembers.
  const [mini, setMini] = useState(() => { try { return localStorage.getItem("redline-side") === "mini"; } catch { return false; } });
  const flipMini = () => { try { localStorage.setItem("redline-side", mini ? "" : "mini"); } catch { /* private mode */ } setMini(!mini); };

  const [offline, setOffline] = useState(false);
  useEffect(() => {
    const update = () => setOffline(!navigator.onLine);
    update();
    window.addEventListener("online", update); window.addEventListener("offline", update);
    return () => { window.removeEventListener("online", update); window.removeEventListener("offline", update); };
  }, []);

  async function logout() {
    await fetch("/api/logout", { method: "POST" }).catch(() => {});
    // The saved (offline) copy of the plan goes too.
    navigator.serviceWorker?.controller?.postMessage("clear");
    window.location.replace("/");
  }

  const navItem = (n: NavItem) => (
    <Link key={n.href} href={href(n.href)} className={`sidebar-item ${isActive(path, n.href) ? "active" : ""}`} title={mini ? n.label : undefined}>
      <Icon name={n.icon} />
      <span className="side-label">{n.label}</span>
      {n.feature && (state?.trip.site_hidden ?? "").split(",").includes(n.feature) && <span className="side-off" title="Turned off in Admin: only admins see this">off</span>}
    </Link>
  );

  return (
    <div className={`dashboard-root app-shell${mini ? " side-mini" : ""}`}>
      {open && <div className="dash-backdrop" onClick={() => setOpen(false)} />}

      <aside className={`sidebar ${open ? "sidebar-open" : ""}`}>
        <div className="sidebar-logo-wrap">
          <Link href="/" className="sidebar-logo">{siteConfig.name}</Link>
          <button className="side-toggle" onClick={flipMini} aria-expanded={!mini} aria-label={mini ? "Open the menu" : "Shrink the menu"} title={mini ? "Open the menu" : "Shrink the menu"}><Icon name="chevron" size={16} /></button>
          <button className="sidebar-close" onClick={() => setOpen(false)} aria-label="Close">✕</button>
        </div>
        {state && <div className="sidebar-trip"><span className="sidebar-trip-label">{state.trip.status === "current" ? "Current trip" : "Past trip"}</span>{state.trip.name}</div>}
        <nav className="sidebar-nav">{items.map(navItem)}</nav>
        <div className="sidebar-footer">
          {me ? (
            <>
              <div className="sidebar-user">{state?.me?.name ?? me.username}{perms?.planner ? <span className="sidebar-tag">planner</span> : null}</div>
              <button className="sidebar-item" onClick={logout} title={mini ? "Sign out" : undefined}><Icon name="logout" /><span className="side-label">Sign out</span></button>
            </>
          ) : (
            <div className="flex gap-2 side-join" style={{ flexDirection: "column" }}>
              {canJoin && <Link className="btn btn-primary btn-sm" href="/signup">Join the trip</Link>}
              <Link className="btn btn-secondary btn-sm" href="/login">Sign in</Link>
            </div>
          )}
        </div>
      </aside>

      <main className="dashboard-main has-tabbar">
        {offline && <div className="offline-bar">📵 No connection. You&apos;re seeing the plan saved on this device; changes will need signal.</div>}
        {state && me && perms?.member && state.trip.status === "current" && siteOn(state.trip, "notify") && <PushNudge />}
        {!me && <div className="guest-bar">You&apos;re looking at the plan. {canJoin ? <><Link href="/signup">Make an account</Link> to join in, or <Link href="/login">sign in</Link>.</> : <Link href="/login">Sign in</Link>}</div>}
        {tripParam && state && state.trip.status !== "current" && <div className="guest-bar">You&apos;re looking at a past trip. <Link href="/">Back to the current trip</Link></div>}
        {error && !state ? <div className="empty-state"><p className="empty-title">{error}</p><p className="empty-desc"><Link href="/" className="text-link">Go to the current trip</Link></p></div>
          : !state ? <div className="loading">Loading the trip…</div>
          : here && isOff(here) ? <div className="empty-state"><p className="empty-title">{here.label} is turned off right now</p><p className="empty-desc"><Link href="/" className="text-link">Back to the map</Link></p></div>
          // A fresh page for each trip, so nothing from one is left on screen for another.
          : <Fragment key={state.trip.id}>{children}</Fragment>}
      </main>
      {state && me && <LocationSharer />}

      <nav className="tabbar" aria-label="Main">
        {tabs.map(t => (
          <Link key={t.href} href={href(t.href)} className={`tabbar-item ${isActive(path, t.href) ? "active" : ""}`} aria-current={isActive(path, t.href) ? "page" : undefined}>
            <Icon name={t.icon} size={20} />
            <span>{t.href === "/" ? "Map" : t.href === "/recap" ? "Photos" : t.label}</span>
          </Link>
        ))}
        <button className="tabbar-item" onClick={() => setOpen(true)}>
          <Icon name="menu" size={20} />
          <span>More</span>
        </button>
      </nav>
    </div>
  );
}
