// Everyone gets a few runs a day that count for prizes. After that they can keep playing for practice.
import { sql } from "./db.js";
import { fingerprint } from "./phone.js";
import { dayStart, weekOf } from "./weeks.js";

export const DAILY = 5;
// Counted against the Telegram account rather than the player's row, so deleting the account doesn't reset it.
export const playerKey = telegramId => "prize:" + fingerprint("telegram:" + telegramId);
export const guestKey = guestHash => "prize:" + guestHash;
const keyOf = (player, guestHash) => player ? playerKey(player.telegram_id) : guestKey(guestHash);

export async function runsLeft(player, guestHash) {
  if (!player && !guestHash) return DAILY;
  const [row] = await sql`select hits from rate_limits where key = ${keyOf(player, guestHash)} and slot = ${dayStart(new Date()).toISOString()}::timestamptz`;
  return Math.max(0, DAILY - (row?.hits ?? 0));
}

// Use up a prize run and create it in one step, so taps at the same moment can't get extra. Nothing comes back once they're used up.
export async function startPrizeRun(player, guestHash, seed) {
  const now = new Date();
  const [run] = await sql`
    with used as (insert into rate_limits (key, slot) values (${keyOf(player, guestHash)}, ${dayStart(now).toISOString()}::timestamptz)
      on conflict (key, slot) do update set hits = rate_limits.hits + 1 where rate_limits.hits < ${DAILY}::int returning hits)
    insert into runs (seed, player_id, guest_hash, week, started_at)
      select ${seed}::int, ${player?.id ?? null}::uuid, ${player ? null : guestHash}::text, ${weekOf(now)}::text, ${now.toISOString()}::timestamptz from used
      returning id, (select hits from used) as used`;
  return run && { id: run.id, left: DAILY - run.used };
}
