import test, { before, beforeEach, after, mock } from "node:test";
import assert from "node:assert/strict";
import { boot, Browser, playTaps } from "./helpers.js";
import start from "../api/runs/start.js";
import finish from "../api/runs/finish.js";
import logout from "../api/auth/logout.js";
import me from "../api/me.js";

let app; const clock = mock.timers;
before(async () => { app = await boot(); });
beforeEach(async () => { clock.reset(); clock.enable({ apis: ["Date"], now: new Date("2027-01-05T10:00:00Z") }); await app.reset(); });
after(() => app.stop());

const begin = b => b.send(start, "POST", "/api/runs/start", {});
const send = (b, run, landed = 5) => b.send(finish, "POST", "/api/runs/finish", { runId: run.runId, taps: playTaps(run.seed, landed) });
const left = async b => (await b.send(me)).json.runs.left;
const signedIn = async (who = "hana") => { const b = new Browser(); await b.signIn(who); return b; };
const useUp = async b => { for (let i = 0; i < 5; i++) assert.ok((await begin(b)).json.runId, "run " + (i + 1)); };

test("a player gets 5 prize runs a day, then practice that isn't recorded", async () => {
  const b = await signedIn(), counts = [];
  assert.deepEqual((await b.send(me)).json.runs, { left: 5, of: 5 });
  for (let i = 0; i < 5; i++) counts.push((await begin(b)).json.left);
  assert.deepEqual(counts, [4, 3, 2, 1, 0]);
  const extra = await begin(b);
  assert.equal(extra.status, 200); assert.equal(extra.json.runId, undefined); assert.equal(extra.json.left, 0); assert.match(extra.json.practice, /practice/i);
  assert.equal((await app.db.query("select count(*)::int n from runs")).rows[0].n, 5);
  assert.equal(await left(b), 0);
});

test("starting many runs at once still gives only 5", async () => {
  const b = await signedIn(), all = await Promise.all(Array.from({ length: 12 }, () => begin(b)));
  assert.equal(all.filter(r => r.json.runId).length, 5);
});

test("prize runs come back at midnight in Addis, not midnight UTC", async () => {
  const b = await signedIn(); await useUp(b);
  clock.setTime(new Date("2027-01-05T20:59:00Z").getTime()); assert.ok((await begin(b)).json.practice);
  clock.setTime(new Date("2027-01-05T21:00:00Z").getTime()); assert.equal(await left(b), 5);
  assert.equal((await begin(b)).json.left, 4);
});

test("another phone, or deleting the account, doesn't give more runs", async () => {
  const b = await signedIn(); await useUp(b);
  assert.equal(await left(await signedIn()), 0);
  await b.send(me, "DELETE", "/api/me");
  const again = await signedIn();
  assert.equal(await left(again), 0); assert.ok((await begin(again)).json.practice);
  assert.equal(await left(await signedIn("dawit")), 5);
});

test("being told to slow down doesn't use up a prize run", async () => {
  const b = await signedIn(); await begin(b);
  await app.db.query("update rate_limits set hits = 100 where key like 'start:%'");
  assert.equal((await begin(b)).status, 429);
  assert.equal(await left(b), 4);
});

test("guests get 5 too, and what they used counts after their first sign-in", async () => {
  const b = new Browser(); await begin(b); await begin(b);
  assert.equal(await left(b), 3);
  await b.signIn("hana");
  assert.equal(await left(b), 3);
  const g = new Browser(); await useUp(g);
  assert.ok((await begin(g)).json.practice);
});

test("runs played signed out are only added the first time someone signs in", async () => {
  const b = await signedIn(), low = await b.play(clock, 4);
  await b.send(logout, "POST", "/api/auth/logout");
  const high = await b.play(clock, 20); assert.ok(high.json.score > low.json.score);
  assert.equal((await b.signIn("hana")).headers.get("location"), "/play#signed-in-late");
  assert.equal((await b.send(me)).json.week.best, low.json.score);
});

test("deleting the account doesn't make the next sign-in a first one", async () => {
  const b = await signedIn(); await b.send(me, "DELETE", "/api/me");
  await b.play(clock, 20); await b.signIn("hana");
  assert.equal((await b.send(me)).json.week.best, null);
});

test("a run started signed out can't be sent in as a returning player", async () => {
  await signedIn(); const b = new Browser(), { json: run } = await begin(b), guest = b.cookies.get("sb_guest");
  clock.tick(60_000); await b.signIn("hana"); b.cookies.set("sb_guest", guest);
  const r = await send(b, run); assert.ok(!r.json.saved);
  assert.equal((await b.send(me)).json.week.best, null);
});

test("a run still being played during the first sign-in is kept", async () => {
  const b = new Browser(), { json: run } = await begin(b); clock.tick(60_000);
  await b.signIn("hana");
  const r = await send(b, run); assert.equal(r.status, 200); assert.equal(r.json.saved, true);
  assert.equal((await b.send(me)).json.week.best, r.json.score);
});

test("if the first sign-in breaks halfway, trying again still keeps the guest's score and count", async () => {
  const b = new Browser(), played = await b.play(clock, 12);
  await app.db.exec("alter table sessions rename to sessions_broken"); const log = mock.method(console, "error", () => {});
  try { assert.equal((await b.signIn("hana")).status, 500); } finally { await app.db.exec("alter table sessions_broken rename to sessions"); log.mock.restore(); }
  await b.signIn("hana");
  const r = (await b.send(me)).json;
  assert.equal(r.week.best, played.json.score); assert.equal(r.runs.left, 4);
});

test("a returning player is told when a signed-out run that never got sent won't count", async () => {
  await signedIn(); const b = new Browser(); await begin(b);
  assert.equal((await b.signIn("hana")).headers.get("location"), "/play#signed-in-late");
});
