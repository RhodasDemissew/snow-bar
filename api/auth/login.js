import { redirect, route, setCookie } from "../_lib/http.js";
import { limitAddress } from "../_lib/limits.js";
import { newToken } from "../_lib/players.js";
import { signInUrl } from "../_lib/telegram.js";

export default route({
  async GET(request, url) {
    await limitAddress(request, "login");
    const state = newToken(), verifier = newToken(), page = url.searchParams.get("to") === "staff" ? "staff" : "play";
    return redirect(signInUrl(state, verifier), [setCookie("sb_signin", `${state}.${verifier}.${page}`, 600)]);
  }
});
