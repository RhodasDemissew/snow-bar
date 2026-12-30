import { sql } from "../_lib/db.js";
import { clearCookie, getCookie, redirect, route } from "../_lib/http.js";
import { limitAddress } from "../_lib/limits.js";
import { hashToken, signIn } from "../_lib/players.js";
import { whoSignedIn } from "../_lib/telegram.js";

export default route({
  async GET(request, url) {
    await limitAddress(request, "login");
    const [state, verifier, to] = (getCookie(request, "sb_signin") || "").split("."), page = to === "staff" ? "/staff" : "/play";
    const end = (result, cookies = []) => redirect(`${page}#${result}`, [clearCookie("sb_signin"), ...cookies]);
    const code = url.searchParams.get("code");
    if (!state || !verifier || !code || url.searchParams.get("state") !== state) return end("signin-failed");

    let who;
    try { who = await whoSignedIn(code, verifier); } catch (e) { console.warn("Sign-in refused:", e.message); return end("signin-failed"); }
    if (!who.phone) return end("phone-needed");

    const { playerId, cookie } = await signIn(who), guest = getCookie(request, "sb_guest");
    if (!guest) return end("signed-in", [cookie]);
    // hand over what they played before signing in
    await sql`update runs set player_id = ${playerId}, guest_hash = null
      where guest_hash = ${hashToken(guest)} and player_id is null and started_at > ${new Date(Date.now() - 86_400_000).toISOString()}::timestamptz`;
    return end("signed-in", [cookie, clearCookie("sb_guest")]);
  }
});
