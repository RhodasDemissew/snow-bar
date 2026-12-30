// Phone numbers are kept encrypted (AES-256-GCM). The owner's Telegram ID is bound in, so a copied value won't open for anyone else.
import { createCipheriv, createDecipheriv, createHmac, randomBytes } from "node:crypto";

function key() {
  const k = Buffer.from(process.env.PHONE_KEY || "", "base64");
  if (k.length !== 32) throw new Error("PHONE_KEY must be 32 random bytes in base64");
  return k;
}
export function seal(phone, owner) {
  const iv = randomBytes(12), c = createCipheriv("aes-256-gcm", key(), iv).setAAD(Buffer.from(owner));
  const body = Buffer.concat([c.update(phone, "utf8"), c.final()]);
  return Buffer.concat([iv, c.getAuthTag(), body]).toString("base64url");
}
export function unseal(sealed, owner) {
  const b = Buffer.from(sealed, "base64url");
  const d = createDecipheriv("aes-256-gcm", key(), b.subarray(0, 12), { authTagLength: 16 }).setAAD(Buffer.from(owner)).setAuthTag(b.subarray(12, 28));
  return Buffer.concat([d.update(b.subarray(28)), d.final()]).toString("utf8");
}
// 0911..., +251 911... and 251911... are all the same number.
export const normalizePhone = typed => String(typed).replace(/\D/g, "").replace(/^0(?=\d{9}$)/, "251");
export const isStaffPhone = phone => (process.env.STAFF_PHONES || "").split(",").map(normalizePhone).filter(Boolean).includes(phone);
// A fingerprint for rate limiting, so addresses aren't stored.
export const fingerprint = value => createHmac("sha256", key()).update(value).digest("base64url").slice(0, 22);
