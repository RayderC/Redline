import { test, before } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "redline-test-"));
process.env.DATABASE_PATH = path.join(dir, "test.db");

let db, trips, actions, T, admin, friend, joe;
before(async () => {
  db = (await import("../lib/db.ts")).default;
  trips = await import("../lib/trips.ts");
  actions = await import("../lib/actions.ts");
  const add = (name, isAdmin = 0) => Number(db.prepare("INSERT INTO users (username, display_name, password, is_admin) VALUES (?, ?, 'x', ?)").run(name, name, isAdmin).lastInsertRowid);
  admin = { id: add("rayder", 1), isAdmin: true };
  friend = { id: add("friend") };
  joe = { id: add("joe") };
  T = trips.ensureTrip();
  trips.joinCurrentTrip(friend.id, "planner");
  trips.joinCurrentTrip(joe.id);
});

const run = (who, action, body = {}) => actions.runAction(T, who, action, body);
const refused = (fn, status = 403) => assert.throws(fn, e => e instanceof actions.ActionError && e.status === status);

test("admins and planners build the route; members can't", () => {
  const a = run(admin, "stop.add", { name: "Home", lat: 43.65, lng: -79.38, kind: "start" }).id;
  const b = run(friend, "stop.add", { name: "Algonquin", lat: 45.55, lng: -78.6, kind: "campsite" }).id;
  refused(() => run(joe, "stop.add", { name: "Nope", lat: 1, lng: 1 }));
  refused(() => run(joe, "stop.update", { id: a, name: "x" }));
  run(admin, "stop.add", { name: "Finish", lat: 43.6, lng: -79.4, kind: "end" });
  // A new stop goes before the finish.
  const c = run(friend, "stop.add", { name: "Lunch", lat: 44.5, lng: -79, kind: "food" }).id;
  const order = db.prepare("SELECT id FROM stops WHERE trip_id = ? ORDER BY position").all(T.id).map(r => r.id);
  assert.deepEqual(order.slice(0, 3), [a, b, c]);
  run(friend, "stop.reorder", { ids: [order[0], c, b, order[3]] });
  const loaded = trips.loadTrip(T, joe);
  assert.deepEqual(loaded.stops.map(s => s.name), ["Home", "Lunch", "Algonquin", "Finish"]);
});

test("bad input is refused with a message", () => {
  assert.throws(() => run(admin, "stop.add", { name: "", lat: 1, lng: 1 }), /can't be empty/);
  assert.throws(() => run(admin, "stop.add", { name: "x", lat: 200, lng: 1 }), /Latitude/);
  assert.throws(() => run(admin, "trip.update", { start_date: "next week" }), /isn't a date/);
});

test("members manage their own car and pick seats; others can't edit it", () => {
  const car = run(joe, "car.add", { name: "Joe's Civic", economy: 7, seats: 2, color: "#22d3ee" }).id;
  assert.equal(trips.membership(T.id, joe.id).car_id, car);
  const sam = { id: Number(db.prepare("INSERT INTO users (username, password) VALUES ('sam','x')").run().lastInsertRowid) };
  refused(() => run(sam, "car.join", { car_id: car }));
  run(joe, "car.update", { id: car, name: "The Civic" });
  run(admin, "car.join", { car_id: car });
  // Two seats: Joe (driver) and the admin. Full now.
  assert.throws(() => run(friend, "car.join", { car_id: car }), /full/);
  const other = run(admin, "car.add", { name: "Truck", economy: 13 }).id;
  refused(() => run(joe, "car.update", { id: other, name: "mine now" }));
});

test("costs: members add what they paid, not for others; planners can", () => {
  const id = run(joe, "cost.add", { title: "Firewood", amount: 12 }).id;
  refused(() => run(joe, "cost.add", { title: "x", amount: 5, paid_by: friend.id }));
  run(friend, "cost.add", { title: "Site", amount: 40, paid_by: joe.id });
  const kim = { id: Number(db.prepare("INSERT INTO users (username, password) VALUES ('kim','x')").run().lastInsertRowid) };
  trips.joinCurrentTrip(kim.id);
  refused(() => run(kim, "cost.delete", { id }));
  run(joe, "cost.update", { id, amount: 15, shares: [joe.id, friend.id] });
  const s = trips.loadTrip(T, joe);
  const c = s.costs.find(x => x.id === id);
  assert.equal(c.amount, 15);
  assert.deepEqual(c.shares.sort(), [joe.id, friend.id].sort());
});

test("lists: anyone ticks shared items; personal lists are private", () => {
  const shared = run(friend, "list.add", { title: "Gear", items: ["Tent", "Stove"] }).id;
  const mine = run(joe, "list.add", { title: "Joe's", personal: true, items: ["Socks"] }).id;
  const item = db.prepare("SELECT id FROM list_items WHERE list_id = ? ORDER BY position").get(shared).id;
  run(joe, "item.toggle", { id: item, done: true });
  assert.equal(db.prepare("SELECT done_by FROM list_items WHERE id = ?").get(item).done_by, joe.id);
  refused(() => run(friend, "item.add", { list_id: mine, text: "sneaky" }));
  assert.ok(!trips.loadTrip(T, friend).lists.some(l => l.id === mine));
  assert.ok(trips.loadTrip(T, joe).lists.some(l => l.id === mine));
});

test("ideas: vote, then a planner puts one on the route", () => {
  const id = run(joe, "idea.add", { title: "Waterfall", lat: 45, lng: -78.9 }).id;
  run(friend, "idea.vote", { id, on: true });
  assert.equal(trips.loadTrip(T, joe).ideas.find(i => i.id === id).votes.length, 2);
  refused(() => run(joe, "idea.promote", { id }));
  const before = trips.loadTrip(T, joe).stops.length;
  run(friend, "idea.promote", { id });
  assert.equal(trips.loadTrip(T, joe).stops.length, before + 1);
  assert.throws(() => run(friend, "idea.promote", { id }), /already/);
});

test("bookings are planners-only, and the public sees none of the private parts", () => {
  refused(() => run(joe, "booking.add", { title: "Site 12" }));
  run(friend, "booking.add", { title: "Site 12", confirmation: "ABC123", check_in: "2027-07-01" });
  const pub = trips.loadTrip(T, null);
  assert.equal(pub.perms.member, false);
  assert.equal(pub.bookings.length, 0);
  assert.equal(pub.costs.length, 0);
  assert.equal(pub.lists.length, 0);
  assert.equal(pub.ideas.length, 0);
  assert.ok(pub.members.every(m => m.username === undefined));
  assert.ok(pub.stops.length > 0);
  assert.ok(trips.canView(null, T));
  db.prepare("UPDATE trips SET is_public = 0 WHERE id = ?").run(T.id);
  assert.equal(trips.canView(null, trips.tripById(T.id)), false);
  db.prepare("UPDATE trips SET is_public = 1 WHERE id = ?").run(T.id);
});

test("live location only while sharing is on, and never public", () => {
  assert.throws(() => run(joe, "location.set", { lat: 45, lng: -79 }), /Turn on/);
  run(joe, "location.share", { on: true });
  run(joe, "location.set", { lat: 45, lng: -79, speed: 20 });
  assert.equal(trips.loadTrip(T, friend).locations.length, 1);
  assert.equal(trips.loadTrip(T, null).locations.length, 0);
  run(joe, "location.share", { on: false });
  assert.equal(trips.loadTrip(T, friend).locations.length, 0);
});

test("people who aren't on the trip can't change anything", () => {
  const stranger = { id: Number(db.prepare("INSERT INTO users (username, password) VALUES ('stranger','x')").run().lastInsertRowid) };
  refused(() => run(stranger, "idea.add", { title: "hi" }));
});

test("cars: only the owner, the driver or an admin can change one; planners can't", () => {
  const car = run(joe, "car.add", { name: "Joe's other", economy: 9 }).id;
  refused(() => run(friend, "car.update", { id: car, name: "Planner's now" }));
  refused(() => run(friend, "car.delete", { id: car }));
  refused(() => run(friend, "car.join", { user_id: joe.id, car_id: null }));
  run(admin, "car.update", { id: car, color: "#22c55e" });
  run(admin, "car.join", { user_id: friend.id, car_id: car });
  // A rider can take the wheel of a car with no driver, and nothing else.
  refused(() => run(friend, "car.update", { id: car, driver_id: friend.id }));
  run(joe, "car.update", { id: car, driver_id: null });
  refused(() => run(friend, "car.update", { id: car, driver_id: friend.id, name: "Mine" }));
  run(friend, "car.update", { id: car, driver_id: friend.id });
});

test("dropping a stop in a day sets the day and the driving order", () => {
  db.prepare("DELETE FROM stops WHERE trip_id = ?").run(T.id);
  const add = (name, day, kind = "stop") => run(admin, "stop.add", { name, day, kind, lat: 44, lng: -79 }).id;
  const names = () => trips.loadTrip(T, joe).stops.map(s => s.name).join(" ");
  add("Home", null, "start");
  const a = add("A", "2027-07-01"), b = add("B", "2027-07-02"), c = add("C", "2027-07-03");
  add("End", null, "end");
  run(friend, "stop.place", { id: c, day: "2027-07-01" });
  assert.equal(names(), "Home A C B End");
  run(friend, "stop.place", { id: b, day: "2027-07-01", before_id: a });
  assert.equal(names(), "Home B A C End");
  run(friend, "stop.place", { id: b, day: "2027-07-01", after_id: c });
  assert.equal(names(), "Home A C B End");
  run(friend, "stop.place", { id: a, day: "2027-07-04" });       // an empty day at the end, before the finish
  assert.equal(names(), "Home C B A End");
  run(friend, "stop.place", { id: a, day: "2027-06-30" });       // an empty day before the rest, after the start
  assert.equal(names(), "Home A C B End");
  run(friend, "stop.update", { id: c, day: "2027-07-02", name: "C" });  // out of place now, so it moves
  assert.equal(names(), "Home A B C End");
  run(friend, "stop.update", { id: b, day: "2027-06-30" });      // already fits, so it stays
  assert.equal(names(), "Home A B C End");
  run(friend, "stop.place", { id: c, day: null });
  assert.equal(trips.loadTrip(T, joe).stops.find(s => s.id === c).day, null);
  refused(() => run(joe, "stop.place", { id: a, day: null }));
  const idea = run(joe, "idea.add", { title: "Falls", lat: 45, lng: -79 }).id;
  run(friend, "idea.promote", { id: idea, day: "2027-06-30", after_id: a });
  assert.equal(names(), "Home A Falls B C End");
});

test("anyone on the trip can edit an idea; deleting stays with its owner and planners", () => {
  const id = run(admin, "idea.add", { title: "Lake" }).id;
  run(joe, "idea.update", { id, title: "Lake swim" });
  assert.equal(trips.loadTrip(T, joe).ideas.find(i => i.id === id).title, "Lake swim");
  refused(() => run(joe, "idea.delete", { id }));
});

test("group radio: Spotify links only, members only", () => {
  assert.throws(() => run(joe, "jam.set", { url: "https://evil.example/open.spotify.com" }), /Spotify link/);
  assert.throws(() => run(joe, "jam.set", { url: "javascript:alert(1)" }), /Spotify link/);
  run(joe, "jam.set", { url: "Join my Jam! https://spotify.link/AbC123?x=1" });
  const cur = trips.tripById(T.id);
  assert.equal(trips.loadTrip(cur, joe).trip.jam_url, "https://spotify.link/AbC123?x=1");
  assert.equal(trips.loadTrip(cur, null).trip.jam_url, undefined);
  run(friend, "jam.end");
  assert.equal(trips.tripById(T.id).jam_url, "");
});

test("top speed: the fastest good reading per car, never public", () => {
  const car = run(joe, "car.add", { name: "Quick", economy: 9 }).id;
  run(joe, "location.share", { on: true });
  const go = (speed, accuracy = 8) => run(joe, "location.set", { lat: 10, lng: 10, speed, accuracy });
  go(30); go(25); go(60, 400); go(500);
  assert.equal(trips.loadTrip(T, joe).cars.find(c => c.id === car).top_speed, 30);
  assert.equal(trips.loadTrip(T, null).cars.find(c => c.id === car).top_speed, undefined);
  run(joe, "location.share", { on: false });
});

test("a message says who it reached, and tries again when the push service is busy", async () => {
  const wp = (await import("web-push"));
  const push = await import("../lib/push.ts");
  assert.ok(wp);
  const { report } = actions.act(T, admin, "trip.announce", { text: "Leaving!" });
  const r = await report;
  assert.deepEqual(r.reached, []);
  assert.ok(r.missed.length >= 2 && r.missed.every(m => m.why === "off"));
  // A device whose service can't be reached: reported as failed, not dropped.
  const crypto = await import("node:crypto");
  const ecdh = crypto.createECDH("prime256v1"); ecdh.generateKeys();
  db.prepare("INSERT INTO push_subscriptions (endpoint, user_id, p256dh, auth) VALUES ('https://127.0.0.1:9/x', ?, ?, ?)").run(joe.id, ecdh.getPublicKey("base64url"), crypto.randomBytes(16).toString("base64url"));
  const t = Date.now();
  const r2 = await push.notifyTripReport(T.id, "trip", { title: "x", body: "y" }, admin.id);
  assert.equal(r2.missed.find(m => m.name === "joe").why, "failed");
  assert.ok(Date.now() - t >= 3900, "it tried again");
  db.prepare("UPDATE users SET notify_trip = 0 WHERE id = ?").run(joe.id);
  assert.equal((await push.notifyTripReport(T.id, "trip", { title: "x", body: "y" }, admin.id)).missed.find(m => m.name === "joe").why, "muted");
});

test("OwnTracks: a secret link per person, only while sharing, in the order positions were taken", async () => {
  const tr = await import("../lib/tracker.ts");
  const key = tr.newTracker(joe.id).key;
  const now = Date.now(), sec = Math.floor(now / 1000);
  const at = (lat, ago, o = {}) => ({ _type: "location", lat, lon: 20, tst: sec - ago, vel: 90, acc: 10, cog: 180, ...o });
  const loc = () => trips.loadTrip(T, joe).locations.find(l => l.user_id === joe.id);
  assert.equal(tr.trackerPoint("x".repeat(32), at(1, 0)), false);
  assert.equal(tr.trackerPoint("", at(1, 0)), false);
  run(joe, "location.share", { on: false });
  assert.equal(tr.trackerPoint(key, at(10, 0)), true);      // accepted, so the app doesn't pile them up, but not kept
  assert.equal(loc(), undefined);
  assert.ok(tr.trackerOf(joe.id).lastAt);
  run(joe, "location.share", { on: true });
  tr.trackerPoint(key, at(11, 60));
  assert.equal(loc().lat, 11);
  assert.equal(loc().speed, 25);                             // 90 km/h
  tr.trackerPoint(key, at(9, 600));                          // saved up earlier, arrives late
  tr.trackerPoint(key, at(8, 5 * 3600));
  assert.equal(loc().lat, 11);
  for (const junk of [null, "", [], { _type: "lwt" }, at("1", 0), at(500, 0), at(12, 0, { lon: null })]) assert.equal(tr.trackerPoint(key, junk), true);
  assert.equal(loc().lat, 11);
  tr.trackerPoint(key, at(12, -9999, { vel: -1, acc: -1, cog: 999 }));  // a phone clock that's ahead, odd extras
  assert.equal(loc().lat, 12);
  assert.ok(Date.parse(loc().at) <= Date.now());
  // The time can't be set from an ordinary request.
  assert.throws(() => run(sam2(), "location.set", { lat: 1, lng: 1, at: "2020-01-01" }));
  // Arriving counts from when they were there.
  const stop = run(admin, "stop.add", { name: "Far", lat: -30, lng: 20 }).id;
  tr.trackerPoint(key, at(-30, 1800));
  const a = trips.loadTrip(T, joe).arrivals.find(x => x.stop_id === stop);
  assert.ok(Math.abs(now - 1800_000 - Date.parse(a.at)) < 2000);
  // A new link ends the old one; a disabled account's stops working.
  const key2 = tr.newTracker(joe.id).key;
  assert.equal(tr.trackerPoint(key, at(1, 0)), false);
  db.prepare("UPDATE users SET disabled = 1 WHERE id = ?").run(joe.id);
  assert.equal(tr.trackerPoint(key2, at(1, 0)), false);
  db.prepare("UPDATE users SET disabled = 0 WHERE id = ?").run(joe.id);
  const cfg = JSON.parse(Buffer.from(decodeURIComponent(tr.trackerSetupLink("https://x.test/api/track/k", "joe").split("inline=")[1]), "base64").toString());
  assert.equal(cfg._type, "configuration"); assert.equal(cfg.mode, 3); assert.equal(cfg.monitoring, 2); assert.equal(cfg.url, "https://x.test/api/track/k");
  assert.ok(!JSON.stringify(trips.loadTrip(T, admin)).includes(key2), "links aren't in what others load");
});
const sam2 = () => ({ id: db.prepare("SELECT id FROM users WHERE username = 'friend'").get().id });

test("cars: an owner apart from the driver, a drawing and any color", async () => {
  const car = run(joe, "car.add", { name: "Joe's Charger", icon: "charger", color: "#123ABC", rims: "#d4a24c" }).id;
  const row = () => db.prepare("SELECT * FROM cars WHERE id = ?").get(car);
  assert.deepEqual([row().icon, row().color, row().rims, row().owner_id, row().driver_id], ["charger", "#123abc", "#d4a24c", joe.id, joe.id]);
  assert.throws(() => run(joe, "car.update", { id: car, icon: "<svg>" }), /choices/);
  assert.throws(() => run(joe, "car.update", { id: car, rims: "red" }), /color/);
  // Someone else drives: it's still Joe's. The driver can fix details, but not take it or remove it.
  run(joe, "car.update", { id: car, driver_id: friend.id });
  assert.equal(row().owner_id, joe.id);
  run(friend, "car.update", { id: car, model: "2020 R/T", owner_id: joe.id });
  refused(() => run(friend, "car.update", { id: car, owner_id: friend.id }));
  refused(() => run(friend, "car.delete", { id: car }));
  // Only an admin adds a car for someone else. It's theirs, and they're in it.
  refused(() => run(friend, "car.add", { name: "Joe's M3", owner_id: joe.id }));
  const m3 = run(admin, "car.add", { name: "Joe's M3", icon: "m3", owner_id: joe.id }).id;
  assert.equal(db.prepare("SELECT owner_id FROM cars WHERE id = ?").get(m3).owner_id, joe.id);
  assert.equal(trips.membership(T.id, joe.id).car_id, m3);
  run(joe, "car.update", { id: car, owner_id: friend.id });
  refused(() => run(joe, "car.update", { id: car, name: "Still mine" }));
  const { CAR_ICONS, carSvg } = await import("../lib/carIcons.ts");
  assert.equal(new Set(CAR_ICONS.map(c => c.id)).size, CAR_ICONS.length);
  for (const c of CAR_ICONS) assert.doesNotMatch(carSvg({ icon: c.id, color: '"><script>', rims: "x" }), /script|undefined|NaN|@c/);
});

test("site switches: hidden and refused for everyone but admins, and back with nothing lost", async () => {
  const { setSiteOff, siteOff } = await import("../lib/features.ts");
  const { SITE_FEATURES } = await import("../lib/types.ts");
  const see = who => trips.loadTrip(trips.tripById(T.id), who);
  run(joe, "cost.add", { title: "Ice", amount: 4 });
  const before = see(joe);
  assert.ok(before.costs.length && before.ideas.length && before.lists.length);
  setSiteOff(["costs", "ideas", "lists", "bookings", "timeline", "board", "location", "photos", "radio", "trips", "nonsense"]);
  assert.ok(!siteOff().includes("nonsense"));
  const now = see(joe);
  for (const k of ["costs", "ideas", "lists", "bookings", "events", "arrivals", "locations", "photos"]) assert.equal(now[k].length, 0, k);
  assert.equal(now.trip.jam_url, undefined);
  assert.equal(now.trip.site_hidden, undefined);
  assert.equal(see(admin).costs.length, before.costs.length);
  assert.equal(see(admin).trip.site_off, "");
  refused(() => run(joe, "cost.add", { title: "Ice", amount: 4 }));
  refused(() => run(friend, "event.add", { day: "2026-08-01", title: "x" }));
  refused(() => run(joe, "location.share", { on: true }));
  run(joe, "location.share", { on: false });   // turning your own off always works
  run(admin, "cost.add", { title: "Admin's", amount: 1 });
  // Past trips: closed to others, open to admins.
  const old = trips.tripById(Number(db.prepare("INSERT INTO trips (name, status, is_public) VALUES ('Old one', 'past', 1)").run().lastInsertRowid));
  assert.equal(trips.canView(joe, old), false);
  assert.equal(trips.canView(admin, old), true);
  assert.deepEqual(trips.listTrips(joe).map(t => t.id), [T.id]);
  setSiteOff([]);
  assert.equal(trips.canView(joe, old), true);
  assert.equal(see(joe).costs.length, before.costs.length + 1);
  // A planner saving the trip's own extras doesn't pick up the site's switches.
  assert.equal(new Set(SITE_FEATURES.map(f => f.id)).size, SITE_FEATURES.length);
  assert.equal(trips.tripById(T.id).site_off, undefined);
});

test("notifications turned off reach admins only, and the sender is told why", async () => {
  const { setSiteOff } = await import("../lib/features.ts");
  const { notifyTripReport } = await import("../lib/push.ts");
  setSiteOff(["notify"]);
  refused(() => run(friend, "trip.announce", { text: "hi" }));
  const r = await notifyTripReport(T.id, "trip", { title: "x", body: "y" }, admin.id);
  assert.ok(r.missed.length && r.missed.every(m => m.why === "site"));
  setSiteOff(["notify_plan"]);
  const r2 = await notifyTripReport(T.id, "trip", { title: "x", body: "y" }, admin.id);
  assert.ok(r2.missed.every(m => m.why !== "site"));
  setSiteOff([]);
});

test("a stop's number can be set from its edit window", () => {
  const ids = () => db.prepare("SELECT id FROM stops WHERE trip_id = ? ORDER BY position, id").all(T.id).map(r => r.id);
  for (const n of ["N1", "N2", "N3"]) run(admin, "stop.add", { name: n, lat: 40, lng: -80 });
  const was = ids(), id = was.at(-1);
  run(friend, "stop.update", { id, number: 2, day: null });
  assert.equal(ids().indexOf(id), 1);
  assert.deepEqual(ids().filter(x => x !== id), was.filter(x => x !== id));
  run(friend, "stop.update", { id, number: was.length });
  assert.deepEqual(ids(), was);
  for (const number of [0, was.length + 1, 1.5]) assert.throws(() => run(admin, "stop.update", { id, number }), actions.ActionError);
  refused(() => run(joe, "stop.update", { id, number: 1 }));
  assert.deepEqual(ids(), was);
});

test("activities: sights and activities by themselves, other stops when a planner says so", async () => {
  const { isFun } = await import("../lib/types.ts");
  const add = kind => run(admin, "stop.add", { name: `fun ${kind}`, lat: 40, lng: -80, kind }).id;
  const fun = id => isFun(trips.loadTrip(T, joe).stops.find(s => s.id === id));
  const sight = add("sight"), activity = add("activity"), camp = add("campsite");
  assert.deepEqual([sight, activity, camp].map(fun), [true, true, false]);
  run(friend, "stop.update", { id: camp, fun: true });
  run(friend, "stop.update", { id: sight, fun: false });
  assert.deepEqual([sight, activity, camp].map(fun), [false, true, true]);
  // Changing something else leaves the choice alone.
  run(friend, "stop.update", { id: camp, notes: "beach" });
  assert.equal(fun(camp), true);
  run(friend, "stop.update", { id: sight, fun: null });
  assert.equal(fun(sight), true);
  refused(() => run(joe, "stop.update", { id: camp, fun: false }));
});
