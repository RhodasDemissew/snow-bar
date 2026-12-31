/* The headline, drawn as a snow cone: "snow" is the ice with syrup running down it, "cone" is the cup. Tap it to pour other flavors. The real words stay in the page for screen readers and search. */
(() => {
const h1 = document.querySelector(".hero h1"), canvas = h1.querySelector("canvas"), ctx = canvas.getContext("2d"), calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
const W = 1000, H = 850, INK = "#06225C", MID = 500, FONT = '"Lilita One", "Arial Black", sans-serif';                // drawn on a sheet of 1000 by 850, then scaled to fit
const MIXES = [["#E8263B", "#FFAA00", "#20A9F4"], ["#FF7A1A", "#F4E3A1", "#C8102E"], ["#20A9F4", "#FF8A5B", "#FFAA00"], ["#E8263B", "#F4E3A1", "#FF7A1A"]], RIBBON = ["#7FE0A0", "#FFF08F", "#FF8E8E"];
const mix = (a, b, t) => a + (b - a) * t, smooth = t => { t = Math.min(1, Math.max(0, t)); return t * t * (3 - 2 * t); };
const dome = x => { const u = (x - MID) / 460; return 168 + 150 * u * u; }, sag = x => { const u = (x - MID) / 460; return 492 + 16 * (1 - u * u); };
let scale = 1, snow, cone, cup, ice, rough, rg, drips = [], mixAt = 0, pouring = 0, from = null;
const sheet = () => { const c = document.createElement("canvas"); c.width = canvas.width; c.height = canvas.height; const g = c.getContext("2d"); g.scale(scale, scale); return [c, g]; };

// A word as a plain shape, stretched to fill its box exactly.
function word(text, wide, high) {
  const c = document.createElement("canvas"), g = c.getContext("2d"); g.font = "300px " + FONT; const m = g.measureText(text), l = m.actualBoundingBoxLeft, t = m.actualBoundingBoxAscent, w = l + m.actualBoundingBoxRight, h = t + m.actualBoundingBoxDescent;
  c.width = Math.ceil(wide * scale); c.height = Math.ceil(high * scale); g.setTransform(c.width / w, 0, 0, c.height / h, l * c.width / w, t * c.height / h); g.font = "300px " + FONT; g.fillText(text, 0, 0); return c;
}
// "snow" bulges into a dome, column by column; "cone" narrows into a cup, row by row.
function shapes() {
  const one = 1 / scale, a = word("SNOW", 920, 330); let g; [snow, g] = sheet(); for (let x = 0; x < a.width; x++) { const at = 40 + x * one, top = dome(at); g.drawImage(a, x, 0, 1, a.height, at, top, one * 1.6, sag(at) - top); }
  const b = word("CONE", 700, 164); [cone, g] = sheet(); for (let y = 0; y < b.height; y++) { const w = mix(696, 610, y / b.height); g.drawImage(b, 0, y, b.width, 1, MID - w / 2, 588 + y * one, w, one * 1.6); }
  [cup, g] = sheet(); g.beginPath(); g.moveTo(96, 520); g.lineTo(904, 520); g.lineTo(826, 800); g.quadraticCurveTo(MID, 832, 174, 800); g.fill();
  // syrup drips where a letter reaches the cup
  const row = snow.getContext("2d").getImageData(0, Math.round(484 * scale), snow.width, 1).data, solid = x => row[Math.round(x * scale) * 4 + 3] > 128; drips = []; for (const [near, long, r] of SPOTS) for (let far = 0; far < 90; far += 3) { const x = [near - far, near + far].find(x => solid(x - r - 3) && solid(x) && solid(x + r + 3)); if (x) { if (!drips.some(d => Math.abs(d[0] - x) < 44)) drips.push([x, x < 350 ? 0 : x < 652 ? 1 : 2, long, r]); break; } }
  // grains of ice
  [ice, g] = sheet(); g.fillStyle = "#F3FBFF"; g.fillRect(0, 0, W, H); let n = 7; const dice = () => (n = (n * 16807) % 2147483647) / 2147483647;
  [rough, rg] = sheet(); for (let i = 0; i < 15000; i++) { const x = dice() * W, y = 150 + dice() * 370, r = 1.2 + dice() * dice() * 5.5, s = dice(); for (const k of [g, rg]) { k.fillStyle = s > .5 ? `rgba(255,255,255,${.25 + s * .5})` : k === g ? `rgba(120,190,235,${.12 + s * .4})` : `rgba(60,10,40,${.06 + s * .2})`; k.beginPath(); k.moveTo(x, y - r); k.lineTo(x + r, y + r * .3); k.lineTo(x - r * .6, y + r); k.fill(); } }
}
const wiped = ([c, g]) => { g.setTransform(1, 0, 0, 1, 0, 0); g.globalCompositeOperation = "source-over"; g.globalAlpha = 1; g.clearRect(0, 0, c.width, c.height); g.scale(scale, scale); return [c, g]; };
// `kept` is a pair of sheets to use again, so the pour doesn't make new ones for every frame.
const inside = (shape, paint, kept) => { const [[c, g], [d, k]] = kept ? kept.map(wiped) : [sheet(), sheet()]; g.drawImage(shape, 0, 0, W, H); g.globalCompositeOperation = "source-in"; paint(k); g.drawImage(d, 0, 0, W, H); return c; };
const outline = (shape, r, color, down = 0) => { const [c, g] = sheet(); for (let i = 0; i < 28; i++) g.drawImage(shape, Math.cos(i * .2244) * r, Math.sin(i * .2244) * r, W, H); if (down) for (let i = 1; i <= down; i += 3) g.drawImage(c, 0, i, W, H); g.globalCompositeOperation = "source-in"; g.fillStyle = color; g.fillRect(0, 0, W, H); return c; };

// How far the syrup has run at x, when `t` goes from 0 to 1. It runs in uneven fingers.
const runs = (x, t) => dome(x) - 30 + smooth(t * 1.25 - Math.abs(x - MID) / 2600) * (178 + 40 * Math.sin(x * .021 + 1) + 34 * Math.sin(x * .047) + 16 * Math.sin(x * .11) + drips.reduce((far, d) => Math.max(far, 300 * Math.exp(-(((x - d[0]) / 21) ** 2))), 0));
const SPOTS = [[150, 34, 15], [262, 74, 17], [420, 40, 15], [560, 62, 16], [720, 84, 17], [820, 38, 15]];
function syrup(g, colors, t) {
  colors.forEach((c, n) => {
    const a = [30, 350, 652][n], b = [350, 652, 980][n]; g.fillStyle = c; g.beginPath(); g.moveTo(a - 2 + 16 * Math.sin(n), 100);
    for (let x = a; x <= b; x += 5) g.lineTo(x, runs(x, t)); g.lineTo(b + 2 + 16 * Math.sin(n + 1), 100); g.fill();
  });
}
let lines = {}, kept = null;
function draw(t) {
  ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, canvas.width, canvas.height); ctx.scale(scale, scale); ctx.lineJoin = ctx.lineCap = "round"; const colors = MIXES[mixAt];
  // the cup, its rim, and the word on it
  ctx.drawImage(lines.cup, 0, 0, W, H); const rim = (wide, color) => { ctx.strokeStyle = color; ctx.lineWidth = wide; ctx.beginPath(); ctx.moveTo(74, 520); ctx.quadraticCurveTo(MID, 548, 926, 520); ctx.stroke(); };
  rim(62, INK); rim(38, "#20A9F4"); ctx.save(); ctx.translate(0, -8); ctx.globalAlpha = .6; rim(6, "#fff"); ctx.restore();
  // syrup that runs over the rim: its outline goes behind the letters, its color in front, so it flows out of them
  const drop = from ? 1 : smooth(t * 2.4 - 1.3), drip = (extra, color, start) => drips.forEach(([x, n, long, r]) => { if (!drop) return; ctx.strokeStyle = color || colors[n]; ctx.lineWidth = r * 2 + extra; ctx.beginPath(); ctx.moveTo(x, start); ctx.lineTo(x, 500 + (18 + long) * drop); ctx.stroke(); });
  drip(24, INK, 500); ctx.drawImage(lines.snow, 0, 0, W, H);
  // the ice and its syrup
  ctx.drawImage(inside(snow, g => {
    g.drawImage(ice, 0, 0, W, H); if (from) syrup(g, from, 1); g.globalAlpha = .96; syrup(g, colors, t); g.globalAlpha = 1; g.drawImage(rough, 0, 0, W, H);
    const s = g.createLinearGradient(0, 300, 0, 508); s.addColorStop(0, "rgba(10,60,140,0)"); s.addColorStop(1, "rgba(10,60,140,.14)"); g.fillStyle = s; g.fillRect(0, 0, W, H);
  }, kept), 0, 0, W, H); ctx.drawImage(lines.shine, 0, 0, W, H);
  drip(0, "", 482); if (drop) for (const [x, , long, r] of drips) { ctx.strokeStyle = "rgba(255,255,255,.7)"; ctx.lineWidth = 6; ctx.beginPath(); ctx.moveTo(x - r * .4, 500 + long * .45 * drop); ctx.lineTo(x - r * .4, 500 + long * drop); ctx.stroke(); }
  ctx.drawImage(lines.ribbon, 0, 0, W, H);
}
function ribbon(g) {
  // a ribbon in the flag's three colors, laid over the top of the ice
  const mid = x => dome(x) - 86, L = 168, R = 832, half = 47, band = (a, b, grow, color, lift = 0) => { g.fillStyle = color; g.beginPath(); for (let x = a; x <= b; x += 4) g.lineTo(x, mid(x) - half - grow + lift); for (let x = b; x >= a; x -= 4) g.lineTo(x, mid(x) + half + grow + lift); g.closePath(); g.fill(); };
  const tail = (x, way, color, back) => { const y = mid(x) + 34; g.lineWidth = 22; g.strokeStyle = INK; for (const paint of [0, 1]) { g.beginPath(); g.moveTo(x + way * -46, y - half + 4); g.lineTo(x + way * 92, y - half + 40); g.lineTo(x + way * 58, y + 14); g.lineTo(x + way * 78, y + half + 34); g.lineTo(x + way * -46, y + half - 2); g.closePath(); if (paint) { g.fillStyle = color; g.fill(); g.fillStyle = back; g.fill(); } else g.stroke(); } };
  g.lineJoin = "round"; tail(L, -1, RIBBON[0], "rgba(6,34,92,.22)"); tail(R, 1, RIBBON[2], "rgba(6,34,92,.22)"); band(L - 11, R + 11, 11, INK); const third = (R - L) / 3; RIBBON.forEach((c, n) => band(L + third * n, L + third * (n + 1) + (n < 2 ? 2 : 0), 0, c));
  g.font = "80px " + FONT; g.fillStyle = INK; g.textAlign = "center"; g.textBaseline = "alphabetic"; const text = "Ethiopia's first", gap = 1.5, long = [...text].reduce((s, c) => s + g.measureText(c).width + gap, 0); let x = MID - long / 2 * .985;
  for (const c of text) { const w = g.measureText(c).width + gap, at = x + w / 2, slope = Math.atan((mid(at + 2) - mid(at - 2)) / 4); g.save(); g.translate(at, mid(at)); g.rotate(slope); g.fillText(c, 0, 27); g.restore(); x += w * Math.cos(slope); }
}
function build() {
  const w = h1.clientWidth ? canvas.clientWidth : 0; if (!w) return; const d = Math.min(devicePixelRatio || 1, 2); canvas.width = Math.round(w * d); canvas.height = Math.round(w * d * H / W); scale = canvas.width / W; kept = [sheet(), sheet()]; shapes();
  lines.snow = outline(snow, 13, INK);
  { const [c, g] = sheet(), wall = inside(cup, k => { k.fillStyle = "#fff"; k.fillRect(0, 0, W, H); const s = k.createLinearGradient(96, 0, 904, 0); for (const [at, a] of [[0, .32], [.22, 0], [.72, 0], [1, .38]]) s.addColorStop(at, `rgba(60,130,200,${a})`); k.fillStyle = s; k.fillRect(0, 0, W, H); k.fillStyle = "#20A9F4"; k.beginPath(); k.moveTo(0, 772); k.quadraticCurveTo(MID, 806, W, 772); k.lineTo(W, H); k.lineTo(0, H); k.fill(); });
    g.drawImage(outline(cup, 13, INK, 9), 0, 0, W, H); g.drawImage(wall, 0, 0, W, H); g.drawImage(outline(cone, 11, INK, 6), 0, 0, W, H); g.drawImage(inside(cone, k => { k.fillStyle = "#FF5C9F"; k.fillRect(0, 0, W, H); k.fillStyle = "rgba(255,255,255,.3)"; k.fillRect(0, 0, W, 664); }), 0, 0, W, H); lines.cup = c; }
  // a wet shine along the upper left of every letter
  { const [c, g] = sheet(); g.drawImage(snow, 0, 0, W, H); g.globalCompositeOperation = "destination-out"; g.drawImage(snow, 7, 9, W, H); g.globalCompositeOperation = "source-in"; g.fillStyle = "rgba(255,255,255,.6)"; g.fillRect(0, 0, W, H); lines.shine = c; }
  { const [c, g] = sheet(); ribbon(g); lines.ribbon = c; }
}
// If the drawing ever fails, show the plain words instead of an empty space.
const safely = work => { try { work(); } catch (e) { h1.classList.add("plain"); console.error(e); } };
let began = 0; const frame = now => { const t = Math.min(1, (now - began) / 1500); safely(() => draw(t)); if (t < 1) pouring = requestAnimationFrame(frame); else { pouring = 0; from = null; } };
const pour = () => { cancelAnimationFrame(pouring); if (calm) { safely(() => draw(1)); return; } began = performance.now(); pouring = requestAnimationFrame(frame); };
canvas.addEventListener("click", () => { if (pouring) return; clearTimeout(first); from = calm ? null : MIXES[mixAt]; mixAt = (mixAt + 1) % MIXES.length; if (window.Sound) Sound.play("squirt"); pour(); });
// Draw with the real font when it comes in time. If it comes late, draw the letters again.
const font = document.fonts && document.fonts.load ? document.fonts.load('80px "Lilita One"').catch(() => []) : Promise.resolve([]);
let wide = 0, first = 0; const redraw = () => { clearTimeout(first); cancelAnimationFrame(pouring); pouring = 0; from = null; wide = canvas.clientWidth; if (wide) safely(() => { build(); draw(1); }); };
Promise.race([font.then(found => found.length > 0), new Promise(done => setTimeout(done, 2000, false))]).then(intime => {
  redraw(); if (!calm && wide) { safely(() => draw(0)); first = setTimeout(pour, 900); }
  if (!intime) font.then(found => { if (found.length) redraw(); });
  new ResizeObserver(() => { if (canvas.clientWidth !== wide) redraw(); }).observe(h1);
});
})();
