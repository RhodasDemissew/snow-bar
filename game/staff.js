import { $, api, day, el, number, PLACES, show } from "./ui.js";

let data = null;
const say = text => { $("message").textContent = text; };
const more = (...bits) => el("div", { className: "more" }, ...bits);
const action = (label, run) => el("button", { className: "link", type: "button", onclick: run }, label);
const weekName = week => {
  const d = n => new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", timeZone: "UTC" }).format(Date.parse(week) + n * 86_400_000);
  return `${d(0)} to ${d(6)}${week === data.current ? " (this week, still open)" : ""}`;
};

async function act(body, done) {
  try { await api("staff", "POST", body, 20_000); say(done); } catch (e) { say(e.message); }
  await load(data.week);
}

async function load(week) {
  try { data = await api("staff" + (week ? "?week=" + week : "")); }
  catch (e) {
    show("tools", false); show("signIn", e.status === 401 || e.status === 403);
    return say(e.status === 401 ? "Sign in with a staff phone number to manage prizes." : e.status === 403 ? "This Telegram account isn't on the staff list." : e.message);
  }
  show("tools", true); show("signIn", false);
  $("week").replaceChildren(...data.weeks.map(w => el("option", { value: w, selected: w === data.week }, weekName(w))));
  drawWinners(); drawTop();
}

function drawWinners() {
  const person = (w, ...extra) => el("li", {}, el("span", { className: "place" }, PLACES[w.place]), el("span", { className: "name" }, w.nickname), el("span", { className: "pts" }, number(w.score)), more(w.prize), ...extra);
  if (data.winners.length) return $("winners").replaceChildren(el("ol", { className: "people" }, ...data.winners.map(w => person(w,
    more(w.cancelled ? "Prize cancelled." : w.given ? "Prize given." : `Not collected yet. Collect by ${day(w.claimBy)}.`),
    !w.notified && !w.given && !w.cancelled && w.phone && more(el("span", { className: "flag" }, "Telegram message not delivered. "), "Call ", el("a", { href: "tel:" + w.phone }, w.phone))))));
  if (!data.next.length) return $("winners").replaceChildren(el("p", { className: "quiet" }, "Nobody can win a prize this week yet."));
  const list = el("ol", { className: "people" }, ...data.next.map(w => person(w, w.flags && more(el("span", { className: "flag" }, "Check this run: " + w.flags)))));
  $("winners").replaceChildren(list, data.canConfirm
    ? el("button", { className: "btn btn-pink", type: "button", onclick: () => { if (confirm("Confirm these winners? They'll be messaged on Telegram, and this can't be undone.")) act({ action: "confirm", week: data.week, expected: data.next.map(p => p.playerId) }, "Winners confirmed."); } }, "Confirm winners")
    : el("p", { className: "quiet" }, "In the lead for now. You can confirm winners 30 minutes after the week ends."));
}

function drawTop() {
  $("top").replaceChildren(...data.top.map(p => el("li", {}, el("span", { className: "place" }, String(p.rank)), el("span", { className: "name" }, p.nickname), el("span", { className: "pts" }, number(p.score)),
    more(`${p.perfects} of ${p.landed} scoops perfect, phone ending ${p.phoneEnds}${p.hidden ? ", nickname hidden" : ""}`),
    more(`${p.runs} ${p.runs === 1 ? "run" : "runs"} this week, joined ${new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", timeZone: "Africa/Addis_Ababa" }).format(new Date(p.joined))}`),
    p.flags && more(el("span", { className: "flag" }, "Check this run: " + p.flags)), !p.flags && p.flagged > 0 && more(el("span", { className: "flag" }, `${p.flagged} of this player's other runs looked unusual`)), p.skip && more(p.skip + ", so the prize passes to the next player."),
    more(p.hidden ? action("Show nickname", () => act({ action: "show", playerId: p.playerId }, "Nickname showing again.")) : action("Hide nickname", () => act({ action: "hide", playerId: p.playerId }, "Nickname hidden.")),
      action("Block", () => { if (confirm(`Block ${p.nickname}? They'll leave the leaderboard, and any prize they haven't collected is cancelled.`)) act({ action: "block", playerId: p.playerId }, `${p.nickname} is blocked.`); })))));
  if (!data.top.length) $("top").replaceChildren(el("li", {}, el("span"), el("span", {}, "No scores in this week.")));
  $("blocked").replaceChildren(...data.blocked.map(p => el("p", {}, `${p.nickname} is blocked. `, action("Unblock", () => act({ action: "unblock", playerId: p.playerId }, `${p.nickname} is unblocked.`)))));
}

$("week").addEventListener("change", e => load(e.target.value));
$("claimForm").addEventListener("submit", async e => {
  e.preventDefault();
  const code = $("code").value;
  try {
    const { winner: w } = await api("staff", "POST", { action: "lookup", code }), late = new Date(w.claimBy) < Date.now();
    const give = el("button", { className: "btn btn-pink", type: "button" }, "Mark as given");
    give.addEventListener("click", async () => {
      give.disabled = true;
      try { await api("staff", "POST", { action: "give", code }); $("claim").replaceChildren(el("div", { className: "result" }, el("h3", {}, "Prize given"), el("p", {}, `${w.nickname} is all set.`))); $("code").value = ""; load(data.week); }
      catch (err) { $("claim").replaceChildren(el("p", { className: "error" }, err.message)); }
    });
    $("claim").replaceChildren(el("div", { className: "result" }, el("h3", {}, w.prize), el("p", {}, `${w.nickname}, ${PLACES[w.place]} place. Phone ends in ${w.phoneEnds ?? "(deleted)"}.`),
      w.cancelled ? el("p", { className: "flag" }, "This prize was cancelled. Don't give it out.") : w.given ? el("p", { className: "flag" }, "This prize has already been given.") : late ? el("p", { className: "flag" }, `This was due by ${day(w.claimBy)}. It's up to you whether to honor it.`) : null, !w.given && !w.cancelled && give));
  } catch (err) { $("claim").replaceChildren(el("p", { className: "error" }, err.message)); }
});
if (location.hash === "#signin-failed") say("Telegram sign-in didn't finish. Try again.");
if (location.hash) history.replaceState(null, "", location.pathname);
load();
