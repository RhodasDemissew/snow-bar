const RUDE = ["fuck", "shit", "bitch", "cunt", "nigger", "nigga", "faggot", "whore", "penis", "vagina", "rapist", "porn", "hitler", "nazi"];
const RESERVED = ["snowbar", "staff", "admin", "official", "moderator", "hiddenname", "deletedaccount"];
const LOOKALIKES = { 0: "o", 1: "i", 3: "e", 4: "a", 5: "s", 7: "t", "@": "a", $: "s" };

// Returns a tidy nickname, or null when it can't be used. Staff can hide anything this misses.
export function cleanNickname(input) {
  if (typeof input !== "string" || input.length > 64) return null;
  const name = input.normalize("NFKC").trim().replace(/ +/g, " ");
  // Latin and Ethiopic letters only: other alphabets have invisible characters and exact copies of Latin letters.
  if ([...name].length < 2 || [...name].length > 16 || !/^[a-zà-öø-ÿ\p{Script=Ethiopic}0-9 ._'-]+$/iu.test(name) || !/\p{L}/u.test(name)) return null;
  const plain = name.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/[013457@$]/g, c => LOOKALIKES[c]).replace(/[^\p{L}]/gu, "");
  return [...RUDE, ...RESERVED].some(w => plain.includes(w)) ? null : name;
}
