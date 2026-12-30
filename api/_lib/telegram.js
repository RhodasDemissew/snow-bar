import { createHash } from "node:crypto";
import { createRemoteJWKSet, jwtVerify } from "jose";
import { origin } from "./http.js";
import { normalizePhone } from "./phone.js";

// Only the local preview and tests may point these somewhere else.
const issuer = () => (!process.env.VERCEL && process.env.TELEGRAM_ISSUER) || "https://oauth.telegram.org";
const botApi = () => (!process.env.VERCEL && process.env.TELEGRAM_API) || "https://api.telegram.org";
const callbackUrl = () => origin() + "/api/auth/callback";
let keys, keysFor;

export function signInUrl(state, verifier) {
  const url = new URL(issuer() + "/auth");
  url.search = new URLSearchParams({
    client_id: process.env.TELEGRAM_CLIENT_ID, redirect_uri: callbackUrl(), response_type: "code", scope: "openid profile phone telegram:bot_access",
    state, code_challenge: createHash("sha256").update(verifier).digest("base64url"), code_challenge_method: "S256"
  });
  return url.href;
}

// Swap the one-time code for a signed ID token, and check that Telegram signed it for this site.
export async function whoSignedIn(code, verifier) {
  const id = process.env.TELEGRAM_CLIENT_ID;
  const res = await fetch(issuer() + "/token", {
    method: "POST", signal: AbortSignal.timeout(8000),
    headers: { "content-type": "application/x-www-form-urlencoded", authorization: "Basic " + Buffer.from(`${id}:${process.env.TELEGRAM_CLIENT_SECRET}`).toString("base64") },
    body: new URLSearchParams({ grant_type: "authorization_code", code, redirect_uri: callbackUrl(), client_id: id, code_verifier: verifier })
  });
  if (!res.ok) throw new Error(`Telegram refused the sign-in code (${res.status})`);
  const { id_token } = await res.json();
  if (keysFor !== issuer()) { keysFor = issuer(); keys = createRemoteJWKSet(new URL(keysFor + "/.well-known/jwks.json")); }
  const { payload } = await jwtVerify(id_token, keys, { issuer: issuer(), audience: id, algorithms: ["RS256"], requiredClaims: ["sub", "exp"], clockTolerance: 30 });
  const phone = payload.phone_number && payload.phone_number_verified !== false ? normalizePhone(payload.phone_number) : null;
  if (phone && payload.phone_number_verified === undefined) console.warn("Telegram did not say whether this phone number is verified");
  return { telegramId: String(payload.sub), chatId: payload.id ? String(payload.id) : null, phone };
}

// Returns whether Telegram accepted the message.
export async function sendMessage(chatId, text) {
  if (!chatId) return false;
  try {
    const res = await fetch(`${botApi()}/bot${process.env.TELEGRAM_BOT_TOKEN}/sendMessage`, {
      method: "POST", signal: AbortSignal.timeout(6000), headers: { "content-type": "application/json" }, body: JSON.stringify({ chat_id: chatId, text })
    });
    return res.ok;
  } catch { return false; }        // never log the error: its address contains the bot token
}
