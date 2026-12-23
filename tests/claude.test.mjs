import { test, before } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

process.env.DATABASE_PATH = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "redline-claude-")), "test.db");
let db, trips, keys, mcp, tools, brands, T, admin, joe;
before(async () => {
  db = (await import("../lib/db.ts")).default;
  trips = await import("../lib/trips.ts");
  keys = await import("../lib/claudeKeys.ts");
  mcp = await import("../lib/mcp.ts");
  tools = await import("../lib/claudeTools.ts");
  brands = await import("../lib/brands.ts");
  const add = (n, a = 0) => Number(db.prepare("INSERT INTO users (username, password, is_admin) VALUES (?, 'x', ?)").run(n, a).lastInsertRowid);
  admin = { id: add("boss", 1), isAdmin: true };
  joe = { id: add("joe") };
  T = trips.ensureTrip();
  trips.joinCurrentTrip(joe.id, "planner");
});
const rpc = (method, params, headers = {}, id = 1) => mcp.answer(admin, { jsonrpc: "2.0", id, method, params }, headers);
const call = async (name, args) => (await rpc("tools/call", { name, arguments: args })).body.result;

test("brand patterns find the brand however it's written, and nothing else", () => {
  const re = new RegExp(brands.brandPattern(["bucees", "RaceTrac", "BP"]), "i");
  for (const ok of ["Buc-ee's", "Buc-ee’s #42", "Racetrac", "Race Trac", "BP", "BP Express"]) assert.ok(re.test(ok), ok);
  for (const no of ["RaceWay", "Subpar Pizza", "Shell", "ABP"]) assert.ok(!re.test(no), no);
  assert.deepEqual(brands.cleanBrands(["Buc-ee's", "bucees", " ", "\"](1);", 5, "Shell"]), ["Buc-ee's", "Shell"]);
  assert.ok(!/["\\;]/.test(brands.brandPattern(["a\"];out;\\b"])));
});

test("Claude keys: admins only, checked every time, old ones stop working", () => {
  const a = keys.newClaudeKey(admin.id), b = keys.newClaudeKey(admin.id);
  assert.equal(keys.viewerByClaudeKey(a), null);
  assert.equal(keys.viewerByClaudeKey(b).id, admin.id);
  assert.ok(!JSON.stringify(db.prepare("SELECT * FROM claude_keys").all()).includes(b));
  assert.equal(keys.viewerByClaudeKey(keys.newClaudeKey(joe.id)), null);        // a planner isn't enough
  for (const col of ["is_admin = 0", "disabled = 1"]) {
    db.prepare(`UPDATE users SET ${col} WHERE id = ?`).run(admin.id);
    assert.equal(keys.viewerByClaudeKey(b), null);
    db.prepare("UPDATE users SET is_admin = 1, disabled = 0 WHERE id = ?").run(admin.id);
  }
  keys.removeClaudeKey(admin.id);
  assert.equal(keys.viewerByClaudeKey(b), null);
});

test("speaks the older protocol and the new one", async () => {
  const init = await rpc("initialize", { protocolVersion: "2025-06-18" });
  assert.equal(init.body.result.protocolVersion, "2025-06-18");
  assert.equal((await mcp.answer(admin, { jsonrpc: "2.0", method: "notifications/initialized" }, {})).status, 202);
  assert.equal((await rpc("tools/list")).body.result.tools.length, tools.TOOLS.length);
  assert.equal((await mcp.answer(admin, [], {})).status, 400);
  const v = "2026-07-28", _meta = { "io.modelcontextprotocol/protocolVersion": v };
  const h = m => ({ "mcp-protocol-version": v, "mcp-method": m });
  assert.equal((await rpc("server/discover", { _meta }, h("server/discover"))).body.result.resultType, "complete");
  assert.equal((await rpc("tools/list", { _meta }, h("ping"))).body.error.code, -32020);
  assert.equal((await rpc("tools/list", { _meta: { "io.modelcontextprotocol/protocolVersion": "2099-01-01" } })).body.error.code, -32022);
  assert.equal((await rpc("nope", { _meta }, h("nope"))).status, 404);
});

test("only looking is marked read-only, and only deleting is marked as deleting", () => {
  const l = tools.toolList();
  assert.deepEqual(l.filter(t => t.annotations.readOnlyHint).map(t => t.name), ["get_trip", "search_places", "find_along_route"]);
  assert.deepEqual(l.filter(t => t.annotations.destructiveHint).map(t => t.name), ["remove_stop", "remove_plan", "forget"]);
});

test("changes the plan, puts stops in order, and explains bad input", async () => {
  const add = async (name, lat, more = {}) => JSON.parse((await call("add_stop", { name, lat, lng: -84, ...more })).content[0].text).id;
  const names = () => trips.loadTrip(T, admin).stops.map(s => s.name).join(" ");
  const a = await add("A", 30, { kind: "start", day: "2027-07-01" });
  await add("C", 32, { day: "2027-07-03" });
  await add("B", 40, { day: "2027-07-02" });
  assert.equal(names(), "A B C");
  await add("A2", 45, { after_stop_id: a });
  assert.equal(names(), "A A2 B C");
  await call("update_stop", { id: a, notes: "hi" });
  assert.equal(trips.loadTrip(T, admin).stops[0].notes, "hi");
  for (const [n, args, re] of [["add_stop", { name: "x" }, /lat is needed/], ["remove_stop", { id: "1" }, /integer/], ["remove_stop", { id: 999 }, /isn't on this trip/], ["update_stop", { id: a, trip_id: 2 }, /doesn't take/], ["add_stop", { name: "x", lat: 1, lng: 1, after_stop_id: 999 }, /no stop with id/]]) {
    const r = await call(n, args);
    assert.ok(r.isError); assert.match(r.content[0].text, re);
  }
  assert.equal((await rpc("tools/call", { name: "drop_db" })).body.error.code, -32602);
  await call("remove_stop", { id: a });
  assert.equal(names(), "A2 B C");
});

test("get_trip leaves out confirmation numbers, phones, personal lists and live locations", async () => {
  const { runAction } = await import("../lib/actions.ts");
  db.prepare("DELETE FROM stops").run();
  runAction(T, admin, "booking.add", { title: "Site 12", confirmation: "SECRET1", phone: "SECRET2" });
  runAction(T, admin, "list.add", { title: "SECRET3", personal: true });
  runAction(T, joe, "location.share", { on: true });
  runAction(T, joe, "location.set", { lat: 12.3456, lng: 10 });
  const text = (await call("get_trip", {})).content[0].text;
  assert.match(text, /Site 12/);
  assert.doesNotMatch(text, /SECRET|12\.3456/);
});

test("remembers details about the trip, for admins only", async () => {
  const { runAction } = await import("../lib/actions.ts");
  const remembered = async () => JSON.parse((await call("get_trip", {})).content[0].text).remembered;
  const { id } = JSON.parse((await call("remember", { text: "12 people might come" })).content[0].text);
  await call("update_memory", { id, text: "12 people might come, plus 2 kids" });
  assert.deepEqual(await remembered(), [{ id, text: "12 people might come, plus 2 kids" }]);
  // Not for planners or the public, to read or to write.
  assert.deepEqual(trips.loadTrip(T, joe).facts, []);
  assert.deepEqual(trips.loadTrip(T, null).facts, []);
  for (const [a, b] of [["fact.add", { text: "x" }], ["fact.update", { id, text: "x" }], ["fact.delete", { id }]]) assert.throws(() => runAction(T, joe, a, b), /Only an admin/);
  assert.ok((await call("remember", { text: "x".repeat(501) })).isError);
  // Another trip's details stay with that trip.
  const other = trips.tripById(Number(db.prepare("INSERT INTO trips (name, status) VALUES ('Old', 'past')").run().lastInsertRowid));
  assert.throws(() => runAction(other, admin, "fact.delete", { id }), /isn't on this trip/);
  await call("forget", { id });
  assert.deepEqual(await remembered(), []);
});
