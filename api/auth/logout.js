import { sql } from "../_lib/db.js";
import { clearCookie, getCookie, json, route } from "../_lib/http.js";
import { hashToken } from "../_lib/players.js";

export default route({
  async POST(request) {
    const token = getCookie(request, "sb_session");
    if (token) await sql`delete from sessions where token_hash = ${hashToken(token)}`;
    return json({ ok: true }, 200, { "set-cookie": clearCookie("sb_session") });
  }
});
