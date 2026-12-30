import { replay } from "../../game/engine.js";
import { sql } from "../_lib/db.js";
import { flagsFor } from "../_lib/flags.js";
import { getCookie, json, readJson, Refuse, route } from "../_lib/http.js";
import { limit, limitAddress } from "../_lib/limits.js";
import { currentPlayer, hashToken } from "../_lib/players.js";
import { standing } from "../_lib/ranking.js";

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;

const answer = async run => json({ score: run.score, landed: run.landed, saved: Boolean(run.player_id), week: run.player_id ? await standing(run.player_id, run.week) : null });

export default route({
  async POST(request) {
    await limitAddress(request, "finish");
    const { runId, taps } = await readJson(request), player = await currentPlayer(request), guest = getCookie(request, "sb_guest");
    const guestHash = guest ? hashToken(guest) : null;
    if (!player && !guestHash) throw new Refuse(404, "We couldn't find that run.");
    if (typeof runId !== "string" || !UUID.test(runId)) throw new Refuse(404, "We couldn't find that run.");

    const find = async () => (await sql`select * from runs where id = ${runId}::uuid`)[0], run = await find();
    const mine = run && (run.player_id ? run.player_id === player?.id : run.guest_hash === guestHash);
    if (!mine) throw new Refuse(404, "We couldn't find that run.");
    await limit("finish:" + (player?.id ?? guestHash), 30);
    if (run.finished_at) return answer(run);              // sent again because our first reply got lost
    const now = new Date(), seconds = (now - new Date(run.started_at)) / 1000;
    if (seconds > 30 * 60) throw new Refuse(410, "That run took too long to send, so it can't be counted.");

    const result = replay(run.seed, taps);
    if (!result.ok || result.ticks / 60 > seconds + 1) throw new Refuse(422, "That run doesn't add up, so it can't be counted.");

    const flags = flagsFor(result, seconds - result.ticks / 60);
    const [saved] = await sql`update runs set finished_at = ${now.toISOString()}::timestamptz, score = ${result.score},
        landed = ${result.landed}, floor = ${result.floor}, perfects = ${result.perfects}, flags = ${flags}, player_id = coalesce(player_id, ${player?.id ?? null}::uuid), guest_hash = ${player ? null : guestHash}
      where id = ${runId}::uuid and finished_at is null returning *`;
    const done = saved || await find();                   // two copies can arrive together
    if (!done) throw new Refuse(404, "We couldn't find that run.");
    return answer(done);
  }
});
