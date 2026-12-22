import { test } from "node:test";
import assert from "node:assert/strict";
import { balances, carStats, daysBetween, fmtMiles, fmtMoney, l100ToMpg, mpgToL100, perGalToL, perLToGal, settleUp } from "../lib/calc.ts";

const trip = { fuel_price: 1.5, diesel_price: 2 };
const car = (id, o = {}) => ({ id, name: `c${id}`, model: "", emoji: "🚗", color: "#ffffff", fuel: "gas", economy: 10, seats: 5, driver_id: null, created_by: null, ...o });
const m = (user_id, car_id = null) => ({ user_id, name: `u${user_id}`, role: "member", car_id });

test("gas: gallons, cost and cost per person for every car over the whole route", () => {
  const [s] = carStats([car(1, { driver_id: 1 })], [m(1, 1), m(2, 1)], 500, trip);
  assert.equal(s.amount, 13.21);    // 500 km at 10 L/100 km = 50 L = 13.21 US gallons
  assert.equal(s.cost, 75);         // at 1.50/L
  assert.deepEqual(s.people, [1, 2]);
  assert.equal(s.perPerson, 37.5);
});

test("gas: diesel uses its own price; an empty car still has a cost", () => {
  const [d] = carStats([car(1, { fuel: "diesel", economy: 8 })], [], 100, trip);
  assert.equal(d.cost, 16);
  assert.equal(d.perPerson, 16);
});

test("driver counts once even if they also picked the car", () => {
  const [s] = carStats([car(1, { driver_id: 3 })], [m(3, 1)], 0, trip);
  assert.deepEqual(s.people, [3]);
});

test("splits: no share list means everyone; settle-up evens it out", () => {
  const costs = [
    { id: 1, title: "site", amount: 90, category: "camping", paid_by: 1, day: null, stop_id: null, created_by: 1, shares: [] },
    { id: 2, title: "food", amount: 30, category: "food", paid_by: 2, day: null, stop_id: null, created_by: 2, shares: [2, 3] },
  ];
  const b = balances(costs, [1, 2, 3]);
  const by = Object.fromEntries(b.map(x => [x.user_id, x]));
  assert.equal(by[1].net, 60);   // paid 90, owes 30
  assert.equal(by[2].net, -15);  // paid 30, owes 30 + 15
  assert.equal(by[3].net, -45);
  const t = settleUp(b);
  assert.equal(t.reduce((s, x) => s + x.amount, 0), 60);
  assert.ok(t.every(x => x.to === 1));
});

test("costs nobody paid don't count", () => {
  const b = balances([{ id: 1, title: "x", amount: 50, category: "other", paid_by: null, day: null, stop_id: null, created_by: 1, shares: [] }], [1, 2]);
  assert.ok(b.every(x => x.net === 0));
});

test("days between dates", () => {
  assert.deepEqual(daysBetween("2027-07-30", "2027-08-02"), ["2027-07-30", "2027-07-31", "2027-08-01", "2027-08-02"]);
  assert.deepEqual(daysBetween(null, "2027-01-01"), []);
  assert.deepEqual(daysBetween("2027-01-05", "2027-01-01"), ["2027-01-05"]);
});

test("MPG converts to litres per 100 km and back", () => {
  assert.equal(l100ToMpg(11), 21.4);
  assert.ok(Math.abs(mpgToL100(l100ToMpg(11)) - 11) < 0.05);
  assert.equal(mpgToL100(25), 9.41);
});

test("a new stop goes where it adds the least driving, never before the start or after the finish", async () => {
  const { bestSpot } = await import("../lib/calc.ts");
  const route = [
    { lat: 43.65, lng: -79.38, kind: "start" },  // Toronto
    { lat: 45.42, lng: -75.69, kind: "stop" },   // Ottawa
    { lat: 45.50, lng: -73.57, kind: "end" },    // Montreal
  ];
  assert.equal(bestSpot(route, { lat: 44.23, lng: -76.48 }), 1); // Kingston: between Toronto and Ottawa
  assert.equal(bestSpot(route, { lat: 45.0, lng: -74.7 }), 2);   // Cornwall: between Ottawa and Montreal
  assert.equal(bestSpot(route, { lat: 43.0, lng: -81.2 }), 1);   // London ON: after the start, not before it
  assert.equal(bestSpot([], { lat: 1, lng: 1 }), 0);
});

test("US units on screen: miles, dollars, per gallon", () => {
  assert.equal(fmtMiles(569), "354 mi");
  assert.equal(fmtMiles(12.4), "7.7 mi");
  assert.equal(fmtMoney(158.814), "$158.81");
  assert.equal(perLToGal(perGalToL(3.29)), 3.29);
});

test("stops at the same place share a pin", async () => {
  const { pinLabel, samePlace } = await import("../lib/calc.ts");
  const home = { lat: 38.6, lng: -84.3 }, far = { lat: 39, lng: -84 };
  assert.deepEqual(samePlace([home, far, { lat: 38.6002, lng: -84.3 }, { lat: 38.602, lng: -84.3 }]), [[0, 2], [1], [3]]);
  assert.deepEqual(samePlace([]), []);
  assert.deepEqual([[2], [0, 1], [0, 1, 27], [0, 3, 5, 8]].map(pinLabel), ["3", "1&2", "1&2&28", "1&4+2"]);
});
