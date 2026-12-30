import { sql } from "./_lib/db.js";
import { json, Refuse, route } from "./_lib/http.js";
import { publicName, ranking } from "./_lib/ranking.js";
import { addWeeks, weekEnds, weekOf } from "./_lib/weeks.js";

export default route({
  async GET(request, url) {
    if (url.search) throw new Refuse(400, "The leaderboard takes no options.");      // each new address would skip the cache
    const week = weekOf(new Date());
    const top = await ranking(week, 20);
    const last = await sql`select w.place, w.score, p.nickname, p.hidden from winners w left join players p on p.id = w.player_id where w.week = ${addWeeks(week, -1)} and w.cancelled_at is null order by w.place`;
    return json({
      week, endsAt: weekEnds(week).toISOString(),
      top: top.map(r => ({ rank: r.rank, nickname: publicName(r), score: r.score, landed: r.landed })),
      lastWinners: last.map(w => ({ place: w.place, nickname: publicName(w), score: w.score }))
    }, 200, { "cache-control": "public, max-age=0, s-maxage=10" });
  }
});
