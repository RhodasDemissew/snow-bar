/* The hand that squeezes the syrup bottle over the builder's cone. The hand is modeled here: soft shapes melted together, then turned into a mesh once. */
(() => {
const RADIUS = .37, GRIP = -1.2, DEEP = .15;                    // the bottle's radius, how far up it the hand holds, and how far a squeeze presses in
const SKIN = "#9A5A35", PALM = "#D39A72", NAIL = "#EDBFA3", FLAG = ["#009A44", "#FEDD00", "#EF3340"];
const melt = (a, b, k) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * .25; };
const step = (a, b, v) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
const round = (deg, out, y) => [Math.cos(deg * Math.PI / 180) * out, y, Math.sin(deg * Math.PI / 180) * out];

/* ---------- the shape of the hand ---------- */
// Everything is in the bottle's own space: its tip is at 0, its body points down -y, and +z faces the visitor.
// It is held the way you would pour yourself: thumb and first finger on top, little finger by the nozzle, and a level forearm.
const WRIST = [-1.06, GRIP + .05, -.14], ARM = [-.97, .05, .2];
const FINGERS = [[-.34, .125, 54], [-.1, .132, 64], [.14, .128, 62], [.355, .11, 50]].map(([y, thick, reach]) => ({ y: GRIP + y, thick, reach }));
const cone = (a, b, ra, rb) => { const d = b.map((v, i) => v - a[i]), long = d[0] * d[0] + d[1] * d[1] + d[2] * d[2]; return (x, y, z) => { const px = x - a[0], py = y - a[1], pz = z - a[2], t = Math.min(1, Math.max(0, (px * d[0] + py * d[1] + pz * d[2]) / long)); const u = px - d[0] * t, v = py - d[1] * t, w = pz - d[2] * t; return Math.sqrt(u * u + v * v + w * w) - ra - (rb - ra) * t; }; };
const chain = (points, k) => { const parts = points.slice(1).map((p, i) => cone(points[i][0], p[0], points[i][1], p[1])); return (x, y, z) => { let d = 9; for (const part of parts) d = melt(d, part(x, y, z), k); return d; }; };
const fingers = FINGERS.map(({ y, thick: r, reach }) => chain([[round(-128, .6, y), r * 1.12], [round(-84, .55, y), r], [round(-42, .545, y), r * 1.1], [round(-8, .515, y), r], [round(26, .505, y), r * 1.02], [round(reach, .49, y), r * .9]], .03));
const bones = FINGERS.map(({ y, thick: r }) => cone(WRIST, round(-128, .58, y), .2, r * 1.25));
const thumb = chain([[[-.98, GRIP - .04, -.06], .19], [[-.68, GRIP - .22, .18], .18], [round(136, .54, GRIP - .32), .15], [round(112, .515, GRIP - .38), .142], [round(88, .5, GRIP - .42), .12]], .05);
const arm = cone(WRIST, WRIST.map((v, i) => v + ARM[i] * .9), .2, .235);
const hand = (x, y, z) => { let f = 9, p = 9; for (let i = 0; i < 4; i++) { const far = Math.abs(y - FINGERS[i].y) - .16; f = melt(f, far > .3 ? far : fingers[i](x, y, z), .035); } for (const d of bones) p = melt(p, d(x, y, z), .14); return melt(melt(melt(p, arm(x, y, z), .16), thumb(x, y, z), .1), f, .07); };

// How strongly each side of the grip presses: the fingertips and the thumb do the work, the palm holds still.
const force = (x, z) => { const a = Math.atan2(z, x) * 180 / Math.PI; return a >= 0 ? 1 - step(112, 172, a) : step(-85, -5, a); };
const pressed = (x, y, z, by) => { const out = Math.hypot(x, z) || 1, k = Math.max(.02, out - by) / out; return [x * k, y, z * k]; };

// A mesh over the zero line of `shape`: one point in every cell the surface crosses (surface nets). It pauses often, so the page never stutters while it works.
function* skin(shape, low, high, gap) {
  const n = low.map((v, i) => Math.ceil((high[i] - v) / gap) + 1), [nx, ny, nz] = n, grid = new Float32Array(nx * ny * nz), id = (i, j, k) => i + nx * (j + ny * k), cell = new Int32Array(nx * ny * nz).fill(-1), points = [], faces = [];
  for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) { yield; for (let i = 0; i < nx;) {
    const d = shape(low[0] + i * gap, low[1] + j * gap, low[2] + k * gap); let skip = Math.max(1, Math.floor(Math.abs(d) / gap * .8) - 1); while (skip-- && i < nx) grid[id(i++, j, k)] = d;       // far from the surface there is nothing to look for
  } }
  for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) { yield; for (let i = 0; i < nx - 1; i++) {
    let inside = 0; for (let c = 0; c < 8; c++) if (grid[id(i + (c & 1), j + (c >> 1 & 1), k + (c >> 2))] < 0) inside++; if (!inside || inside === 8) continue;
    let x = 0, y = 0, z = 0, count = 0;
    for (let c = 0; c < 8; c++) for (const bit of [1, 2, 4]) { if (c & bit) continue; const e = c | bit, a = grid[id(i + (c & 1), j + (c >> 1 & 1), k + (c >> 2))], b = grid[id(i + (e & 1), j + (e >> 1 & 1), k + (e >> 2))]; if (a < 0 === b < 0) continue; const t = a / (a - b); x += (c & 1) + (bit === 1 ? t : 0); y += (c >> 1 & 1) + (bit === 2 ? t : 0); z += (c >> 2) + (bit === 4 ? t : 0); count++; }
    cell[id(i, j, k)] = points.length; points.push([low[0] + (i + x / count) * gap, low[1] + (j + y / count) * gap, low[2] + (k + z / count) * gap]);
  } }
  for (let k = 1; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) {
    const a = grid[id(i, j, k)] < 0, wall = (b, p, q, r, s) => { if (a === b) return; const f = [cell[p], cell[q], cell[r], cell[s]]; if (f.includes(-1)) return; if (a) faces.push(f[0], f[1], f[2], f[0], f[2], f[3]); else faces.push(f[0], f[2], f[1], f[0], f[3], f[2]); };
    wall(grid[id(i + 1, j, k)] < 0, id(i, j - 1, k - 1), id(i, j, k - 1), id(i, j, k), id(i, j - 1, k)); wall(grid[id(i, j + 1, k)] < 0, id(i - 1, j, k - 1), id(i - 1, j, k), id(i, j, k), id(i, j, k - 1)); wall(grid[id(i, j, k + 1)] < 0, id(i - 1, j - 1, k), id(i, j - 1, k), id(i, j, k), id(i - 1, j, k));
  }
  return { points, faces };
}

function* handGeometry(few, linear) {
  const { points, faces } = yield* skin(hand, [-1.72, GRIP - .66, -.84], [.72, GRIP + .6, .72], few ? .052 : .04), e = .012, at = [], out = [], hue = [], soft = [], dark = linear(SKIN), light = linear(PALM), pale = linear(NAIL), c = new THREE.Color();
  const put = (p, n, color) => { at.push(...p); out.push(...n); hue.push(color.r, color.g, color.b); const by = DEEP * force(p[0], p[2]), q = pressed(...p, by); soft.push(q[0] - p[0], 0, q[2] - p[2]); };
  let turn = 0; for (const p of points) {
    if (++turn % 24 === 0) yield; let n; for (let again = 0; again < 2; again++) { n = [0, 1, 2].map(i => { const a = [...p], b = [...p]; a[i] += e; b[i] -= e; return hand(...a) - hand(...b); }); const long = Math.hypot(...n) || 1, d = hand(...p); n = n.map(v => v / long); p.forEach((v, i) => { p[i] = v - n[i] * d; }); }
    const inward = -(n[0] * p[0] + n[2] * p[2]) / (Math.hypot(p[0], p[2]) || 1), tip = p[2] > 0 && p[0] > -.3 ? .22 : 0; put(p, n, c.copy(dark).lerp(light, Math.min(1, step(-.15, .75, inward) * .9 + tip)));
  }
  const index = [...faces];
  // nails: flat, shiny ovals on the back of each fingertip
  const oval = new THREE.SphereGeometry(1, 14, 10), nail = (deg, away, y, size) => {
    const first = at.length / 3, a = deg * Math.PI / 180, r = [Math.cos(a), 0, Math.sin(a)], t = [-Math.sin(a), 0, Math.cos(a)], v = oval.attributes.position;
    for (let i = 0; i < v.count; i++) { const u = v.getX(i), h = v.getY(i), o = v.getZ(i); put([r[0] * (away + o * size * .3) + t[0] * u * size * 1.12, y + h * size * .86, r[2] * (away + o * size * .3) + t[2] * u * size * 1.12], [r[0] * o + t[0] * u * .3, h * .3, r[2] * o + t[2] * u * .3], pale); }
    const turn = oval.index.array; for (let i = 0; i < turn.length; i += 3) index.push(first + turn[i], first + turn[i + 2], first + turn[i + 1]);
  };
  for (const f of FINGERS) nail(f.reach + 1, .49 + f.thick * .84, f.y, f.thick * .68); nail(86, .5 + .12 * .9, GRIP - .42, .09);
  const g = new THREE.BufferGeometry(); g.setIndex(index); g.setAttribute("position", new THREE.Float32BufferAttribute(at, 3)); g.setAttribute("normal", new THREE.Float32BufferAttribute(out, 3)); g.setAttribute("color", new THREE.Float32BufferAttribute(hue, 3));
  g.morphTargetsRelative = true; g.morphAttributes.position = [new THREE.Float32BufferAttribute(soft, 3)]; return g;
}

/* ---------- the bottle ---------- */
// Its tip is the origin, so it always pours from the right place. `press` runs from 0 to 1.
let making = null, made = null;      // the hand is modeled once, for every bottle on the page
function makeBottle(stage, peak, few, { size = () => .9, tilt = 3.02, gap = .3 } = {}) {
  const { clamp, mix, linear, flight } = Treats.kit, lathe = (points, parts = 48) => new THREE.LatheGeometry(points.map(p => new THREE.Vector2(...p)), parts), g = new THREE.Group(), squeezed = [];
  const glow = (m, by) => { m.onBeforeCompile = s => { s.fragmentShader = s.fragmentShader.replace("#include <emissivemap_fragment>", `totalEmissiveRadiance+=diffuseColor.rgb*${by};`); }; return m; };
  const soft = (geometry, material) => { const p = geometry.attributes.position, d = new Float32Array(p.count * 3); for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), q = pressed(x, y, z, DEEP * force(x, z) * step(-1.76, -1.5, y) * (1 - step(-.92, -.64, y)) * Math.min(1, Math.hypot(x, z) / .3)); d[i * 3] = q[0] - x; d[i * 3 + 2] = q[2] - z; } geometry.morphTargetsRelative = true; geometry.morphAttributes.position = [new THREE.BufferAttribute(d, 3)]; material.morphTargets = true; const m = new THREE.Mesh(geometry, material); squeezed.push(m); return m; };
  const body = glow(new THREE.MeshStandardMaterial({ roughness: .24, envMapIntensity: .55 }), ".25"), white = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: .35, envMapIntensity: .4, emissive: 0xdcefff, emissiveIntensity: .2 }), side = [[.001, -1.8], [.3, -1.8], [.355, -1.76], [RADIUS, -1.66]];
  for (let y = -1.6; y < -.84; y += .08) side.push([RADIUS, y]); side.push([RADIUS, -.84], [.33, -.72], [.24, -.62]);
  g.add(soft(lathe(side), body), new THREE.Mesh(lathe([[.27, -.7], [.285, -.66], [.28, -.52], [.24, -.46], [.12, -.42], [.035, 0], [.02, 0]]), white));

  const flesh = glow(new THREE.MeshStandardMaterial({ vertexColors: true, morphTargets: true, roughness: .46, envMapIntensity: .32 }), "vec3(.26,.17,.13)"); making = making || handGeometry(few, linear); let palm = null;
  let done; const finished = new Promise(r => { done = r; }), work = ms => { const end = performance.now() + ms; while (!made && performance.now() < end) { const r = making.next(); if (r.done) made = r.value; } if (made && !palm) { palm = new THREE.Mesh(made, flesh); palm.frustumCulled = false; squeezed.push(palm); g.add(palm); done(); } };
  // a white sleeve with a band in Ethiopia's colors, like the woven edge of a habesha kemis
  const art = document.createElement("canvas"); art.width = 96; art.height = 96; const pen = art.getContext("2d"); FLAG.forEach((c, n) => { pen.fillStyle = c; pen.fillRect(0, n * 32, 96, 32); }); pen.fillStyle = "#fff"; for (const [x, y, r] of [[48, 48, 13], [0, 48, 13], [96, 48, 13]]) { pen.beginPath(); pen.moveTo(x, y - r); pen.lineTo(x + r, y); pen.lineTo(x, y + r); pen.lineTo(x - r, y); pen.fill(); }
  const woven = new THREE.CanvasTexture(art); woven.wrapS = THREE.RepeatWrapping; woven.repeat.set(11, 1); woven.encoding = THREE.sRGBEncoding; woven.anisotropy = 4;
  const cloth = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: .85, envMapIntensity: .3, emissive: 0xe6f1ff, emissiveIntensity: .22, side: THREE.DoubleSide }), band = glow(new THREE.MeshStandardMaterial({ map: woven, roughness: .8, envMapIntensity: .25 }), ".25"), sleeve = new THREE.Group(), edge = new THREE.CylinderGeometry(.386, .366, .22, 48, 1, true);
  sleeve.add(new THREE.Mesh(lathe([[.2, .2], [.29, .04], [.31, 0], [.335, .005], [.345, .03], [.4, .62], [.41, .8], [.385, .9], [.3, .96], [.001, .98]]), cloth), new THREE.Mesh(edge, band)); edge.translate(0, .2, 0);
  const way = new THREE.Vector3(...ARM).normalize(); sleeve.position.set(...WRIST).addScaledVector(way, .3); sleeve.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), way); g.add(sleeve);

  g.visible = false; g.userData.later = true; g.traverse(m => { m.frustumCulled = false; }); stage.scene.add(g);
  const bit = () => { if (!flight.on) work(5); if (!palm) setTimeout(bit, 24); }; setTimeout(bit, 400);
  let show = 0, on = false, left = 0, held = 0, press = 0; const tip = new THREE.Vector3();
  stage.each.push((time, dt) => {
    if (on) { held += dt; if (left !== Infinity) { left -= dt; if (left <= 0) on = false; } }
    if (on || press < .3) show = mix(show, on ? 1 : 0, 1 - Math.pow(on ? .8 : .92, dt * 60)); g.visible = show > .02; if (!g.visible) { press = 0; return; }
    // one long squeeze, then small pumps for as long as it pours
    const want = on && held > .14 ? .64 + .36 * Math.cos((held - .42) * 8) : 0; press = mix(press, want, 1 - Math.pow(want > press ? .78 : .7, dt * 60)); for (const m of squeezed) m.morphTargetInfluences[0] = press;
    const s = stage.size, p = peak(), away = 1 - show; tip.set(p.x + .05 * s, p.y + (gap - press * .05 + away * 2.7) * s, p.z + .1 * s);
    g.position.copy(tip); g.position.x += away * 1.5 * s; g.rotation.set(.1, 0, tilt - away * .5 + press * .035); g.scale.setScalar(s * size());
  });
  return { tip, group: g, finished, ready: false, get show() { return show; }, start(hex, seconds) { work(Infinity); body.color.copy(linear(hex)); if (!on) held = 0; on = true; left = seconds; }, stop() { on = false; } };
}
window.Bottle = { makeBottle };
})();
