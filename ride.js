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
async function start(root) {
  const host = root.querySelector(".ride-stage"), stops = [...root.querySelectorAll("[data-stop]")], spots = stops.map(s => s.querySelector(".spot")), want = { menu: ["mango-tango", "#FFAA00"], mix: [], big: false, tops: [] };
  const flat = () => { root.classList.remove("is3d"); root.classList.add("no3d"); host.removeAttribute("tabindex"); host.removeAttribute("role"); host.setAttribute("aria-hidden", "true"); return null; };
  if (!window.THREE || !window.Treats || !window.Cone || !window.Bottle || !Treats.fruit) return flat();
  const { clamp, mix, smooth, calm, small, makeStage, makeDrift, makeCrumbs, makeMist, turnByKeys } = Treats.kit;
  // trip is 0 at the opening, 1 at the menu and 2 at the builder. In between, the cone is on its way.
  let trip = 0, at = OPENING;
  const spot = () => {
    const high = host.clientHeight, late = innerWidth <= 900; trip = 0;                                // on phones it leaves the menu later, so it never covers the flavors you are still choosing from
    for (let n = 1; n < stops.length; n++) { const p = (high - stops[n].getBoundingClientRect().top) / high; trip += calm ? +(p > .5) : n > 1 && late ? smooth(.36, .96, p) : smooth(.1, .9, p); }
    const from = Math.min(Math.floor(trip), stops.length - 1), t = trip - from, a = spots[from].getBoundingClientRect(); if (!t) return a;
    const b = spots[from + 1].getBoundingClientRect(); return { left: mix(a.left, b.left, t), top: mix(a.top, b.top, t), width: mix(a.width, b.width, t), height: mix(a.height, b.height, t) };
  };
  const stage = makeStage(host, spot, { tall: 3.4, wide: 2.75, up: .001, vivid: true, pose: { yaw: 0, pitch: .2 } }); if (!stage) return flat();
  let cone; try { cone = await Cone.makeCone(small()); } catch (e) { stage.draw = () => {}; stage.renderer.domElement.remove(); return flat(); }
  const { turn, pose } = stage; turn.add(cone.group); let grown = 1, heap = calm ? 1 : 0, opening = calm ? 0 : 1, clock = 0, face = null;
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
  const scenery = () => dress(at === OPENING ? "logo" : at === MENU ? want.menu[0] : "build");
  const arrive = () => { if (opening) finishOpening(); wear(true); scenery(); face = Math.round(pose.yaw / (Math.PI * 2)) * Math.PI * 2; };
  function finishOpening() { opening = 0; }

  // Words the cone would cross fade while it passes.
  let seen = -1; const hint = root.querySelector(".hero .hint"), more = root.querySelector(".hero-more"), bank = root.querySelector(".bank .wrap"), fade = (e, v) => { if (!e) return; e.style.opacity = v < 1 ? v.toFixed(2) : ""; e.classList.toggle("away", v < .4); };
  const veil = () => { if (calm) return; const narrow = innerWidth <= 900; fade(hint, 1 - smooth(.02, .16, trip)); fade(more, narrow ? 1 - smooth(.06, .34, trip) : 1); fade(bank, narrow ? 1 - smooth(1.01, 1.12, trip) : 1 - smooth(1.12, 1.4, trip)); host.classList.toggle("flying", trip > 1.03 && trip < 1.985); };

  stage.each.push((time, dt) => {
    const near = Math.round(trip); if (near !== at) { at = near; arrive(); }
    // the opening: ice falls, then the three syrups pour over it, one after another
    if (opening) {
      clock += dt; if (opening === 1) { fall(FALL - .35); opening = 2; }
      FIRST.forEach(([id, hex], n) => { if (opening === n + 2 && clock > FALL + n * .32) { const x = (n - 1) * .3; stream(hex, above(x), onto(x), .75); cone.syrup(id, hex, 1, true); opening++; } });
      if (opening === 5 && clock > FALL + 1.6) finishOpening();
    }
    if (heap < 1) { heap = Math.min(1, heap + dt / (at === OPENING || clock < FALL ? FALL : .3)); cone.heap(1 - Math.pow(1 - heap, 1.6)); }
    grown = mix(grown, cone.large ? .86 : 1, 1 - Math.pow(.88, dt * 60)); cone.step(time, dt); cone.group.scale.multiplyScalar(grown); cone.group.position.y = (cone.deep - Cone.TOP) / 2 * grown;
    const room = bottle.show * .2; cone.group.scale.multiplyScalar(1 - room); cone.group.position.y -= room * (cone.deep + Cone.TOP) / 2 * grown; host.classList.toggle("pouring", bottle.show > .02);      // it ducks to make room for the hand
    if (pose.held) face = null; else { pose.pitch = mix(pose.pitch, .2, .05); if (face !== null) { pose.yaw = mix(pose.yaw, face, 1 - Math.pow(.92, dt * 60)); pose.spin = 0; if (Math.abs(pose.yaw - face) < .002) { face = null; facing(); } } }
    if (trip !== seen) { seen = trip; veil(); }
    const part = trip - Math.floor(trip); turn.rotation.y += trip * Math.PI * 2; turn.rotation.z = Math.sin(part * Math.PI) * (trip < 1 ? .2 : -.2);          // one full turn between stops, so the logo always ends up in front
  });
  if (calm) { cone.heap(1); wear(true); }
  spot(); at = Math.round(trip); if (at !== OPENING) { opening = 0; heap = 1; cone.heap(1); wear(true); } else if (!calm) cone.heap(0);
  scenery(); makeMist(stage); host.tabIndex = 0; host.setAttribute("role", "slider"); const facing = turnByKeys(host, pose);

  // tap the ice for a spoonful; tap anywhere else on the cone and it wobbles
  const ray = new THREE.Raycaster(), ice = cone.group.children[0];
  stage.tap = (x, y) => {
    if (opening) return; ray.setFromCamera({ x, y }, stage.camera); const hit = ray.intersectObject(ice)[0]; if (!hit) { if (ray.intersectObject(cone.group, true).length) { cone.squish(); sound("pop"); } return; }
    chips(hit.point, up, [...cone.syrups.filter(s => !s.leaving).map(s => s.hex), "#ffffff"], 26, clamp(stage.size, .5, 1)); cone.spoon(ice.worldToLocal(hit.point.clone()));
  };
  stage.show = () => { root.classList.toggle("is3d", !stage.gone); root.classList.toggle("no3d", !!stage.gone); }; stage.show();

  return Object.assign(stage, {
    cone, stops, state: () => ({ trip, at, opening, heap }),
    // a flick sideways on a phone moves to the next flavor
    flick(done) { let x = 0, y = 0, t = 0; host.addEventListener("pointerdown", e => { x = e.clientX; y = e.clientY; t = e.timeStamp; }); host.addEventListener("pointerup", e => { const far = e.clientX - x; if (e.pointerType !== "mouse" && at === MENU && e.timeStamp - t < 900 && Math.abs(far) > 48 && Math.abs(far) > 1.6 * Math.abs(e.clientY - y)) done(far < 0 ? 1 : -1); }); },
    menu(id, hex) {
      want.menu = [id, hex]; if (at !== MENU) return; if (opening) finishOpening(); wear(true); scenery(); if (!calm) stream(hex, above(0), onto(0), .8); sound("squirt");
    },
    mix(list, big, tops, quiet) { Object.assign(want, { mix: list, big, tops }); if (at === BUILDER) wear(quiet); },
    // a quick squeeze, or a long one that lasts until the visitor lets go
    squeeze(hex, seconds = 1.25) { if (calm || at !== BUILDER) return () => {}; bottle.start(hex, seconds); const s = stream(hex, () => bottle.tip.clone(), onto(0), seconds === Infinity ? Infinity : seconds - .3, .2); return () => { bottle.stop(); s.end = Math.min(s.end, s.age); }; },
    again() { if (calm) return; heap = 0; clock = 0; cone.heap(0); fall(FALL - .35); sound("snow"); }
  });
}
window.Ride = { start };
})();
