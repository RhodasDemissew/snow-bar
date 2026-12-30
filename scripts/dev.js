// Local preview of the whole site: pages, server code, a throwaway database and a pretend Telegram.
// Nothing here touches the live site. Usage: npm run dev
import { createServer } from "node:http";
import { randomBytes } from "node:crypto";
import { readFile } from "node:fs/promises";
import { extname, join, normalize, sep } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { PGlite } from "@electric-sql/pglite";
import { useDatabase } from "../api/_lib/db.js";
import { seal } from "../api/_lib/phone.js";
import { addWeeks, weekOf } from "../api/_lib/weeks.js";
import { startFakeTelegram } from "./fake-telegram.js";

const root = fileURLToPath(new URL("..", import.meta.url));
const port = Number(process.env.PORT) || 4173;
const types = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".png": "image/png", ".jpg": "image/jpeg", ".webp": "image/webp" };
const { headers: rules } = JSON.parse(await readFile(join(root, "vercel.json"), "utf8"));

const telegram = await startFakeTelegram({ port: port + 1 });
Object.assign(process.env, {
  APP_ORIGIN: `http://localhost:${port}`, TELEGRAM_CLIENT_ID: "777", TELEGRAM_CLIENT_SECRET: "test-secret", TELEGRAM_BOT_TOKEN: "777:local",
  TELEGRAM_ISSUER: telegram.issuer, TELEGRAM_API: telegram.issuer, PHONE_KEY: randomBytes(32).toString("base64"), STAFF_PHONES: "0911000009"
});
const db = new PGlite();
await db.exec(await readFile(join(root, "db/schema.sql"), "utf8"));
const sql = async (parts, ...values) => (await db.sql(parts, ...values)).rows;
useDatabase(sql);

// Sample players, so the leaderboard and staff page have something to show
const now = new Date(), week = weekOf(now), before = addWeeks(week, -1);
for (const [i, [name, last, current, flags]] of [["Selam", 1840, 1210, ""], ["Abel T.", 2315, 905, ""], ["ሃና", 990, 1475, ""], ["Kidus", 5260, 0, "robotic timing"], ["Ruth", 1405, 640, ""], ["Bini", 610, 1130, ""], ["Dawit", 2050, 0, ""]].entries()) {
  // Dawit is also on the pretend Telegram sign-in page, so you can sign in as a winner
  const real = name === "Dawit", id = real ? "9002" : "demo" + i, phone = real ? "251911000002" : "25191155000" + i;
  const [p] = await sql`insert into players (telegram_id, chat_id, phone_sealed, nickname, named) values (${id}, ${real ? "1002" : null}, ${seal(phone, id)}, ${name}, true) returning id`;
  for (const [w, score, f] of [[before, last, flags], [week, current, ""]]) if (score) {
    const at = new Date(Math.min(Date.parse(w) + 6 * 3_600_000, now)).toISOString();
    await sql`insert into runs (seed, player_id, week, started_at, finished_at, score, landed, floor, perfects, flags) values (1, ${p.id}, ${w}, ${at}::timestamptz, ${at}::timestamptz, ${score}, ${Math.round(score / 27)}, ${Math.floor(score / 135)}, ${Math.round(score / 60)}, ${f})`;
  }
}

async function runApi(req, url) {
  let mod;
  if (/^\/api\/[a-z/]+$/.test(url.pathname)) try { mod = await import(pathToFileURL(join(root, url.pathname + ".js"))); } catch (e) { if (e.code !== "ERR_MODULE_NOT_FOUND") throw e; }
  if (!mod) return new Response("Not found", { status: 404 });
  const parts = []; for await (const p of req) parts.push(p);
  const headers = new Headers(req.headers); headers.set("x-forwarded-for", req.socket.remoteAddress);
  return mod.default.fetch(new Request(url, { method: req.method, headers, body: parts.length ? Buffer.concat(parts) : undefined }));
}

createServer(async (req, res) => {
  const url = new URL(req.url, process.env.APP_ORIGIN);
  try {
    if (url.pathname.startsWith("/api/")) {
      const r = await runApi(req, url), cookies = r.headers.getSetCookie();
      const headers = Object.fromEntries(r.headers); if (cookies.length) headers["set-cookie"] = cookies;
      return res.writeHead(r.status, headers).end(Buffer.from(await r.arrayBuffer()));
    }
    let path = decodeURIComponent(url.pathname);
    if (path.endsWith("/")) path += "index.html";
    if (!extname(path)) path += ".html";
    const file = normalize(join(root, path)), folders = file.slice(root.length).split(sep);
    if (!file.startsWith(root) || folders.some(p => p.startsWith(".")) || ["node_modules", "api", "test", "scripts"].includes(folders[0]) || !types[extname(file)]) throw 0;
    const body = await readFile(file), headers = { "content-type": types[extname(file)] };
    for (const r of rules) if (new RegExp(`^${r.source}$`).test(url.pathname)) for (const h of r.headers) headers[h.key] = h.value;
    res.writeHead(200, { ...headers, "cache-control": "no-store" }).end(body);
  } catch (e) { if (e && e.code !== "ENOENT") console.error(e); res.writeHead(e && e.code !== "ENOENT" ? 500 : 404, { "content-type": "text/plain" }).end("Not found"); }
}).listen(port, "127.0.0.1", () => console.log(`Snow Bar on http://localhost:${port} (pretend Telegram on ${port + 1})`));
