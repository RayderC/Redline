// Notifications on this device, in the browser: turning them on, and keeping them on.

/** Set once someone turns notifications on here, so a lost registration can be put back without asking. */
const WANTED = "redline-push";
export const wantsPush = () => { try { return localStorage.getItem(WANTED) === "1"; } catch { return false; } };
export const setWantsPush = (on: boolean) => { try { if (on) localStorage.setItem(WANTED, "1"); else localStorage.removeItem(WANTED); } catch { /* private mode */ } };

export const pushSupported = () => "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
/** An iPhone or iPad only gets notifications from the Home Screen app. */
export const needsHomeScreen = () => /iPhone|iPad|iPod/.test(navigator.userAgent)
  && !(window.matchMedia("(display-mode: standalone)").matches || (navigator as unknown as { standalone?: boolean }).standalone === true);

const toBytes = (b64: string) => {
  const s = atob((b64 + "=".repeat((4 - (b64.length % 4)) % 4)).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(s, c => c.charCodeAt(0));
};
const sameKey = (a: ArrayBuffer | null | undefined, b: Uint8Array) => {
  if (!a) return true; // the browser doesn't say
  const x = new Uint8Array(a);
  return x.length === b.length && x.every((v, i) => v === b[i]);
};

/** Registers this device (again) with the browser's push service and with Redline. Permission must be given already. */
export async function subscribeHere(publicKey: string) {
  const reg = await navigator.serviceWorker.ready;
  const key = toBytes(publicKey);
  let sub = await reg.pushManager.getSubscription();
  // Made with an older key: the push service would refuse everything sent to it.
  if (sub && !sameKey(sub.options.applicationServerKey, key)) { await sub.unsubscribe(); sub = null; }
  sub ??= await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
  const r = await fetch("/api/push", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(sub.toJSON()) });
  if (!r.ok) throw new Error((await r.json().catch(() => ({}))).message || "That didn't work. Try again.");
  setWantsPush(true);
}

/**
 * Each time Redline opens: puts this device's registration back if the browser or the server lost it.
 * Returns whether notifications are on here.
 */
export async function keepPushOn(): Promise<boolean> {
  if (!pushSupported() || Notification.permission !== "granted") return false;
  const reg = await navigator.serviceWorker.ready;
  const had = await reg.pushManager.getSubscription();
  if (!had && !wantsPush()) return false;
  const r = await fetch("/api/push");
  if (!r.ok) return !!had;
  await subscribeHere((await r.json()).publicKey);
  return true;
}
