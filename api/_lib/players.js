import { createHash, randomBytes, randomInt } from "node:crypto";
import { sql } from "./db.js";
import { getCookie, Refuse, setCookie } from "./http.js";
import { fingerprint, isStaffPhone, seal, unseal } from "./phone.js";

const SESSION_DAYS = 30;
export const newToken = () => randomBytes(32).toString("base64url");
export const hashToken = token => createHash("sha256").update(token).digest("base64url");

export async function currentPlayer(request) {
  const token = getCookie(request, "sb_session");
  if (!token) return null;
  const [p] = await sql`select p.* from sessions s join players p on p.id = s.player_id
    where s.token_hash = ${hashToken(token)} and s.expires_at > ${new Date().toISOString()}::timestamptz`;
  return p || null;
}
export async function requirePlayer(request) {
  const p = await currentPlayer(request);
  if (!p) throw new Refuse(401, "Sign in with Telegram first.");
  return p;
}
export const phoneOf = p => unseal(p.phone_sealed, p.telegram_id);
export const isStaff = p => isStaffPhone(phoneOf(p));
export async function requireStaff(request) {
  const p = await requirePlayer(request);
  if (!isStaff(p)) throw new Refuse(403, "This page is for Snow Bar staff.");
  return p;
}

// Fingerprints that outlive an account, so deleting it can't clear a block or a recent win.
export const marksOf = (telegramId, phone) => [fingerprint("telegram:" + telegramId), fingerprint("phone:" + phone)];

// Create or update the account behind a verified Telegram sign-in, and open a session.
export async function signIn({ telegramId, chatId, phone }) {
  const sealed = seal(phone, telegramId), [byTelegram, byPhone] = marksOf(telegramId, phone);
  const blocked = (await sql`select 1 from marks where reason = 'blocked' and who in (${byTelegram}, ${byPhone})`).length > 0;
  let [player] = await sql`update players set phone_sealed = ${sealed}, chat_id = ${chatId}, blocked = blocked or ${blocked}::boolean where telegram_id = ${telegramId} returning id`;
  for (let i = 0; !player && i < 6; i++) {
    const nickname = `Chiller ${randomInt(1000, 1_000_000)}`;          // their Telegram name stays private
    [player] = await sql`insert into players (telegram_id, chat_id, phone_sealed, nickname, blocked) values (${telegramId}, ${chatId}, ${sealed}, ${nickname}, ${blocked}::boolean)
      on conflict do nothing returning id`;
    // a double tap can create the account in another request at the same time
    if (!player) [player] = await sql`select id from players where telegram_id = ${telegramId}`;
  }
  if (!player) throw new Error("could not create a player");
  const token = newToken(), expires = new Date(Date.now() + SESSION_DAYS * 86_400_000).toISOString();
  await sql`insert into sessions (token_hash, player_id, expires_at) values (${hashToken(token)}, ${player.id}, ${expires}::timestamptz)`;
  return { playerId: player.id, cookie: setCookie("sb_session", token, SESSION_DAYS * 86_400) };
}
