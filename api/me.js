import { DAILY, runsLeft } from "./_lib/allowance.js";
import { sql } from "./_lib/db.js";
import { clearCookie, getCookie, json, readJson, Refuse, route } from "./_lib/http.js";
import { limit } from "./_lib/limits.js";
import { cleanNickname } from "./_lib/names.js";
import { currentPlayer, hashToken, isStaff, rememberLeaving, requirePlayer } from "./_lib/players.js";
import { PRIZES } from "./_lib/prizes.js";
import { standing } from "./_lib/ranking.js";
import { claimBy, weekOf } from "./_lib/weeks.js";

export default route({
  async GET(request) {
    const p = await currentPlayer(request), guest = p ? null : getCookie(request, "sb_guest"), runs = { left: await runsLeft(p, guest && hashToken(guest)), of: DAILY };
    if (!p) return json({ player: null, runs });
    const won = await sql`select * from winners where player_id = ${p.id} and cancelled_at is null and confirmed_at > ${new Date(Date.now() - 35 * 86_400_000).toISOString()}::timestamptz order by week desc`;
    return json({
      runs, player: { nickname: p.nickname, named: p.named, staff: isStaff(p), hidden: p.hidden },
      week: await standing(p.id, weekOf(new Date())),
      prizes: won.map(w => ({ week: w.week, place: w.place, prize: PRIZES[w.place], code: w.code, given: Boolean(w.given_at), claimBy: claimBy(new Date(w.confirmed_at)).toISOString() }))
    });
  },

  async PATCH(request) {
    const p = await requirePlayer(request), nickname = cleanNickname((await readJson(request)).nickname);
    await limit("nickname:" + p.id, 10, 3600);
    if (!nickname) throw new Refuse(422, "Use 2 to 16 letters or numbers, and keep it friendly.");
    const [taken] = await sql`select 1 from players where lower(nickname) = lower(${nickname}) and id <> ${p.id}`;
    if (taken) throw new Refuse(409, "Someone already has that name. Try another.");
    try { await sql`update players set nickname = ${nickname}, named = true where id = ${p.id}`; }
    catch (e) { if (e.code === "23505") throw new Refuse(409, "Someone already has that name. Try another."); throw e; }
    return json({ nickname });
  },

  async DELETE(request) {
    const p = await requirePlayer(request);
    await sql`update winners set cancelled_at = ${new Date().toISOString()}::timestamptz where player_id = ${p.id} and given_at is null and cancelled_at is null`;
    await rememberLeaving(p);
    await sql`delete from players where id = ${p.id}`;          // sessions and runs go with it
    return json({ ok: true }, 200, { "set-cookie": clearCookie("sb_session") });
  }
});
