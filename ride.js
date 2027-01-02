/* One snow cone that travels down the page: from the opening, through the menu, into the builder. */
(() => {
const sound = name => { if (window.Sound) Sound.play(name); };
// The opening pours three flavors from the menu. Mango is the menu's first flavor too, so it stays on the cone and spreads as you scroll.
const FIRST = [["strawberry-splash", "#E8263B"], ["mango-tango", "#FFAA00"], ["blue-lagoon", "#20A9F4"]], SAUCES = { choc: "#3a1206", milk: "#ecc876", caramel: "#b0560a" };
const OPENING = 0, MENU = 1, BUILDER = 2, FALL = 1.7;

/* ---------- syrup in the air ---------- */
// Streams that fall from above and run onto the peak. `from` and `to` return points, because the cone can move while it pours.
function makeStreams(stage, land) {
  const { clamp, linear } = Treats.kit, shape = new THREE.CylinderGeometry(.034, .05, 1, 12, 14, true), way = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
  const wave = { value: 0 }, list = Array.from({ length: 4 }, () => {
    const m = new THREE.MeshStandardMaterial({ roughness: .12, envMapIntensity: .7, side: THREE.DoubleSide });
    m.onBeforeCompile = s => { s.uniforms.wave = wave; s.vertexShader = "uniform float wave;\n" + s.vertexShader.replace("#include <begin_vertex>", "#include <begin_vertex>\nfloat sway=sin(position.y*7.+wave*13.)*.016*(.5-position.y);transformed.x+=sway;transformed.xz*=1.+.22*sin(position.y*23.+wave*31.);"); s.fragmentShader = s.fragmentShader.replace("#include <emissivemap_fragment>", "totalEmissiveRadiance+=diffuseColor.rgb*.25;"); };
    const mesh = new THREE.Mesh(shape, m); mesh.visible = false; mesh.frustumCulled = false; stage.scene.add(mesh); return { mesh, on: false, age: 0, end: 0 };
  });
  stage.each.push((time, dt) => {
    wave.value = time;
    for (const s of list) {
      if (!s.on) continue; s.age += dt; const down = clamp(s.age / .2, 0, 1), gone = clamp((s.age - s.end) / .2, 0, 1); if (gone >= 1) { s.on = false; s.mesh.visible = false; continue; }
      const a = s.from(), b = s.to(), top = a.clone().lerp(b, gone * gone), low = a.clone().lerp(b, down * down); way.subVectors(top, low); const long = way.length();
      s.mesh.visible = long > .01; s.mesh.position.copy(top).add(low).multiplyScalar(.5); s.mesh.quaternion.setFromUnitVectors(up, way.normalize()); s.mesh.scale.set(stage.size, long, stage.size);
      if (down === 1 && gone < 1 && Math.random() < dt * 26) land(b, s.hex);
    }
  });
  return (hex, from, to, time, wait = 0) => { const s = list.find(x => !x.on) || list[0]; Object.assign(s, { on: true, age: -wait, end: time, from, to, hex }); s.mesh.material.color.copy(linear(hex)); return s; };
}
// Shaved ice falling into the cup.
function makeFall(stage) {
  const { crumbGeometry } = Treats.kit, max = 150, mesh = new THREE.InstancedMesh(crumbGeometry(1, 3.1), new THREE.MeshStandardMaterial({ color: 0xf4fbff, roughness: .5, flatShading: true, emissive: 0xbfe3f7, emissiveIntensity: .35, envMapIntensity: .5 }), max), bits = Array.from({ length: max }, () => ({ y: 0, v: 0, live: false })), o = new THREE.Object3D(); let left = 0, next = 0;
  mesh.visible = false; mesh.frustumCulled = false; stage.scene.add(mesh);
  const step = (time, dt) => {
    if (left > 0) { left -= dt; for (let n = Math.round(dt * 105 + Math.random()); n > 0; n--) { const b = bits[next++ % max], a = Math.random() * 6.3, r = Math.sqrt(Math.random()) * .82; Object.assign(b, { live: true, x: Math.cos(a) * r, z: Math.sin(a) * r, y: stage.view.h * 1.15 / stage.size + Math.random() * .8, v: 2.5, size: .035 + Math.random() * .06, roll: Math.random() * 6 }); } }
    if (!mesh.visible) return; let alive = left > 0;
    bits.forEach((b, n) => {
      if (b.live) { b.v += 11 * dt; b.y -= b.v * dt; if (b.y < .25 - Math.hypot(b.x, b.z) * .3) b.live = false; else alive = true; }
      o.position.set(stage.home.x + (b.x || 0) * stage.size, stage.home.y + (b.y || 0) * stage.size, (b.z || 0) * stage.size); o.rotation.set((b.roll || 0) + time * 3, (b.roll || 0) * 2 + time * 4, 0); o.scale.setScalar(b.live ? b.size * stage.size : 0); o.updateMatrix(); mesh.setMatrixAt(n, o.matrix);
    });
    mesh.instanceMatrix.needsUpdate = true; mesh.visible = alive;
  };
  stage.each.push(step); return seconds => { left = seconds; mesh.visible = true; };
}
/* ---------- the journey ---------- */
async function start(root, chosen) {      // chosen() gives the menu's flavor, which may have been picked while this was loading
  const host = root.querySelector(".ride-stage"), stops = [...root.querySelectorAll("[data-stop]")], spots = stops.map(s => s.querySelector(".spot")), want = { menu: chosen(), mix: [], big: false, tops: [] };
  const front = document.createElement("div"), sheet = front.appendChild(document.createElement("canvas")), ink = sheet.getContext("2d"); front.className = "ride-front"; front.setAttribute("aria-hidden", "true");
  const flat = () => { front.remove(); root.classList.remove("is3d"); root.classList.add("no3d"); host.removeAttribute("tabindex"); host.removeAttribute("role"); host.setAttribute("aria-hidden", "true"); return null; };
  if (!window.THREE || !window.Treats || !window.Cone || !window.Bottle || !Treats.fruit) return flat();
  const { clamp, mix, smooth, calm, small, makeStage, makeDrift, makeCrumbs, makeMist, turnByKeys, flight, landed, open, rested, light } = Treats.kit;
  // trip is 0 at the opening, 1 at the menu and 2 at the builder. In between, the cone is on its way.
  let trip = 0, at = OPENING;
  // Where the cone stands in each section, measured on the page. It moves with the page from `start` to `leave`. In between two
  // sections it keeps still while the page slides by, so its way across the screen is one straight line.
  const TALL = 3.4, WIDE = 2.75, SOFT = 64, PULL = 8.5; let path = [], speed = 0, placed = false, was = 0, lead = 1, from = 0, hop = Infinity, over = false, shown = 1, hopped = false, pinned = false, down = true;
  const measure = () => {
    const high = parseFloat(getComputedStyle(host).minHeight) || host.clientHeight, before = hop; if (!host.clientHeight) return; hop = Infinity;      // on phones the 3D view itself is taller than the screen
    path = stops.map((s, n) => { const r = spots[n].getBoundingClientRect(); return { start: n ? s.getBoundingClientRect().top + scrollY : 0, x: r.left + r.width / 2, y: r.top + scrollY + r.height / 2, size: Math.min(r.height / TALL, r.width / WIDE) }; });
    path.forEach((p, n) => {
      const next = path[n + 1]; p.leave = Infinity; if (!next) return;
      p.leave = Math.max(p.start, next.start - high); if (p.leave - p.start < high * .25) p.leave = p.start;      // nearly as tall as the screen: it sets off at once
      // On phones the menu is too long to cross: the cone would vanish at the top and drop in again over the words. So it goes up with the page,
      // and the moment it is out of sight it is already standing in the builder.
      if (n && innerWidth <= 900) { p.leave = Infinity; next.still = true; hop = p.y + p.size * TALL / 2 - 84; }
    });
    if ((hop < Infinity) !== (before < Infinity)) placed = false; else if (pinned) { pin(null); if (over) pin(path[path.length - 1].y - host.clientHeight / 2); }
  };
  // Past zero this grows with x; the corner at zero is rounded off over k on both sides.
  const bend = (x, k) => x >= k ? x : x <= -k ? 0 : (x + k) * (x + k) / (4 * k);
  const stand = (p, y) => { if (p.still) return p.y - y; const k = Math.min(SOFT, (p.leave - p.start) / 2), from = p.start ? p.start + bend(y - p.start, k) : y; return p.y - (p.leave === Infinity ? from : p.leave - bend(p.leave - from, k)); };
  // A phone scrolls the page ahead of what is drawn, so a cone drawn to follow it trails behind. Where the cone only goes along with the page,
  // the whole view is fixed to the page instead. That changes over when nothing moves much, or while the cone is out of sight.
  const pin = top => { if ((top !== null) === pinned) return; pinned = top !== null; const at = pinned ? top - root.getBoundingClientRect().top - scrollY + "px" : ""; for (const e of [host, front]) { e.style.position = pinned ? "absolute" : ""; e.style.top = at; } };
  const where = (dt = 0) => {
    if (!path.length) measure(); const y = scrollY, high = innerHeight;
    if (calm) { trip = 0; for (let n = 1; n < stops.length; n++) trip += +(high - stops[n].getBoundingClientRect().top > high / 2); return spots[trip].getBoundingClientRect(); }
    let goal = 0; for (let n = 1; n < path.length; n++) if (path[n - 1].leave < Infinity) goal += smooth(path[n - 1].leave, Math.max(path[n].start, path[n - 1].leave + 1), y);
    // The scroll says where the cone should be. It follows like something with a little weight: no jerk at the start, no overshoot at the end.
    const far = y > hop + (over ? -12 : 12), jump = placed && far !== over && (shown = Math.max(0, shown - dt / .12)) === 0; if (!placed || jump) over = far;
    goal += +over; if (jump) hopped = true; else if (far === over) shown = Math.min(1, shown + dt / .32);
    if (!placed || jump) { trip = goal; speed = 0; placed = true; }
    else if (dt) { const off = trip - goal, pull = (speed + PULL * off) * dt, slow = Math.exp(-PULL * dt); speed = (speed - PULL * pull) * slow; trip = goal + (off + pull) * slow; if (Math.abs(trip - goal) < .0004 && Math.abs(speed) < .004) { trip = goal; speed = 0; } }
    if (hop === Infinity) { if (pinned) pin(null); } else if (dt) {
      const moved = y - was, slow = Math.abs(moved) < 4; if (Math.abs(moved) > .5) down = moved > 0;
      if (jump) pin(null);
      if (over) { if (jump || (slow && !lead)) pin(path[path.length - 1].y - host.clientHeight / 2); }
      else if (trip === 1 && down) { if (slow && !pinned && !lead) pin(y + host.getBoundingClientRect().top); } else pin(null);
    }
    if (Math.abs(speed) > .02 || Math.abs(y - was) > .5) flight.until = performance.now() + 120;      // moving, by itself or with the page: heavy work has to wait
    was = y;
    const n = clamp(Math.floor(trip), 0, path.length - 1), a = path[n], b = path[Math.min(n + 1, path.length - 1)], t = clamp(trip - n, 0, 1), size = mix(a.size, b.size, t) * mix(.02, 1, 1 - Math.pow(1 - shown, 3)), foot = (mix(a.size, b.size, t) - size) * TALL / 2;      // it grows from its foot
    const box = { left: mix(a.x, b.x, t) - size * WIDE / 2, top: mix(stand(a, y), stand(b, y), t) - size * TALL / 2 + foot, width: size * WIDE, height: size * TALL }; if (!lead) return box;
    // it takes over exactly where the picture stands, and glides to its own place from there
    lead = Math.max(0, lead - dt / .7); const r = spots[from].getBoundingClientRect(), s = Math.min(r.height / TALL, r.width / WIDE), k = smooth(0, 1, lead);
    return { left: mix(box.left, r.left + r.width / 2 - s * WIDE / 2, k), top: mix(box.top, r.top + r.height / 2 - s * TALL / 2, k), width: mix(box.width, s * WIDE, k), height: mix(box.height, s * TALL, k) };
  };
  // How far the cone is off the place where it belongs, and that place off its section: 0 is standing there, 1 is on its way.
  let off = 0; const spot = dt => {
    const box = where(dt); off = calm || !path.length ? 0 : 1; if (!off) return box; const x = box.left + box.width / 2, y = box.top + box.height / 2;
    for (const p of path) { const loose = p.start && p.leave > p.start ? Math.min(SOFT, (p.leave - p.start) / 2) / 4 : 0; off = Math.min(off, Math.max(smooth(1, 12, Math.hypot(x - p.x, y - stand(p, scrollY))), smooth(loose + 1, loose + 14, Math.hypot(x - p.x, y + scrollY - p.y)))); } return box;
  };
  const stage = makeStage(host, spot, { tall: TALL, wide: WIDE, up: .001, vivid: true, watch: root, pose: { yaw: 0, pitch: .2 } });      // `watch`: the view may be fixed to the page out of sight, and still has to come back
  if (!stage) return flat(); if (ink) host.after(front);
  const again = new ResizeObserver(measure); for (const e of [host, root, ...stops, ...spots]) again.observe(e);
  let cone; try { cone = await Cone.makeCone(small()); } catch (e) { stage.drop(); return flat(); }
  stage.lamps = () => light(true).then(white => { for (const m of cone.plastic) m.envMap = white; });
  const { turn, pose } = stage; turn.add(cone.group); let grown = 1, deep = cone.deep, heap = 1, opening = 0, clock = 0, face = null;
  const dress = makeDrift(stage), chips = makeCrumbs(stage), up = new THREE.Vector3(0, .5, .5);
  const drops = makeCrumbs(stage, new THREE.SphereGeometry(1, 10, 8), new THREE.MeshStandardMaterial({ roughness: .15, envMapIntensity: .7 }));
  const peak = () => { cone.group.updateWorldMatrix(true, false); const p = cone.peak(); p.y -= .05; return p.applyMatrix4(cone.group.matrixWorld); };
  const stream = makeStreams(stage, (p, hex) => drops(p, up, [hex], 2, stage.size * .75)), fall = makeFall(stage), bottle = Bottle.makeBottle(stage, peak, small());
  const above = x => () => { const p = peak(); p.x += x * stage.size; p.y = stage.view.h * 1.2; return p; }, onto = x => () => { const p = peak(); p.x += x * stage.size; p.y -= x * x * 1.1 * stage.size; return p; };

  // Put on the cone what belongs to this part of the page.
  const wear = quiet => {
    const list = at === OPENING ? FIRST : at === MENU ? [want.menu] : want.mix, ids = list.map(x => x[0]), tops = at === BUILDER ? want.tops : [];
    const over = at === MENU && cone.syrups.length > 0;                                                // in the menu, the new flavor runs down over the old one
    for (const s of [...cone.syrups]) if (!ids.includes(s.id)) cone.rinse(s.id, over ? 1.9 : 0);
    for (const [id, hex, share] of list) cone.syrup(id, hex, over ? 9 : share || 1, true);
    for (const id in SAUCES) if (tops.includes(id)) cone.sauce(id, SAUCES[id], quiet); else cone.wipe(id);
    cone.size(at === BUILDER && want.big, quiet);
  };
  // The fruit comes in once it is ready to draw, so it never holds up the cone.
  const made = {}, ready = name => made[name] || (made[name] = { done: false, wait: stage.prepare(...dress.make(name)).then(() => { made[name].done = true; }) }); let scene = "";
  const scenery = () => { const name = scene = at === OPENING ? "logo" : at === MENU ? want.menu[0] : "build", set = ready(name); if (set.done) dress(name); else { dress(null); set.wait.then(() => { if (scene === name) dress(name); }); } };
  const arrive = () => { opening = 0; wear(true); if (hopped) cone.soak(); hopped = false; scenery(); face = Math.round(pose.yaw / (Math.PI * 2)) * Math.PI * 2; };

  // The view lies under the words and under the snow the cup rests in, or no button could be pressed. So while the cone is on its way,
  // a copy of just the cone goes in front of everything. It comes and goes softly, and standing still there is none.
  const rings = [[-1, 0, .05], [0, 0, .09], ...[.25, .5, .72, .9].map(k => [k, 1, .09]), [1.05, 1, .12]], dot = new THREE.Vector3(); let drawn = false, warm = 0;
  const outline = () => {      // a line around the cone as it is seen right now
    const cup = Cone.CUPS[cone.large ? "large" : "small"], points = [];
    for (const [k, ice, more] of rings) { const r = (ice ? 1.17 * Math.sqrt(Math.max(0, 1 - k * k)) : k ? cup.foot : cup.rim) + more, y = ice ? k * Cone.TOP : k * (cup.deep + .03); for (let n = 0; n < 20; n++) { const a = n / 10 * Math.PI; dot.set(Math.cos(a) * r, y, Math.sin(a) * r).applyMatrix4(cone.group.matrixWorld).project(stage.camera); points.push([(dot.x + 1) / 2 * sheet.width, (1 - dot.y) / 2 * sheet.height]); } }
    points.sort((a, b) => a[0] - b[0] || a[1] - b[1]); const side = list => { const line = []; for (const p of list) { while (line.length > 1) { const [a, b] = line.slice(-2); if ((b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]) > 0) break; line.pop(); } line.push(p); } line.pop(); return line; };
    return [...side(points), ...side([...points].reverse())];
  };
  if (ink) stage.after = () => {
    const from = stage.canvas; if (sheet.width !== from.width || sheet.height !== from.height) { sheet.width = from.width; sheet.height = from.height; drawn = false; warm = 3; }
    if (drawn) { ink.clearRect(0, 0, sheet.width, sheet.height); drawn = false; } const show = Math.max(off, warm > 0 ? .004 : 0); warm--; if (!show) return;      // the first few times cost a browser more, so those happen unseen
    ink.save(); ink.globalAlpha = show; ink.beginPath(); for (const p of outline()) ink.lineTo(p[0], p[1]); ink.clip(); ink.drawImage(from, 0, 0); ink.restore(); drawn = true;
  };

  // Words the cone would cross fade while it passes.
  let seen = -1, narrow = null; const hint = root.querySelector(".hero .hint"), more = root.querySelector(".hero-more"), bank = root.querySelector(".bank .wrap"), now = root.querySelector(".bank .now"), fade = (e, v) => { if (!e) return; e.style.opacity = v < 1 ? v.toFixed(2) : ""; e.classList.toggle("away", v < .4); };
  const veil = () => { if (calm) return; fade(hint, 1 - smooth(.01, .08, trip)); fade(more, narrow ? 1 - smooth(.02, .16, trip) : 1); fade(bank, narrow ? 1 : 1 - smooth(1.1, 1.3, trip)); fade(now, narrow ? 1 : 1 - smooth(1.004, 1.06, trip)); };

  stage.each.push((time, dt) => {
    if (Math.abs(trip - at) > .56) { at = Math.round(trip); arrive(); }                                // a little past halfway, so stopping there can't flip it back and forth
    // the opening: ice falls, then the three syrups pour over it, one after another
    if (opening) {
      clock += dt; flight.until = performance.now() + 120; if (opening === 1) { fall(FALL - .35); opening = 2; }
      FIRST.forEach(([id, hex], n) => { if (opening === n + 2 && clock > FALL + n * .32) { const x = (n - 1) * .3; stream(hex, above(x), onto(x), .75); cone.syrup(id, hex, 1, true); opening++; } });
      if (opening === 5 && clock > FALL + 1.6) opening = 0;
    }
    if (heap < 1) { heap = Math.min(1, heap + dt / (at === OPENING || clock < FALL ? FALL : .3)); cone.heap(1 - Math.pow(1 - heap, 1.6)); }
    if (cone.deep !== deep) { grown *= (deep + Cone.TOP) / (cone.deep + Cone.TOP); deep = cone.deep; }                // another cup starts as tall as the last one, then grows or shrinks
    grown = mix(grown, cone.large ? .86 : 1, 1 - Math.pow(.88, dt * 60)); cone.step(time, dt); cone.group.scale.multiplyScalar(grown); cone.group.position.y = (cone.deep - Cone.TOP) / 2 * grown;
    const room = bottle.show * .2; cone.group.scale.multiplyScalar(1 - room); cone.group.position.y -= room * (cone.deep + Cone.TOP) / 2 * grown; host.classList.toggle("pouring", bottle.show > .02);      // it ducks to make room for the hand
    if (pose.held) face = null; else { pose.pitch = mix(pose.pitch, .2, .05); if (face !== null) { pose.yaw = mix(pose.yaw, face, 1 - Math.pow(.92, dt * 60)); pose.spin = 0; if (Math.abs(pose.yaw - face) < .002) { face = null; facing(); } } }
    if (trip !== seen || narrow !== innerWidth <= 900) { seen = trip; narrow = innerWidth <= 900; veil(); }
    host.classList.toggle("flying", trip < 2 && (trip > 1.03 || (trip >= 1 && off > .5)));      // a fast scroll is ahead of the cone
    const now = mix(trip, from, smooth(0, 1, lead)), part = now - Math.floor(now); turn.rotation.y += now * Math.PI * 2; turn.rotation.z = Math.sin(part * Math.PI) * (now < 1 ? .2 : -.2);          // one full turn between stops, so the logo always ends up in front
  });
  host.tabIndex = 0; host.setAttribute("role", "slider"); const facing = turnByKeys(host, pose);
  // The page shows a picture until now: the empty cup at the top, where the opening fills it, and the finished cone further down. The 3D one starts out looking exactly the same.
  const begin = () => { want.menu = chosen(); measure(); placed = false; spot(); at = from = Math.round(trip); lead = 1; Object.assign(pose, { yaw: 0, pitch: .2, spin: 0 }); opening = at === OPENING && !calm ? 1 : 0; clock = 0; heap = opening ? 0 : 1; cone.heap(heap); if (opening) for (const s of [...cone.syrups]) cone.rinse(s.id); else wear(true); cone.soak(); }; begin();
  // the cone never waits for the fruit, which comes in as soon as it is ready
  if (at === OPENING) dress.make("logo"); makeMist(stage); stage.hurry = true; await stage.prepare(); stage.hurry = false;
  stage.waiting = true; await rested(4000); stage.waiting = false;      // it takes over from the picture while the page stands still
  if (at === OPENING) made.logo = { done: true, wait: Promise.resolve() }; begin(); scenery();      // look again: the visitor may have scrolled meanwhile
  // the rest of the fruit gets ready while nobody is waiting, the next stops first
  (async () => { await landed(); for (const name of ["mango-tango", "build"]) await ready(name).wait; open(); await stage.lamps().catch(() => {}); await stage.prepare(); for (const name of [...[...root.querySelectorAll("[data-world-pick]")].map(b => b.dataset.worldPick)]) { await new Promise(done => setTimeout(done, 120)); await landed(); await ready(name).wait; } })();

  // tap the ice for a spoonful; tap anywhere else on the cone and it wobbles
  const ray = new THREE.Raycaster(), ice = cone.group.children[0];
  stage.tap = (x, y) => {
    if (opening) return; ray.setFromCamera({ x, y }, stage.camera); const hit = ray.intersectObject(ice)[0]; if (!hit) { if (ray.intersectObject(cone.group, true).length) { cone.squish(); sound("pop"); } return; }
    chips(hit.point, up, [...cone.syrups.filter(s => !s.leaving).map(s => s.hex), "#ffffff"], 26, clamp(stage.size, .5, 1)); cone.spoon(ice.worldToLocal(hit.point.clone()));
  };
  stage.show = () => { root.classList.toggle("is3d", !stage.gone); root.classList.toggle("no3d", !!stage.gone); }; stage.draw(performance.now() / 1000, 0); stage.show();      // drawn in its new place before anybody sees it

  return Object.assign(stage, {
    cone, stops, state: () => ({ trip, at, opening, heap }),
    // a flick sideways on a phone moves to the next flavor
    flick(done) { let x = 0, y = 0, t = 0; host.addEventListener("pointerdown", e => { x = e.clientX; y = e.clientY; t = e.timeStamp; }); host.addEventListener("pointerup", e => { const far = e.clientX - x; if (e.pointerType !== "mouse" && at === MENU && e.timeStamp - t < 900 && Math.abs(far) > 48 && Math.abs(far) > 1.6 * Math.abs(e.clientY - y)) done(far < 0 ? 1 : -1); }); },
    menu(id, hex) {
      if (id === want.menu[0]) return; want.menu = [id, hex]; if (at !== MENU) return; opening = 0; wear(true); scenery(); if (!calm) stream(hex, above(0), onto(0), .8); sound("squirt");
    },
    mix(list, big, tops, quiet) { Object.assign(want, { mix: list, big, tops }); if (at === BUILDER) wear(quiet); },
    // a quick squeeze, or a long one that lasts until the visitor lets go
    squeeze(hex, seconds = 1.25) { if (calm || at !== BUILDER) return () => {}; bottle.start(hex, seconds); const s = stream(hex, () => bottle.tip.clone(), onto(0), seconds === Infinity ? Infinity : seconds - .3, .2); return () => { bottle.stop(); s.end = Math.min(s.end, s.age); }; },
    again() { if (calm) return; heap = 0; clock = 0; cone.heap(0); fall(FALL - .35); sound("snow"); }
  });
}
window.Ride = { start };
})();
