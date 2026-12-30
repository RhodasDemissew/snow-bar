import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import { useDatabase } from "../api/_lib/db.js";
import { startFakeTelegram } from "../scripts/fake-telegram.js";
import { createGame, step, drop, RULES } from "../game/engine.js";
import login from "../api/auth/login.js";
import callback from "../api/auth/callback.js";
import start from "../api/runs/start.js";
import finish from "../api/runs/finish.js";

export const ORIGIN = "http://localhost:4173";

export async function boot() {
  const db = new PGlite();
  await db.exec(await readFile(new URL("../db/schema.sql", import.meta.url), "utf8"));
  useDatabase(async (parts, ...values) => (await db.sql(parts, ...values)).rows);
  const telegram = await startFakeTelegram();
  Object.assign(process.env, {
    APP_ORIGIN: ORIGIN, TELEGRAM_CLIENT_ID: "777", TELEGRAM_CLIENT_SECRET: "test-secret", TELEGRAM_BOT_TOKEN: "777:bot",
    TELEGRAM_ISSUER: telegram.issuer, TELEGRAM_API: telegram.issuer, PHONE_KEY: Buffer.alloc(32, 7).toString("base64"), STAFF_PHONES: "0911000009, +251 911 000 099"
  });
  return {
    db, telegram,
    async reset() { await db.exec("truncate players, sessions, runs, winners, marks, rate_limits cascade"); telegram.messages.length = 0; telegram.refuseMessages = false; telegram.tamper = {}; },
    async stop() { await telegram.stop(); await db.close(); }
  };
}

// A browser: keeps cookies and sends the right Origin unless told otherwise.
export class Browser {
  constructor(ip = "10.0.0.1") { this.cookies = new Map(); this.ip = ip; }
  async send(handler, method = "GET", path = "/", body, headers = {}) {
    const h = new Headers({ "x-forwarded-for": this.ip, cookie: [...this.cookies].map(c => c.join("=")).join("; ") });
    if (method !== "GET") h.set("origin", ORIGIN);
    for (const [k, v] of Object.entries(headers)) v === null ? h.delete(k) : h.set(k, v);
    const res = await handler.fetch(new Request(ORIGIN + path, { method, headers: h, body: body === undefined ? undefined : typeof body === "string" ? body : JSON.stringify(body) }));
    for (const c of res.headers.getSetCookie()) {
      const [pair, ...attrs] = c.split("; "), i = pair.indexOf("=");
      if (attrs.includes("Max-Age=0")) this.cookies.delete(pair.slice(0, i)); else this.cookies.set(pair.slice(0, i), pair.slice(i + 1));
    }
    const text = await res.text();
    return { status: res.status, headers: res.headers, text, json: text.startsWith("{") ? JSON.parse(text) : null };
  }
  async signIn(who) {
    const go = await this.send(login, "GET", "/api/auth/login");
    const back = await fetch(go.headers.get("location") + "&as=" + who, { redirect: "manual" });
    const url = new URL(back.headers.get("location"));
    this.lastCallback = url.pathname + url.search;
    return this.send(callback, "GET", this.lastCallback);
  }
  // Start a run, wait as long as it takes to play, and send it in. `clock.tick` moves the fake time.
  async play(clock, landed, wobble = 700) {
    const { json: run } = await this.send(start, "POST", "/api/runs/start", {});
    const taps = playTaps(run.seed, landed, wobble);
    clock.tick(Math.ceil(taps.at(-1) / 60 * 1000) + 1000);
    return { run, taps, ...(await this.send(finish, "POST", "/api/runs/finish", { runId: run.runId, taps })) };
  }
}

export function playTaps(seed, landed, wobble = 0) {
  const g = createGame(seed), taps = [];
  while (g.landed < landed) {
    const want = typeof wobble === "function" ? wobble(g) : g.landed % 3 === 1 ? wobble : 0;
    while (g.tick - g.spawnTick < RULES.settle || Math.abs(g.scoop.x - g.tower.at(-1).x - want) * 2 > g.scoop.speed) { step(g); if (g.over) throw new Error("run ended early"); }
    if (drop(g)) taps.push(g.tick);
  }
  return taps;
}
