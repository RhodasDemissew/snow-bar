// Snow Stack rules. The browser plays with this file and the server replays every run with it,
// so it must stay free of clocks, Math.random and fractions: same seed + same taps = same score.
// Distances are whole units (100 units = 1px in a 360px-wide field); time is in 1/60 s ticks.

export const FLAVORS = [
  { name: "Mango Tango", color: "#FFAA00", signature: false },
  { name: "Orange Burst", color: "#FF7A1A", signature: false },
  { name: "Strawberry Splash", color: "#E8263B", signature: false },
  { name: "Blue Lagoon", color: "#20A9F4", signature: false },
  { name: "Tiger's Blood", color: "#C8102E", signature: true },
  { name: "Tropic Thunder", color: "#211713", signature: true },
  { name: "Piña Colada", color: "#F4E3A1", signature: true },
  { name: "Melonade", color: "#FF8A5B", signature: true }
];

export const RULES = Object.freeze({
  field: 36000,        // width of the play area
  startWidth: 18000,   // the cup's opening
  minWidth: 300,       // a thinner overlap than this counts as a miss
  tolerance: 600,      // how close to dead centre still counts as perfect
  regrow: 1500,        // width won back every fifth perfect in a row
  speed: 170, speedUp: 3, maxSpeed: 600,
  settle: 10,          // ticks before a new scoop can be dropped
  meltTicks: 1200,     // a scoop left alone for 20 s melts
  scoopsPerFloor: 5,
  bonusFloor: 3, bonus: 50,
  maxScoops: 500
});

// mulberry32, kept as a plain number in the state
function random(g) {
  g.rng = (g.rng + 0x6D2B79F5) | 0;
  let t = g.rng;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return (t ^ (t >>> 14)) >>> 0;
}

function spawn(g) {
  const w = g.tower[g.tower.length - 1].w;
  const signature = g.landed >= 3 && random(g) % 5 === 0;
  // four flavors per tier, never the same one twice in a row
  let flavor = (signature ? 4 : 0) + random(g) % 4;
  if (flavor === g.lastFlavor) flavor = flavor - flavor % 4 + (flavor + 1) % 4;
  g.lastFlavor = flavor;
  let speed = Math.min(RULES.maxSpeed, RULES.speed + RULES.speedUp * g.landed);
  if (signature) speed = Math.floor(speed * 13 / 10);
  const fromLeft = random(g) % 2 === 0;
  g.scoop = { x: fromLeft ? 0 : RULES.field - w, w, dir: fromLeft ? 1 : -1, speed, flavor };
  g.spawnTick = g.tick;
}

export function createGame(seed) {
  const g = {
    rng: seed | 0, tick: 0, spawnTick: 0, lastFlavor: -1,
    tower: [{ x: (RULES.field - RULES.startWidth) / 2, w: RULES.startWidth, flavor: -1 }],
    scoop: null, score: 0, streak: 0, landed: 0, perfects: 0, floor: 0, over: false, ending: null
  };
  spawn(g);
  return g;
}

export function step(g) {
  if (g.over) return;
  g.tick++;
  const s = g.scoop, max = RULES.field - s.w;
  s.x += s.dir * s.speed;
  if (s.x < 0) { s.x = -s.x; s.dir = 1; }
  else if (s.x > max) { s.x = 2 * max - s.x; s.dir = -1; }
  if (g.tick - g.spawnTick >= RULES.meltTicks) { g.over = true; g.ending = "melted"; }
}

// Returns what happened, or null when the scoop can't be dropped yet.
export function drop(g) {
  if (g.over || g.tick - g.spawnTick < RULES.settle) return null;
  const s = g.scoop, below = g.tower[g.tower.length - 1], double = FLAVORS[s.flavor].signature ? 2 : 1;
  const off = s.x - below.x, size = Math.abs(off);
  let { x, w } = s, cut = null, type = "perfect", points;

  if (size <= RULES.tolerance) {
    g.streak++; g.perfects++;
    points = 20 + 5 * Math.min(5, g.streak - 1);
    x = below.x;
    if (g.streak % 5 === 0) {
      const wide = Math.min(RULES.startWidth, w + RULES.regrow);
      x = Math.max(0, Math.min(RULES.field - wide, x - Math.floor((wide - w) / 2)));
      w = wide;
    }
  } else if (w - size < RULES.minWidth) {
    g.over = true; g.ending = "missed"; g.streak = 0;
    return { type: "miss", points: 0, bonus: 0, cut: { x, w }, flavor: s.flavor };
  } else {
    type = "trim"; g.streak = 0; points = 10;
    cut = { x: off > 0 ? below.x + below.w : x, w: size };
    x = Math.max(x, below.x); w -= size;
  }

  points *= double;
  g.landed++;
  g.floor = Math.floor(g.landed / RULES.scoopsPerFloor);
  const bonus = g.landed === RULES.bonusFloor * RULES.scoopsPerFloor ? RULES.bonus : 0;
  g.score += points + bonus;
  g.tower.push({ x, w, flavor: s.flavor });
  if (g.landed >= RULES.maxScoops) { g.over = true; g.ending = "summit"; } else spawn(g);
  return { type, points, bonus, cut, flavor: s.flavor, aim: Math.floor(size * 100 / s.speed) };
}

// Rebuild a run from its seed and the tick of every tap. Anything impossible is refused.
export function replay(seed, taps) {
  if (!Array.isArray(taps) || taps.length > RULES.maxScoops) return { ok: false };
  const g = createGame(seed);
  const aims = [];                   // how far from dead centre each scoop landed, in hundredths of a tick
  for (const at of taps) {
    if (g.over || !Number.isInteger(at) || at <= g.tick || at - g.spawnTick > RULES.meltTicks) return { ok: false };
    while (g.tick < at) step(g);
    const e = drop(g);
    if (!e) return { ok: false };
    if (e.type !== "miss") aims.push(e.aim);
  }
  const aim = aims.reduce((a, b) => a + b, 0) / (aims.length || 1), spread = Math.sqrt(aims.reduce((a, b) => a + (b - aim) ** 2, 0) / (aims.length || 1));
  return { ok: true, score: g.score, landed: g.landed, floor: g.floor, perfects: g.perfects, ticks: g.tick, ending: g.ending, aim, spread };
}
