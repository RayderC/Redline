import { test } from "node:test";
import assert from "node:assert/strict";
import { planDay, toHm, tripDays } from "../lib/plan.ts";
import { fewestFills, nextFill, pickStation, routeAlong, thirstiest } from "../lib/extras.ts";
import { fmtTime } from "../lib/calc.ts";

const D1 = "2027-07-01", D2 = "2027-07-02";
const stop = (id, o = {}) => ({ id, position: id, name: `s${id}`, kind: "stop", lat: 43, lng: -79, address: "", day: D1, arrive_time: "", depart_time: "", nights: 0, notes: "", url: "", ...o });
const ev = (id, day, time, title = `e${id}`) => ({ id, day, time, title, notes: "", stop_id: null });
const leg = minutes => ({ km: minutes * 1.5, minutes });
const names = p => p.rows.map(r => (r.item.type === "stop" ? r.item.stop.name : r.item.event.title));

test("days: the trip's dates plus any used outside them", () => {
  assert.deepEqual(tripDays({ start_date: D1, end_date: D2 }, ["2027-07-05", D1, null]).days, [D1, D2, "2027-07-05"]);
});

test("a day: plans slot in, arrivals are worked out from the drive and a usual stay", () => {
  const stops = [stop(1, { kind: "start" }), stop(2, { kind: "food" }), stop(3, { arrive_time: "14:00" })];
  const p = planDay(D1, stops, [ev(1, D1, "08:00", "Leave"), ev(2, D1, "", "Swim")], [leg(120), leg(90)]);
  assert.deepEqual(names(p), ["s1", "Leave", "s2", "s3", "Swim"]);
  assert.equal(toHm(p.rows[2].at), "10:00");
  assert.equal(p.rows[2].est, true);
  assert.equal(p.rows[3].free, 90);     // 10:00 + 1 h lunch + 1.5 h drive = 12:30, so 90 min spare before 14:00
  assert.equal(p.minutes, 210);
  assert.deepEqual(p.warn, []);
});

test("a day that doesn't fit says so", () => {
  const stops = [stop(1, { depart_time: "09:00" }), stop(2, { arrive_time: "10:00" })];
  const p = planDay(D1, stops, [], [leg(150)]);
  assert.equal(p.rows[1].free, -90);
  assert.match(p.warn[0], /s2 about 1 h 30 min late/);
  const late = planDay(D1, [stop(1, { depart_time: "20:00" }), stop(2)], [], [leg(300)]);
  assert.match(late.warn[0], /past midnight/);
});

test("the morning after a night somewhere starts from its leaving time", () => {
  const stops = [stop(1, { kind: "campsite", nights: 1, arrive_time: "18:00", depart_time: "09:00" }), stop(2, { day: D2 })];
  assert.deepEqual(planDay(D1, stops, [], [leg(60)]).warn, []);
  assert.equal(toHm(planDay(D2, stops, [], [leg(60)]).rows[0].at), "10:00");
});

test("times read like a US clock", () => {
  assert.equal(fmtTime("00:05"), "12:05 AM");
  assert.equal(fmtTime("12:00"), "12:00 PM");
  assert.equal(fmtTime("19:30"), "7:30 PM");
});

test("fill-ups: the fewest, and any spot in the window keeps it that way", () => {
  assert.equal(fewestFills(400, 400), 0);
  assert.equal(fewestFills(401, 400), 1);
  assert.equal(fewestFills(1200, 400), 2);
  assert.equal(fewestFills(1000, 0), 0);
  for (const [total, range] of [[1000, 400], [2345, 410], [805, 400]]) {
    for (const end of ["lo", "hi"]) {
      let at = 0, n = 0;
      for (let f; (f = nextFill(total, at, range)); at = f[end]) { assert.ok(f.lo <= f.hi && f.hi - at <= range); n++; assert.ok(n < 50); }
      assert.equal(n, fewestFills(total, range), `${total}/${range} ${end}`);
    }
  }
});

test("fill-ups: planned for the shortest-range car, at a station near the road", () => {
  const car = (id, tank) => ({ id, tank, economy: 10 });
  assert.equal(thirstiest([car(1, 60), car(2, 40), car(3, 0)]).car.id, 2);
  assert.equal(thirstiest([car(3, 0)]), null);
  const line = Array.from({ length: 301 }, (_, i) => [43 + i * 0.01, -79]);
  const along = routeAlong({ line, km: 350 });
  assert.ok(Math.abs(along.at(-1) - 350) < 0.01);
  const at = (id, lat, off = 0) => ({ id, lat, lng: -79 + off });
  const f = nextFill(350, 0, 200);      // window 150 to 200 km
  assert.equal(pickStation([at("early", 43.5), at("off", 44.6, 0.03), at("road", 44.4), at("past", 45.5)], line, along, f, 0).find.id, "road");
  assert.equal(pickStation([at("early", 43.5), at("later", 43.9)], line, along, f, 0).find.id, "later");
  assert.equal(pickStation([], line, along, f, 0), null);
});
