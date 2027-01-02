/* Snow Bar's snow cone in 3D, modeled on the shop's logo. Uses the tools shared by treats.js. */
(() => {
if (!window.Treats || !window.THREE) return;
const sound = name => { if (window.Sound) Sound.play(name); };
const { clamp, mix, smooth, calm, linear, seeded, picture, NOISE_GLSL, clear } = Treats.kit;

/* ---------- the ice ---------- */
// The rim of the cup is height 0. Ice rises to TOP above it; below it, each cup has its own depth.
const TOP = 1.46, WIDE = 1.17, SLOTS = 10, DENTS = 5;
const CUPS = {
  small: { deep: 1.72, rim: 1.13, foot: .8 },                                                     // white paper
  large: { deep: 2.3, rim: 1.13, foot: .92 }                                                      // clear plastic
};
const hash = (x, y, z) => { const s = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453; return s - Math.floor(s); };
const noise = (x, y, z) => {
  const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z), s = t => t * t * (3 - 2 * t), u = s(x - i), v = s(y - j), w = s(z - k), h = (a, b, c) => hash(i + a, j + b, k + c);
  return mix(mix(mix(h(0, 0, 0), h(1, 0, 0), u), mix(h(0, 1, 0), h(1, 1, 0), u), v), mix(mix(h(0, 0, 1), h(1, 0, 1), u), mix(h(0, 1, 1), h(1, 1, 1), u), v), w);
};
// Soft round clumps, like the ones in the logo, scattered evenly over the mound.
const clumps = (() => {
  const random = seeded(2024), list = [];
  for (let n = 0; n < 52; n++) { const t = (n + .5) / 52, a = n * 2.39996 + (random() - .5) * .5, c = 1 - t * 1.12, s = Math.sqrt(Math.max(0, 1 - c * c)); list.push([Math.cos(a) * s, c, Math.sin(a) * s, .31 + random() * .1, .8 + random() * .4]); }
  return list;
})();
// A point on the ice, `down` from the peak (0) to just inside the rim (1), at angle `a`.
function iceAt(down, a, lift = 0) {
  const t = down * 1.72, s = Math.sin(t), c = Math.cos(t), x = s * Math.cos(a), z = s * Math.sin(a); let puff = 0;
  for (const [cx, cy, cz, r, tall] of clumps) { const d = Math.hypot(x - cx, c - cy, z - cz) / r; if (d < 1) puff = Math.max(puff, Math.sqrt(1 - d * d) * tall); }
  const rough = puff * .15 + (noise(x * 2.1 + 5, c * 2.1, z * 2.1) - .5) * .1 + (noise(x * 13, c * 13 + 3, z * 13) - .5) * .03;
  const r = 1 + (rough - .11) * (1 - smooth(.88, 1, down) * .8) + lift, wide = WIDE * (.92 + .08 * smooth(0, 1, down)) * (1 - .1 * smooth(.8, 1, down));      // tucked in where it meets the cup
  return [x * wide * r, c * TOP * (c < 0 ? .7 : 1) * r, z * wide * r, puff];
}
function moundGeometry(round, tall) {
  const position = [], puffs = [], index = [];
  for (let j = 0; j <= tall; j++) for (let i = 0; i <= round; i++) { const p = iceAt(Math.max(j / tall, .004), (i % round) / round * Math.PI * 2); position.push(p[0], p[1], p[2]); puffs.push(p[3]); }
  for (let j = 0; j < tall; j++) for (let i = 0; i < round; i++) { const a = j * (round + 1) + i, b = a + 1, c = a + round + 1, d = c + 1; index.push(a, b, c, b, d, c); }
  const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(position, 3)); g.setAttribute("puff", new THREE.Float32BufferAttribute(puffs, 1)); g.setIndex(index); g.computeVertexNormals();
  const n = g.getAttribute("normal"); for (let j = 0; j <= tall; j++) { const a = j * (round + 1), b = a + round; n.setXYZ(b, n.getX(a), n.getY(a), n.getZ(a)); }
  return g;
}
// One flake of shaved ice: a thin, uneven chip.
function flakeGeometry() {
  const p = [[1, 0, .1], [-.35, .8, -.1], [-.75, -.6, .12], [.05, .02, .42]], faces = [[0, 1, 3], [1, 2, 3], [2, 0, 3], [0, 2, 1]], position = [];
  for (const f of faces) for (const n of f) position.push(...p[n]);
  const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(position, 3)); g.computeVertexNormals(); return g;
}

/* ---------- syrup and sauce ---------- */
// The page holds one snow cone, so the ice, the flakes and the sauces all read the same syrups.
const wet = {
  hues: { value: Array.from({ length: SLOTS }, () => new THREE.Color()) }, pours: { value: Array.from({ length: SLOTS }, () => new THREE.Vector2()) },       // pours: how much of each syrup, and how far down it has run
  tops: { value: Array.from({ length: 3 }, () => new THREE.Vector3(-9, 0, 0)) }, tints: { value: Array.from({ length: 3 }, () => new THREE.Color()) }, parts: { value: new THREE.Vector3() },     // tops: how low each sauce is, how long its drips are, and where they fall; parts: how much room each one takes
  dents: { value: Array.from({ length: DENTS }, () => new THREE.Vector4(0, 9, 0, 0)) }, heap: { value: 1 }, deep: { value: CUPS.small.deep }
};
const WET_GLSL = `
uniform vec3 hues[${SLOTS}],tops[3],tints[3],parts;uniform vec2 pours[${SLOTS}];uniform vec4 dents[${DENTS}];uniform float heap,deep;
${NOISE_GLSL}
// how far syrup has to run from the peak to get here: 0 at the peak, 1 at the rim, more inside the cup
float runTo(vec3 p){return p.y>0.?sqrt(max(0.,1.-p.y/${TOP}))*1.:1.-p.y*.8;}
// syrups lie side by side around the cone, blending where they touch; a gives how soaked the ice is
vec4 syrupAt(vec3 p){
  float h=runTo(p),turn=atan(p.x,p.z+1e-5)/3.14159265+.5+(grain(p*2.6+3.)-.5)*.13+(grain(p*9.)-.5)*.05;
  float finger=.2*(grain(vec3(turn*17.,h*1.1,2.))-.5)+.08*(grain(p*11.)-.5),amount[${SLOTS}],sum=0.;
  for(int i=0;i<${SLOTS};i++){amount[i]=pours[i].x*(1.-smoothstep(-.09,.03,h-pours[i].y+finger));sum+=amount[i];}
  if(sum<.001)return vec4(1.,1.,1.,0.);
  vec3 color=vec3(0.);float all=0.,at=0.;
  for(int i=0;i<${SLOTS};i++){
    float half_=amount[i]/sum*.5;if(half_<=0.)continue;
    float off=abs(fract(turn-(at+half_)+.5)-.5)-half_,k=1.-smoothstep(-.035,.035,off);color+=hues[i]*k;all+=k;at+=half_*2.;
  }
  return vec4(color/max(all,.001),min(1.,sum));
}
// 1 deep in a spoonful, 0 outside it; way points out of the hollow
float hollowAt(vec3 p,out vec3 way){
  float deepest=0.;way=vec3(0.,1.,0.);
  for(int i=0;i<${DENTS};i++){if(dents[i].w<=0.)continue;vec3 v=dents[i].xyz-p;float in_=1.-smoothstep(.55,.95,length(v)/dents[i].w);if(in_>deepest){deepest=in_;way=normalize(v+normalize(dents[i].xyz)*dents[i].w*.45);}}
  return deepest;
}
float lineAt(vec3 p,vec3 top){float a=atan(p.z,p.x)+top.z,d=.5+.5*sin(a*9.+1.7*sin(a*2.+.6)),e=.5+.5*sin(a*4.+2.1);return top.x+top.y*d*d*(.1+.9*e*e)+.035*sin(a*3.+.8);}
// Sauces share the ice side by side and swirl where they meet, so none covers another.
// rgb is the color here; a is how far inside the sauce this point is, below 0 where it hasn't reached.
vec4 sauceAt(vec3 p){
  float sum=parts.x+parts.y+parts.z;if(sum<.001)return vec4(0.,0.,0.,-9.);
  float h=runTo(p),turn=atan(p.x,p.z+1e-5)/3.14159265+.5+h*.2+.045*sin(h*9.)+(grain(p*3.1+8.)-.5)*.2+(grain(p*10.)-.5)*.07,at=0.,all=0.,up=0.;vec3 color=vec3(0.);
  for(int i=0;i<3;i++){
    float room=i==0?parts.x:i==1?parts.y:parts.z,half_=room/sum*.5;if(half_<=0.)continue;
    float off=abs(fract(turn-(at+half_)+.5)-.5)-half_,k=1.-smoothstep(-.05,.05,off);color+=tints[i]*k;up+=(lineAt(p,tops[i])-h)*k;all+=k;at+=half_*2.;
  }
  return vec4(color/max(all,.001),up/max(all,.001));
}
// only a thin coat stays on the surface; the rest melts in
float coatAt(vec3 p){float up=sauceAt(p).a;return up<=0.?0.:smoothstep(.02,.34,up)*.02+smoothstep(0.,.05,up)*.004;}
vec3 iceColor(vec3 p,float pale){
  vec3 way;float hollow=hollowAt(p,way);pale+=hollow*(.1+.32*grain(p*19.));
  vec4 s=syrupAt(p);float h=runTo(p),soft=grain(p*5.+11.)*.6+grain(p*17.)*.4;
  float soaked=s.a*clamp(.93+.24*soft-pale,0.,1.);                                                  // some ice never quite soaks through
  vec3 deepHue=s.rgb*mix(vec3(1.),s.rgb*.6+.4,.22+.28*smoothstep(.5,1.2,h)),color=mix(vec3(.86,.945,1.),deepHue,soaked);                        // syrup pools and darkens on its way down
  vec4 t=sauceAt(p);if(t.a>-1.)color=mix(color,t.rgb*(.9+.3*soft),smoothstep(-.24,.16,t.a+(soft-.5)*.3)*clamp(.94-pale*.6,0.,1.));                 // sauce seeps in ahead of itself
  return color*(1.-.24*hollow);
}
// spoonfuls push the ice aside; heap lets the whole mound rise out of the cup
vec3 settle(vec3 p){
  for(int i=0;i<${DENTS};i++){if(dents[i].w<=0.)continue;float w=dents[i].w,l=length(p-dents[i].xyz)/w*(.9+.2*grain(p*7.));if(l<1.)p-=normalize(dents[i].xyz+vec3(0.,.3,0.))*(1.-l*l)*w*.8;}
  p.xz*=mix(.62,1.,heap)*smoothstep(0.,.06,heap);p.y=p.y*mix(.25,1.,heap)-(1.-heap)*deep*.92;return p;
}
`;
const share = s => { for (const k in wet) s.uniforms[k] = wet[k]; };
// Crushed ice lets light through, so it glows a little with its own color.
const icy = (m, inCup) => {
  m.onBeforeCompile = s => {
    share(s);
    s.vertexShader = "attribute float puff;varying float vPuff;varying vec3 vAt;varying vec3 vOut;\n" + WET_GLSL + s.vertexShader.replace("#include <begin_vertex>", `#include <begin_vertex>
      vPuff=${inCup ? "1." : "puff"};vAt=position;vOut=normal;${inCup ? "" : "vec3 away;float hollow=hollowAt(position,away);vOut=normalize(mix(normal,away,hollow*.8));vNormal=normalize(normalMatrix*vOut);transformed=settle(position);"}`);
    s.fragmentShader = "varying float vPuff;varying vec3 vAt;varying vec3 vOut;uniform mat4 modelViewMatrix;\n" + WET_GLSL + "float rough3(vec3 p){return grain(p*19.)*.6+grain(p*43.)*.4;}\n" + s.fragmentShader
      .replace("#include <map_fragment>", "float pit=rough3(vAt);diffuseColor.rgb=iceColor(vAt,.05)*mix(.62,1.05,smoothstep(.2,.75,pit))*mix(.6,1.,smoothstep(.1,.75,vPuff));")
      .replace("#include <normal_fragment_begin>", `#include <normal_fragment_begin>
        {vec2 e=vec2(.012,0.);vec3 up=vec3(rough3(vAt+e.xyy)-pit,rough3(vAt+e.yxy)-pit,rough3(vAt+e.yyx)-pit)/e.x*.045,n=normalize(vOut);
        normal=normalize(normal-mat3(modelViewMatrix)*(up-n*dot(up,n))/length(modelViewMatrix[0].xyz));geometryNormal=normal;}`)
      .replace("#include <emissivemap_fragment>", "totalEmissiveRadiance+=diffuseColor.rgb*.34;");
  };
  m.customProgramCacheKey = () => "ice" + !!inCup;                                                     // three.js would otherwise give the cup the heap's shader
  return m;
};

/* ---------- the paper cup, shared with the Snow Stack tower ---------- */
const wall = (cup, y) => mix(cup.rim, cup.foot, -y / cup.deep), logoOn = (art, cup, y, size, stand) => {
  const map = new THREE.CanvasTexture(sticker(art)); map.encoding = THREE.sRGBEncoding; map.anisotropy = 8;
  const high = size, wide = size / wall(cup, y), g = new THREE.CylinderGeometry(wall(cup, y + high / 2) + stand, wall(cup, y - high / 2) + stand, high, 40, 1, true, -wide / 2, wide); g.translate(0, y, 0);
  return new THREE.Mesh(g, new THREE.MeshStandardMaterial({ map, transparent: true, roughness: .45, envMapIntensity: .1, emissive: 0xffffff, emissiveMap: map, emissiveIntensity: .52, depthWrite: false }));
};
const lathe = (points, material, few) => new THREE.Mesh(new THREE.LatheGeometry(points.map(p => new THREE.Vector2(...p)), few ? 64 : 96), material);
function paperCup(art, few) {
  const cup = CUPS.small, g = new THREE.Group(), white = new THREE.MeshStandardMaterial({ color: linear(0xffffff), roughness: .5, envMapIntensity: .42, emissive: linear(0xdcefff), emissiveIntensity: .2, side: THREE.DoubleSide }), blue = new THREE.MeshStandardMaterial({ color: linear(0x20a9f4), roughness: .32, envMapIntensity: .5, emissive: linear(0x20a9f4), emissiveIntensity: .25 });
  g.add(lathe([[cup.foot - .05, -cup.deep + .07], [cup.foot, -cup.deep], [wall(cup, -cup.deep + .17), -cup.deep + .17], [cup.rim, 0]], white, few));
  g.add(lathe([[.001, -cup.deep + .06], [cup.foot - .02, -cup.deep + .06]], white, few));
  const band = lathe([[cup.foot + .008, -cup.deep - .004], [wall(cup, -cup.deep + .15) + .008, -cup.deep + .15]], blue, few); g.add(band);
  const lip = new THREE.Mesh(new THREE.TorusGeometry(cup.rim + .035, .075, 16, 96), blue); lip.rotation.x = Math.PI / 2; lip.position.y = -.01; g.add(lip);
  g.add(logoOn(art, cup, -.82, 1.12, .006)); return g;
}

/* ---------- the whole cone ---------- */
async function makeCone(few) {
  const art = await picture("assets/logo.jpg"), group = new THREE.Group(), cups = {}, random = seeded(77), o = new THREE.Object3D(), up = new THREE.Vector3(0, 0, 1), way = new THREE.Vector3();
  const mound = moundGeometry(few ? 120 : 200, few ? 56 : 92), ice = new THREE.Mesh(mound, icy(new THREE.MeshStandardMaterial({ roughness: .62, envMapIntensity: .42 }))); group.add(ice);

  // thousands of flakes, each taking the color of the syrup where it sits
  const flakeMaterial = inCup => {
    const m = new THREE.MeshStandardMaterial({ roughness: .34, envMapIntensity: .4 });
    m.onBeforeCompile = s => {
      share(s);
      s.vertexShader = "attribute float puff;varying vec3 vIce;varying float vSunk;\n" + WET_GLSL + s.vertexShader.replace("#include <begin_vertex>", `#include <begin_vertex>
        vec3 seat=(instanceMatrix*vec4(0.,0.,0.,1.)).xyz;float luck=dice(seat*91.);
        vIce=iceColor(seat,luck>.9?.45:luck*.06)*(.84+.3*dice(seat*57.+4.))*mix(.62,1.,smoothstep(.1,.75,puff));${inCup ? "vSunk=0.;" : `vSunk=smoothstep(.08,.5,sauceAt(seat).a);
        transformed*=1.-.62*vSunk;vec3 away;float hollow=hollowAt(seat,away);vNormal=normalize(mix(vNormal,normalMatrix*away,hollow*.55));vec4 moved=vec4(settle(seat)-seat,0.);`}`)
        .replace("#include <project_vertex>", `vec4 mvPosition=vec4(transformed,1.);mvPosition=instanceMatrix*mvPosition${inCup ? "" : "+moved"};mvPosition=modelViewMatrix*mvPosition;gl_Position=projectionMatrix*mvPosition;`);
      s.fragmentShader = "varying vec3 vIce;varying float vSunk;\n" + s.fragmentShader.replace("#include <map_fragment>", "diffuseColor.rgb=vIce;").replace("#include <emissivemap_fragment>", "totalEmissiveRadiance+=diffuseColor.rgb*.36;");
    };
    m.customProgramCacheKey = () => "flake" + !!inCup; return m;
  };
  const chip = flakeGeometry(), flakes = (count, place, material, into) => {
    const own = chip.clone(), puffs = new Float32Array(count), mesh = new THREE.InstancedMesh(own, material, count); mesh.frustumCulled = false;
    for (let n = 0; n < count; n++) {
      const [at, out] = place(), size = .013 + Math.pow(random(), 2.4) * .026; puffs[n] = at.length > 3 ? at[3] : 1; o.position.set(at[0], at[1], at[2]); o.quaternion.setFromUnitVectors(up, way.set(...out).normalize());
      o.rotateX((random() - .5) * 1.1); o.rotateY((random() - .5) * 1.1); o.rotateZ(random() * 6.3); o.scale.set(size * (.8 + random() * .7), size * (.8 + random() * .5), size * (.7 + random() * .8)); o.updateMatrix(); mesh.setMatrixAt(n, o.matrix);
    }
    own.setAttribute("puff", new THREE.InstancedBufferAttribute(puffs, 1)); into.add(mesh); return mesh;
  };
  flakes(few ? 6500 : 14000, () => {
    const down = Math.acos(1 - random() * 1.13) / 1.72, a = random() * Math.PI * 2, at = iceAt(clamp(down, .004, 1), a, random() * .008);
    return [at, [at[0], at[1] * .7, at[2]]];
  }, flakeMaterial(false), group);

  // sauces: a second skin that swells out of the ice wherever they have run
  const glaze = new THREE.MeshStandardMaterial({ roughness: .2, envMapIntensity: .6, transparent: true, depthWrite: false });
  glaze.onBeforeCompile = s => {
    share(s);
    s.vertexShader = "varying vec3 vAt;varying vec3 vOut;\n" + WET_GLSL + s.vertexShader.replace("#include <begin_vertex>", "#include <begin_vertex>\nvAt=position;vOut=normal;transformed=settle(position+normal*coatAt(position));");
    s.fragmentShader = "varying vec3 vAt;varying vec3 vOut;uniform mat4 modelViewMatrix;\n" + WET_GLSL + "float thick(vec3 p){return coatAt(p)+.016*grain(p*9.)+.007*grain(p*24.);}\n" + s.fragmentShader
      .replace("#include <map_fragment>", "vec4 here=sauceAt(vAt);float melt=smoothstep(.0,.3,here.a-.22*grain(vAt*13.))*(.62+.3*grain(vAt*7.));if(melt<.02)discard;diffuseColor.rgb=here.rgb;diffuseColor.a=melt;")
      .replace("#include <normal_fragment_begin>", `#include <normal_fragment_begin>
        {vec2 e=vec2(.01,0.);float h=thick(vAt);vec3 up=vec3(thick(vAt+e.xyy)-h,thick(vAt+e.yxy)-h,thick(vAt+e.yyx)-h)/e.x,n=normalize(vOut);
        normal=normalize(normal-mat3(modelViewMatrix)*(up-n*dot(up,n))*.9/length(modelViewMatrix[0].xyz));geometryNormal=normal;}`)
      .replace("#include <emissivemap_fragment>", "totalEmissiveRadiance+=diffuseColor.rgb*.14;");
  };
  const sauce = new THREE.Mesh(mound, glaze); sauce.visible = false; sauce.userData.later = true; group.add(sauce);

  /* the two cups */
  const plastic = [];      // clear, so it must not mirror the blue lamps
  { const g = cups.small = paperCup(art, few); group.add(g); }
  {
    const cup = CUPS.large, g = cups.large = Object.assign(new THREE.Group(), { userData: { later: true } }), glass = (edge, base) => { const m = clear(edge, base); plastic.push(m); return m; }, order = (m, n) => { m.renderOrder = n; g.add(m); return m; }, inside = y => wall(cup, y) - .05;
    const packed = new THREE.CylinderGeometry(inside(0), inside(-cup.deep + .05), cup.deep - .05, 96, 24, false); packed.translate(0, -cup.deep / 2 - .025, 0); g.add(new THREE.Mesh(packed, icy(new THREE.MeshStandardMaterial({ roughness: .5, envMapIntensity: .4 }), true)));
    flakes(few ? 3000 : 6000, () => { const y = -.03 - random() * (cup.deep - .12), a = random() * Math.PI * 2, r = inside(y) + .002; return [[Math.cos(a) * r, y, Math.sin(a) * r], [Math.cos(a), 0, Math.sin(a)]]; }, flakeMaterial(true), g);
    const skin = [[wall(cup, -cup.deep), -cup.deep], [cup.rim, .04]];
    order(lathe(skin, glass(.6, .03), few), 3); order(logoOn(art, cup, -1.12, 1.3, .006), 4);
    const ring = (y, out, thick, edge, base) => { const m = order(new THREE.Mesh(new THREE.TorusGeometry(wall(cup, y) + out, thick, 10, 80), glass(edge, base)), 5); m.rotation.x = Math.PI / 2; m.position.y = y; };
    ring(.03, .035, .045, .6, .34); ring(-.24, .004, .009, .4, .2); ring(-2.02, .004, .009, .4, .2); ring(-cup.deep + .02, -.01, .03, .6, .26); group.add(g);
  }

  /* what is on it */
  const syrups = [], sauces = {}, dents = []; let large = false, squash = 0, squashSpeed = 0;
  const reach = () => large ? 1 + CUPS.large.deep * .8 + .15 : 1.25;
  const api = {
    group, syrups, sauces, plastic,
    // Pour a syrup on. `share` is how much room it takes next to the others.
    syrup(id, hex, share = 1, quiet) {
      let s = syrups.find(x => x.id === id); if (s) { s.want = share; s.leaving = false; s.stay = 0; s.hue = linear(hex); return s; }
      s = { id, hex, color: linear(hex), hue: linear(hex), want: share, amount: 0, run: calm ? 9 : 0, wait: calm ? 0 : .42 }; syrups.push(s); if (!quiet) sound("squirt"); return s;
    },
    // No pouring: everything is soaked in already.
    soak() { for (let n = syrups.length - 1; n >= 0; n--) { const s = syrups[n]; if (s.leaving) syrups.splice(n, 1); else Object.assign(s, { amount: s.want, run: reach(), wait: 0 }); } },
    // Wash a syrup off, now or once the next one has run over it.
    rinse(id, after = 0) { const s = syrups.find(x => x.id === id); if (!s) return; if (s.leaving) { s.stay = Math.min(s.stay, .25); return; } s.leaving = true; s.stay = calm ? 0 : after; s.want = Math.min(1, s.want); },
    sauce(id, hex, quiet) { if (sauces[id] && !sauces[id].leaving) return; sauces[id] = { color: linear(hex), flow: calm ? 9 : -.4, part: calm ? 1 : 0, leaving: false, phase: id.length * 1.7 }; if (!quiet) sound("sauce"); },
    wipe(id) { if (sauces[id]) sauces[id].leaving = true; },
    size(big, quiet) { if (big === large && cups.large.visible !== cups.small.visible) return; large = big; cups.large.visible = big; cups.small.visible = !big; wet.deep.value = CUPS[big ? "large" : "small"].deep; if (!quiet) { sound("pop"); if (!calm) squashSpeed = -3.4; } },
    get large() { return large; }, get deep() { return CUPS[large ? "large" : "small"].deep; },
    heap: v => { wet.heap.value = v; },
    squish() { if (!calm) squashSpeed = -2.6; },
    // Take a spoonful where the ice was hit. It fills back in after a while.
    spoon(at) { const d = { at: at.clone(), age: 0, size: .4 + Math.random() * .08 }; dents.push(d); sound("scoop"); if (dents.length > DENTS) dents.shift(); squashSpeed -= 1.1; },
    peak: () => new THREE.Vector3(0, iceAt(.004, 0)[1], 0).setY((iceAt(.004, 0)[1]) * mix(.25, 1, wet.heap.value) - (1 - wet.heap.value) * wet.deep.value * .92),
    step(time, dt) {
      for (let n = syrups.length - 1; n >= 0; n--) {
        const s = syrups[n]; if (s.wait > 0) { s.wait -= dt; continue; }
        if (s.stay > 0) s.stay -= dt; else if (s.leaving) s.want = 0;
        s.amount = calm ? s.want : mix(s.amount, s.want, 1 - Math.pow(s.leaving && !(s.stay > 0) ? .86 : .945, dt * 60)); s.run = Math.min(reach(), s.run + dt * (.35 + s.run * .75)); s.color.lerp(s.hue, calm ? 1 : 1 - Math.pow(.96, dt * 60)); if (s.leaving && s.amount < .004) syrups.splice(n, 1);
      }
      for (let n = 0; n < SLOTS; n++) { const s = syrups[n]; wet.pours.value[n].set(s ? s.amount : 0, s && s.wait <= 0 ? s.run : 0); if (s) wet.hues.value[n].copy(s.color); }
      let shown = 0;
      Object.keys(sauces).slice(0, 3).forEach((id, n) => {
        const s = sauces[id], low = .5, long = .5; if (s.leaving) { s.gone = (s.gone || 0) + dt * (calm ? 99 : 1.6); if (s.gone > 1) { delete sauces[id]; wet.tops.value[n].x = -9; return; } } else s.flow += dt;
        const a = smooth(0, 1.3, s.flow), b = 1 - Math.pow(1 - clamp((s.flow - .5) / 3.6, 0, 1), 2.4), left = 1 - (s.gone || 0); shown++;
        wet.tops.value[n].set(s.flow < 0 ? -9 : mix(-.15, low, a * left), long * b * left, s.phase); wet.tints.value[n].copy(s.color); s.part = s.leaving ? s.part * Math.pow(.93, dt * 60) : s.flow < 0 ? 0 : mix(s.part, 1, 1 - Math.pow(.95, dt * 60)); wet.parts.value.setComponent(n, s.part);
      });
      for (let n = Object.keys(sauces).length; n < 3; n++) { wet.tops.value[n].x = -9; wet.parts.value.setComponent(n, 0); }
      sauce.visible = shown > 0;
      for (let n = 0; n < DENTS; n++) { const d = dents[n], v = wet.dents.value[n]; if (!d) { v.w = 0; continue; } d.age += dt; const w = d.size * (1 - Math.pow(1 - clamp(d.age / .12, 0, 1), 3)) * (1 - smooth(4, 6, d.age)); v.set(d.at.x, d.at.y, d.at.z, w); if (d.age > 6) { dents.splice(n, 1); n--; } }
      squashSpeed += (-squash * 210 - squashSpeed * 9) * dt; squash += squashSpeed * dt; group.scale.set(1 - squash * .5, 1 + squash, 1 - squash * .5);
    }
  };
  api.size(false, true); return api;
}
// The round logo, cut out of its white square.
let badge = null;
function sticker(art) {
  if (badge) return badge; badge = document.createElement("canvas"); badge.width = badge.height = 512; const g = badge.getContext("2d");
  g.imageSmoothingQuality = "high"; g.beginPath(); g.arc(256, 256, 252, 0, 7); g.clip(); g.drawImage(art, -8, -8, 528, 528); return badge;
}

window.Cone = { makeCone, paperCup, noise, flakeGeometry, iceAt, CUPS, TOP, wet };
})();
