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

test("pasted map links and coordinates give the exact spot", async () => {
  const { readMapsLink, isLinkOrCoords } = await import("../lib/geo.ts");
  const g = "https://www.google.com/maps/place/Mew+Lake+Campground/@45.57,-78.52,15z/data=!4m6!3m5!1s0x0:0x0!8m2!3d45.5712345!4d-78.5154321!16s";
  assert.deepEqual(readMapsLink(g), { lat: 45.5712345, lng: -78.5154321, name: "Mew Lake Campground" });
  assert.deepEqual(readMapsLink("https://www.google.com/maps/@38.46,-85.3,14z"), { lat: 38.46, lng: -85.3 });
  assert.deepEqual(readMapsLink("https://maps.apple.com/?ll=37.7749,-122.4194&q=Market%20Street"), { lat: 37.7749, lng: -122.4194, name: "Market Street" });
  assert.deepEqual(readMapsLink("37.77490, -122.41940"), { lat: 37.7749, lng: -122.4194 });
  assert.deepEqual(readMapsLink("https://www.google.com/maps/search/?api=1&query=1+Market+St+Springfield+KY"), { name: "1 Market St Springfield KY" });
  assert.ok(isLinkOrCoords("https://maps.app.goo.gl/abc123"));
  assert.ok(!isLinkOrCoords("https://evil.example.com/maps/@1.5,2.5"));
  assert.ok(!isLinkOrCoords("45 7th street"));
  assert.ok(!isLinkOrCoords("12 34"));
});

test("the route is thinned to a few points for the along-the-route search", async () => {
  const { thinLine } = await import("../lib/nearby.ts");
  const line = Array.from({ length: 5000 }, (_, i) => [43 + i * 0.0005, -79]);
  const thin = thinLine(line);
  assert.ok(thin.length <= 122 && thin.length > 50, String(thin.length));
  assert.deepEqual(thin[0], line[0]);
  assert.deepEqual(thin.at(-1), line.at(-1));
});

test("along-the-route boxes cover the line and the distance check is right", async () => {
  const { segmentBoxes, kmFromLine } = await import("../lib/nearby.ts");
  const line = [[45, -79], [45, -78], [46, -78]]; // ~79 km east, then ~111 km north
  const boxes = segmentBoxes(line, 2);
  assert.ok(boxes.length >= 2 && boxes.length <= 10, String(boxes.length));
  assert.ok(kmFromLine(line, [45.01, -78.5]) < 1.2);     // ~1.1 km off the first leg
  assert.ok(kmFromLine(line, [45.5, -77.98]) < 2);       // beside the second leg
  assert.ok(kmFromLine(line, [45.5, -79]) > 30);         // far from both
});
