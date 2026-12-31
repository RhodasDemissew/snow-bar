/* Snow Bar's sounds: bites, pours, sips and crunches, all made in the browser. They only play when a visitor does something. */
(() => {
const Audio = window.AudioContext || window.webkitAudioContext, KEY = "snowbar-sound", rand = (a, b) => a + Math.random() * (b - a);
let on = true; try { on = localStorage.getItem(KEY) !== "off"; } catch (e) { /* private windows forget the choice */ }
let ctx = null, out = null, hiss = null;

// Browsers allow sound only after a tap, click or key press.
function wake() {
  if (!on || !Audio) return;
  if (!ctx) {
    try { ctx = new Audio(); } catch (e) { return; }
    const soft = ctx.createDynamicsCompressor(); soft.threshold.value = -16; soft.ratio.value = 5; out = ctx.createGain(); out.gain.value = 1.9; out.connect(soft).connect(ctx.destination);
    hiss = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate); const d = hiss.getChannelData(0); for (let n = 0; n < d.length; n++) d[n] = Math.random() * 2 - 1;
  }
  if (ctx.state !== "running" && !document.hidden) ctx.resume().catch(() => {});
}
for (const type of ["pointerdown", "pointerup", "click", "keydown"]) addEventListener(type, wake, { capture: true, passive: true });
document.addEventListener("visibilitychange", () => { if (ctx) { if (document.hidden) ctx.suspend(); else if (on) ctx.resume().catch(() => {}); } });

/* ---------- the building blocks ---------- */
// A level that rises to `peak`, then fades away.
function swell(at, peak, attack, length) {
  const g = ctx.createGain(); g.gain.setValueAtTime(.0001, at); g.gain.exponentialRampToValueAtTime(peak, at + attack); g.gain.exponentialRampToValueAtTime(.0001, at + length); g.connect(out); return g;
}
// Filtered noise: crunches, splashes and air.
function rush(at, length, type, from, to, q, peak, attack = .004) {
  const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(); s.buffer = hiss; s.loop = true; f.type = type; f.Q.value = q;
  f.frequency.setValueAtTime(from, at); f.frequency.exponentialRampToValueAtTime(to, at + length); s.connect(f).connect(swell(at, peak, attack, length)); s.start(at, rand(0, 1.5)); s.stop(at + length + .02);
}
// A pure note: bubbles, drops and glass.
function note(at, length, from, to, peak, type = "sine", attack = .003) {
  const o = ctx.createOscillator(); o.type = type; o.frequency.setValueAtTime(from, at); o.frequency.exponentialRampToValueAtTime(to, at + length); o.connect(swell(at, peak, attack, length)); o.start(at); o.stop(at + length + .02);
}
const bubbles = (at, length, count, peak, low = 380, high = 900) => { for (let n = 0; n < count; n++) { const f = rand(low, high); note(at + rand(0, length), rand(.03, .07), f, f * rand(1.5, 2.1), peak * rand(.4, 1)); } };
const crackle = (at, length, count, low, high, peak) => { for (let n = 0; n < count; n++) { const t = Math.pow(Math.random(), 1.5) * length, f = rand(low, high); rush(at + t, rand(.008, .035), "bandpass", f, f * .8, rand(1, 3), peak * rand(.35, 1) * (1 - t / length * .6), .001); } };
const ice = (at, peak) => { const f = rand(2300, 3300); for (const [k, v] of [[1, 1], [1.52, .6], [2.31, .35]]) note(at, rand(.09, .2), f * k, f * k * .995, peak * v, "sine", .001); rush(at, .012, "highpass", 4200, 5200, .7, peak * .8, .001); };

/* ---------- the sounds ---------- */
const SOUNDS = {
  // teeth through frozen cream and cookie
  bite(t) { note(t, .09, 190, 80, .34, "triangle"); rush(t, .07, "bandpass", 1500, 700, .8, .5); crackle(t + .012, .19, 17, 1100, 5200, .85); },
  // the last bite, then a fresh one
  gone(t) { [523, 659, 784].forEach((f, n) => note(t + n * .085, .22, f, f, .13, "triangle", .008)); },
  pop(t) { note(t, .11, 260, 760, .22); rush(t, .03, "bandpass", 1800, 1200, 1, .12); },
  // thick sauce
  sauce(t) { rush(t, 1.5, "lowpass", 340, 820, 5, .3, .25); for (let n = 0; n < 6; n++) { const f = rand(120, 210); note(t + .16 + n * .19 + rand(0, .06), .13, f, f * 1.7, .16, "sine", .02); } },
  // cream or lemonade sweeping over the whole scene
  wave(t) { rush(t, .62, "lowpass", 260, 1700, .8, .55, .3); rush(t + .5, .8, "lowpass", 1500, 220, .8, .5, .08); bubbles(t + .3, .7, 7, .07); },
  // a cup filling up: the note climbs as the space above the drink shrinks
  pour(t) { const l = 1.45; rush(t, l, "bandpass", 480, 1500, 1.5, 1.1, .1); rush(t, l, "bandpass", 1900, 3000, .7, .13, .12); bubbles(t + .08, l - .15, 30, .16, 320, 820); ice(t + .3, .07); ice(t + .72, .06); },
  splash(t) { rush(t, .3, "bandpass", 1700, 600, .7, .32); bubbles(t + .03, .3, 6, .12, 500, 1100); ice(t + .05, .08); },
  gulp(t) { note(t, .1, 210, 420, .3, "sine", .02); note(t + .13, .1, 240, 500, .24, "sine", .02); },
  // the noisy end of a straw
  slurp(t) { for (let n = 0; n < 15; n++) { const f = rand(500, 1700); rush(t + n * .034 + rand(0, .012), rand(.02, .05), "bandpass", f, f * 1.4, 4, .5, .004); } bubbles(t, .5, 9, .14, 260, 620); },
  clink(t) { ice(t, .09); if (Math.random() < .6) ice(t + rand(.05, .11), .06); },
  // syrup squeezed out of its bottle
  squirt(t) { rush(t, .85, "bandpass", 720, 1500, 1.1, .6, .05); rush(t, .8, "lowpass", 240, 420, 3, .5, .08); bubbles(t + .1, .7, 8, .09, 240, 560); note(t + .84, .07, 150, 95, .2, "triangle"); },
  // a spoon into shaved ice
  scoop(t) { crackle(t, .26, 26, 2600, 8200, .55); rush(t, .2, "highpass", 2400, 5200, .5, .17, .03); },
  snow(t) { crackle(t, .9, 34, 3600, 9000, .16); rush(t, .9, "highpass", 3200, 5200, .4, .05, .3); },
  tick(t) { note(t, .045, 620, 820, .14); },
  // a scoop landing on the tower, and the whole tower coming down
  plop(t) { note(t, .12, 170, 78, .4, "triangle"); rush(t, .1, "lowpass", 900, 300, .8, .4); crackle(t, .16, 12, 2600, 7600, .4); },
  tumble(t) { rush(t, .5, "lowpass", 500, 1400, .8, .35, .2); for (let n = 0; n < 9; n++) { const at = t + .45 + n * .085 + rand(0, .05); note(at, .12, rand(140, 210), rand(60, 90), .24, "triangle"); crackle(at, .12, 7, 2400, 7200, .3); } },
  // a photo sliding off the pile
  flick(t) { rush(t, .16, "bandpass", 900, 3200, .8, .34, .03); rush(t + .15, .05, "lowpass", 1500, 500, 1, .4); },
  // the lift: moving, its doors, and its bell
  lift(t) { note(t, .8, 92, 98, .2, "triangle", .12); rush(t, .8, "lowpass", 210, 240, 2, .3, .15); },
  doors(t) { rush(t, .62, "bandpass", 420, 760, 1.2, .4, .12); note(t + .58, .08, 120, 70, .3, "triangle"); },
  ding(t) { [[0, 1318], [.2, 1046]].forEach(([d, f]) => { note(t + d, .9, f, f, .16, "sine", .003); note(t + d, .5, f * 2.01, f * 2.01, .05, "sine", .003); }); }
};
const last = {};
function play(name) {
  if (!on || !ctx || document.hidden || ctx.state === "closed") return;
  const t = ctx.currentTime, gap = name === "clink" ? .16 : .04; if (last[name] !== undefined && t - last[name] < gap) return;       // never the same sound twice at once
  last[name] = t; SOUNDS[name](t + .008);
}
// Sipping and squeezing go on for as long as the visitor holds. set(1 to 0) tells the sound how much is left.
function hold(from, climb, rate, faster, peak, longest) {
  if (!on || !ctx || document.hidden) return null;
  const t = ctx.currentTime, s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain(), wobble = ctx.createOscillator(), deep = ctx.createGain(); let live = true;
  s.buffer = hiss; s.loop = true; f.type = "bandpass"; f.Q.value = 2.6; f.frequency.value = from; g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(peak, t + .09); wobble.frequency.value = rate; deep.gain.value = .25;
  wobble.connect(deep).connect(g.gain); s.connect(f).connect(g).connect(out); s.start(t); wobble.start(t); s.stop(t + longest); wobble.stop(t + longest);
  return {
    set(full) { if (!live) return; f.frequency.setTargetAtTime(from + (1 - full) * climb, ctx.currentTime, .08); wobble.frequency.setTargetAtTime(rate + (1 - full) * faster, ctx.currentTime, .1); if (Math.random() < .12) bubbles(ctx.currentTime, .05, 1, .1, 300, 700); },
    stop() { if (!live) return; live = false; const n = ctx.currentTime; g.gain.cancelScheduledValues(n); g.gain.setTargetAtTime(.0001, n, .03); deep.gain.setTargetAtTime(0, n, .02); s.stop(n + .25); wobble.stop(n + .25); }
  };
}

const sip = () => hold(620, 900, 13, 9, .6, 6), squeeze = () => hold(380, 700, 7, 5, .7, 20);

/* ---------- the switch ---------- */
const buttons = () => [...document.querySelectorAll("[data-sound]")], show = () => buttons().forEach(b => { b.setAttribute("aria-pressed", on); b.title = on ? "Sound is on" : "Sound is off"; });
document.addEventListener("click", e => {
  if (!e.target.closest || !e.target.closest("[data-sound]")) return;
  on = !on; try { localStorage.setItem(KEY, on ? "on" : "off"); } catch (err) { /* it still works for this visit */ }
  show(); if (on) { wake(); play("pop"); } else if (ctx) ctx.suspend();
});
show();
window.Sound = { play, sip, squeeze, names: Object.keys(SOUNDS), get on() { return on; }, get context() { return ctx; }, get out() { return out; } };
})();
