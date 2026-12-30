import test from "node:test";
import assert from "node:assert/strict";
import { createGame, step, drop, replay, FLAVORS, RULES } from "../game/engine.js";

const top = g => g.tower[g.tower.length - 1];

// Step until `ready`, failing loudly instead of looping forever if the run ends first.
function until(g, ready) {
  while (g.tick - g.spawnTick < RULES.settle || !ready()) { step(g); assert.equal(g.over, false, "run ended while aiming"); }
  return drop(g);
}
// Drop within one step's travel of `offset` units from the tower's edge.
const dropAt = (g, offset = 0) => until(g, () => Math.abs(g.scoop.x - top(g).x - offset) * 2 <= g.scoop.speed);
const dropMiss = g => until(g, () => Math.abs(g.scoop.x - top(g).x) >= g.scoop.w);

test("the same seed always gives the same flavors and starting sides", () => {
  const a = createGame(42), b = createGame(42);
  for (let i = 0; i < 12; i++) { dropAt(a); dropAt(b); }
  assert.deepEqual(a, b);
});

test("different seeds give different runs", () => {
  const seq = seed => { const g = createGame(seed); const out = []; for (let i = 0; i < 12; i++) { out.push(g.scoop.flavor); dropAt(g); } return out.join(); };
  assert.notEqual(seq(1), seq(2));
});

test("game state only ever holds whole numbers, so every device agrees", () => {
  const g = createGame(7);
  for (let i = 0; i < 40 && !g.over; i++) {
    dropAt(g, i % 3 ? 0 : 900);
    for (const v of [g.score, g.tick, g.scoop.x, g.scoop.w, g.scoop.speed, top(g).x, top(g).w]) assert.ok(Number.isInteger(v), String(v));
  }
});

test("a perfect drop snaps into line, keeps its width and scores 20", () => {
  const g = createGame(3), before = { ...top(g) };
  const e = dropAt(g);
  assert.equal(e.type, "perfect");
  assert.equal(e.points, 20);
  assert.equal(top(g).x, before.x);
  assert.equal(top(g).w, before.w);
});

test("an off-centre drop loses the overhang and scores 10", () => {
  const g = createGame(3), before = { ...top(g) };
  const e = dropAt(g, 3000);
  assert.equal(e.type, "trim");
  assert.equal(e.points, 10);
  assert.ok(top(g).w < before.w);
  assert.equal(top(g).w + e.cut.w, before.w);
  assert.ok(top(g).x >= before.x && top(g).x + top(g).w <= before.x + before.w);
  assert.equal(g.scoop.w, top(g).w);
});

test("missing the tower ends the run without points", () => {
  const g = createGame(3);
  for (let i = 0; i < 8; i++) dropAt(g, 1900);      // narrow the tower so a full miss is possible
  const score = g.score, e = dropMiss(g);
  assert.equal(e.type, "miss");
  assert.equal(g.over, true);
  assert.equal(g.score, score);
  assert.equal(drop(g), null);
});

test("perfect streaks add 5 per step, up to 25 extra", () => {
  const g = createGame(9), base = [];
  for (let i = 0; i < 8; i++) { const sig = FLAVORS[g.scoop.flavor].signature; const e = dropAt(g); assert.equal(e.type, "perfect"); base.push(e.points / (sig ? 2 : 1)); }
  assert.deepEqual(base, [20, 25, 30, 35, 40, 45, 45, 45]);
});

test("a trimmed drop resets the streak", () => {
  const g = createGame(9);
  dropAt(g); dropAt(g); dropAt(g, 2500);
  assert.equal(g.streak, 0);
});

test("five perfect drops in a row win back some width, never more than the start", () => {
  const g = createGame(5), start = top(g).w;
  dropAt(g, 4000);
  const narrow = top(g).w;
  for (let i = 0; i < 5; i++) assert.equal(dropAt(g).type, "perfect");
  assert.equal(top(g).w, Math.min(start, narrow + RULES.regrow));
  for (let i = 0; i < 20; i++) dropAt(g);
  assert.ok(top(g).w <= start);
});

test("Signature scoops score double and slide faster", () => {
  let seen = 0;
  for (let seed = 1; seed < 30 && seen < 3; seed++) {
    const g = createGame(seed);
    for (let i = 0; i < 12; i++) {
      const f = FLAVORS[g.scoop.flavor], plain = Math.min(RULES.maxSpeed, RULES.speed + RULES.speedUp * g.landed);
      if (f.signature) {
        seen++;
        assert.ok(g.scoop.speed > plain);
        const streak = g.streak, e = dropAt(g);
        assert.equal(e.points, 2 * (20 + 5 * Math.min(5, streak)));
      } else { assert.equal(g.scoop.speed, plain); dropAt(g); }
    }
  }
  assert.ok(seen >= 3);
});

test("the 3rd floor is reached on the 15th scoop and pays 50 once", () => {
  const g = createGame(11);
  const bonuses = [];
  for (let i = 1; i <= 20; i++) if (dropAt(g).bonus) bonuses.push([i, g.floor]);
  assert.deepEqual(bonuses, [[15, 3]]);
});

test("a scoop cannot be dropped in the instant it appears", () => {
  const g = createGame(1);
  assert.equal(drop(g), null);
  assert.equal(g.landed, 0);
});

test("a scoop left alone melts and ends the run", () => {
  const g = createGame(1);
  for (let i = 0; i < RULES.meltTicks; i++) step(g);
  assert.equal(g.over, true);
  assert.equal(g.ending, "melted");
});

test("replaying the taps gives exactly the score that was played", () => {
  for (let seed = 1; seed <= 25; seed++) {
    const g = createGame(seed), taps = [];
    for (let i = 0; i < 30 && !g.over; i++) { const e = dropAt(g, (i * seed * 37) % 1500); if (e) taps.push(g.tick); }
    const r = replay(seed, taps);
    assert.equal(r.ok, true);
    assert.equal(r.score, g.score);
    assert.equal(r.landed, g.landed);
    assert.equal(r.ticks, taps[taps.length - 1]);
  }
});

test("replay refuses taps that could not have happened", () => {
  const g = createGame(4), good = [];
  for (let i = 0; i < 3; i++) { dropAt(g); good.push(g.tick); }
  assert.equal(replay(4, good).ok, true);
  const bad = {
    "not a list": "123", "a fraction": [good[0] + 0.5], "text": ["60"], "negative": [-5],
    "out of order": [good[1], good[0]], "repeated": [good[0], good[0]],
    "too soon after the last": [good[0], good[0] + 1], "far too late": [10 ** 9],
    "too many": Array.from({ length: RULES.maxScoops + 1 }, (_, i) => (i + 1) * 60)
  };
  for (const [name, taps] of Object.entries(bad)) assert.equal(replay(4, taps).ok, false, name);
});

test("replay refuses taps after the run has ended", () => {
  const g = createGame(3), taps = [];
  for (let i = 0; i < 8; i++) { dropAt(g, 1900); taps.push(g.tick); }
  dropMiss(g); taps.push(g.tick);
  assert.equal(replay(3, taps).ok, true);
  assert.equal(replay(3, [...taps, g.tick + 60]).ok, false);
});

test("replay reports how close to dead centre the drops were", () => {
  const g = createGame(8), sharp = [], loose = [], h = createGame(8);
  for (let i = 0; i < 20; i++) { dropAt(g); sharp.push(g.tick); dropAt(h, 500); loose.push(h.tick); }
  assert.ok(replay(8, sharp).aim < 50);        // hundredths of a tick from centre, on average
  assert.ok(replay(8, loose).aim > 100);
});
