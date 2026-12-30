// Plays many runs with human-like timing errors to check the difficulty. Usage: node scripts/simulate.js
import { createGame, step, drop, RULES } from "../game/engine.js";

const gauss = () => Math.sqrt(-2 * Math.log(1 - Math.random())) * Math.cos(2 * Math.PI * Math.random());
const pick = (a, q) => a.sort((x, y) => x - y)[Math.floor(q * (a.length - 1))];

function run(seed, errorMs) {
  const g = createGame(seed); g.aim = 0;
  while (!g.over) {
    // aim for the first moment the scoop lines up, at least 0.35 s after it appears
    const below = g.tower.at(-1), s = { ...g.scoop }, max = RULES.field - s.w;
    let t = 0, best = Infinity, aim = 0;
    for (; t < 600; t++) {
      if (t > 21) { const d = Math.abs(s.x - below.x); if (d < best) { best = d; aim = t; } else if (best <= s.speed) break; }
      s.x += s.dir * s.speed;
      if (s.x < 0) { s.x = -s.x; s.dir = 1; } else if (s.x > max) { s.x = 2 * max - s.x; s.dir = -1; }
    }
    if (g.landed >= 300) break;
    const wait = Math.max(RULES.settle, Math.round(aim + gauss() * errorMs * 60 / 1000));
    for (let i = 0; i < wait; i++) step(g);
    const e = drop(g); if (e && e.type !== "miss") { g.aim += e.aim; (g.aims ??= []).push(e.aim); }
  }
  return g;
}

for (const [who, ms] of [["first try", 90], ["casual", 60], ["regular", 40], ["skilled", 28], ["expert", 20], ["superhuman", 12], ["robot", 0]]) {
  const runs = Array.from({ length: 600 }, (_, i) => run(i + 1, ms)), col = f => runs.map(f);
  console.log(who.padEnd(10), "scoops 10/50/90%:", [.1, .5, .9].map(q => pick(col(g => g.landed), q)).join("/").padEnd(12),
    "seconds:", [.1, .5, .9].map(q => Math.round(pick(col(g => g.tick / 60), q))).join("/").padEnd(12),
    "score:", [.1, .5, .9].map(q => pick(col(g => g.score), q)).join("/").padEnd(16),
    "reach 3rd floor:", Math.round(100 * runs.filter(g => g.landed >= 15).length / runs.length) + "%",
    "flagged as robotic:", (100 * runs.filter(g => g.landed >= 20 && (g.aim / g.landed < 45 || spread(g.aims) < 42)).length / runs.length).toFixed(1) + "%");
}
function spread(a) { const m = a.reduce((x, y) => x + y, 0) / a.length; return Math.sqrt(a.reduce((x, y) => x + (y - m) ** 2, 0) / a.length); }
