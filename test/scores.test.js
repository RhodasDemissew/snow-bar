import test, { before, beforeEach, after, mock } from "node:test";
import assert from "node:assert/strict";
import { boot, Browser, playTaps } from "./helpers.js";
import start from "../api/runs/start.js";
import finish from "../api/runs/finish.js";
import { flagsFor } from "../api/_lib/flags.js";
import leaderboard from "../api/leaderboard.js";
import me from "../api/me.js";
import { replay } from "../game/engine.js";

let app; const clock = mock.timers;
before(async () => { app = await boot(); });
beforeEach(async () => { clock.reset(); clock.enable({ apis: ["Date"], now: new Date("2027-01-05T10:00:00Z") }); await app.reset(); });
after(() => app.stop());

test("the server works out the score itself and ignores any score sent", async () => {
  const b = new Browser(), { json: run } = await b.send(start, "POST", "/api/runs/start", {});
  const taps = playTaps(run.seed, 10, 700); clock.tick(60_000);
  const r = await b.send(finish, "POST", "/api/runs/finish", { runId: run.runId, taps, score: 999999 });
  assert.equal(r.status, 200);
  assert.equal(r.json.score, replay(run.seed, taps).score);
  assert.equal(r.json.saved, false);                       // guests aren't on the board yet
});

test("sending a run again changes nothing and gives the same answer", async () => {
  const b = new Browser(); await b.signIn("hana"); const first = await b.play(clock, 5), before = (await app.db.query("select * from runs")).rows;
  assert.equal(first.status, 200);
  const again = await b.send(finish, "POST", "/api/runs/finish", { runId: first.run.runId, taps: playTaps(first.run.seed, 9) });
  assert.equal(again.status, 200); assert.deepEqual(again.json, first.json);
  assert.deepEqual((await app.db.query("select * from runs")).rows, before);
});

test("two copies sent at the same moment still count once", async () => {
  const b = new Browser(), { json: run } = await b.send(start, "POST", "/api/runs/start", {});
  const taps = playTaps(run.seed, 5); clock.tick(60_000);
  const results = await Promise.all([1, 2, 3].map(() => b.send(finish, "POST", "/api/runs/finish", { runId: run.runId, taps })));
  for (const r of results) { assert.equal(r.status, 200); assert.equal(r.json.score, replay(run.seed, taps).score); }
  assert.equal((await app.db.query("select count(*)::int n from runs where score is not null")).rows[0].n, 1);
});

test("a run sent in faster than it could be played is refused", async () => {
  const b = new Browser(), { json: run } = await b.send(start, "POST", "/api/runs/start", {});
  const taps = playTaps(run.seed, 20); clock.tick(3000);
  assert.equal((await b.send(finish, "POST", "/api/runs/finish", { runId: run.runId, taps })).status, 422);
});

test("a run expires after 30 minutes", async () => {
  const b = new Browser(), { json: run } = await b.send(start, "POST", "/api/runs/start", {});
  clock.tick(31 * 60_000);
  assert.equal((await b.send(finish, "POST", "/api/runs/finish", { runId: run.runId, taps: playTaps(run.seed, 5) })).status, 410);
});

test("nobody can send in someone else's run", async () => {
  const a = new Browser(), b = new Browser(), { json: run } = await a.send(start, "POST", "/api/runs/start", {});
  await b.send(start, "POST", "/api/runs/start", {}); clock.tick(60_000);
  const body = { runId: run.runId, taps: playTaps(run.seed, 5) };
  assert.equal((await b.send(finish, "POST", "/api/runs/finish", body)).status, 404);
  assert.equal((await new Browser().send(finish, "POST", "/api/runs/finish", body)).status, 404);
});

test("nonsense is refused politely", async () => {
  const b = new Browser(), { json: run } = await b.send(start, "POST", "/api/runs/start", {}); clock.tick(60_000);
  for (const body of ["not json", "null", "[]", {}, { runId: "1 or 1=1", taps: [] }, { runId: run.runId }, { runId: run.runId, taps: [1] }, { runId: run.runId, taps: ["x"] }, "x".repeat(30_000)]) {
    const r = await b.send(finish, "POST", "/api/runs/finish", body);
    assert.ok(r.status >= 400 && r.status < 500, `${JSON.stringify(body).slice(0, 40)} gave ${r.status}`);
  }
  assert.equal((await b.send(finish, "GET", "/api/runs/finish")).status, 405);
});

test("requests from other websites are refused", async () => {
  const b = new Browser();
  for (const origin of ["https://evil.example", "null", null]) assert.equal((await b.send(start, "POST", "/api/runs/start", {}, { origin })).status, 403);
});

test("one player can't start runs endlessly, but shared Wi-Fi isn't punished", async () => {
  const b = new Browser(); let last;
  for (let i = 0; i < 21; i++) last = await b.send(start, "POST", "/api/runs/start", {});
  assert.equal(last.status, 429);
  assert.equal((await new Browser(b.ip).send(start, "POST", "/api/runs/start", {})).status, 200);
});

test("signing in keeps the run a guest just played", async () => {
  const b = new Browser(), played = await b.play(clock, 12);
  await b.signIn("hana");
  const r = (await b.send(me)).json;
  assert.equal(r.week.best, played.json.score);
  assert.equal(r.week.rank, 1);
});

test("the board shows each player's best, highest first, earliest wins a tie", async () => {
  const [hana, dawit] = [new Browser(), new Browser()];
  await hana.signIn("hana"); await dawit.signIn("dawit");
  await hana.play(clock, 6); const top = await hana.play(clock, 14); await hana.play(clock, 5);
  await dawit.play(clock, 9);
  let { json } = await hana.send(leaderboard);
  assert.equal(json.top.length, 2);
  assert.equal(json.top[0].score, top.json.score);
  assert.deepEqual(json.top.map(t => t.rank), [1, 2]);
  await app.db.query("update runs set score = 500 where score is not null");
  const first = (await app.db.query("select p.nickname from runs r join players p on p.id = r.player_id order by finished_at limit 1")).rows[0].nickname;
  ({ json } = await hana.send(leaderboard));
  assert.equal(json.top[0].nickname, first);
});

test("the board starts fresh each week", async () => {
  const b = new Browser(); await b.signIn("hana"); await b.play(clock, 8);
  clock.setTime(new Date("2027-01-12T10:00:00Z").getTime());
  assert.equal((await b.send(leaderboard)).json.top.length, 0);
});

test("a run started before midnight on Sunday counts for the week it started", async () => {
  clock.setTime(new Date("2027-01-10T20:59:50Z").getTime());
  const b = new Browser(); await b.signIn("hana"); await b.play(clock, 12);
  assert.ok(Date.now() > new Date("2027-01-10T21:00:00Z").getTime());
  assert.equal((await app.db.query("select week from runs")).rows[0].week, "2027-01-04");
});

test("the public board never reveals private details", async () => {
  const b = new Browser(); await b.signIn("hana"); await b.play(clock, 8);
  const r = await new Browser().send(leaderboard);
  assert.deepEqual(Object.keys(r.json.top[0]).sort(), ["landed", "nickname", "rank", "score"]);
  for (const secret of ["911000001", "9001", "1001", "phone"]) assert.ok(!r.text.includes(secret), secret);
});

test("robot-perfect runs are flagged for staff, human-like ones are not", async () => {
  const b = new Browser(); await b.signIn("hana");
  await b.play(clock, 40, 0);
  assert.match((await app.db.query("select flags from runs")).rows[0].flags, /robotic/);
});

test("aiming a steady distance off centre is flagged too, whatever the seed", () => {
  for (let seed = 1; seed <= 1500; seed++) {
    const steady = replay(seed, playTaps(seed, 40, g => Math.min(550, g.scoop.speed * 2))), varied = replay(seed, playTaps(seed, 40, 700));
    assert.match(flagsFor(steady, 0), /robotic/, "seed " + seed); assert.equal(flagsFor(varied, 0), "", "seed " + seed);
  }
});

test("guests can't fill the database, and signed-in players aren't affected", async () => {
  const slot = "2027-01-05T00:00:00Z"; await new Browser().send(start, "POST", "/api/runs/start", {});
  await app.db.query("update rate_limits set hits = 100000 where slot = $1 and key like 'guest%'", [slot]);
  const full = await new Browser().send(start, "POST", "/api/runs/start", {});
  assert.equal(full.status, 429); assert.match(full.json.error, /sign in/i);
  const b = new Browser(); await b.signIn("hana");
  assert.equal((await b.send(start, "POST", "/api/runs/start", {})).status, 200);
});

test("made-up guest cookies don't leave rows behind when a run is sent", async () => {
  const b = new Browser(); b.cookies.set("sb_guest", "made-up");
  await b.send(finish, "POST", "/api/runs/finish", { runId: "00000000-0000-0000-0000-000000000000", taps: [] });
  assert.equal((await app.db.query("select count(*)::int n from rate_limits")).rows[0].n, 1);
});

test("the leaderboard can't be reloaded past its cache", async () => {
  assert.equal((await new Browser().send(leaderboard, "GET", "/api/leaderboard?x=1")).status, 400);
});
