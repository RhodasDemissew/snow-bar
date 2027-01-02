/* A small Snow Stack to try on the landing page. It plays by the real game's rules (game/engine.js): the scoop slides, you drop it, and whatever hangs over falls off. */
(() => {
const HIGH = .3, GOAL = 15, FIRST = 4, HOVER = .25, TALL = 1.72 + GOAL * HIGH + .35, FAST = 3;      // GOAL: our 3rd floor. FIRST: how many it stacks by itself, to show how
const sound = name => { if (window.Sound) Sound.play(name); };

// A flat slab of shaved ice, `wide` across. `from` is where it was cut out of a wider one, so the lumps of both pieces still match.
function slabGeometry(wide, deep, from, seed, few) {
  const { clamp, smooth } = Treats.kit, noise = Cone.noise, grain = few ? .085 : .058, g = new THREE.BoxGeometry(1, 1, 1, Math.max(3, Math.ceil(wide / grain)), few ? 5 : 7, Math.ceil(deep / grain / 1.3));
  const p = g.getAttribute("position"), puff = new Float32Array(p.count), high = HIGH * 1.06, corner = Math.min(wide, deep) * .42, edge = Math.min(.1, wide * .3);
  for (let i = 0; i < p.count; i++) {
    let x = p.getX(i) * wide, y = p.getY(i) * high, z = p.getZ(i) * deep;
    // round the corners seen from above, then the edges all around
    const cx = clamp(x, corner - wide / 2, wide / 2 - corner), cz = clamp(z, corner - deep / 2, deep / 2 - corner); let nx = x - cx, nz = z - cz, inside;
    if (nx && nz) { const m = Math.max(Math.abs(nx), Math.abs(nz)), l = Math.hypot(nx, nz); nx /= l; nz /= l; x = cx + nx * m; z = cz + nz * m; inside = corner - m; }
    else { const sx = wide / 2 - Math.abs(x), sz = deep / 2 - Math.abs(z); inside = Math.min(sx, sz); nx = sx <= sz ? Math.sign(x) : 0; nz = sx <= sz ? 0 : Math.sign(z); }
    const a = Math.max(0, edge - inside), b = Math.max(0, Math.abs(y) - high / 2 + edge), l = Math.hypot(a, b);
    if (l) { const m = Math.max(a, b), pull = a - a / l * m; x += nx * pull; z += nz * pull; y = Math.sign(y) * (high / 2 - edge + b / l * m); }
    // lumps, the same ones the game draws along the top
    const u = x + wide / 2 + from, lump = Math.pow(Math.abs(Math.sin(u * 15 + Math.sin(z * 5 + seed) * .7) * Math.cos(z * 11 + seed)), .5), fine = noise(u * 9 + 20, y * 8 + 20 + seed, z * 9 + 20) - .5, out = smooth(edge * 1.4, 0, inside) * (lump * .045 + fine * .05);
    x += nx * out; z += nz * out; if (y > 0) y += (lump * .075 + fine * .04) * y / high * 2; p.setXYZ(i, x, y + high / 2, z); puff[i] = 1 - smooth(.15, .75, lump);
  }
  g.setAttribute("puff", new THREE.BufferAttribute(puff, 1)); g.computeVertexNormals();
  // the six sides of the box share their edges, so the light runs smoothly over them
  const n = g.getAttribute("normal"), same = new Map();
  for (let i = 0; i < p.count; i++) { const k = Math.round(p.getX(i) * 2e3) + "," + Math.round(p.getY(i) * 2e3) + "," + Math.round(p.getZ(i) * 2e3); if (!same.has(k)) same.set(k, []); same.get(k).push(i); }
  for (const list of same.values()) if (list.length > 1) { let x = 0, y = 0, z = 0; for (const i of list) { x += n.getX(i); y += n.getY(i); z += n.getZ(i); } const l = Math.hypot(x, y, z) || 1; for (const i of list) n.setXYZ(i, x / l, y / l, z / l); }
  return g;
}
function iceMaterial(hex) {
  const { linear, NOISE_GLSL } = Treats.kit, m = new THREE.MeshStandardMaterial({ color: linear(hex), roughness: .6, envMapIntensity: .4 });
  m.onBeforeCompile = s => {
    s.vertexShader = "attribute float puff;varying float vPuff;varying vec3 vAt;varying vec3 vOut;\n" + s.vertexShader.replace("#include <begin_vertex>", "#include <begin_vertex>\nvPuff=puff;vAt=position;vOut=normal;");
    s.fragmentShader = "varying float vPuff;varying vec3 vAt;varying vec3 vOut;uniform mat4 modelViewMatrix;\n" + NOISE_GLSL + "float rough3(vec3 p){return grain(p*19.+40.)*.6+grain(p*43.+40.)*.4;}\n" + s.fragmentShader
      .replace("#include <map_fragment>", "float pit=rough3(vAt);diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.88,.96,1.),.16*smoothstep(.55,.9,grain(vAt*7.+30.)))*mix(.62,1.05,smoothstep(.2,.75,pit))*mix(1.,.72,vPuff*.6);")
      .replace("#include <normal_fragment_begin>", `#include <normal_fragment_begin>
        {vec2 e=vec2(.012,0.);vec3 up=vec3(rough3(vAt+e.xyy)-pit,rough3(vAt+e.yxy)-pit,rough3(vAt+e.yyx)-pit)/e.x*.045,n=normalize(vOut);
        normal=normalize(normal-mat3(modelViewMatrix)*(up-n*dot(up,n))/length(modelViewMatrix[0].xyz));geometryNormal=normal;}`)
      .replace("#include <emissivemap_fragment>", "totalEmissiveRadiance+=diffuseColor.rgb*.34;");
  };
  return m;
}
// Loose chips that catch the light on every scoop.
function chips(shape, count) {
  const { seeded } = Treats.kit, random = seeded(31), p = shape.getAttribute("position"), n = shape.getAttribute("normal"), o = new THREE.Object3D(), z = new THREE.Vector3(0, 0, 1), way = new THREE.Vector3(), list = [];
  for (let k = 0; k < count; k++) { const i = Math.floor(random() * p.count), s = .014 + Math.pow(random(), 2.4) * .026; o.position.set(p.getX(i), p.getY(i), p.getZ(i)); o.quaternion.setFromUnitVectors(z, way.set(n.getX(i), n.getY(i), n.getZ(i))); o.rotateX(random() - .5); o.rotateY(random() - .5); o.rotateZ(random() * 6.3); o.scale.setScalar(s); o.updateMatrix(); list.push(o.matrix.clone()); }
  return list;
}

async function build(root) {
  const find = q => root.querySelector(q), host = find(".stack-stage"), spot = find(".stack-spot"), button = find("[data-drop]"), hint = find(".stack-say"), floors = [...root.querySelectorAll(".storey")];
  const flat = () => { root.classList.remove("is3d"); root.classList.add("no3d"); return null; };
  if (!window.THREE || !window.Treats || !window.Cone) return flat();
  let rules, art; const { clamp, mix, calm, small, linear, picture, makeStage, makeDrift, makeCrumbs } = Treats.kit, few = small();
  try { [rules, art] = await Promise.all([import("/game/engine.js"), picture("assets/logo.jpg")]); } catch (e) { return flat(); }
  const { createGame, step, drop, FLAVORS, RULES } = rules, rim = Cone.CUPS.small.rim, unit = rim * 2 / RULES.startWidth, middle = RULES.field / 2, WIDE = RULES.field * unit + .1, DEEP = rim * 1.5;
  const stage = makeStage(host, spot, { tall: TALL, wide: WIDE, up: .001, vivid: true, still: true, pose: { yaw: 0, pitch: .13 } }); if (!stage) return flat();
  const { turn, pose } = stage, tower = new THREE.Group(), base = 1.72 - TALL / 2; tower.position.y = base; turn.add(tower); tower.add(Cone.paperCup(art, few));
  const chip = Cone.flakeGeometry(), burst = makeCrumbs(stage), up = new THREE.Vector3(0, .4, .4), at = new THREE.Vector3(); makeDrift(stage)("tower");
  const skins = FLAVORS.map(f => { const c = linear(f.color).lerp(new THREE.Color(1, 1, 1), .28); return [iceMaterial(f.color), new THREE.MeshStandardMaterial({ color: c, emissive: c, emissiveIntensity: .3, roughness: .34, envMapIntensity: .4 })]; });

  // One piece of ice on screen: x and w are in the game's own units.
  let made = 0;
  const cut = (x, w, flavor, from = 0, seed = ++made % 7) => {
    const shape = slabGeometry(w * unit, DEEP, from * unit, seed, few), seats = chips(shape, Math.ceil((few ? 170 : 380) * w / RULES.startWidth)), frost = new THREE.InstancedMesh(chip.clone(), skins[flavor][1], seats.length), body = new THREE.Group();
    seats.forEach((m, i) => frost.setMatrixAt(i, m)); frost.frustumCulled = false; body.add(new THREE.Mesh(shape, skins[flavor][0]), frost); tower.add(body); return { body, x, w, flavor, from, seed, y: 0, squash: 0, hit: 0 };
  };
  const melt = s => { tower.remove(s.body); for (const m of s.body.children) { m.geometry.dispose(); if (m.dispose) m.dispose(); } };
  const put = s => { s.body.position.set((s.x + s.w / 2 - middle) * unit, s.y, 0); s.body.scale.set(1 + s.squash * -.12, 1 + s.squash, 1 + s.squash * -.12); };
  const rest = n => .02 + n * HIGH, say = text => { if (hint) hint.textContent = text; }, count = n => n + (n === 1 ? " scoop" : " scoops");

  let g, slider = null, pile = [], loose = [], self = 0, asleep = calm, wait = 0, over = 0, owed = 0, pressed = 0;      // self: scoops it still stacks by itself. asleep: with reduced motion nothing slides until you ask
  const slide = () => { slider = cut(g.scoop.x, g.scoop.w, g.scoop.flavor); };
  const fresh = by => { for (const s of [...pile, ...loose]) melt(s); if (slider) melt(slider); pile = []; loose = []; g = createGame(Math.random() * 2 ** 31 | 0); self = by; over = wait = owed = 0; slide(); if (button) button.textContent = "Drop a scoop"; };
  const falls = (s, way) => { s.vx = way * (.5 + Math.random() * .5); s.vy = .4; s.spin = -way * (1.5 + Math.random() * 1.5); s.age = 0; loose.push(s); };
  const end = (text, label = "Try again") => { over = performance.now(); say(text); if (button) button.textContent = label; };
  const land = mine => {
    const n = g.landed, below = g.tower[g.tower.length - 1], e = drop(g); if (!e) return; let s = slider; slider = null; s.y = rest(n) + HOVER;
    if (e.type === "miss") { s.x = e.cut.x; falls(s, s.x > below.x ? 1 : -1); if (mine) sound("tumble"); return end(n ? "Missed! You stacked " + count(n) + "." : "Missed! Drop it over the cup."); }
    const now = g.tower[g.tower.length - 1], { from, seed, x } = s;
    if (now.w !== s.w) { melt(s); s = cut(now.x, now.w, e.flavor, e.cut ? from + now.x - x : 0, seed); s.y = rest(n) + HOVER; }
    if (e.cut) { const c = cut(e.cut.x, e.cut.w, e.flavor, from + e.cut.x - x, seed); c.y = s.y; falls(c, c.x > now.x ? 1 : -1); }
    Object.assign(s, { x: now.x, v: 2.4, down: false, mine, perfect: e.type === "perfect" }); if (calm) { s.y = rest(n); s.down = true; if (mine) sound("plop"); } pile.push(s); put(s);
    if (n + 1 === GOAL) { g.over = true; if (mine) sound("ding"); return end("3rd floor! You've reached Snow Bar.", "Play again"); }
    if (mine) say(e.type === "perfect" ? (g.streak % 5 ? "Perfect" + (g.streak > 1 ? " ×" + g.streak : "") + "!" : "Wider scoop!") : count(g.landed) + ". Line it up!"); wait = calm ? 0 : .12;
  };
  const YOURS = "Tap when the scoop lines up.";
  const tap = () => {
    pressed = 0; if (!g) return;
    if (over) { if (performance.now() - over < 450) return; asleep = false; fresh(0); say(YOURS); return; }
    if (self || asleep) { self = 0; asleep = false; say(YOURS); return; }      // the first tap takes over
    if (slider) { slider.x = g.scoop.x; land(true); }
  };
  // Where the scoop has to be for a drop of its own: nearly straight, so you see the overhang fall.
  const aims = [0, 1500, 0, -1700], aim = () => g.tower[g.tower.length - 1].x + aims[self % aims.length], tick = () => {
    const was = g.scoop.x; step(g); if (g.tick - g.spawnTick > RULES.settle) g.spawnTick = g.tick - RULES.settle;      // here a scoop never melts, however long you take
    if (self && g.tick - g.spawnTick >= RULES.settle && (was - aim()) * (g.scoop.x - aim()) <= 0) { g.scoop.x = aim(); self--; land(false); if (!self) say(YOURS); return false; }
    return true;
  };
  fresh(FIRST); if (calm) { while (self) { g.scoop.x = aim(); g.tick += RULES.settle; self--; land(false); if (self) slide(); } say("Tap to start the scoop."); }

  stage.each.push((time, dt) => {
    if (!slider && !g.over && (wait -= dt) <= 0) slide();
    // while a finger is down the scoop waits, so it lands where you pressed
    if (pressed && performance.now() - pressed > 400) pressed = 0;
    if (slider && !asleep && !pressed && !g.over) { owed = Math.min(owed + dt * 60 * (self ? FAST : 1), 12); while (owed >= 1) { owed--; if (!tick()) { owed = 0; break; } } }
    if (slider) { slider.x = g.scoop.x; slider.y = rest(g.landed) + HOVER; put(slider); }
    pile.forEach((s, n) => {
      if (!s.down) { s.v += 22 * dt; s.y -= s.v * dt; if (s.y <= rest(n)) { s.y = rest(n); s.down = true; s.hit = -2.4; s.body.getWorldPosition(at); burst(at, up, s.perfect ? ["#FFE11A", "#ffffff"] : [FLAVORS[s.flavor].color, "#ffffff"], s.perfect ? 16 : 8, stage.size); if (s.mine) sound("plop"); } }
      s.hit += (-s.squash * 260 - s.hit * 16) * dt; s.squash += s.hit * dt; put(s);
    });
    for (let n = loose.length - 1; n >= 0; n--) { const s = loose[n]; s.age += dt; s.vy -= 11 * dt; s.y += s.vy * dt; s.x += s.vx * dt / unit; put(s); s.body.rotation.z += s.spin * dt * Math.min(1, s.age * 5); s.spun = s.body.rotation.z; if (s.age > 1.7) { melt(s); loose.splice(n, 1); } }
    // you can lean the tower to look around it, and it straightens up again
    pose.spin = 0; pose.yaw = pose.held ? clamp(pose.yaw, -.6, .6) : mix(pose.yaw, 0, 1 - Math.pow(.9, dt * 60)); if (!pose.held) pose.pitch = mix(pose.pitch, .13, .05);
  });

  const over3d = e => { const r = spot.getBoundingClientRect(); return e.clientX > r.left - 20 && e.clientX < r.right + 20 && e.clientY > r.top - 20 && e.clientY < r.bottom + 20; }; let on = false;
  host.addEventListener("pointerdown", e => { on = over3d(e); if (on && !e.button) pressed = performance.now(); }); host.addEventListener("pointermove", e => { host.classList.toggle("on", over3d(e)); });
  for (const type of ["pointerup", "pointercancel"]) host.addEventListener(type, () => { pressed = 0; });
  stage.tap = () => { if (on) tap(); };
  if (button) {
    button.addEventListener("pointerdown", e => { if (!e.button) pressed = performance.now(); }); for (const type of ["pointercancel", "pointerleave"]) button.addEventListener(type, () => { pressed = 0; });
    button.addEventListener("click", tap); button.addEventListener("keydown", e => { if (e.key !== " " && e.key !== "Enter") return; e.preventDefault(); if (!e.repeat) tap(); });      // keys drop at once, not when you let go
    button.addEventListener("keyup", e => { if (e.key === " ") e.preventDefault(); });      // Firefox would press the button again here
  }
  // the floor lines sit where every fifth scoop ends
  const drawn = floors.map(f => f.style.getPropertyValue("--up")), line = () => floors.forEach((f, n) => { if (stage.gone) f.style.setProperty("--up", drawn[n]); else f.style.setProperty("--up", ((.5 + (base + rest((n + 1) * RULES.scoopsPerFloor)) * Math.min(1 / TALL, spot.clientWidth / spot.clientHeight / WIDE)) * 100).toFixed(2) + "%"); }); stage.fitted = line;
  stage.show = () => { root.classList.toggle("is3d", !stage.gone); root.classList.toggle("no3d", !!stage.gone); line(); }; await stage.prepare(); stage.show();
  return Object.assign(stage, { state: () => ({ landed: g.landed, pile: pile.length, loose: loose.length, self, asleep, over: !!over, x: g.scoop && g.scoop.x, below: g.tower[g.tower.length - 1].x, w: g.tower[g.tower.length - 1].w, says: hint.textContent, parts: tower.children.length }) });
}
window.Tower = { start: root => { if (window.Treats) Treats.kit.whenNear(root, async r => { try { Tower.stage = await build(r); } catch (e) { r.classList.remove("is3d"); r.classList.add("no3d"); throw e; } }); else root.classList.add("no3d"); } };
})();
