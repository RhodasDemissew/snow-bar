import { sql } from "./db.js";
import { Refuse } from "./http.js";
import { fingerprint } from "./phone.js";

// Refuse the request once `key` has been used more than `max` times in the current window.
export async function limit(key, max, seconds = 60, message = "That's a lot of tries. Wait a minute, then go again.") {
  const slot = new Date(Math.floor(Date.now() / (seconds * 1000)) * seconds * 1000).toISOString();
  const [{ hits }] = await sql`insert into rate_limits (key, slot) values (${key}, ${slot}::timestamptz)
    on conflict (key, slot) do update set hits = rate_limits.hits + 1 returning hits`;
  if (hits > max) throw new Refuse(429, message);
}
// Kept loose: a whole mall can share one address.
export const limitAddress = (request, what, max = 300, ...rest) =>
  limit(`${what}:${fingerprint((request.headers.get("x-forwarded-for") || "").split(",")[0].trim())}`, max, ...rest);
