import { test } from "node:test";
import assert from "node:assert/strict";
import { balances, carStats, daysBetween, settleUp } from "../lib/calc.ts";

const trip = { fuel_price: 1.5, diesel_price: 2, kwh_price: 0.2 };
const car = (id, o = {}) => ({ id, name: `c${id}`, model: "", emoji: "🚗", color: "#ffffff", fuel: "gas", economy: 10, seats: 5, driver_id: null, created_by: null, ...o });
const m = (user_id, car_id = null) => ({ user_id, name: `u${user_id}`, role: "member", car_id });

test("gas: litres, cost and cost per person for every car over the whole route", () => {
  const [s] = carStats([car(1, { driver_id: 1 })], [m(1, 1), m(2, 1)], 500, trip);
  assert.equal(s.amount, 50);       // 500 km at 10 L/100 km
  assert.equal(s.cost, 75);         // at 1.50/L
  assert.deepEqual(s.people, [1, 2]);
  assert.equal(s.perPerson, 37.5);
  assert.equal(s.co2kg, 115.5);
});

test("gas: diesel and electric use their own prices; an empty car still has a cost", () => {
  const [d, e] = carStats([car(1, { fuel: "diesel", economy: 8 }), car(2, { fuel: "electric", economy: 20 })], [], 100, trip);
  assert.equal(d.cost, 16);
  assert.equal(e.unit, "kWh");
  assert.equal(e.cost, 4);
  assert.equal(e.co2kg, 0);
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
