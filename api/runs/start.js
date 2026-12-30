import { randomInt } from "node:crypto";
import { sql } from "../_lib/db.js";
import { getCookie, json, route, setCookie } from "../_lib/http.js";
import { limit, limitAddress } from "../_lib/limits.js";
import { currentPlayer, hashToken, newToken } from "../_lib/players.js";
import { addWeeks, weekOf } from "../_lib/weeks.js";

const DAY = 86_400_000, GUESTS_FULL = "Guest runs are full for today, so this one is just for practice. Sign in to play for the leaderboard.";

export default route({
  async POST(request) {
    await limitAddress(request, "start");
    const player = await currentPlayer(request), guest = player ? null : getCookie(request, "sb_guest") || newToken();
    const owner = player ? player.id : hashToken(guest), now = new Date();
    // Guests can drop their cookie to look new, so together they get a daily allowance that can't fill the database.
    if (player) await limit("starts:" + owner, 1000, 86_400, "That's a lot of runs for one day. Come back tomorrow.");
    else {
      await limitAddress(request, "guest", 5000, 86_400, GUESTS_FULL);
      await limit("guests", 30_000, 86_400, GUESTS_FULL);
    }
    await limit("start:" + owner, 20);
    if (randomInt(100) === 0) await tidy(now);

    const seed = randomInt(-(2 ** 31), 2 ** 31);
    const [run] = await sql`insert into runs (seed, player_id, guest_hash, week, started_at)
      values (${seed}, ${player?.id ?? null}, ${player ? null : owner}, ${weekOf(now)}, ${now.toISOString()}::timestamptz) returning id`;
    return json({ runId: run.id, seed }, 200, guest ? { "set-cookie": setCookie("sb_guest", guest, 86_400) } : {});
  }
});

// Now and then, clear out what's no longer needed.
async function tidy(now) {
  const ago = days => new Date(now - days * DAY).toISOString();
  await sql`delete from rate_limits where slot < ${ago(1)}::timestamptz`;
  await sql`delete from sessions where expires_at < ${now.toISOString()}::timestamptz`;
  await sql`delete from runs where started_at < ${ago(1)}::timestamptz and (player_id is null or finished_at is null)`;
  await sql`delete from runs where week < ${addWeeks(weekOf(now), -8)}`;
  await sql`delete from marks where reason = 'won' and week < ${addWeeks(weekOf(now), -8)}`;
}
