import { sql } from "./db.js";

// Each player's best run of the week, in order. Private: callers choose what to show.
export const ranking = (week, count) => sql`
  with best as (
    select distinct on (r.player_id) r.player_id, r.id as run_id, r.score, r.landed, r.perfects, r.flags, r.finished_at
    from runs r join players p on p.id = r.player_id and not p.blocked
    where r.week = ${week} and r.score > 0
    order by r.player_id, r.score desc, r.finished_at, r.id)
  select row_number() over (order by b.score desc, b.finished_at, b.run_id)::int as rank, b.*, p.nickname, p.hidden, p.telegram_id, p.phone_sealed, p.created_at
  from best b join players p on p.id = b.player_id order by rank limit ${count}`;

export async function standing(playerId, week) {
  const [row] = await sql`
    with best as (
      select distinct on (r.player_id) r.player_id, r.id as run_id, r.score, r.finished_at
      from runs r join players p on p.id = r.player_id and not p.blocked
      where r.week = ${week} and r.score > 0
      order by r.player_id, r.score desc, r.finished_at, r.id),
    ranked as (select player_id, score, row_number() over (order by score desc, finished_at, run_id)::int as rank from best)
    select score, rank from ranked where player_id = ${playerId}`;
  return { best: row?.score ?? null, rank: row?.rank ?? null };
}
export const publicName = p => p.hidden || !p.nickname ? "Hidden name" : p.nickname;
