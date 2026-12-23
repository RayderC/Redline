import { test } from "node:test";
import assert from "node:assert/strict";
import { convoy, leaderboard, lineBetween, rangeChecks, rangeKm } from "../lib/extras.ts";

const car = (id, o = {}) => ({ id, name: `c${id}`, model: "", emoji: "🚗", color: "#fff", fuel: "gas", economy: 10, seats: 5, tank: 0, driver_id: null, created_by: null, ...o });
const stop = (id, lat, kind = "stop") => ({ id, position: id, name: `s${id}`, kind, lat, lng: -79, address: "", day: null, arrive_time: "", depart_time: "", nights: 0, notes: "", url: "" });
// A straight road north along -79, one point every ~1.1 km.
const line = Array.from({ length: 301 }, (_, i) => [43 + i * 0.01, -79]);
const stops = [stop(1, 43, "start"), stop(2, 44), stop(3, 45, "fuel"), stop(4, 46, "end")];
const route = { line, legs: [{ km: 111, minutes: 90 }, { km: 111, minutes: 90 }, { km: 111, minutes: 90 }], km: 333, minutes: 270, straight: false };

test("range: a full tank, less a reserve", () => {
  assert.equal(rangeKm(car(1, { tank: 50, economy: 10 })), 425);
  assert.equal(rangeKm(car(1)), 0); // tank not set
});

test("range: flags only stretches between gas stops that are too long", () => {
  const [small, big, unset] = rangeChecks([car(1, { tank: 20 }), car(2, { tank: 60 }), car(3)], stops, route);
  assert.deepEqual(small.long, [{ from: 0, to: 2, km: 222 }]); // 170 km range: start to the gas stop is 222 km
  assert.equal(big.long.length, 0);
  assert.equal(unset.long.length, 0);
  const part = lineBetween(line, stops, 0, 2);
  assert.ok(Math.abs(part[0][0] - 43) < 0.01 && Math.abs(part.at(-1)[0] - 45) < 0.01);
});

test("convoy: order, next stop and the gap between cars", () => {
  const members = [{ user_id: 1, name: "a", role: "member", car_id: 1 }, { user_id: 2, name: "b", role: "member", car_id: 2 }];
  const locs = [
    { user_id: 1, lat: 43.5, lng: -79, accuracy: 5, heading: null, speed: null, at: "2027-07-02T10:00:00Z" },
    { user_id: 2, lat: 44.2, lng: -79, accuracy: 5, heading: null, speed: null, at: "2027-07-02T10:00:00Z" },
  ];
  const c = convoy([car(1), car(2)], members, locs, stops, route);
  assert.equal(c[0].car_id, 2);                       // further along leads
  assert.equal(c[0].next, 2);                         // past stop 2 (index 1), heading for the gas stop
  assert.ok(Math.abs(c[1].gapKm - 77.4) < 1, String(c[1].gapKm));
  assert.equal(c[1].next, 1);
  assert.ok(Math.abs(c[1].toNextMin - 45) < 2);       // 55 km at 111 km / 90 min
});

test("leaderboard: one row per car, and who leads each column", () => {
  const members = [{ user_id: 1, name: "a", role: "member", car_id: 1 }, { user_id: 2, name: "b", role: "member", car_id: 1 }, { user_id: 3, name: "c", role: "member", car_id: 2 }];
  const arrivals = [
    { stop_id: 2, car_id: 1, at: "2027-07-02T10:00:00Z" }, { stop_id: 2, car_id: 2, at: "2027-07-02T10:05:00Z" },
    { stop_id: 3, car_id: 2, at: "2027-07-02T12:00:00Z" }, { stop_id: 3, car_id: 1, at: "2027-07-02T12:01:00Z" },
    { stop_id: 4, car_id: 2, at: "2027-07-02T14:00:00Z" },
  ];
  const b = leaderboard([car(1, { economy: 12, top_speed: 31 }), car(2, { economy: 7, top_speed: 33 }), car(3)], members, arrivals, 333, { fuel_price: 1, diesel_price: 1 });
  assert.deepEqual(b.rows.map(r => [r.car_id, r.first, r.speed, r.people]), [[2, 2, 33, 1], [1, 1, 31, 2], [3, 0, 0, 0]]);
  assert.deepEqual(b.best, { first: [2], speed: [2], economy: [2], people: [1], cost: [2] });
  assert.equal(b.firsts.length, 3);
});

test("leaderboard: no trophies when every car is level, shared ones when some are", () => {
  const p = { fuel_price: 1, diesel_price: 1 };
  assert.deepEqual(leaderboard([car(1), car(2)], [], [], 333, p).best, { first: [], speed: [], economy: [], people: [], cost: [] });
  assert.deepEqual(leaderboard([car(1), car(2), car(3, { economy: 20 })], [], [], 333, p).best.cost, [1, 2]);
  assert.deepEqual(leaderboard([], [], [], 0, p).rows, []);
});
