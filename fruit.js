/* The fruits and syrup drops that float around the snow cone. Each flavor brings its own. */
(() => {
if (!window.Treats || !window.THREE) return;
const { clamp, mix, smooth, linear, seeded, slice, iceShape, clear, PIECES } = Treats.kit;

// Fruit skin: glossy, with a little glow so it stays bright against the colored worlds.
const skin = (o, rough = .4, glow = .22) => {
  const m = new THREE.MeshStandardMaterial({ roughness: rough, envMapIntensity: .45, ...o });
  m.onBeforeCompile = s => { s.fragmentShader = s.fragmentShader.replace("#include <emissivemap_fragment>", `totalEmissiveRadiance+=diffuseColor.rgb*${glow.toFixed(2)};`); }; m.customProgramCacheKey = () => "skin" + glow; return m;
};
const paint = (size, draw) => { const c = document.createElement("canvas"); c.width = c.height = size; draw(c.getContext("2d"), seeded(size + 9)); const t = new THREE.CanvasTexture(c); t.encoding = THREE.sRGBEncoding; t.anisotropy = 4; return t; };
const lathe = (points, turns = 40) => new THREE.LatheGeometry(points.map(p => new THREE.Vector2(...p)), turns);
// Bend a shape point by point, and color it on the way.
function mold(geometry, move, tint) {
  const p = geometry.getAttribute("position"), v = new THREE.Vector3(), c = new THREE.Color(), colors = [];
  for (let n = 0; n < p.count; n++) { v.fromBufferAttribute(p, n); if (tint) { tint(v, c); colors.push(c.r, c.g, c.b); } move(v); p.setXYZ(n, v.x, v.y, v.z); }
  if (tint) geometry.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3)); geometry.computeVertexNormals(); return geometry;
}
const group = (...parts) => { const g = new THREE.Group(); g.add(...parts); return g; };
const put = (o, x, y, z, rx = 0, ry = 0, rz = 0, s = 1) => { o.position.set(x, y, z); o.rotation.set(rx, ry, rz); o.scale.setScalar(s); return o; };
const once = {}, keep = (name, make) => once[name] || (once[name] = make());                             // shapes and paints are made the first time they're needed

const leaf = (long = 1, wide = .3, color = 0x4fae2a) => {
  const g = mold(new THREE.PlaneGeometry(2, 1, 6, 12), v => { const t = v.y + .5, w = wide * Math.pow(Math.sin(Math.PI * clamp(t * .96 + .02, 0, 1)), .8); v.set(v.x * w, t * long, Math.abs(v.x) * w * .5 - t * t * long * .35); });
  return new THREE.Mesh(g, skin({ color: linear(color), side: THREE.DoubleSide }, .45));
};
const mango = () => {
  const g = keep("mango", () => { const a = linear(0xffcb21), b = linear(0xff9416), c = linear(0xee4a2e); return mold(new THREE.SphereGeometry(1, 40, 28), v => { const y = v.y; v.x = v.x * .74 + .2 * y * y - .1; v.z *= .66; v.y *= 1.02; }, (v, o) => { o.copy(a).lerp(b, smooth(-.5, .7, v.y + v.x * .3)).lerp(c, smooth(.25, 1.15, v.y * .7 + v.x * .75)); }); });
  const stem = new THREE.Mesh(new THREE.CylinderGeometry(.05, .07, .2, 8), skin({ color: linear(0x6b4a22) }, .8)), l = leaf(.95, .24);
  return group(new THREE.Mesh(g, skin({ vertexColors: true }, .36)), put(stem, .1, 1.04, 0, 0, 0, -.2), put(l, .12, 1.08, .02, .5, .4, -1.1));
};
const strawberry = () => {
  const body = keep("berry", () => { const red = linear(0xf0203a), top = linear(0xff7a6a); return mold(lathe([[.001, -1.05], [.2, -.98], [.44, -.7], [.66, -.28], [.78, .14], [.74, .46], [.5, .64], [.2, .66], [.001, .62]].reduce((o, p, n, all) => { if (n) { const q = all[n - 1]; o.push([mix(q[0], p[0], .5), mix(q[1], p[1], .5)]); } o.push(p); return o; }, []), 40), v => { v.x *= 1 + .04 * Math.sin(v.y * 4); }, (v, c) => c.copy(red).lerp(top, smooth(.42, .68, v.y))); });
  const seeds = keep("seeds", () => { const o = new THREE.Object3D(), spots = []; for (let r = 0; r < 8; r++) { const y = -.82 + r * .175, wide = [.33, .47, .58, .67, .74, .78, .77, .72][r], many = Math.round(6 + wide * 10); for (let n = 0; n < many; n++) { const a = (n + (r % 2) * .5) / many * Math.PI * 2; o.position.set(Math.cos(a) * wide * .985, y, Math.sin(a) * wide * .985); o.rotation.set(0, -a, 0); o.scale.set(.016, .05, .03); o.updateMatrix(); spots.push(o.matrix.clone()); } } return spots; });
  const dots = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 6, 5), skin({ color: linear(0xffe07a) }, .5, .4), seeds.length); seeds.forEach((m, n) => dots.setMatrixAt(n, m));
  const g = group(new THREE.Mesh(body, skin({ vertexColors: true }, .26)), dots); for (let n = 0; n < 7; n++) { const l = leaf(.62, .15, 0x3f9f24), h = group(l); l.rotation.x = 1.45; l.position.y = .03; g.add(put(h, 0, .63, 0, 0, n * .9, 0)); }
  g.add(put(new THREE.Mesh(new THREE.CylinderGeometry(.035, .05, .3, 8), skin({ color: linear(0x55a52f) })), .02, .78, 0, 0, 0, -.2)); return g;
};
const blueberry = () => {
  const g = keep("blue", () => { const a = linear(0x3557b8), b = linear(0x7f9fe6); return mold(new THREE.SphereGeometry(1, 30, 24), v => { const d = Math.hypot(v.x, v.z); if (v.y > 0 && d < .42) v.y -= (.42 - d) * .55; v.y *= .9; }, (v, c) => { const d = Math.hypot(v.x, v.z), star = .3 + .1 * Math.cos(Math.atan2(v.z, v.x) * 5); c.copy(a).lerp(b, .5 + .5 * Math.sin(v.x * 3 + v.y * 2) * Math.sin(v.z * 3)); if (v.y > 0 && d < star) c.multiplyScalar(.3); }); });
  const crown = new THREE.Group(); for (let n = 0; n < 5; n++) { const l = new THREE.Mesh(keep("tooth", () => new THREE.ConeGeometry(.13, .26, 4)), skin({ color: linear(0x31509f) }, .5)); const h = group(put(l, .33, .87, 0, 0, 0, -.5)); h.rotation.y = n * 1.2566; crown.add(h); }
  return group(new THREE.Mesh(g, skin({ vertexColors: true }, .48)), crown);
};
const blueberries = () => group(put(blueberry(), -.42, -.2, .1, .5, 0, .3, .58), put(blueberry(), .5, -.28, 0, .3, 1, -.5, .52), put(blueberry(), .06, .52, -.12, .9, 2, .1, .5));
const coconut = () => {
  const husk = keep("husk", () => paint(256, (g, r) => { g.fillStyle = "#6b4021"; g.fillRect(0, 0, 256, 256); for (let n = 0; n < 1500; n++) { g.strokeStyle = r() > .5 ? "rgba(160,108,60,.5)" : "rgba(52,28,12,.5)"; g.lineWidth = 1 + r(); const x = r() * 256, y = r() * 256; g.beginPath(); g.moveTo(x, y); g.lineTo(x + (r() - .5) * 8, y + 10 + r() * 24); g.stroke(); } }));
  const out = lathe([[.001, -.98], [.3, -.95], [.62, -.77], [.86, -.48], [.98, -.12], [1, .06]], 44), meat = lathe([[1, .06], [.97, .085], [.8, .07], [.77, .03], [.72, -.2], [.55, -.46], [.3, -.62], [.001, -.67]], 44);
  return group(new THREE.Mesh(out, skin({ map: husk, bumpMap: husk, bumpScale: .03, side: THREE.DoubleSide }, .85)), new THREE.Mesh(meat, skin({ color: linear(0xfffdf5), side: THREE.DoubleSide }, .4, .3)));
};
const passionfruit = () => {
  const pulp = keep("pulp", () => paint(256, (g, r) => { g.fillStyle = "#f7ead6"; g.fillRect(0, 0, 256, 256); g.fillStyle = "#ff9d14"; g.beginPath(); g.arc(128, 128, 108, 0, 7); g.fill(); for (let n = 0; n < 70; n++) { const a = n * 2.4, d = Math.sqrt(n / 70) * 98, x = 128 + Math.cos(a) * d, y = 128 + Math.sin(a) * d; g.fillStyle = "rgba(255,206,64,.75)"; g.beginPath(); g.ellipse(x, y, 13, 9, a, 0, 7); g.fill(); if (n % 2) { g.fillStyle = "#24140f"; g.beginPath(); g.ellipse(x, y, 6.5, 4, a, 0, 7); g.fill(); g.fillStyle = "rgba(255,255,255,.7)"; g.fillRect(x - 2, y - 2, 2, 1.5); } } }));
  const shell = mold(new THREE.SphereGeometry(1, 36, 18, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), v => v.multiplyScalar(1 + .015 * Math.sin(v.x * 14) * Math.sin(v.z * 13))), top = new THREE.Mesh(new THREE.CircleGeometry(.97, 44), skin({ map: pulp }, .2, .3)); top.rotation.x = -Math.PI / 2;
  const rim = new THREE.Mesh(new THREE.TorusGeometry(.965, .04, 8, 44), skin({ color: linear(0xfbeee0) })); rim.rotation.x = Math.PI / 2; return group(new THREE.Mesh(shell, skin({ color: linear(0x63206f) }, .4)), top, rim);
};
const pineapple = () => {
  const g = new THREE.Group(), eyes = keep("eyes", () => { const o = new THREE.Object3D(), list = []; for (let r = 0; r < 10; r++) { const y = -.82 + r * .182, wide = .64 * Math.sqrt(1 - Math.pow(y / 1.12, 2)), many = 11; for (let n = 0; n < many; n++) { const a = (n + (r % 2) * .5) / many * Math.PI * 2; o.position.set(Math.cos(a) * wide, y, Math.sin(a) * wide); o.rotation.set(0, -a, Math.PI / 4 * 0 + .4 * y); o.scale.set(.1, .125, .19 * (wide / .64)); o.updateMatrix(); list.push(o.matrix.clone()); } } return list; });
  g.add(new THREE.Mesh(mold(new THREE.SphereGeometry(1, 28, 20), v => { v.x *= .64; v.z *= .64; v.y *= 1.02; }), skin({ color: linear(0xc97a14) }, .6)));
  const scales = new THREE.InstancedMesh(new THREE.OctahedronGeometry(1, 1), skin({ color: linear(0xffc02e) }, .42), eyes.length); eyes.forEach((m, n) => scales.setMatrixAt(n, m)); g.add(scales);
  for (let n = 0; n < 17; n++) { const ring = n / 17, l = leaf(mix(.62, 1.02, ring), .1, n % 2 ? 0x3e9a35 : 0x5cb740), h = group(l); l.rotation.x = mix(.85, .08, ring); l.position.z = mix(.16, .02, ring); g.add(put(h, 0, .92, 0, 0, n * 2.4, 0)); }
  return g;
};
const melon = () => {
  const face = keep("melon", () => paint(512, (g, r) => { g.fillStyle = "#1f7a35"; g.fillRect(0, 0, 512, 512); const ring = (d, c) => { g.fillStyle = c; g.beginPath(); g.arc(256, 512, d, 0, 7); g.fill(); }; ring(486, "#57ad4c"); ring(470, "#e8f7cf"); ring(450, "#ffc4bb"); ring(438, "#ff5a63"); ring(300, "#f93f50"); for (let n = 0; n < 1400; n++) { g.fillStyle = r() > .5 ? "rgba(255,170,170,.16)" : "rgba(200,10,40,.12)"; g.fillRect(r() * 512, r() * 512, 3 + r() * 5, 3 + r() * 5); } for (let n = 0; n < 21; n++) { const a = -Math.PI / 2 + (n % 7 - 3) * .17 + (r() - .5) * .06, d = 180 + Math.floor(n / 7) * 90 + (n % 2) * 26; g.save(); g.translate(256 + Math.cos(a) * d, 512 + Math.sin(a) * d); g.rotate(a); g.fillStyle = "#2a1512"; g.beginPath(); g.ellipse(0, 0, 15, 8, 0, 0, 7); g.fill(); g.restore(); } }));
  const s = new THREE.Shape(), half = .56; s.moveTo(0, 0); s.absarc(0, 0, 1.8, Math.PI / 2 - half, Math.PI / 2 + half, false); s.lineTo(0, 0);
  const g = new THREE.ExtrudeGeometry(s, { depth: .34, bevelEnabled: true, bevelThickness: .03, bevelSize: .03, bevelSegments: 2, curveSegments: 30 }); g.translate(0, 0, -.17);
  const p = g.getAttribute("position"), uv = g.getAttribute("uv"); for (let n = 0; n < p.count; n++) uv.setXY(n, .5 + p.getX(n) / 3.7, clamp(p.getY(n) / 1.86, .002, .998)); g.translate(0, -1.05, 0); return new THREE.Mesh(g, skin({ map: face }, .4, .28));
};
// The splashes from the logo.
const drop = color => new THREE.Mesh(keep("drop", () => mold(lathe(Array.from({ length: 26 }, (_, n) => { const t = n / 25; return [Math.max(.001, .5 * Math.pow(Math.sin(Math.PI * Math.pow(t, .62)), 1.15)), t * 2.1 - .85]; }), 30), v => { v.x += .16 * (v.y + .2) * (v.y + .2) * Math.sign(v.y + .2); })), skin({ color: linear(color) }, .14, .3));
const cube = () => new THREE.Mesh(iceShape(), clear(.62, .2));

// Where each piece rests, as a share of the view: x, y, depth, size, and whether phones keep it.
const around = (a, b, c = a) => [[a(), -.66, .1, -.3, .3, 1], [b(), .66, .02, .2, .3, 1], [c(), .9, .24, -1.8, .27, 1], [b(), -.93, .2, -1.6, .24, 0], [a(), .84, -.36, .5, .18, 0], [c(), -.86, -.34, .6, .18, 0], [cube(), -.4, .52, -.8, .1, 1], [cube(), .42, .4, .5, .08, 1]];
const orange = () => slice(false, "orange"), lemon = () => slice(false);
Object.assign(PIECES, {
  // splashes like the logo's, in the opening's flavors, flying out from both sides of the ice
  logo: () => [[0x20a9f4, 2.72, .3, 1], [0xe8263b, 2.32, .34, 1], [0xffaa00, 1.98, .24, 1], [0xe8263b, .42, .3, 1], [0xffaa00, .8, .34, 1], [0x20a9f4, 1.14, .24, 1]].map(([color, way, size, phone]) => [drop(color), Math.cos(way) * 1.82, .42 + Math.sin(way) * 1.28, -.5, size, phone, { turn: way + Math.PI / 2 }]),
  "mango-tango": () => around(mango, mango),
  "orange-burst": () => around(orange, orange),
  "strawberry-splash": () => around(strawberry, strawberry),
  "blue-lagoon": () => around(blueberries, blueberries),
  "tigers-blood": () => around(strawberry, coconut),
  "tropic-thunder": () => around(passionfruit, mango),
  "pina-colada": () => around(pineapple, coconut),
  melonade: () => around(melon, lemon),
  tower: () => [[cube(), -.95, .74, -1, .15, 1], [cube(), .1, .62, -1.6, .13, 0], [cube(), .9, -.5, -.6, .17, 1], [cube(), -.9, -.42, .3, .2, 0], [cube(), .86, .56, -1.4, .15, 1]],
  build: () => [[cube(), -1.75, .9, -.8, .15, 0, { turn: .3 }], [cube(), 1.7, .2, -.6, .12, 0, { turn: -.4 }], [cube(), -1.7, -1, .3, .19, 0, { turn: .7 }]]
});
Treats.fruit = { mango, strawberry, blueberries, coconut, passionfruit, pineapple, melon, orange, lemon, drop };
})();
