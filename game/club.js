// The leaderboard, Telegram account, prizes, and sending runs to the server.
import { $, api, day, el, number, ordinal, PLACES, show, store } from "./ui.js";

let me = { player: null }, board = null;
const PENDING = "snowstack-pending", MEMBER = "snowstack-member";   // MEMBER: someone has signed in here before

/* ---------- runs ---------- */
// Ask for a run that counts. If that fails the game still plays, just as practice.
export async function beginRun() {
  try {
    const run = await api("runs/start", "POST", {}, 5000);
    if (me.runs) { me.runs.left = run.left; drawRuns(); }
    return run;
  }
  catch (e) { return { practice: e.status === 429 ? e.message : e.status ? "The leaderboard isn't working right now, so this run was just for practice." : "You were offline when this run started, so it can't go on the leaderboard." }; }
}
// Runs played signed out only reach the leaderboard with someone's first sign-in.
const signedOutMember = () => !me.player && Boolean(store.get(MEMBER));
function drawRuns() {
  const say = () => !me.runs ? [] : signedOutMember() ? [el("a", { href: "/api/auth/login" }, "Sign in"), " before you play, or your runs won't count for prizes."]
    : [me.runs.left ? `${me.runs.left} of ${me.runs.of} prize runs left today` : `No prize runs left today. You get ${me.runs.of} more at midnight, and you can practice until then.`];
  for (const id of ["runsStart", "runsOver"]) $(id).replaceChildren(...say());
}
const note = (text, { save = false, retry = false } = {}) => { $("saveNote").textContent = text; show("saveBtn", save); show("retryBtn", retry); };

// Runs wait here until the server has answered, so a lost connection never loses a score.
function waiting() {
  try { return JSON.parse(store.get(PENDING)).filter(r => Date.now() - r.at < 25 * 60_000); } catch { return []; }
}
const keep = runs => store.set(PENDING, runs.length ? JSON.stringify(runs) : null);
const settled = run => keep(waiting().filter(r => r.runId !== run.runId));
let onScreen = null;                                       // the run whose score is showing

export async function endRun(ticket, taps, landed) {
  onScreen = ticket.practice || !landed ? null : ticket.runId;
  if (!onScreen) note(ticket.practice || "");
  else {
    const run = { runId: ticket.runId, taps, at: Date.now() };
    keep([...waiting(), run]);
    if (await send(run)) sendWaiting();
  }
  if (nameLater && canAsk()) askName();
}
async function sendWaiting() { for (const run of waiting()) if (!await send(run)) return; }

// Returns whether the server answered. Only the run on screen may change the message under the score.
async function send(run) {
  const here = () => onScreen === run.runId;
  if (here()) note("Saving your score…");
  try {
    const r = await api("runs/finish", "POST", { runId: run.runId, taps: run.taps });
    settled(run);
    if (r.saved) await refresh();
    if (here()) {
      if (!r.saved && signedOutMember()) note("You're signed out. This score only counts if you've never signed in before.", { save: true });
      else if (!r.saved) note("First time here? Sign in to put this score on the leaderboard and play for free treats.", { save: true });
      else note(r.week.rank ? `You're ${ordinal(r.week.rank)} this week${r.score < r.week.best ? ` with ${number(r.week.best)}` : ""}.` : "Your score is saved.");
    } else if (r.saved) $("notice").textContent = `Your earlier score of ${number(r.score)} is saved.`;
    else $("notice").replaceChildren(`Your last run scored ${number(r.score)}. First time here? `, el("a", { href: "/api/auth/login" }, "Save it with Telegram"));
    return true;
  } catch (e) {
    const refused = e.status && e.status !== 429 && e.status < 500;
    if (refused) settled(run);
    if (here()) note(refused || e.status ? e.message : "Your score isn't saved yet. Check your connection.", { retry: !refused });
    return Boolean(refused);
  }
}
addEventListener("online", sendWaiting);

/* ---------- leaderboard ---------- */
function drawBoard() {
  if (!board) return;
  // the board can be a few seconds old, so put your own latest score where it belongs
  const mine = me.player?.nickname, you = me.player && !me.player.hidden && me.week.rank ? { rank: me.week.rank, nickname: mine, score: me.week.best } : null;
  let rows = board.top;
  if (you) {
    rows = rows.filter(r => r.nickname !== mine);
    if (you.rank <= Math.min(20, rows.length + 1)) { rows.splice(you.rank - 1, 0, you); rows = rows.slice(0, 20).map((r, i) => ({ ...r, rank: i + 1 })); } else rows.push(you);
  }
  const row = (rank, name, score, you) => el("li", { className: (you ? "you " : "") + (rank <= 3 ? "medal" : "") }, el("b", { className: "rank" }, String(rank)), el("span", { className: "who" }, name, you && el("small", {}, "you")), el("b", { className: "pts" }, number(score)));
  $("board").replaceChildren(...rows.map(r => row(r.rank, r.nickname, r.score, r === you || (Boolean(you) && r.nickname === mine))));
  show("boardEmpty", !rows.length);
  show("lastWinners", board.lastWinners.length > 0);
  $("lastWinners").textContent = "Last week's winners: " + board.lastWinners.map(w => `${w.nickname} (${PLACES[w.place]})`).join(", ") + ".";
  countdown();
}
function countdown() {
  if (!board) return;
  const minutes = Math.max(0, Math.round((new Date(board.endsAt) - Date.now()) / 60_000)), d = Math.floor(minutes / 1440), h = Math.floor(minutes / 60) % 24;
  const say = (n, unit) => `${n} ${unit}${n === 1 ? "" : "s"}`;
  $("countdown").textContent = minutes ? `Resets in ${d ? `${say(d, "day")} ${say(h, "hour")}` : h ? `${say(h, "hour")} ${say(minutes % 60, "minute")}` : say(minutes, "minute")}, Sunday midnight in Addis.` : "This week just ended. Refresh to join the new one.";
}

/* ---------- account and prizes ---------- */
function drawAccount() {
  const p = me.player;
  show("signedOut", !p); show("signedIn", Boolean(p)); show("deleteBtn", Boolean(p));
  if (p) $("playerName").textContent = p.nickname;
  show("staffLink", Boolean(p?.staff));
  $("tickets").replaceChildren(...(me.prizes || []).filter(w => !w.given && new Date(w.claimBy) > Date.now()).map(w => el("section", { className: "ticket" },
    el("h2", {}, `You came ${PLACES[w.place]}!`), el("p", {}, `${w.prize}, on us.`), el("p", { className: "code" }, w.code), el("p", {}, `Show this code at the counter by ${day(w.claimBy)}.`))));
}
export async function refresh() {
  const [b, m] = await Promise.allSettled([api("leaderboard"), api("me")]);
  if (b.status === "fulfilled") board = b.value;
  if (m.status === "fulfilled") me = m.value;
  if (me.player) store.set(MEMBER, "yes");
  show("boardError", !board);
  drawAccount(); drawBoard(); drawRuns();
}

// Never open the name box over a run in progress.
let nameLater = false;
const canAsk = () => $("hud").hidden && !document.querySelector(".stage.busy");
function askName() {
  nameLater = false;
  $("nameInput").value = me.player.nickname; $("nameError").textContent = "";
  $("nameDialog").showModal(); $("nameInput").select();
}
$("nameForm").addEventListener("submit", async e => {
  e.preventDefault(); $("nameSave").disabled = true;
  try { await api("me", "PATCH", { nickname: $("nameInput").value }); $("nameDialog").close(); await refresh(); welcome(); }
  catch (err) { $("nameError").textContent = err.message; }
  $("nameSave").disabled = false;
});
$("nameCancel").addEventListener("click", () => $("nameDialog").close());
$("renameBtn").addEventListener("click", askName);
$("signOutBtn").addEventListener("click", async () => { try { await api("auth/logout", "POST", {}); $("notice").textContent = ""; await refresh(); } catch (e) { alert(e.message); } });
$("deleteBtn").addEventListener("click", async () => {
  if (!confirm("Delete your Snow Stack account? Your scores will be gone for good, and a prize you haven't collected will be cancelled.")) return;
  try { await api("me", "DELETE"); $("notice").textContent = "Your account is deleted."; await refresh(); } catch (e) { alert(e.message); }
});
$("retryBtn").addEventListener("click", async () => { const run = waiting().find(r => r.runId === onScreen); if (run && !await send(run)) return; sendWaiting(); });

const welcome = () => { $("notice").textContent = me.week?.rank ? `You're ${ordinal(me.week.rank)} this week with ${number(me.week.best)}, ${me.player.nickname}.` : `You're signed in, ${me.player.nickname}.`; };

(async () => {
  const result = location.hash.slice(1);
  if (["signed-in", "signed-in-late", "signin-failed", "phone-needed"].includes(result)) history.replaceState(null, "", location.pathname);
  if (result === "signin-failed") $("notice").textContent = "Telegram sign-in didn't finish. Try again.";
  if (result === "phone-needed") $("notice").textContent = "Winners are found by phone number. Sign in again and allow Telegram to share yours.";
  await sendWaiting();                                   // scores that couldn't be sent last time
  await refresh();
  if (result.startsWith("signed-in") && me.player) {
    welcome();
    if (result === "signed-in-late") $("notice").textContent += " Only runs you play while signed in count, so the ones before this don't.";
    if (!me.player.named) canAsk() ? askName() : nameLater = true;
  }
})();
setInterval(countdown, 30_000);
setInterval(() => { if (!document.hidden && !document.querySelector(".playing")) refresh(); }, 60_000);
