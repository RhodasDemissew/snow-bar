/* The landing page: flavors, prices, the cone builder and everything you can press. The 3D lives in ride.js and treats.js. */
(() => {
const FLAVORS = [
  {id:"mango-tango", name:"Mango Tango", tier:"classic", c:"#FFAA00", note:"Ripe mango"},
  {id:"orange-burst", name:"Orange Burst", tier:"classic", c:"#FF7A1A", note:"Fresh orange"},
  {id:"strawberry-splash", name:"Strawberry Splash", tier:"classic", c:"#E8263B", note:"Sweet strawberry"},
  {id:"blue-lagoon", name:"Blue Lagoon", tier:"classic", c:"#20A9F4", note:"Sweet blueberry"},
  {id:"tigers-blood", name:"Tiger's Blood", tier:"signature", c:"#C8102E", note:"Strawberry & coconut"},
  {id:"tropic-thunder", name:"Tropic Thunder", tier:"signature", c:"#211713", note:"Mango & passionfruit"},
  {id:"pina-colada", name:"Piña Colada", tier:"signature", c:"#F4E3A1", note:"Pineapple & coconut"},
  {id:"melonade", name:"Melonade", tier:"signature", c:"#FF8A5B", note:"Watermelon meets lemonade"}
];
const PRICE = {classic:{small:150,large:200}, signature:{small:180,large:250}};
const ADDONS = {choc:{name:"Chocolate Syrup",price:50,c:"#5A2412"}, milk:{name:"Condensed Milk",price:50,c:"#F1D9A2"}, caramel:{name:"Caramel",price:50,c:"#BD7B42"}};
const $ = id => document.getElementById(id), all = q => [...document.querySelectorAll(q)], flavorOf = id => FLAVORS.find(f => f.id === id), press = (list, test) => list.forEach(b => b.setAttribute("aria-pressed", test(b)));
const calm = matchMedia("(prefers-reduced-motion: reduce)").matches, sound = name => { if (window.Sound) Sound.play(name); };
let ride = null;      // the 3D snow cone, once it is ready

/* ---------- the menu: one flavor at a time ---------- */
const menu = $("menu"), wash = menu.querySelector(".wash"), word = menu.querySelector(".word"), picks = all("[data-world-pick]"); let world = "mango-tango", washing = null;
// The giant name fills the width of the page, however long it is.
const pen = document.createElement("canvas").getContext("2d"), fit = () => { pen.font = '100px "Lilita One"'; word.style.setProperty("--fit", (90 / (pen.measureText(word.textContent).width / 100 + .2 + word.textContent.length * .015)).toFixed(2) + "vw"); };
function enter(id) {
  const f = flavorOf(id), price = PRICE[f.tier]; world = id;
  press(picks, b => b.dataset.worldPick === id); $("nowName").textContent = f.name; $("nowNote").textContent = f.note;
  $("priceTier").textContent = f.tier[0].toUpperCase() + f.tier.slice(1); $("priceSmall").textContent = price.small; $("priceLarge").textContent = price.large;
  if (!mixed) { state.flavors = [id]; state.share = {}; render(true); }
  if (ride) ride.menu(id, f.c);
  // the new color rises over the old one; if another flavor is tapped meanwhile, start again from there
  if (washing) washing.cancel(); wash.dataset.world = id;
  const settle = () => { menu.dataset.world = id; word.textContent = f.name; fit(); menu.style.setProperty("--at", FLAVORS.indexOf(f) + 1); menu.classList.toggle("changed", FLAVORS.indexOf(f) > 0); };
  if (calm || !wash.animate) return settle();
  sound("wave"); const mine = washing = wash.animate([{ transform: "translateY(106%)" }, { transform: "translateY(0)" }], { duration: 620, easing: "cubic-bezier(.45,0,.25,1)" });
  mine.onfinish = () => { if (washing === mine) { washing = null; settle(); } };
}
const step = by => enter(FLAVORS[(FLAVORS.findIndex(f => f.id === world) + by + FLAVORS.length) % FLAVORS.length].id);
picks.forEach(b => b.addEventListener("click", () => { const id = b.dataset.worldPick; if (id !== world) enter(id); else if (!mixed) { state.flavors = [id]; render(true); } }));      // the cone in the builder stays plain ice until a flavor is picked, here or there
all("[data-step]").forEach(b => b.addEventListener("click", () => step(+b.dataset.step)));
$("addToCone").addEventListener("click", () => { mixed = true; if (!state.flavors.includes(world)) state.flavors.push(world); render(); });

/* ---------- the builder ---------- */
const state = { flavors: [], share: {}, size: "small", addons: new Set() }, MOST = 3; let mixed = false;      // mixed: the visitor chose the flavors here, so the menu no longer changes them
const chosen = () => { mixed = state.flavors.length > 0; };
const bottles = all("[data-syrup]");
const send = quiet => { if (ride) ride.mix(state.flavors.map(id => [id, flavorOf(id).c, state.share[id] || 1]), state.size === "large", [...state.addons], quiet); };
function render(quiet) {
  const picked = state.flavors.map(flavorOf), tops = [...state.addons];
  press(bottles, b => state.flavors.includes(b.dataset.syrup)); press(all("[data-size]"), b => b.dataset.size === state.size); press(all("[data-addon]"), b => state.addons.has(b.dataset.addon));
  $("bName").textContent = !picked.length ? "Pure ice" : picked.map(f => f.name).join(" + ");
  const tier = picked.some(f => f.tier === "signature") ? "signature" : "classic", total = PRICE[tier][state.size] + tops.reduce((s, a) => s + ADDONS[a].price, 0);
  const tierName = (picked.length > 1 ? "Mix · " : "") + tier[0].toUpperCase() + tier.slice(1), sizeName = state.size[0].toUpperCase() + state.size.slice(1);
  $("bSummary").textContent = picked.length ? [tierName, sizeName, ...tops.map(a => ADDONS[a].name)].join(" · ") : "Pure shaved ice. Tap a syrup to pour it on.";
  $("bTotal").textContent = picked.length ? total + " birr" : "Pick a flavor";
  // the puddle under the cup, and the flat drawing for devices without 3D
  const melted = picked.length ? picked.map(f => f.c) : ["#D5EEFC"];
  $("puddleFill").innerHTML = melted.map((c, i) => `<stop offset="${((i + .35) / melted.length * 100).toFixed(1)}%" stop-color="${c}"/><stop offset="${((i + .65) / melted.length * 100).toFixed(1)}%" stop-color="${c}"/>`).join("");
  $("puddle").setAttribute("fill", melted.length > 1 ? "url(#puddleFill)" : melted[0]);      // one color needs no gradient, and the first gradient holds up the page for a moment
  const band = 144 / (picked.length || 1), side = 144 / (tops.length || 1);
  $("bFill").innerHTML = picked.map((f, i) => `<rect x="${(28 + i * band).toFixed(1)}" y="0" width="${(band + .5).toFixed(1)}" height="120" fill="${f.c}"/>`).join("");
  $("bTopping").innerHTML = tops.map((a, i) => { const x = 28 + i * side, w = side; return `<path d="M${x} 0H${x + w}V${58}q${-w * .12} 18 ${-w * .25} 0t${-w * .25} 4t${-w * .25} 0t${-w * .25} -4z" fill="${ADDONS[a].c}" opacity=".85"/>`; }).join("");
  $("bCone").setAttribute("class", "drawn " + state.size); send(quiet);
}
const add = id => { state.flavors.push(id); state.share[id] = 1; chosen(); }, take = id => { state.flavors = state.flavors.filter(x => x !== id); delete state.share[id]; chosen(); };
bottles.forEach(b => {
  const id = b.dataset.syrup, hex = flavorOf(id).c; let wait = 0, stop = null, noise = null, clock = 0, poured = false, before = null;
  const flow = () => { state.share[id] = Math.min(MOST, (state.share[id] || 1) + .05); send(true); if (noise) noise.set(1 - state.share[id] / MOST); };
  const begin = () => { poured = true; before = { on: state.flavors.includes(id), share: state.share[id], mixed }; mixed = true; if (!state.flavors.includes(id)) { add(id); state.share[id] = .4; render(true); } stop = ride.squeeze(hex, Infinity); if (window.Sound) noise = Sound.squeeze(); b.classList.add("on"); clock = setInterval(flow, 50); };
  const end = () => { clearTimeout(wait); if (!stop) return; clearInterval(clock); stop(); stop = null; if (noise) noise.stop(); noise = null; b.classList.remove("on"); state.share[id] = Math.max(1, state.share[id]); send(true); };
  // resting on a bottle pours for as long as you hold; a tap adds the syrup or washes it off
  b.addEventListener("pointerdown", e => { poured = false; if (e.button || !ride || ride.gone || calm) return; wait = setTimeout(begin, state.flavors.includes(id) ? 480 : 220); });      // on a syrup that is already on, an unhurried tap still washes it off
  // the finger was only starting a scroll: put the cone back as it was
  b.addEventListener("pointercancel", () => { const pouring = !!stop; end(); if (!pouring) return; if (before.on) state.share[id] = before.share; else take(id); mixed = before.mixed; render(true); });
  for (const type of ["pointerup", "pointerleave"]) b.addEventListener(type, end); addEventListener("blur", end); document.addEventListener("visibilitychange", end);
  b.addEventListener("contextmenu", e => { if (e.pointerType !== "mouse") e.preventDefault(); });
  b.addEventListener("click", e => { const held = poured && e.detail; poured = false; if (held) return; if (state.flavors.includes(id)) { take(id); sound("tick"); } else { add(id); sound("squirt"); if (ride) ride.squeeze(hex); } render(); });
});
all("[data-size]").forEach(b => b.addEventListener("click", () => { chosen(); state.size = b.dataset.size; render(); }));
all("[data-addon]").forEach(b => b.addEventListener("click", () => { const a = b.dataset.addon; chosen(); const off = state.addons.delete(a); if (!off) state.addons.add(a); render(); if (!off && ride) ride.squeeze(ADDONS[a].c); }));
$("startOver").addEventListener("click", () => { mixed = false; Object.assign(state, { flavors: [], share: {} }); state.addons.clear(); render(true); if (ride) ride.again(); });
fit(); if (document.fonts) document.fonts.ready.then(fit); menu.style.setProperty("--at", 1); render(true);

/* ---------- the 3D scenes ---------- */
const root = $("ride");
if (window.Ride) Ride.start(root, () => [world, flavorOf(world).c]).then(r => { ride = window.Ride.stage = r; if (!r) return; send(true); ride.flick(step); }).catch(() => { ride = null; root.classList.remove("is3d"); root.classList.add("no3d"); }); else root.classList.add("no3d");
if (window.Treats) { Treats.pops($("pops")); Treats.lemons($("lemons")); }
if (window.Tower) Tower.start($("play")); else $("play").classList.add("no3d");

// Snow falls through the opening. It drifts with the pointer and rests whenever the opening is out of sight.
(() => {
  const hero = document.querySelector(".hero"), sheets = [...hero.querySelectorAll(".snowfall")].map(c => ({ c, g: c.getContext("2d") })); let w = 0, h = 0, flakes = [], wind = 0, gust = 0, last = 0, running = 0, seen = true;
  // two pictures, drawn once: a soft ball of snow and a six-armed flake
  const picture = draw => { const c = document.createElement("canvas"); c.width = c.height = 64; const g = c.getContext("2d"); g.translate(32, 32); draw(g); return c; };
  const ball = picture(g => { const f = g.createRadialGradient(0, 0, 4, 0, 0, 30); f.addColorStop(0, "#fff"); f.addColorStop(.55, "rgba(255,255,255,.95)"); f.addColorStop(1, "rgba(255,255,255,0)"); g.fillStyle = f; g.fillRect(-32, -32, 64, 64); });
  const star = picture(g => { g.strokeStyle = "#fff"; g.lineWidth = 5; g.lineCap = "round"; g.shadowColor = "rgba(0,70,150,.35)"; g.shadowBlur = 3; for (let n = 0; n < 6; n++) { g.beginPath(); g.moveTo(0, 0); g.lineTo(0, -26); g.moveTo(-8, -22); g.lineTo(0, -14); g.lineTo(8, -22); g.stroke(); g.rotate(Math.PI / 3); } });
  const fresh = (n, top) => { const near = n % 7 === 0, z = near ? .75 + Math.random() * .25 : Math.random() * .7; return { near, z, x: Math.random() * w, y: top ? -40 : Math.random() * h, size: near ? 16 + Math.random() * 14 : 4 + z * 13, star: near || Math.random() < .3, sway: Math.random() * 6.28, roll: Math.random() * 6.28, turn: (Math.random() - .5) * 1.4 }; };
  const fit = () => { w = hero.clientWidth; h = hero.clientHeight; const d = Math.min(devicePixelRatio || 1, 1.5); for (const s of sheets) { s.c.width = w * d; s.c.height = h * d; s.g.setTransform(d, 0, 0, d, 0, 0); } flakes = Array.from({ length: Math.round(Math.min(150, 34 + w * h / 9500)) }, (_, n) => fresh(n)); paint(0); };
  function paint(dt) {
    for (const s of sheets) s.g.clearRect(0, 0, w, h); gust += (wind - gust) * Math.min(1, dt * 1.5);
    flakes.forEach((f, n) => {
      f.sway += dt * (.7 + f.z); f.roll += dt * f.turn; f.y += dt * (34 + f.z * 78); f.x += dt * (Math.sin(f.sway) * 16 + gust * (14 + f.z * 60)); if (f.y > h + 30) flakes[n] = f = fresh(n, true); if (f.x < -30) f.x = w + 30; else if (f.x > w + 30) f.x = -30;
      const g = sheets[f.near ? 1 : 0].g; g.save(); g.translate(f.x, f.y); g.rotate(f.roll); g.globalAlpha = f.near ? .9 : .55 + f.z * .6; g.drawImage(f.star ? star : ball, -f.size / 2, -f.size / 2, f.size, f.size); g.restore();
    });
  }
  const frame = now => { const dt = Math.min((now - last) / 1000, .05); last = now; paint(dt); running = seen ? requestAnimationFrame(frame) : 0; };
  hero.addEventListener("pointermove", e => { wind = (e.clientX / innerWidth - .5) * 2; }); hero.addEventListener("pointerleave", () => { wind = 0; });
  let old = 0; new ResizeObserver(() => { if (hero.clientWidth === old && Math.abs(hero.clientHeight - h) < 90) return; old = hero.clientWidth; fit(); }).observe(hero);
  if (calm) return;                                            // the snow hangs still
  new IntersectionObserver(es => { seen = es[es.length - 1].isIntersecting; if (seen && !running) { last = performance.now(); running = requestAnimationFrame(frame); } }, { rootMargin: "-90px 0px 0px" }).observe(hero);
})();

// Phone menu: open/close the hamburger panel; any link, outside tap or Esc closes it
(() => {
  const btn = document.getElementById("burger"), panel = document.getElementById("mnav");
  const set = open => { panel.hidden = !open; btn.setAttribute("aria-expanded", open); btn.setAttribute("aria-label", open ? "Close menu" : "Open menu"); };
  btn.addEventListener("click", e => { e.stopPropagation(); set(panel.hidden); });
  panel.addEventListener("click", e => { if (e.target.closest("a")) set(false); });
  document.addEventListener("click", e => { if (!panel.hidden && !e.target.closest(".nav")) set(false); });
  document.addEventListener("keydown", e => { if (e.key === "Escape" && !panel.hidden){ set(false); btn.focus(); } });
  addEventListener("resize", () => { if (innerWidth > 980) set(false); });
})();

// Chill Crew photos: a loose pile you can grab, toss and flip through.
(() => {
  const pile = $("pile"), cards = [...pile.children].map(el => ({ el, x: 0, y: 0, vx: 0, vy: 0, turn: 0, spin: 0, home: null })), stack = [...cards].reverse(); let running = 0, last = 0, held = null;
  const order = () => stack.forEach((c, n) => { c.el.style.zIndex = n + 1; }), front = c => { stack.push(...stack.splice(stack.indexOf(c), 1)); order(); };
  const put = c => { c.el.style.transform = `translate(-50%,-50%) translate(${c.x.toFixed(1)}px,${c.y.toFixed(1)}px) rotate(${c.turn.toFixed(2)}deg)`; };
  // where the style sheet lays each photo; a new screen size tidies the pile
  const tidy = () => cards.forEach(c => { c.el.style.transform = ""; const s = getComputedStyle(c.el), w = c.el.offsetWidth, h = c.el.offsetHeight; c.x = parseFloat(s.getPropertyValue("--x")) / 100 * w; c.y = parseFloat(s.getPropertyValue("--y")) / 100 * h; c.turn = parseFloat(s.getPropertyValue("--r")); c.rest = { x: c.x, y: c.y, turn: c.turn }; c.vx = c.vy = c.spin = 0; c.home = null; });
  const step = now => {
    const dt = Math.min((now - last) / 1000, .033); last = now; let busy = false;
    for (const c of cards) {
      if (c === held) continue;
      if (c.home) { c.vx += (c.home.x - c.x) * 90 * dt; c.vy += (c.home.y - c.y) * 90 * dt; c.spin += (c.home.turn - c.turn) * 90 * dt; }
      const drag = Math.pow(c.home ? .84 : .93, dt * 60); c.vx *= drag; c.vy *= drag; c.spin *= drag; c.x += c.vx * dt; c.y += c.vy * dt; c.turn += c.spin * dt;
      // photos bounce softly off the edges, so none gets lost
      const wide = Math.max(0, (pile.clientWidth - c.el.offsetWidth) / 2) + c.el.offsetWidth * .18, high = Math.max(0, (pile.clientHeight - c.el.offsetHeight) / 2) + 26;
      if (!c.home) { if (Math.abs(c.x) > wide) { c.x = Math.sign(c.x) * wide; c.vx *= -.45; c.spin *= -.6; } if (Math.abs(c.y) > high) { c.y = Math.sign(c.y) * high; c.vy *= -.45; } }
      if (Math.abs(c.vx) + Math.abs(c.vy) + Math.abs(c.spin) > 4 || (c.home && Math.hypot(c.home.x - c.x, c.home.y - c.y) > .6)) busy = true; else c.vx = c.vy = c.spin = 0; put(c);
    }
    running = busy ? requestAnimationFrame(step) : 0;
  };
  const go = () => { if (!running) { last = performance.now(); running = requestAnimationFrame(step); } };
  // the photo on top flies out to the side and slides in underneath
  const under = c => {
    const slot = stack[0].rest; sound("flick"); if (calm) { stack.unshift(...stack.splice(stack.indexOf(c), 1)); order(); return; }
    const way = c.x > 0 ? 1 : -1; c.home = null; c.vx = way * 1500; c.vy = -160; c.spin = way * 120; go();
    setTimeout(() => { stack.unshift(...stack.splice(stack.indexOf(c), 1)); order(); c.home = { ...slot }; go(); }, 210);
  };
  for (const c of cards) {
    let px = 0, py = 0, t = 0, moved = 0;
    c.el.addEventListener("pointerdown", e => { if (e.button || held) return; held = c; px = e.clientX; py = e.clientY; t = e.timeStamp; moved = 0; c.home = null; c.vx = c.vy = c.spin = 0; c.el.setPointerCapture(e.pointerId); c.top = stack[stack.length - 1] === c; });
    c.el.addEventListener("pointermove", e => {
      if (held !== c) return; const dx = e.clientX - px, dy = e.clientY - py, gap = Math.max(8, e.timeStamp - t) / 1000; moved += Math.abs(dx) + Math.abs(dy); px = e.clientX; py = e.clientY; t = e.timeStamp; if (moved < 6) return;
      if (!c.el.classList.contains("held")) { c.el.classList.add("held"); front(c); }
      c.x += dx; c.y += dy; c.turn += dx * .03; c.vx = c.vx * .6 + dx / gap * .4; c.vy = c.vy * .6 + dy / gap * .4; put(c);
    });
    const drop = tap => e => {
      if (held !== c) return; held = null; c.el.classList.remove("held");
      if (moved < 6) { c.vx = c.vy = 0; if (tap) { if (c.top) under(c); else { front(c); sound("flick"); } } return; }
      const fast = Math.hypot(c.vx, c.vy); if (e.timeStamp - t > 90 || calm) c.vx = c.vy = 0; else if (fast > 2200) { c.vx *= 2200 / fast; c.vy *= 2200 / fast; } if (fast > 250 && c.vx) sound("flick"); c.spin = c.vx * .06; go();
    };
    c.el.addEventListener("pointerup", drop(true)); c.el.addEventListener("pointercancel", drop(false)); c.el.addEventListener("lostpointercapture", drop(false));
  }
  $("nextPic").addEventListener("click", () => under(stack[stack.length - 1]));
  let wide = 0; new ResizeObserver(() => { if (pile.clientWidth === wide) return; wide = pile.clientWidth; tidy(); }).observe(pile); order();
})();

// The mall's lift: press 3 and the doors open on Snow Bar. The address beside it never moves.
(() => {
  const lift = $("lift"), now = $("liftNow"), say = $("liftSay"), keys = [...lift.querySelectorAll("[data-go]")], label = n => n ? String(n) : "G", wait = ms => new Promise(d => setTimeout(d, ms)); let at = 0, goal = 0, busy = false;
  const show = () => { lift.dataset.at = at; now.textContent = label(at); }, words = () => { say.textContent = at === 3 ? "3rd floor. This is us!" : "No snow on this floor. Press 3."; };
  const ride = async () => {
    if (busy) return; busy = true;
    do {
      if (at !== goal) {
        if (!lift.classList.contains("shut")) { lift.classList.add("shut"); sound("doors"); await wait(680); }
        say.textContent = goal > at ? "Going up…" : "Going down…";
        while (at !== goal) { const up = goal > at; lift.classList.toggle("up", up); lift.classList.toggle("down", !up); sound("lift"); await wait(620); at += up ? 1 : -1; now.textContent = label(at); }
        lift.classList.remove("up", "down"); sound("ding"); await wait(260);
      }
      show(); keys.forEach(k => { if (+k.dataset.go === at) k.classList.remove("lit"); }); lift.classList.remove("shut"); sound("doors"); words(); await wait(640);
    } while (at !== goal);
    keys.forEach(k => k.classList.remove("lit")); busy = false;
  };
  keys.forEach(k => k.addEventListener("click", () => {
    goal = +k.dataset.go; if (goal === at && !busy && !lift.classList.contains("shut")) return;
    if (calm) { at = goal; show(); lift.classList.remove("shut"); words(); return; }
    keys.forEach(x => x.classList.toggle("lit", x === k)); sound("tick"); ride();
  }));
  lift.classList.add("shut"); show(); say.textContent = "Going up? Press 3.";
})();

// The footer: tap the logo and it splashes.
(() => {
  const logo = $("splash"), foot = logo.closest("footer"), rings = foot.querySelectorAll(".rings ellipse"), colors = FLAVORS.filter(f => f.id !== "tropic-thunder").map(f => f.c);
  logo.addEventListener("click", () => {
    sound("splash"); if (calm || !logo.animate) return;
    logo.animate([{ transform: "none" }, { transform: "translateY(10px) scale(1.04,.94)", offset: .25 }, { transform: "translateY(-14px) scale(.98,1.03)", offset: .55 }, { transform: "none" }], { duration: 620, easing: "ease-out" });
    rings.forEach((r, n) => r.animate([{ transform: "scale(.6)", opacity: .9 }, { transform: "scale(2.6)", opacity: 0 }], { duration: 1300, delay: n * 220, easing: "cubic-bezier(.2,.6,.4,1)" }));
    const box = logo.getBoundingClientRect(), home = foot.getBoundingClientRect(), x = box.left + box.width / 2 - home.left, y = box.bottom - home.top - 12;
    for (let n = 0; n < 20; n++) {
      const d = document.createElement("i"), a = (n / 19 - .5) * 2.5, far = 120 + Math.random() * 170, dx = Math.sin(a) * far + Math.sign(a) * box.width * .32, up = 90 + Math.random() * 170; d.className = "drop"; d.style.cssText = `--s:${(8 + Math.random() * 18).toFixed(0)}px;background:${colors[n % colors.length]}`; foot.append(d);
      const at = t => `translate(${(x + dx * t).toFixed(0)}px,${(y - up * 4 * t * (1 - t) + 26 * t).toFixed(0)}px)`; d.animate([0, .2, .4, .6, .8, 1].map(t => ({ transform: at(t) + ` scale(${t === 1 ? .2 : 1})` })), { duration: 700 + Math.random() * 350, easing: "linear" }).onfinish = () => d.remove();
    }
  });
})();

// All three menus use the same in-page poster dialog.
(() => {
  const box = document.getElementById("menuBox");
  if (!box.showModal) return;   // very old browsers follow the image link in this tab
  const picture = box.querySelector("img");
  document.querySelectorAll("#openMenu,[data-menu-poster]").forEach(link => link.addEventListener("click", e => {
    e.preventDefault();
    picture.src = link.getAttribute("href");
    picture.alt = link.dataset.posterAlt || "Snow Bar printed menu: Classic and Signature snow cones, Small and Large prices, and toppings";
    box.setAttribute("aria-label", link.textContent.trim());
    box.showModal();
  }));
  document.getElementById("closeMenu").addEventListener("click", () => box.close());
  box.addEventListener("click", e => { if (e.target === box) box.close(); });
})();

// This week's Snow Stack top 3. The section works without it, so failures stay quiet.
fetch("/api/leaderboard").then(r => r.ok ? r.json() : null).then(data => {
  if (!data?.top.length) return;
  const list = $("stackTop"), row = (rank, name, score) => { const li = document.createElement("li"), r = document.createElement("b"), n = document.createElement("span"), s = document.createElement("b"); r.textContent = rank; n.textContent = name; s.textContent = score; li.append(r, n, s); list.append(li); return li; };
  const top = data.top.slice(0, 3); for (const p of top) row(p.rank, p.nickname, p.score.toLocaleString("en"));
  for (let n = top.length + 1; n <= 3; n++) row(n, "This spot is free", "").classList.add("free");
  $("stackBoard").hidden = false;
}).catch(() => {});
})();
