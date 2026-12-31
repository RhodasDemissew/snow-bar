import { createHash, randomBytes, randomInt } from "node:crypto";
import { guestKey, playerKey } from "./allowance.js";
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

// Remember who deleted an account, for as long as wins are kept, so that signing up again doesn't count as their first time.
// The row's slot is when it stops mattering; the usual tidying up removes it after that.
const leftKey = telegramId => "left:" + fingerprint("telegram:" + telegramId);
export const rememberLeaving = p => sql`insert into rate_limits (key, slot) values (${leftKey(p.telegram_id)}, ${new Date(Date.now() + 56 * 86_400_000).toISOString()}::timestamptz) on conflict do nothing`;

// Create or update the account behind a verified Telegram sign-in, and open a session.
// What a guest played before signing in is kept the first time only. Otherwise people could sign out,
// play as often as they like, and sign in once a run went well.
export async function signIn({ telegramId, chatId, phone }, guestHash = null) {
  const sealed = seal(phone, telegramId), [byTelegram, byPhone] = marksOf(telegramId, phone);
  const blocked = (await sql`select 1 from marks where reason = 'blocked' and who in (${byTelegram}, ${byPhone})`).length > 0;
  let [player] = await sql`update players set phone_sealed = ${sealed}, chat_id = ${chatId}, blocked = blocked or ${blocked}::boolean where telegram_id = ${telegramId} returning id`;
  for (let i = 0; !player && i < 6; i++) {
    const nickname = `Chiller ${randomInt(1000, 1_000_000)}`;          // their Telegram name stays private
    const now = Date.now();
    // One step, so a failure can't leave an account behind without the runs that belong to it.
    [player] = await sql`
      with made as (insert into players (telegram_id, chat_id, phone_sealed, nickname, blocked) values (${telegramId}, ${chatId}, ${sealed}, ${nickname}, ${blocked}::boolean)
        on conflict do nothing returning id),
      first_time as (select id from made where not exists (select 1 from rate_limits where key = ${leftKey(telegramId)} and slot > ${new Date(now).toISOString()}::timestamptz)),
      kept as (update runs set player_id = first_time.id, guest_hash = null from first_time
        where guest_hash = ${guestHash}::text and player_id is null and started_at > ${new Date(now - 86_400_000).toISOString()}::timestamptz),
      counted as (insert into rate_limits (key, slot, hits) select ${playerKey(telegramId)}::text, r.slot, r.hits from rate_limits r, first_time where r.key = ${guestKey(guestHash)}::text
        on conflict (key, slot) do update set hits = rate_limits.hits + excluded.hits)
      select id from made`;
    // a double tap can create the account in another request at the same time
    if (!player) [player] = await sql`select id from players where telegram_id = ${telegramId}`;
  }
  if (!player) throw new Error("could not create a player");
  const token = newToken(), expires = new Date(Date.now() + SESSION_DAYS * 86_400_000).toISOString();
  await sql`insert into sessions (token_hash, player_id, expires_at) values (${hashToken(token)}, ${player.id}, ${expires}::timestamptz)`;
  return setCookie("sb_session", token, SESSION_DAYS * 86_400);
}
