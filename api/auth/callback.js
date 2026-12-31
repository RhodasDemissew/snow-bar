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

    const guest = getCookie(request, "sb_guest"), guestHash = guest && hashToken(guest), cookie = await signIn(who, guestHash);
    if (!guest) return end("signed-in", [cookie]);
    const [dropped] = await sql`select 1 from runs where guest_hash = ${guestHash} limit 1`;      // runs that weren't kept, so say so
    return end(dropped ? "signed-in-late" : "signed-in", [cookie, clearCookie("sb_guest")]);
  }
});
