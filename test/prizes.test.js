import test, { before, beforeEach, after, mock } from "node:test";
import assert from "node:assert/strict";
import { boot, Browser } from "./helpers.js";
import staff from "../api/staff.js";
import me from "../api/me.js";
import leaderboard from "../api/leaderboard.js";

let app, b; const clock = mock.timers, WEEK = "2027-01-04", MONDAY = "2027-01-11T08:00:00Z";
before(async () => { app = await boot(); });
beforeEach(async () => { clock.reset(); clock.enable({ apis: ["Date"], now: new Date("2027-01-05T10:00:00Z") }); await app.reset(); b = {}; });
after(() => app.stop());

const at = iso => clock.setTime(new Date(iso).getTime());
async function playWeek(scores) {                       // { hana: scoops landed, ... }; scores are evened out so more scoops always ranks higher
  for (const [who, landed] of Object.entries(scores)) { b[who] ??= new Browser(); await b[who].signIn(who); await b[who].play(clock, landed); await app.db.query("update runs set score = landed * 10 where score is not null"); await b[who].send(me, "PATCH", "/api/me", { nickname: (who === "staff" ? "counter" : who) + " x" }); }
}
const view = async (week = WEEK) => { b.staff ??= new Browser(); await b.staff.signIn("staff"); return (await b.staff.send(staff, "GET", "/api/staff?week=" + week)).json; };
const act = body => b.staff.send(staff, "POST", "/api/staff", body);
const confirm = async (week = WEEK) => { const v = await view(week); return act({ action: "confirm", week, expected: v.next.map(p => p.playerId) }); };
const names = list => list.map(w => w.nickname);

test("only listed phone numbers can open the staff page", async () => {
  const guest = new Browser();
  assert.equal((await guest.send(staff, "GET", "/api/staff")).status, 401);
  await guest.signIn("hana");
  assert.equal((await guest.send(staff, "GET", "/api/staff")).status, 403);
  assert.equal((await guest.send(staff, "POST", "/api/staff", { action: "confirm", week: WEEK, expected: [] })).status, 403);
  assert.ok(await view());
});

test("the top three win, in order, and hear about it on Telegram", async () => {
  await playWeek({ hana: 6, dawit: 14, meron: 10, yonas: 4 }); at(MONDAY);
  assert.equal((await confirm()).status, 200);
  const v = await view();
  assert.deepEqual(names(v.winners), ["dawit x", "meron x", "hana x"]);
  assert.deepEqual(v.winners.map(w => w.place), [1, 2, 3]);
  assert.equal(app.telegram.messages.length, 3);
  const mine = (await b.dawit.send(me)).json.prizes[0];
  assert.equal(mine.place, 1);
  assert.ok(app.telegram.messages.find(m => m.chat_id === "1002").text.includes(mine.code));
  assert.equal((await b.yonas.send(me)).json.prizes.length, 0);
  assert.deepEqual((await b.yonas.send(leaderboard)).json.lastWinners.map(w => w.nickname), ["dawit x", "meron x", "hana x"]);
});

test("winners can't be confirmed until 30 minutes after the week closes", async () => {
  await playWeek({ hana: 6 }); at("2027-01-10T21:10:00Z");
  assert.equal((await confirm()).status, 409);
  at("2027-01-10T21:31:00Z");
  assert.equal((await confirm()).status, 200);
});

test("confirming twice, even at once, never makes extra winners", async () => {
  await playWeek({ hana: 6, dawit: 8 }); at(MONDAY);
  const v = await view(), body = { action: "confirm", week: WEEK, expected: v.next.map(p => p.playerId) };
  const both = await Promise.all([act(body), act(body)]);
  assert.deepEqual(both.map(r => r.status).sort(), [200, 409]);
  assert.equal((await confirm()).status, 409);
  assert.equal((await app.db.query("select count(*)::int n from winners")).rows[0].n, 2);
  assert.equal(app.telegram.messages.length, 2);
});

test("confirming is refused if the winners changed since staff looked", async () => {
  await playWeek({ hana: 6, dawit: 8 }); at(MONDAY);
  const v = await view();
  await act({ action: "block", playerId: v.top[0].playerId });
  assert.equal((await act({ action: "confirm", week: WEEK, expected: v.next.map(p => p.playerId) })).status, 409);
});

test("a winner sits out prizes for the next two weeks, then can win again", async () => {
  for (const [i, monday] of ["2027-01-11", "2027-01-18", "2027-01-25", "2027-02-01"].entries()) {
    const week = ["2027-01-04", "2027-01-11", "2027-01-18", "2027-01-25"][i];
    at(week + "T10:00:00Z"); await playWeek({ hana: 12, dawit: 5 }); at(monday + "T08:00:00Z");
    const v = await view(week);
    if (i === 1) assert.match(v.top.find(p => p.nickname === "hana x").skip, /won/i);
    await confirm(week);
    assert.equal(names((await view(week)).winners).includes("hana x"), i === 0 || i === 3, "week " + i);
  }
});

test("blocked players and staff can't win, and the next person moves up", async () => {
  await playWeek({ hana: 12, dawit: 8, staff: 14 }); at(MONDAY);
  const v = await view();
  assert.equal(v.top[0].nickname, "counter x"); assert.ok(v.top[0].skip);
  await act({ action: "block", playerId: v.top.find(p => p.nickname === "hana x").playerId });
  await confirm();
  assert.deepEqual(names((await view()).winners), ["dawit x"]);
  assert.ok(!(await b.dawit.send(leaderboard)).text.includes("hana x"));
});

test("a claim code works once", async () => {
  await playWeek({ hana: 6 }); at(MONDAY); await confirm();
  const { code } = (await b.hana.send(me)).json.prizes[0];
  const look = await act({ action: "lookup", code: code.toLowerCase().replace("-", " ") });
  assert.equal(look.json.winner.nickname, "hana x"); assert.equal(look.json.winner.phoneEnds, "0001");
  const both = await Promise.all([act({ action: "give", code }), act({ action: "give", code })]);
  assert.deepEqual(both.map(r => r.status).sort(), [200, 409]);
  assert.ok((await b.hana.send(me)).json.prizes[0].given);
  assert.equal((await act({ action: "lookup", code: "ZZZZ-ZZZZ" })).status, 404);
});

test("if Telegram can't deliver, winners still count and staff see who to call", async () => {
  await playWeek({ hana: 6 }); at(MONDAY); app.telegram.refuseMessages = true;
  assert.equal((await confirm()).status, 200);
  const w = (await view()).winners[0];
  assert.equal(w.notified, false); assert.equal(w.phone, "+251911000001");
});

test("staff can hide a rude nickname without removing the score", async () => {
  await playWeek({ hana: 6 });
  const v = await view(); await act({ action: "hide", playerId: v.top[0].playerId });
  const { json, text } = await b.hana.send(leaderboard);
  assert.equal(json.top.length, 1); assert.ok(!text.includes("hana x"));
});

test("staff lists show only the last digits of a phone number", async () => {
  await playWeek({ hana: 6 });
  const v = await view();
  assert.equal(v.top[0].phoneEnds, "0001"); assert.ok(!JSON.stringify(v).includes("911000001"));
});

test("deleting the account doesn't clear a block", async () => {
  await playWeek({ hana: 12, dawit: 8 }); const v = await view();
  await act({ action: "block", playerId: v.top[0].playerId });
  await b.hana.send(me, "DELETE", "/api/me"); await playWeek({ hana: 13 });
  assert.deepEqual(names((await view()).top), ["dawit x"]);
  await act({ action: "unblock", playerId: (await view()).blocked[0].playerId }); await b.hana.signIn("hana");
  assert.deepEqual(names((await view()).top), ["hana x", "dawit x"]);
});

test("deleting the account doesn't clear the wait after winning", async () => {
  await playWeek({ hana: 12 }); at(MONDAY); await confirm();
  await b.hana.send(me, "DELETE", "/api/me"); await playWeek({ hana: 12, dawit: 5 }); at("2027-01-18T08:00:00Z");
  assert.deepEqual(names((await view("2027-01-11")).next), ["dawit x"]);
});

test("the wait after winning also holds when weeks are confirmed out of order", async () => {
  await playWeek({ hana: 12 }); at("2027-01-12T10:00:00Z"); await playWeek({ hana: 12 }); at("2027-01-18T08:00:00Z");
  assert.equal((await confirm("2027-01-11")).status, 200);
  assert.match((await view(WEEK)).top[0].skip, /won/i); assert.equal((await confirm(WEEK)).status, 409);
});

test("blocking a winner cancels an uncollected prize, and unblocking restores it", async () => {
  await playWeek({ hana: 12 }); const id = (await view()).top[0].playerId; at(MONDAY); await confirm();
  const { code } = (await b.hana.send(me)).json.prizes[0];
  await act({ action: "block", playerId: id });
  assert.equal((await act({ action: "lookup", code })).json.winner.cancelled, true);
  assert.equal((await act({ action: "give", code })).status, 409);
  assert.equal((await b.hana.send(me)).json.prizes.length, 0);
  assert.equal((await b.hana.send(leaderboard)).json.lastWinners.length, 0);
  await act({ action: "unblock", playerId: id });
  assert.equal((await act({ action: "give", code })).status, 200);
});

test("deleting the account cancels an uncollected prize", async () => {
  await playWeek({ hana: 12 }); at(MONDAY); await confirm();
  const { code } = (await b.hana.send(me)).json.prizes[0];
  assert.equal((await b.hana.send(me, "DELETE", "/api/me")).status, 200);
  assert.equal((await act({ action: "give", code })).status, 409);
});

test("staff see how much someone played and how many runs were flagged", async () => {
  await playWeek({ hana: 6 }); await b.hana.play(clock, 40, 0); await app.db.query("update runs set score = 1 where flags <> ''");
  const [p] = (await view()).top;
  assert.equal(p.runs, 2); assert.equal(p.flagged, 1); assert.equal(p.flags, ""); assert.ok(p.perfects >= 4); assert.ok(p.joined);
});
