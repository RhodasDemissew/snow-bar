import test from "node:test";
import assert from "node:assert/strict";
import { weekOf, weekEnds, addWeeks, claimBy } from "../api/_lib/weeks.js";
import { seal, unseal, normalizePhone } from "../api/_lib/phone.js";
import { cleanNickname } from "../api/_lib/names.js";

test("weeks run Monday to Sunday in Addis time (UTC+3)", () => {
  assert.equal(weekOf(new Date("2027-01-03T20:59:59Z")), "2026-12-28");   // Sunday 23:59:59 in Addis
  assert.equal(weekOf(new Date("2027-01-03T21:00:00Z")), "2027-01-04");   // Monday 00:00 in Addis
  assert.equal(weekEnds("2026-12-28").toISOString(), "2027-01-03T21:00:00.000Z");
  assert.equal(addWeeks("2026-12-28", 1), "2027-01-04");
  assert.equal(addWeeks("2027-01-04", -2), "2026-12-21");
});

test("winners always get at least three days to collect", () => {
  assert.equal(claimBy(new Date("2027-01-04T09:00:00Z")).toISOString(), "2027-01-10T21:00:00.000Z");   // Monday: this Sunday
  assert.equal(claimBy(new Date("2027-01-09T09:00:00Z")).toISOString(), "2027-01-17T21:00:00.000Z");   // Saturday: next Sunday
});

test("phone numbers are stored encrypted and tied to their owner", () => {
  process.env.PHONE_KEY = Buffer.alloc(32, 7).toString("base64");
  const sealed = seal("251911000001", "9001");
  assert.ok(!sealed.includes("911000001"));
  assert.notEqual(sealed, seal("251911000001", "9001"));
  assert.equal(unseal(sealed, "9001"), "251911000001");
  assert.throws(() => unseal(sealed, "9002"));
  process.env.PHONE_KEY = "short";
  assert.throws(() => seal("251911000001", "9001"), /PHONE_KEY/);
});

test("Ethiopian phone numbers match however they are typed", () => {
  for (const typed of ["0911 000 009", "+251911000009", "251-911-000-009"]) assert.equal(normalizePhone(typed), "251911000009");
});

test("nicknames allow Amharic and tidy spaces, and refuse trouble", () => {
  assert.equal(cleanNickname("  Hana   G. "), "Hana G.");
  assert.equal(cleanNickname("ሃና"), "ሃና"); assert.equal(cleanNickname("Zoë 7"), "Zoë 7"); assert.equal(cleanNickname("Se\u0301lam"), "Sélam");
  assert.equal(cleanNickname("\uFF33elam"), "Selam");        // full-width letters become ordinary ones
  for (const fake of ["\u3164\u3164", "Selam\uFE0F", "Selam\u034F", "\u0410dmin", "\uFF33taff", "Sn\u043Ew Bar", "Hidden name", "Deleted account", "Ädmin"]) assert.equal(cleanNickname(fake), null, escape(fake));
  for (const bad of ["", "a", "x".repeat(17), "<b>hi</b>", "12345", "a\u202Eb", "Snow Bar", "sn0w b4r staff", "f.u.c.k", null, 42, "a\u0301\u0301\u0301\u0301"]) assert.equal(cleanNickname(bad), null, String(bad));
});
