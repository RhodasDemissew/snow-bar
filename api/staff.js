import { randomInt } from "node:crypto";
import { sql } from "./_lib/db.js";
import { json, readJson, Refuse, route } from "./_lib/http.js";
import { marksOf, phoneOf, requireStaff } from "./_lib/players.js";
import { isStaffPhone } from "./_lib/phone.js";
import { PLACES, PRIZES } from "./_lib/prizes.js";
import { ranking } from "./_lib/ranking.js";
import { sendMessage } from "./_lib/telegram.js";
import { addWeeks, canConfirm, claimBy, weekOf } from "./_lib/weeks.js";

const LETTERS = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";      // no 0/O or 1/I/L to misread at the counter
const newCode = () => Array.from({ length: 8 }, () => LETTERS[randomInt(LETTERS.length)]).join("").replace(/^(.{4})/, "$1-");
const tidyCode = code => String(code ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "").replace(/^(.{4})/, "$1-");
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;

// The week's top players, with the reason anyone is passed over for a prize.
async function contenders(week) {
  // later weeks count too, in case weeks are confirmed out of order
  const [rows, won, played] = await Promise.all([
    ranking(week, 50),
    sql`select who from marks where reason = 'won' and week in (${addWeeks(week, -2)}, ${addWeeks(week, -1)}, ${addWeeks(week, 1)}, ${addWeeks(week, 2)})`,
    sql`select player_id, count(*)::int as runs, (count(*) filter (where flags <> ''))::int as flagged from runs where week = ${week} and score > 0 and player_id is not null group by player_id`
  ]);
  const winners = new Set(won.map(w => w.who)), counts = new Map(played.map(p => [p.player_id, p])), phones = new Set();
  return rows.map(r => {
    const phone = phoneOf(r), marks = marksOf(r.telegram_id, phone), again = phones.has(phone); phones.add(phone);
    const skip = isStaffPhone(phone) ? "Staff can't win prizes" : marks.some(m => winners.has(m)) ? "Won within two weeks of this one" : again ? "Same phone number as a player above" : null;
    return { ...r, phone, marks, skip, runs: counts.get(r.player_id)?.runs ?? 0, flagged: counts.get(r.player_id)?.flagged ?? 0 };
  });
}
const winnersOf = week => sql`select w.*, p.nickname, p.telegram_id, p.phone_sealed from winners w left join players p on p.id = w.player_id where w.week = ${week} order by w.place`;
const card = w => ({
  week: w.week, place: w.place, prize: PRIZES[w.place], score: w.score, nickname: w.nickname ?? "Deleted account", phoneEnds: w.phone_sealed ? phoneOf(w).slice(-4) : null,
  given: Boolean(w.given_at), cancelled: Boolean(w.cancelled_at), claimBy: claimBy(new Date(w.confirmed_at)).toISOString()
});

const ACTIONS = {
  async confirm({ week, expected }) {
    if (!/^\d{4}-\d\d-\d\d$/.test(week) || weekOf(new Date(week)) !== week) throw new Refuse(400, "Pick a week first.");
    if (!canConfirm(week, Date.now())) throw new Refuse(409, "This week isn't over yet.");
    if ((await winnersOf(week)).length) throw new Refuse(409, "This week's winners are already confirmed.");
    const next = (await contenders(week)).filter(c => !c.skip).slice(0, 3);
    if (!next.length) throw new Refuse(409, "Nobody can win a prize this week.");
    if (JSON.stringify(next.map(c => c.player_id)) !== JSON.stringify(expected)) throw new Refuse(409, "The top three changed while you were looking. Check the list again.");

    const now = new Date(), rows = next.map((c, i) => ({ place: i + 1, player_id: c.player_id, score: c.score, code: newCode(), marks: c.marks }));
    const made = await sql`
      with chosen as (select * from jsonb_to_recordset(${JSON.stringify(rows)}::jsonb) as c (place int, player_id uuid, score int, code text, marks jsonb)),
      made as (insert into winners (week, place, player_id, score, code, confirmed_at)
        select ${week}::text, place, player_id, score, code, ${now.toISOString()}::timestamptz from chosen on conflict do nothing returning place),
      noted as (insert into marks (who, reason, week)
        select m.who, 'won', ${week}::text from chosen join made using (place) cross join jsonb_array_elements_text(chosen.marks) as m (who) on conflict do nothing)
      select place from made`;
    if (!made.length) throw new Refuse(409, "This week's winners are already confirmed.");

    const by = claimBy(now).getTime() - 1;
    const day = new Intl.DateTimeFormat("en-GB", { weekday: "long", day: "numeric", month: "long", timeZone: "Africa/Addis_Ababa" }).format(by);
    await Promise.all(rows.map(async w => {
      const [p] = await sql`select chat_id from players where id = ${w.player_id}`;
      const sent = await sendMessage(p?.chat_id, `You came ${PLACES[w.place]} in Snow Stack with ${w.score} points!\n\nYour prize: ${PRIZES[w.place]}\nYour code: ${w.code}\n\nShow this code at Snow Bar, Ambassador Mall, 3rd floor, by ${day}.`);
      if (sent) await sql`update winners set notified = true where week = ${week} and place = ${w.place}`;
    }));
    return { ok: true };
  },

  async lookup({ code }) {
    const [w] = await sql`select w.*, p.nickname, p.telegram_id, p.phone_sealed from winners w left join players p on p.id = w.player_id where w.code = ${tidyCode(code)}`;
    if (!w) throw new Refuse(404, "No prize has that code. Check it and try again.");
    return { winner: card(w) };
  },

  async give({ code }) {
    const [w] = await sql`update winners set given_at = ${new Date().toISOString()}::timestamptz where code = ${tidyCode(code)} and given_at is null and cancelled_at is null returning week`;
    if (!w) throw new Refuse(409, "This prize has already been given or cancelled, or the code is wrong.");
    return { ok: true };
  },

  hide: ({ playerId }) => change(playerId, sql`update players set hidden = true where id = ${uuid(playerId)}::uuid returning id`),
  show: ({ playerId }) => change(playerId, sql`update players set hidden = false where id = ${uuid(playerId)}::uuid returning id`),
  // Blocking also cancels a prize that hasn't been collected; unblocking brings it back.
  async block({ playerId }) {
    const [byTelegram, byPhone] = await marksFor(playerId);
    await sql`insert into marks (who, reason) values (${byTelegram}, 'blocked'), (${byPhone}, 'blocked') on conflict do nothing`;
    await sql`update winners set cancelled_at = ${new Date().toISOString()}::timestamptz where player_id = ${playerId}::uuid and given_at is null and cancelled_at is null`;
    return change(playerId, sql`update players set blocked = true where id = ${playerId}::uuid returning id`);
  },
  async unblock({ playerId }) {
    const [byTelegram, byPhone] = await marksFor(playerId);
    await sql`delete from marks where reason = 'blocked' and who in (${byTelegram}, ${byPhone})`;
    await sql`update winners set cancelled_at = null where player_id = ${playerId}::uuid`;
    return change(playerId, sql`update players set blocked = false where id = ${playerId}::uuid returning id`);
  }
};
async function marksFor(playerId) {
  const [p] = await sql`select telegram_id, phone_sealed from players where id = ${uuid(playerId)}::uuid`;
  if (!p) throw new Refuse(404, "That player no longer exists.");
  return marksOf(p.telegram_id, phoneOf(p));
}
function uuid(id) { if (typeof id !== "string" || !UUID.test(id)) throw new Refuse(404, "That player no longer exists."); return id; }
async function change(id, update) { if (!(await update).length) throw new Refuse(404, "That player no longer exists."); return { ok: true }; }

export default route({
  async GET(request, url) {
    await requireStaff(request);
    const now = new Date(), current = weekOf(now), weeks = [0, -1, -2, -3, -4].map(n => addWeeks(current, n));
    const asked = url.searchParams.get("week"), week = weeks.includes(asked) ? asked : weeks[1];
    const [list, winners, blocked] = await Promise.all([contenders(week), winnersOf(week), sql`select id, nickname from players where blocked order by nickname`]);
    return json({
      week, weeks, current, canConfirm: canConfirm(week, now.getTime()) && !winners.length,
      top: list.slice(0, 10).map(c => ({ playerId: c.player_id, rank: c.rank, nickname: c.nickname, hidden: c.hidden, score: c.score, landed: c.landed, perfects: c.perfects, runs: c.runs, flagged: c.flagged, joined: new Date(c.created_at).toISOString(), flags: c.flags, phoneEnds: c.phone.slice(-4), skip: c.skip })),
      next: list.filter(c => !c.skip).slice(0, 3).map((c, i) => ({ playerId: c.player_id, place: i + 1, nickname: c.nickname, score: c.score, flags: c.flags, prize: PRIZES[i + 1] })),
      // staff need the full number only for winners, so they can call if Telegram didn't get through
      winners: winners.map(w => ({ ...card(w), notified: w.notified, phone: w.phone_sealed ? "+" + phoneOf(w) : null })),
      blocked: blocked.map(p => ({ playerId: p.id, nickname: p.nickname }))
    });
  },

  async POST(request) {
    await requireStaff(request);
    const body = await readJson(request), action = Object.hasOwn(ACTIONS, body.action) && ACTIONS[body.action];
    if (!action) throw new Refuse(400, "That isn't something this page can do.");
    return json(await action(body));
  }
});
