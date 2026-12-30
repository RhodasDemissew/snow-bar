import test, { before, beforeEach, after, mock } from "node:test";
import assert from "node:assert/strict";
import { boot, Browser } from "./helpers.js";
import login from "../api/auth/login.js";
import callback from "../api/auth/callback.js";
import logout from "../api/auth/logout.js";
import me from "../api/me.js";
import leaderboard from "../api/leaderboard.js";

let app; const clock = mock.timers;
before(async () => { app = await boot(); });
beforeEach(async () => { clock.reset(); clock.enable({ apis: ["Date"], now: new Date("2027-01-05T10:00:00Z") }); await app.reset(); });
after(() => app.stop());
const players = async () => (await app.db.query("select * from players")).rows;

test("signing in with Telegram creates one account, however often it's done", async () => {
  const b = new Browser(), r = await b.signIn("hana");
  assert.equal(r.status, 303);
  assert.equal(r.headers.get("location"), "/play#signed-in");
  await new Browser().signIn("hana");
  assert.equal((await players()).length, 1);
  const who = (await b.send(me)).json.player;
  assert.equal(who.named, false); assert.equal(who.staff, false);
  assert.match(who.nickname, /^Chiller \d+$/);              // their Telegram name stays private
});

test("the sign-in request asks for a phone number and uses PKCE", async () => {
  const url = new URL((await new Browser().send(login, "GET", "/api/auth/login")).headers.get("location")), q = url.searchParams;
  assert.equal(q.get("code_challenge_method"), "S256");
  assert.deepEqual(q.get("scope").split(" ").sort(), ["openid", "phone", "profile", "telegram:bot_access"]);
  assert.ok(q.get("state").length >= 32);
});

test("phone numbers are never stored or returned in readable form", async () => {
  const b = new Browser(); await b.signIn("hana");
  assert.ok(!JSON.stringify(await players()).includes("911000001"));
  assert.ok(!(await b.send(me)).text.includes("911000001"));
});

test("cookies are locked down and only a fingerprint of the session is stored", async () => {
  const b = new Browser(), r = await b.signIn("hana"), c = r.headers.getSetCookie().find(c => c.startsWith("sb_session="));
  for (const attr of ["HttpOnly", "SameSite=Lax", "Path=/"]) assert.ok(c.includes(attr), attr);
  const stored = (await app.db.query("select token_hash from sessions")).rows[0].token_hash;
  assert.ok(!c.includes(stored));
  process.env.APP_ORIGIN = "https://snow-bar.example";
  try { assert.match((await new Browser().send(login, "GET", "/api/auth/login")).headers.getSetCookie()[0], /^__Host-.*; Secure/); } finally { process.env.APP_ORIGIN = "http://localhost:4173"; }
});

test("no phone number means no account", async () => {
  assert.equal((await new Browser().signIn("nophone")).headers.get("location"), "/play#phone-needed");
  assert.equal((await players()).length, 0);
});

for (const [what, tamper] of Object.entries({ "signed by someone else": { key: true }, "from the wrong issuer": { issuer: "https://evil.example" }, "meant for another app": { audience: "123" }, "that has expired": { expired: true } }))
  test(`a sign-in token ${what} is refused`, async () => {
    app.telegram.tamper = tamper;
    assert.equal((await new Browser().signIn("hana")).headers.get("location"), "/play#signin-failed");
    assert.equal((await players()).length, 0);
  });

test("a sign-in link can't be reused or opened in another browser", async () => {
  const a = new Browser(); await a.signIn("hana");
  assert.equal((await a.send(callback, "GET", a.lastCallback)).headers.get("location"), "/play#signin-failed");
  const b = new Browser(); await b.send(login, "GET", "/api/auth/login");
  assert.equal((await b.send(callback, "GET", a.lastCallback)).headers.get("location"), "/play#signin-failed");
  assert.equal((await b.send(callback, "GET", "/api/auth/callback?error=access_denied")).headers.get("location"), "/play#signin-failed");
});

test("signing out and expiry both end the session", async () => {
  const b = new Browser(); await b.signIn("hana"); const kept = new Map(b.cookies);
  await b.send(logout, "POST", "/api/auth/logout"); b.cookies = kept;
  assert.equal((await b.send(me)).json.player, null);
  await b.signIn("hana"); clock.tick(31 * 86400_000);
  assert.equal((await b.send(me)).json.player, null);
});

test("nicknames can be changed, but not to a taken or rude one", async () => {
  const a = new Browser(), b = new Browser(); await a.signIn("hana"); await b.signIn("dawit");
  assert.equal((await a.send(me, "PATCH", "/api/me", { nickname: "Ice Queen" })).status, 200);
  assert.deepEqual((await a.send(me)).json.player, { nickname: "Ice Queen", named: true, staff: false, hidden: false });
  assert.equal((await b.send(me, "PATCH", "/api/me", { nickname: "ice queen" })).status, 409);
  assert.equal((await b.send(me, "PATCH", "/api/me", { nickname: "<script>" })).status, 422);
  assert.equal((await new Browser().send(me, "PATCH", "/api/me", { nickname: "Ghost" })).status, 401);
});

test("deleting an account removes the player and their scores", async () => {
  const b = new Browser(); await b.signIn("hana"); await b.play(clock, 8);
  assert.equal((await b.send(me, "DELETE", "/api/me")).status, 200);
  assert.equal((await players()).length, 0);
  assert.equal((await app.db.query("select count(*)::int n from runs")).rows[0].n, 0);
  assert.equal((await b.send(leaderboard)).json.top.length, 0);
});
