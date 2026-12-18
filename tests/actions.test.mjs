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
