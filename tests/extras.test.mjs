import { test } from "node:test";
import assert from "node:assert/strict";
import { tripCalendar } from "../lib/ics.ts";

test("typed addresses get their short forms spelled out", async () => {
  const { expand } = await import("../lib/geo.ts");
  assert.equal(expand("12 mian st springfeild ky"), "12 mian street springfeild kentucky");
  assert.equal(expand("12 Main St, Huntsville, ON"), "12 Main street Huntsville ontario");
  assert.equal(expand("5 Elm Rd Springfield KY 40000"), "5 Elm road Springfield kentucky 40000");
  assert.equal(expand("on the road"), "on the road"); // "on" only counts as Ontario at the end
});

test("the trip calendar has the trip, stops with days, plans and check-ins", () => {
  const trip = { id: 3, name: "Algonquin loop", description: "", start_date: "2027-07-02", end_date: "2027-07-05", status: "current", is_public: 1, timeline_on: 1, currency: "CAD", fuel_price: 1.5, diesel_price: 1.7, kwh_price: 0.2 };
  const stops = [
    { id: 1, position: 0, name: "Toronto, the city", kind: "start", lat: 43.65, lng: -79.38, address: "Toronto, Ontario", day: "2027-07-02", arrive_time: "08:00", depart_time: "", nights: 0, notes: "", url: "" },
    { id: 2, position: 1, name: "Somewhere", kind: "stop", lat: 45, lng: -78, address: "", day: null, arrive_time: "", depart_time: "", nights: 0, notes: "", url: "" },
  ];
  const events = [{ id: 9, day: "2027-07-03", time: "", title: "Canoe; all day", notes: "", stop_id: null }];
  const bookings = [{ id: 4, kind: "campsite", title: "Mew Lake", stop_id: 1, status: "booked", confirmation: "ON-1", check_in: "2027-07-02", check_out: "2027-07-04", site: "14", hookups: "", people: 4, vehicles: 2, cost: 100, url: "", phone: "", notes: "", created_by: 1 }];
  const ics = tripCalendar(trip, stops, events, bookings, "rayder.xyz");
  assert.match(ics, /^BEGIN:VCALENDAR\r\n/);
  assert.match(ics, /DTSTART;VALUE=DATE:20270702\r\nDTEND;VALUE=DATE:20270706/); // the whole trip, end is exclusive
  assert.match(ics, /SUMMARY:1\. Toronto\\, the city\r\nDTSTART:20270702T080000\r\nDTEND:20270702T090000/);
  assert.doesNotMatch(ics, /Somewhere/); // no day, no event
  assert.match(ics, /SUMMARY:Canoe\\; all day/);
  assert.match(ics, /SUMMARY:Check in: Mew Lake/);
  for (const line of ics.split("\r\n")) assert.ok(Buffer.byteLength(line) <= 75, line);
});
