// Snow Stack on screen: drawing, input and sound. The rules live in engine.js.
import { createGame, step, drop, FLAVORS, RULES } from "./engine.js";
import { beginRun, endRun } from "./club.js";
import { $, number, ordinal, show, store } from "./ui.js";

const stage = $("stage"), canvas = $("game"), ctx = canvas.getContext("2d");
const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;

const UNIT = 100, FIELD = RULES.field / UNIT;       // engine units per drawn pixel; field is 360 wide
const H = 24;                                       // height of one scoop
const FLOOR_H = H * RULES.scoopsPerFloor;
const CUP_H = 118, HOVER = 20;
const ROOF = 4 * FLOOR_H;

export const run = { game: createGame(1), taps: [], mode: "ready" };   // ready | playing | paused | over

/* ---------- small helpers ---------- */
const hash = n => { let t = Math.imul(n ^ 0x9E3779B9, 0x85EBCA6B); t ^= t >>> 13; t = Math.imul(t, 0xC2B2AE35); return ((t ^ (t >>> 16)) >>> 0) / 4294967296; };
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const mix = (a, b, t) => a.map((v, i) => Math.round(v + (b[i] - v) * t));
const rgb = c => `rgb(${c})`;

/* ---------- shaved ice ---------- */
let pixels = 2;                                     // canvas pixels per world pixel
const PAD = 6;

// One slab of syrup-soaked ice, drawn once and then reused (and cut) as a picture.
function makeSlab(width, color) {
  const c = document.createElement("canvas"), s = pixels;
  c.width = Math.ceil((width + PAD * 2) * s); c.height = Math.ceil((H + PAD * 2) * s);
  const g = c.getContext("2d"); g.scale(s, s); g.translate(PAD, PAD);
  const bumps = Math.max(2, Math.round(width / 9)), gap = width / bumps;
  g.beginPath(); g.moveTo(0, H); g.lineTo(0, 5);
  for (let i = 0; i < bumps; i++) g.quadraticCurveTo((i + .5) * gap, -3 - Math.random() * 3, (i + 1) * gap, i === bumps - 1 ? 5 : 1 + Math.random() * 3);
  g.lineTo(width, H); g.closePath();
  g.fillStyle = color; g.fill();
  g.save(); g.clip();
  const shade = g.createLinearGradient(0, -4, 0, H);
  shade.addColorStop(0, "rgba(255,255,255,.38)"); shade.addColorStop(.35, "rgba(255,255,255,.06)"); shade.addColorStop(1, "rgba(0,0,0,.26)");
  g.fillStyle = shade; g.fillRect(-2, -8, width + 4, H + 10);
  for (let i = 0; i < width * 1.5; i++) {           // ice grains
    const r = .7 + Math.random() * 1.7, bright = Math.random();
    g.fillStyle = bright > .5 ? `rgba(255,255,255,${.12 + bright * .35})` : `rgba(0,0,0,${bright * .22})`;
    g.fillRect(Math.random() * width, -4 + Math.random() * (H + 4), r, r);
  }
  g.restore();
  g.strokeStyle = "rgba(6,34,92,.5)"; g.lineWidth = 1.4; g.stroke();        // keeps blue ice readable against a blue sky
  return { img: c, width };
}
// Draw the part of a slab from `from` to `from + w`.
function drawSlab(slab, x, y, from = 0, w = slab.width) {
  const k = slab.img.width / (slab.width + PAD * 2), left = from <= 0 ? PAD : 0, right = from + w >= slab.width ? PAD : 0;
  ctx.drawImage(slab.img, (from + PAD - left) * k, 0, (w + left + right) * k, slab.img.height, x - left, y - H - PAD, w + left + right, H + PAD * 2);
}

/* ---------- what's on screen ---------- */
let layers = [], sliding = null, falling = null, crumbs = [], notes = [], flash = null;
let cam = -CUP_H - 34, zoom = 1, shake = 0, W = 0, HT = 0, scale = 1, best = Number(store.get("snowstack-best")) || 0, bestScoops = Number(store.get("snowstack-scoops")) || 0;
const logo = new Image(); logo.src = "/assets/logo.jpg";
const flakes = Array.from({ length: 46 }, () => ({ x: Math.random(), y: Math.random(), z: Math.random(), p: Math.random() * 6.28 }));

function resize() {
  const r = canvas.getBoundingClientRect(), d = Math.min(devicePixelRatio || 1, 2);
  if (!r.width || !r.height) return;
  // wide, short screens keep the whole field visible in the middle
  scale = Math.min(r.width / FIELD, r.height / 440);
  W = r.width; HT = r.height; pixels = scale * d;
  canvas.width = Math.round(W * d); canvas.height = Math.round(HT * d);
}
new ResizeObserver(resize).observe(canvas); resize();
let cover = 0;                                      // height of the panel over the bottom of the game
const sheets = new ResizeObserver(() => { cover = Math.max($("startSheet").offsetHeight, $("overSheet").offsetHeight); });
sheets.observe($("startSheet")); sheets.observe($("overSheet"));

const SKY = [[0, [214, 243, 255]], [4, [160, 224, 255]], [11, [94, 194, 250]], [22, [38, 146, 236]], [40, [16, 74, 178]]];
function skyAt(y) {
  const f = y / FLOOR_H;
  for (let i = 1; i < SKY.length; i++) if (f < SKY[i][0]) return mix(SKY[i - 1][1], SKY[i][1], clamp((f - SKY[i - 1][0]) / (SKY[i][0] - SKY[i - 1][0]), 0, 1));
  return SKY[SKY.length - 1][1];
}
const rect = (x, y, w, h) => ctx.fillRect(x, -y - h, w, h);   // y is the bottom edge, measured upwards
function text(str, x, y, size, color, align = "left") {
  ctx.font = `400 ${size}px "Lilita One","Arial Rounded MT Bold",sans-serif`; ctx.textAlign = align; ctx.fillStyle = color; ctx.fillText(str, x, -y);
}

function drawWorld(x0, x1, y0, y1) {
  // stars
  if (y1 > 9 * FLOOR_H) for (let row = Math.max(18, Math.floor(y0 / 60)); row <= y1 / 60; row++) for (let i = 0; i < 5; i++) {
    const n = row * 31 + i, a = clamp((row * 60 / FLOOR_H - 9) / 9, 0, 1), r = .7 + hash(n) * 1.5;
    ctx.fillStyle = `rgba(255,255,255,${(a * (.35 + hash(n + 9) * .6)).toFixed(2)})`;
    ctx.fillRect(-300 + hash(n + 5) * 960, -(row * 60 + hash(n + 7) * 60), r, r);
  }
  // sun
  const sun = 6.6 * FLOOR_H;
  if (sun + 90 > y0 && sun - 90 < y1) for (const [r, color] of [[72, "rgba(255,248,190,.35)"], [54, "rgba(255,240,130,.55)"], [38, "#FFE11A"]]) { ctx.fillStyle = color; ctx.beginPath(); ctx.arc(304, -sun, r, 0, 6.29); ctx.fill(); }
  // the green hills of Entoto, with Addis in front of them
  if (y0 < 9 * FLOOR_H) { ctx.fillStyle = "#A9DB6A"; ctx.beginPath(); ctx.moveTo(x0, 400); for (let x = x0; x <= x1 + 20; x += 20) ctx.lineTo(x, -(ROOF + 120 + 62 * Math.sin(x / 105 + 1.2) + 22 * Math.sin(x / 41))); ctx.lineTo(x1 + 20, 400); ctx.fill(); }
  if (y0 < 9 * FLOOR_H) for (let i = Math.floor(x0 / 34) - 2; i <= x1 / 34; i++) {
    const w = 34 + hash(i + 40) * 24, x = i * 34, top = ROOF + 30 + hash(i + 90) * 190;
    ctx.fillStyle = i % 2 ? "#6FC3EF" : "#8FD3F6"; rect(x, -200, w, top + 200);
    ctx.fillStyle = "rgba(255,255,255,.75)";
    for (let k = 0; k < 12; k++) if (hash(i * 50 + k) > .45) rect(x + 7 + (k % 2) * 13, top - 18 - Math.floor(k / 2) * 22, 5, 8);
  }
  // clouds
  for (let i = 0; i < 14; i++) {
    const y = (5.4 + i * 1.1) * FLOOR_H, x = (hash(i + 200) * 620) - 130;
    if (y < y0 - 60 || y > y1 + 60) continue;
    ctx.fillStyle = `rgba(255,255,255,${.78 + hash(i + 3) * .2})`; ctx.beginPath();
    for (const [dx, dy, r] of [[-44, 0, 20], [-16, 12, 30], [20, 8, 26], [48, 0, 18]]) { ctx.moveTo(x + dx + r, -y - dy); ctx.arc(x + dx, -y - dy, r, 0, 6.29); }
    ctx.fill();
  }
  // the mall
  if (y0 < ROOF + 40) {
    ctx.fillStyle = "#FFF0C2"; rect(-70, -400, 500, ROOF + 400);
    for (let f = 0; f < 3; f++) for (const x of [-52, 18, 284, 354]) {
      ctx.fillStyle = hash(f * 7 + x) > .5 ? "#7CCDF7" : "#9ADBFB"; rect(x, f * FLOOR_H + 26, 58, 66);
      ctx.fillStyle = "rgba(255,255,255,.55)"; rect(x + 6, f * FLOOR_H + 26, 12, 66);
    }
    // 3rd floor: the shop
    const s = 3 * FLOOR_H;
    ctx.fillStyle = "#FF6FAE"; rect(-70, s, 500, FLOOR_H);
    ctx.fillStyle = "#FFF6D0"; rect(-52, s + 12, 130, 62); rect(284, s + 12, 130, 62);
    for (let i = 0; i < 20; i++) { ctx.fillStyle = i % 2 ? "#fff" : "#20A9F4"; rect(-70 + i * 25, s + 84, 25, 28); ctx.beginPath(); ctx.arc(-57.5 + i * 25, -(s + 84), 12.5, 0, Math.PI); ctx.fill(); }
    text("Snow", 43, s + 35, 21, "#06225C", "center"); text("Bar", 317, s + 35, 21, "#06225C", "center");
    ctx.fillStyle = "#FFAA00"; for (let f = 0; f <= 4; f++) rect(-78, f * FLOOR_H - 5, 516, 9);
    // string lights along the roof
    for (let i = 0; i < 17; i++) { ctx.fillStyle = ["#009A44", "#FEDD00", "#EF3340"][i % 3]; ctx.beginPath(); ctx.arc(-58 + i * 30, -(ROOF + 14 - 7 * Math.sin((i % 4) / 4 * Math.PI)), 3.4, 0, 6.29); ctx.fill(); }
    // the counter the cup stands on
    ctx.fillStyle = "#fff"; rect(x0, y0 - 9, x1 - x0, Math.max(0, -CUP_H - y0 + 9)); ctx.fillStyle = "#20A9F4"; rect(x0, -CUP_H - 8, x1 - x0, 8);
  }
  if (zoom < .7) return;                             // labels are unreadable once the view pulls back
  // floor numbers (kept clear of the score)
  for (let f = Math.max(1, Math.floor(y0 / FLOOR_H)); f * FLOOR_H < y1; f++) {
    if (f >= 4) { ctx.fillStyle = "rgba(255,255,255,.4)"; rect(x0, f * FLOOR_H, x1 - x0, 1.5); }
    if (f !== 3 && f * FLOOR_H < y1 - 105) text(String(f), 8, f * FLOOR_H + 8, 19, f < 24 ? "#06225C" : "#fff");
  }
  // your best
  if (bestScoops > 3) {
    const y = bestScoops * H; ctx.setLineDash([7, 6]); ctx.strokeStyle = "#D30F62"; ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.moveTo(x0, -y); ctx.lineTo(x1, -y); ctx.stroke(); ctx.setLineDash([]);
    text("Your best", 352, y + 6, 16, bestScoops < 24 * RULES.scoopsPerFloor ? "#06225C" : "#fff", "right");
  }
}

function drawCup() {
  const top = RULES.startWidth / UNIT, cx = FIELD / 2;
  ctx.beginPath(); ctx.moveTo(cx - top / 2, 0); ctx.lineTo(cx + top / 2, 0); ctx.lineTo(cx + top * .36, CUP_H); ctx.lineTo(cx - top * .36, CUP_H); ctx.closePath();
  const g = ctx.createLinearGradient(cx - top / 2, 0, cx + top / 2, 0);
  g.addColorStop(0, "#C9DDF2"); g.addColorStop(.3, "#fff"); g.addColorStop(.7, "#fff"); g.addColorStop(1, "#BBD2EC");
  ctx.fillStyle = g; ctx.fill();
  if (logo.complete && logo.naturalWidth) { ctx.save(); ctx.beginPath(); ctx.arc(cx, 62, 41, 0, 6.29); ctx.clip(); ctx.drawImage(logo, cx - 41, 21, 82, 82); ctx.restore(); }
  ctx.fillStyle = "#20A9F4"; ctx.beginPath(); ctx.roundRect(cx - top / 2 - 5, -2, top + 10, 11, 5.5); ctx.fill();
}

function draw(now, dt, ahead) {
  const g = run.game, d = canvas.width / W, topY = g.landed * H, viewH = HT / scale;
  // camera: follow the tower, then pull back to show all of it when the run ends
  let wantCam = Math.max(-CUP_H - 34, topY - viewH * .46), wantZoom = 1;
  // stand the cup on top of the panel, however tall it is
  const panel = Math.max(0, cover - 44) / scale;
  if (run.mode === "ready") wantCam = -CUP_H - panel;
  if (run.mode === "over") {
    wantZoom = clamp((viewH - panel - 44) / (topY + CUP_H + 30), .12, 1);
    wantCam = -CUP_H - panel / wantZoom;
  }
  const ease = reduce ? 1 : 1 - Math.exp(-dt / (run.mode === "over" ? 420 : 130));
  zoom += (wantZoom - zoom) * ease; cam += (wantCam - cam) * ease;
  shake = Math.max(0, shake - dt / 260);

  const k = scale * zoom, vw = W / k, vh = HT / k, x0 = FIELD / 2 - vw / 2;
  const sky = ctx.createLinearGradient(0, 0, 0, canvas.height);
  sky.addColorStop(0, rgb(skyAt(cam + vh))); sky.addColorStop(1, rgb(skyAt(cam)));
  ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.fillStyle = sky; ctx.fillRect(0, 0, canvas.width, canvas.height);
  const sx = shake * Math.sin(now / 18) * 5;
  ctx.setTransform(d * k, 0, 0, d * k, d * (W / 2 - FIELD / 2 * k + sx), d * (HT + cam * k));

  drawWorld(x0, x0 + vw, cam, cam + vh);
  drawCup();

  layers.forEach((l, i) => {
    const y = i * H; if (y > cam + vh + H || y + H * 2 < cam) return;
    if (falling && i === layers.length - 1) {
      falling.t = Math.min(1, falling.t + dt / 95);
      drawSlab(l.slab, l.x, -y - HOVER * (1 - falling.t * falling.t), l.from, l.w);
      if (falling.t === 1) falling = null;
    } else drawSlab(l.slab, l.x, -y, l.from, l.w);
  });
  if (flash) {
    flash.t += dt / 380;
    if (flash.t < 1) { ctx.strokeStyle = `rgba(255,225,26,${1 - flash.t})`; ctx.lineWidth = 4; const o = reduce ? 3 : 3 + flash.t * 14; ctx.beginPath(); ctx.roundRect(flash.x - o, -flash.y - H - o, flash.w + o * 2, H + o * 2, 9); ctx.stroke(); } else flash = null;
  }
  if (sliding && !g.over) {
    const max = (RULES.field - g.scoop.w) / UNIT;
    const x = clamp(g.scoop.x / UNIT + g.scoop.dir * g.scoop.speed / UNIT * ahead, 0, max), y = topY + HOVER;
    const melt = clamp((g.tick - g.spawnTick) / RULES.meltTicks * 2 - 1, 0, 1);     // droops while left alone
    ctx.globalAlpha = 1 - melt * .6; drawSlab(sliding, x, -y + melt * 8); ctx.globalAlpha = 1;
  }
  crumbs = crumbs.filter(c => (c.life -= dt) > 0);
  for (const c of crumbs) {
    c.vy += dt * .0016; c.x += c.vx * dt; c.y += c.vy * dt; c.r += c.vr * dt;
    ctx.globalAlpha = clamp(c.life / 300, 0, 1);
    if (c.slab) { ctx.save(); ctx.translate(c.x + c.w / 2, c.y - H / 2); ctx.rotate(c.r); drawSlab(c.slab, -c.w / 2, H / 2, c.from, c.w); ctx.restore(); }
    else { ctx.fillStyle = c.color; ctx.fillRect(c.x, c.y, c.w, c.w); }
    ctx.globalAlpha = 1;
  }
  notes = notes.filter(n => (n.t += dt / 900) < 1);
  for (const n of notes) { ctx.globalAlpha = clamp(2.4 - n.t * 2.4, 0, 1); ctx.lineWidth = 7; ctx.strokeStyle = "#06225C"; ctx.lineJoin = "round"; const y = n.y + (reduce ? 0 : n.t * 30); ctx.font = `400 ${n.size}px "Lilita One",sans-serif`; ctx.textAlign = "center"; ctx.strokeText(n.text, FIELD / 2, -y); text(n.text, FIELD / 2, y, n.size, n.color, "center"); ctx.globalAlpha = 1; }

  // snow gets heavier the higher you climb
  if (!reduce) {
    ctx.setTransform(d, 0, 0, d, 0, 0); ctx.fillStyle = "#fff";
    const many = clamp(12 + g.floor * 2, 12, flakes.length);
    for (let i = 0; i < many; i++) {
      const f = flakes[i]; if (run.mode !== "paused") { f.y += dt * (.00004 + f.z * .00009); f.x += Math.sin(now / 1400 + f.p) * .00025; }
      if (f.y > 1.02) { f.y = -.02; f.x = Math.random(); }
      ctx.globalAlpha = .2 + f.z * .5; ctx.beginPath(); ctx.arc(f.x * W, f.y * HT, .8 + f.z * 1.9, 0, 6.29); ctx.fill();
    }
    ctx.globalAlpha = 1;
  }
}

/* ---------- sound (off until asked for) ---------- */
let audio = null, soundOn = store.get("snowstack-sound") === "on";
function tone(freq, length, type = "sine", volume = .16, slide = 1) {
  if (!soundOn) return;
  audio ??= new AudioContext(); if (audio.state === "suspended") audio.resume();
  const o = audio.createOscillator(), v = audio.createGain(), t = audio.currentTime;
  o.type = type; o.frequency.setValueAtTime(freq, t); o.frequency.exponentialRampToValueAtTime(freq * slide, t + length);
  v.gain.setValueAtTime(volume, t); v.gain.exponentialRampToValueAtTime(.001, t + length);
  o.connect(v).connect(audio.destination); o.start(t); o.stop(t + length);
}
const SCALE = [523, 587, 659, 784, 880, 1047];
$("soundBtn").setAttribute("aria-pressed", soundOn);
$("soundBtn").addEventListener("click", e => {
  soundOn = !soundOn; store.set("snowstack-sound", soundOn ? "on" : "off");
  $("soundBtn").setAttribute("aria-pressed", soundOn); tone(659, .15);
  if (e.detail && run.mode === "playing") canvas.focus({ preventScroll: true });     // so Space drops the scoop again
});

/* ---------- playing ---------- */
let ticket = null, starting = false, bannerTimer = 0, overAt = 0, last = 0, owed = 0;

function newScoop() {
  const g = run.game, f = FLAVORS[g.scoop.flavor];
  sliding = makeSlab(g.scoop.w / UNIT, f.color);
  $("nowName").textContent = f.name; $("nowDot").style.background = f.color; show("nowDouble", f.signature);
}
function setMode(mode) {
  run.mode = mode;
  stage.classList.toggle("playing", mode === "playing");
  show("startSheet", mode === "ready"); show("pauseSheet", mode === "paused"); show("overSheet", mode === "over");
  show("hud", mode === "playing" || mode === "paused"); show("now", mode === "playing");
  if (mode !== "playing") show("banner", false);
}
async function start(e) {
  if (starting) return;
  const button = e.currentTarget, label = button.textContent;
  starting = true; stage.classList.add("busy"); button.textContent = "Filling your cup…";
  ticket = await beginRun();
  starting = false; stage.classList.remove("busy"); button.textContent = label;
  run.game = createGame(ticket.seed ?? crypto.getRandomValues(new Uint32Array(1))[0]); run.taps = [];
  layers = []; crumbs = []; notes = []; falling = flash = null; owed = 0;
  $("score").textContent = $("floor").textContent = "0"; $("live").textContent = "";
  newScoop(); setMode("playing"); canvas.focus({ preventScroll: true });
  if (innerWidth <= 820) scrollTo({ top: 0, behavior: reduce ? "auto" : "smooth" });
  if (document.hidden || !document.hasFocus()) pause();   // they looked away while the run was being set up
}
function crumble(x, y, w, slab, from, color, side) {
  crumbs.push({ slab, from, w, x, y: -y, vx: side * .05, vy: -.05, r: 0, vr: reduce ? 0 : side * .003, life: 1100 });
  if (!reduce) for (let i = 0; i < 9; i++) crumbs.push({ color, w: 2 + Math.random() * 3, x: x + Math.random() * w, y: -y - Math.random() * H, vx: (Math.random() - .5) * .16 + side * .04, vy: -.12 * Math.random(), r: 0, vr: 0, life: 700 });
}
function tap() {
  if (run.mode !== "playing") return;
  const g = run.game, slab = sliding, at = g.scoop.x / UNIT, y = g.landed * H, e = drop(g);
  if (!e) return;
  run.taps.push(g.tick);
  const color = FLAVORS[e.flavor].color;
  if (e.type === "miss") {
    crumble(at, y + HOVER, slab.width, slab, 0, color, at > FIELD / 2 - slab.width / 2 ? 1 : -1);
    shake = reduce ? 0 : 1; tone(220, .5, "triangle", .2, .4); return finish();
  }
  const l = g.tower[g.tower.length - 1], x = l.x / UNIT, w = l.w / UNIT;
  if (e.type === "trim") {
    layers.push({ slab, x, w, from: x - at });
    const cx = e.cut.x / UNIT; crumble(cx, y, e.cut.w / UNIT, slab, cx - at, color, cx > x ? 1 : -1);
    tone(196, .12, "triangle", .2, .7);
  } else {
    layers.push({ slab: w > slab.width ? makeSlab(w, color) : slab, x, w, from: 0 });
    flash = { x, y, w, t: 0 };
    notes = [];
    if (!e.bonus) notes.push({ text: g.streak > 1 ? `Perfect ×${g.streak}` : "Perfect", y: y + 78, size: 27, color: "#fff", t: 0 });
    if (g.streak % 5 === 0) notes.push({ text: "Wider scoop!", y: y + 108, size: 21, color: "#9BD31F", t: -.15 });
    tone(SCALE[Math.min(g.streak, 6) - 1], .3, "sine", .18);
  }
  falling = { t: reduce ? 1 : 0 };
  $("score").textContent = number(g.score); $("floor").textContent = g.floor;
  if (e.bonus) {
    show("banner", true); clearTimeout(bannerTimer); bannerTimer = setTimeout(() => show("banner", false), 2000);
    [523, 659, 784, 1047].forEach((f, i) => setTimeout(tone, i * 90, f, .35));
  }
  if (g.over) finish(); else newScoop();
}
function finish() {
  const g = run.game, record = g.score > best;
  overAt = performance.now(); sliding = null;
  if (record) { best = g.score; store.set("snowstack-best", best); }
  if (g.landed > bestScoops) { bestScoops = g.landed; store.set("snowstack-scoops", bestScoops); }
  $("ending").textContent = { missed: "That one missed the cup.", melted: "Your scoop melted.", summit: "You ran out of sky!" }[g.ending] || "Run ended.";
  if (g.ending === "missed" && g.landed > 0) $("ending").textContent = "That one slid right off.";
  $("final").textContent = number(g.score);
  const where = g.floor === 3 ? "at Snow Bar on the 3rd floor" : g.floor ? `on the ${ordinal(g.floor)} floor` : "on the ground floor";
  $("summary").textContent = `${g.landed} ${g.landed === 1 ? "scoop" : "scoops"}, finishing ${where}. ${record ? "That's your best yet!" : `Your best is ${number(best)}.`}`;
  $("live").textContent = `Run over. You scored ${g.score}. ${$("summary").textContent}`;
  setMode("over"); $("againBtn").focus({ preventScroll: true });
  endRun(ticket, run.taps, g.landed);
}
const pause = () => { if (run.mode === "playing") { setMode("paused"); $("resumeBtn").focus({ preventScroll: true }); } };
const resume = () => { setMode("playing"); canvas.focus({ preventScroll: true }); };

canvas.addEventListener("pointerdown", e => { if (e.isPrimary && e.button === 0 && run.mode === "playing") { e.preventDefault(); tap(); } });
addEventListener("keydown", e => {
  if (document.querySelector("dialog[open]")) return;
  if (e.repeat && (e.key === " " || e.key === "Enter")) { e.preventDefault(); return; }
  if (run.mode === "playing" && (e.key === " " || (e.key === "Enter" && e.target === canvas)) && !e.target.closest("button")) { e.preventDefault(); tap(); }
  else if (e.key === "Escape" || e.key.toLowerCase() === "p") { if (run.mode === "playing") pause(); else if (run.mode === "paused") resume(); }
});
$("playBtn").addEventListener("click", start);
// a last frantic tap shouldn't restart the game before the score is seen
$("againBtn").addEventListener("click", e => { if (performance.now() - overAt > 500) start(e); });
$("pauseBtn").addEventListener("click", pause);
$("resumeBtn").addEventListener("click", resume);
$("quitBtn").addEventListener("click", finish);
document.addEventListener("visibilitychange", () => { if (document.hidden) pause(); });
addEventListener("blur", pause);

// a small finished cone to look at before the first run
for (const [i, [w, f]] of [[180, 0], [172, 3], [150, 2], [128, 7], [96, 6], [58, 1]].entries()) layers.push({ slab: makeSlab(w, FLAVORS[f].color), x: FIELD / 2 - w / 2 + [0, 2, -3, 2, -2, 1][i], w, from: 0 });

requestAnimationFrame(function frame(now) {
  requestAnimationFrame(frame);
  const dt = clamp(now - last, 0, 100); last = now;
  if (run.mode === "playing") {
    owed += dt * 60 / 1000;
    while (owed >= 1 && !run.game.over) { step(run.game); owed--; }
    if (run.game.over) finish();
  }
  if (W) draw(now, run.mode === "paused" ? 0 : dt, run.mode === "playing" ? owed : 0);
});
