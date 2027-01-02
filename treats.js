/* Snow Bar's popsicles and lemonades in 3D, modeled on the shop's posters. */
(() => {
const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), mix = (a, b, t) => a + (b - a) * t;
const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
const linear = hex => new THREE.Color(hex).convertSRGBToLinear();
function seeded(seed) { return () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; }; }
const picture = src => new Promise((done, fail) => { const i = new Image(); i.onload = () => done(i); i.onerror = fail; i.src = src; });

// sounds.js makes the sounds; without it everything still works, silently.
const sound = name => { if (window.Sound) Sound.play(name); };

// Soft random texture, used by every shader here.
// Eight corners of noise at once: four to a vector, which is quicker to draw and much quicker for a browser to get ready.
const NOISE_GLSL = `float dice(vec3 p){p=fract(p*.1031);p+=dot(p,p.zyx+31.32);return fract((p.x+p.y)*p.z);}
vec4 dice4(vec4 x,vec4 y,vec4 z){x=fract(x*.1031);y=fract(y*.1031);z=fract(z*.1031);vec4 d=x*(z+31.32)+y*(y+31.32)+z*(x+31.32);return fract((x+y+2.*d)*(z+d));}
float grain(vec3 p){vec3 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);vec4 x=i.x+vec4(0.,1.,0.,1.),y=i.y+vec4(0.,0.,1.,1.);
  vec4 a=mix(dice4(x,y,vec4(i.z)),dice4(x,y,vec4(i.z+1.)),f.z);vec2 b=mix(a.xz,a.yw,f.x);return mix(b.x,b.y,f.y);}`;

/* ---------- the popsicle's shape ---------- */
// One formula describes the molded ice: below zero is inside. The same formula runs in the shaders,
// so shading, bites and sauce always agree with the surface.
const BODY = { w: .62, h: 1.2, d: .36, edge: .17, top: .4, bottom: .14, groove: .34 };
function bodyAt(x, y, z) {
  const r = y > 0 ? BODY.top : BODY.bottom, qx = Math.abs(x) - BODY.w + r, qy = Math.abs(y) - BODY.h + r;
  const flat = Math.min(Math.max(qx, qy), 0) + Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) - r;
  const g = (Math.abs(x) - BODY.groove) / .075, depth = BODY.d - .05 * Math.exp(-g * g) * (1 - smooth(.72, 1.12, y));
  const a = flat + BODY.edge, b = Math.abs(z) - depth + BODY.edge;
  return Math.min(Math.max(a, b), 0) + Math.hypot(Math.max(a, 0), Math.max(b, 0)) - BODY.edge;
}
const BODY_GLSL = `
float bodyAt(vec3 p){
  float r=p.y>0.?${BODY.top}:${BODY.bottom};vec2 q=abs(p.xy)-vec2(${BODY.w},${BODY.h})+r;
  float flat2=min(max(q.x,q.y),0.)+length(max(q,0.))-r;
  float g=(abs(p.x)-${BODY.groove})/.075,depth=${BODY.d}-.05*exp(-g*g)*(1.-smoothstep(.72,1.12,p.y));
  vec2 w=vec2(flat2,abs(p.z)-depth)+${BODY.edge};
  return min(max(w.x,w.y),0.)+length(max(w,0.))-${BODY.edge};
}
`;
function normalAt(x, y, z) {
  const e = .004, n = [bodyAt(x + e, y, z) - bodyAt(x - e, y, z), bodyAt(x, y + e, z) - bodyAt(x, y - e, z), bodyAt(x, y, z + e) - bodyAt(x, y, z - e)];
  const l = Math.hypot(...n) || 1; return n.map(v => v / l);
}
async function bodyGeometry(segments) {
  const half = [BODY.w, BODY.h, BODY.d], core = [.24, .8, .03], position = [], normal = [], index = [], rest = makeRest();
  for (let face = 0; face < 6; face++) {
    const axis = face >> 1, sign = face % 2 ? 1 : -1, u = (axis + 1) % 3, v = (axis + 2) % 3, start = position.length / 3;
    for (let j = 0; j <= segments; j++) { if (rest.due()) await rest(); for (let i = 0; i <= segments; i++) {
      const p = [0, 0, 0]; p[axis] = sign * half[axis]; p[u] = (i / segments * 2 - 1) * half[u]; p[v] = (j / segments * 2 - 1) * half[v];
      const c = p.map((value, k) => clamp(value, -core[k], core[k])), way = p.map((value, k) => value - c[k]), l = Math.hypot(...way);
      let near = 0, far = 1.6;
      for (let n = 0; n < 24; n++) { const t = (near + far) / 2, q = c.map((value, k) => value + way[k] / l * t); if (bodyAt(...q) < 0) near = t; else far = t; }
      const q = c.map((value, k) => value + way[k] / l * near);
      position.push(...q); normal.push(...normalAt(...q));
    } }
    for (let j = 0; j < segments; j++) for (let i = 0; i < segments; i++) {
      const a = start + j * (segments + 1) + i, b = a + 1, c = a + segments + 1, d = c + 1;
      index.push(...(sign > 0 ? [a, b, d, a, d, c] : [a, d, b, a, c, d]));
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(position, 3)); g.setAttribute("normal", new THREE.Float32BufferAttribute(normal, 3));
  g.setIndex(index); return g;
}
// Evenly spread random points on a mesh.
function scatter(geometry, random) {
  const p = geometry.getAttribute("position").array, index = geometry.index.array, areas = [];
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(); let area = 0;
  for (let t = 0; t < index.length; t += 3) { a.fromArray(p, index[t] * 3); b.fromArray(p, index[t + 1] * 3); c.fromArray(p, index[t + 2] * 3); area += b.sub(a).cross(c.sub(a)).length() / 2; areas.push(area); }
  return () => {
    const pick = random() * area; let low = 0, high = areas.length - 1;
    while (low < high) { const mid = (low + high) >> 1; if (areas[mid] < pick) low = mid + 1; else high = mid; }
    const r = Math.sqrt(random()), s = random(), k = [1 - r, r * (1 - s), r * s], at = [0, 0, 0];
    for (let n = 0; n < 3; n++) { const v = index[low * 3 + n]; for (let i = 0; i < 3; i++) at[i] += p[v * 3 + i] * k[n]; }
    return at;
  };
}
// A broken crumb: a lumpy pebble with flat, uneven faces.
function crumbGeometry(detail, seed) {
  const g = new THREE.IcosahedronGeometry(1, detail), p = g.getAttribute("position"), v = new THREE.Vector3(), hash = n => { const s = Math.sin(n) * 43758.5453; return s - Math.floor(s); };
  for (let n = 0; n < p.count; n++) {
    v.fromBufferAttribute(p, n);
    const key = Math.round(v.x * 50) * 12.98 + Math.round(v.y * 50) * 78.23 + Math.round(v.z * 50) * 37.71 + seed;      // shared corners move together
    v.multiplyScalar(.68 + hash(key) * .55); p.setXYZ(n, v.x, v.y, v.z);
  }
  g.computeVertexNormals(); return g;
}

/* ---------- bites and sauce ---------- */
// Only one popsicle shows at a time, so every material reads the same set of bites and the same sauce.
const BITES = 6, FULL = .34, RUN = 1.05;
const cut = {
  bites: { value: Array.from({ length: BITES }, () => new THREE.Vector4(0, 0, 0, 0)) }, ways: { value: Array.from({ length: BITES }, () => new THREE.Vector3(0, 0, -1)) },
  eye: { value: new THREE.Vector3() }, pour: { value: new THREE.Vector3(9, 0, 0) },                                  // pour: how low the sauce is, how long its drips are, and if an older sauce lies under it
  sauce: { value: new THREE.Color() }, under: { value: new THREE.Color() },
  old: { value: new THREE.Vector3(0, 0, FULL) }                                                                    // how many bites the sauce has run into, the same for the older sauce, and how low that one is
};
const CUT_GLSL = `
uniform vec4 bites[${BITES}];uniform vec3 ways[${BITES}];uniform vec3 pour,sauce,under,old;
${NOISE_GLSL}
float nearBite(vec3 p){float d=9.;for(int i=0;i<${BITES};i++){if(bites[i].w<=0.)break;d=min(d,length((p-bites[i].xyz)*vec3(1.,1.,.55))-bites[i].w-.04);}return d;}
// how far the nearest bite is, and which one it is
vec2 cutAt(vec3 p){
  float d=9.,which=9.;
  for(int i=0;i<${BITES};i++){
    if(bites[i].w<=0.)break;
    vec3 v=p-bites[i].xyz;v.z*=.55;float off=length(v)-bites[i].w;if(off>.1){if(off-.05<d){d=off-.05;which=float(i);}continue;}
    vec3 a=ways[i],s=normalize(cross(a,abs(a.y)<.9?vec3(0.,1.,0.):vec3(1.,0.,0.))),t=cross(a,s);
    vec2 q=vec2(dot(v,s),dot(v,t));
    off-=.085*abs(sin(atan(q.y,q.x+1e-5)*4.5))*min(length(q),.6);if(off<d){d=off;which=float(i);}      // the wavy edge teeth leave
  }
  return vec2(d,which);
}
float biteAt(vec3 p){return cutAt(p).x;}
float lineAt(vec3 p,float low,float run){
  float a=atan(p.z*1.7,p.x),d=.5+.5*sin(a*13.+1.9*sin(a*2.+.6)),e=.5+.5*sin(a*5.+2.1);
  return low-run*d*d*(.12+.88*e*e)-.05*sin(a*4.+.8);
}
float coat(vec3 p,float low,float run){
  float up=p.y-lineAt(p,low,run),bead=(up-.09)/.07;
  return smoothstep(0.,.09,up)*(.04+.03*exp(-bead*bead)*step(.01,run));
}
float sauceAt(vec3 p){if(pour.x>5.)return 0.;return max(coat(p,pour.x,pour.y),pour.z>.5?coat(p,old.z,${RUN})*.96:0.);}
// Sauce runs into the bites that were there when it was poured. A later bite shows fresh ice.
vec4 wetAt(vec3 p){float n=cutAt(p).y,now=pour.x<5.&&n<old.x?coat(p,pour.x,pour.y):0.,before=pour.z>.5&&n<old.y?coat(p,old.z,${RUN}):0.;return vec4(now>.012?sauce:under,smoothstep(.006,.022,max(now,before)));}
vec3 sauceColor(vec3 p){return pour.z>.5&&p.y<lineAt(p,pour.x,pour.y)+.02?under:sauce;}
`;
const shared = s => { for (const k in cut) s.uniforms[k] = cut[k]; };
// The same bite, without the teeth marks, for finding where a tap lands.
function biteAt(x, y, z) { let d = 9; for (const b of cut.bites.value) if (b.w > 0) d = Math.min(d, Math.hypot(x - b.x, y - b.y, (z - b.z) * .55) - b.w); return d; }
// Shadows leave the bites out too.
function shadowOf(crumb) {
  const m = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
  m.onBeforeCompile = crumb
    ? s => { shared(s); s.vertexShader = CUT_GLSL + s.vertexShader.replace("#include <begin_vertex>", "#include <begin_vertex>\nif(nearBite((instanceMatrix*vec4(0.,0.,0.,1.)).xyz)<0.)transformed*=0.;"); }
    : s => { shared(s); s.vertexShader = "varying vec3 vAt;\n" + s.vertexShader.replace("#include <begin_vertex>", "#include <begin_vertex>\nvAt=position;"); s.fragmentShader = "varying vec3 vAt;\n" + CUT_GLSL + s.fragmentShader.replace("void main() {", "void main() {\nif(biteAt(vAt)<0.)discard;"); };
  return m;
}

/* ---------- studio light ---------- */
// `white` takes the blue out of the lamps, for clear things that would mirror it on a background of another color.
function studio(white) {
  const room = new THREE.Scene(), box = new THREE.BoxGeometry(), lamp = (x, y, z, w, h, d, color, power) => {
    const m = new THREE.Mesh(box, new THREE.MeshBasicMaterial({ color: linear(white ? 0xffffff : color).multiplyScalar(power), side: THREE.DoubleSide })); m.position.set(x, y, z); m.scale.set(w, h, d); room.add(m);
  };
  const shell = new THREE.Mesh(new THREE.SphereGeometry(20, 24, 16), new THREE.MeshBasicMaterial({ color: linear(white ? 0xb9b9b9 : 0x8fbfe6).multiplyScalar(.55), side: THREE.BackSide })); room.add(shell);
  lamp(-7, 7, 6, 6, 6, .2, 0xffffff, 7); lamp(8, 3, 4, .2, 9, 4, 0xdff3ff, 5); lamp(0, 11, 0, 9, .2, 9, 0xffffff, 3); lamp(0, -10, 2, 12, .2, 12, 0xbfe6ff, 1.1); lamp(-9, 0, -6, .2, 10, 4, 0x7fd0ff, 4);
  return room;
}

/* ---------- one popsicle ---------- */
const FLAVORS = {
  oreo: { name: "Oreo", skin: "assets/treats/oreo-skin.webp", tint: 0xffeee2, cream: 0xe6d8cf, crust: 0x4a2c20, inside: 0xffe6c9, speck: 0x3c2219, crumbs: [0x2a150f, 0x331b14, 0x3c2219, 0x462a20, 0x553629], big: 4500, small: 5600, sizes: [.012, .03, .005, .011], where: [.4, .76, .3] },
  vanilla: { name: "Vanilla", skin: "assets/treats/vanilla-skin.webp", tint: 0xf0bf6e, cream: 0xe2b566, crust: 0xdca94f, inside: 0xf0c473, speck: 0x5a3a18, crumbs: [0xf7dca4, 0xfbe8bf, 0xf2d193], big: 0, small: 1100, sizes: [.004, .008, .0025, .0065], where: [-1, 0, 1] },
  biscoff: { name: "Biscoff", skin: "assets/treats/biscoff-skin.webp", tint: 0xffffff, cream: 0xb06c22, crust: 0xa4560f, inside: 0xe6b26a, speck: 0x8f4c12, crumbs: [0x964a07, 0xa9570b, 0xba6510, 0xc67216, 0xd18224], big: 4200, small: 7000, sizes: [.011, .032, .005, .012], where: [.1, .5, 1] }
};
const pause = () => new Promise(done => setTimeout(done));                                                              // lets the page breathe while a popsicle is being made
let shape = null;
async function makePop(name, few) {
  const flavor = FLAVORS[name], group = new THREE.Group(), random = seeded(771), skin = await picture(flavor.skin);
  if (!shape) { shape = await bodyGeometry(few ? 40 : 64); await pause(); }
  const geometry = shape;
  // Where the poster is dark, crumbs are thick. Read that from a small, soft copy.
  const guide = document.createElement("canvas"); guide.width = 48; guide.height = 96;
  const g = guide.getContext("2d", { willReadFrequently: true }); g.drawImage(skin, 0, 0, 48, 96); const px = g.getImageData(0, 0, 48, 96).data;
  const cover = (u, v) => { const n = (clamp(Math.floor((1 - v) * 96), 0, 95) * 48 + clamp(Math.floor(u * 48), 0, 47)) * 4; return 1 - (px[n] * .3 + px[n + 1] * .59 + px[n + 2] * .11) / 255; };
  // The skin is laid flat on the front and back, and again on each side. The bottom is plain cream.
  const coverAt = (at, out) => cover(clamp((Math.abs(out[0]) > Math.abs(out[2]) ? at[2] * .9 + .1 : at[0]) / BODY.w * .5 + .5, 0, 1), clamp(at[1] / BODY.h * .5 + .5, 0, 1));
  const map = new THREE.Texture(skin); map.encoding = THREE.sRGBEncoding; map.anisotropy = 4; map.needsUpdate = true;
  const ice = bitten => { const m = new THREE.MeshStandardMaterial({ color: flavor.tint, roughness: .86, envMapIntensity: .42 }); if (bitten) { m.defines.BITTEN = ""; m.extensions = { fragDepth: true }; } m.onBeforeCompile = freeze; return m; };
  const freeze = s => {
    shared(s); s.uniforms.skin = { value: map }; s.uniforms.cream = { value: linear(flavor.cream) }; s.uniforms.inner = { value: linear(flavor.inside) }; s.uniforms.crust = { value: linear(flavor.crust) }; s.uniforms.speck = { value: linear(flavor.speck) };
    s.vertexShader = "varying vec3 vAt;varying vec3 vOut;\n" + s.vertexShader.replace("#include <begin_vertex>", "#include <begin_vertex>\nvAt=position;vOut=normal;");
    // Inside a bite, follow the line of sight to where the bite ends. Ice there is the creamy middle; no ice there is a hole.
    s.fragmentShader = "varying vec3 vAt;varying vec3 vOut;uniform sampler2D skin;uniform vec3 cream,inner,speck,crust,eye;uniform mat4 projectionMatrix,modelViewMatrix;\n" + BODY_GLSL + CUT_GLSL + s.fragmentShader.replace("#include <map_fragment>", `
      vec3 part=pow(abs(normalize(vOut)),vec3(5.));part/=part.x+part.y+part.z;
      vec2 at=vAt.xy/vec2(${BODY.w * 2},${BODY.h * 2})+.5,side=vec2((vAt.z*.9+.1)/${BODY.w * 2}+.5,at.y),end=vec2(at.x,.9+vAt.z*.2);
      vec3 shell=sRGBToLinear(texture2D(skin,at)).rgb*part.z+sRGBToLinear(texture2D(skin,side)).rgb*part.x+(vAt.y>0.?1.:0.)*sRGBToLinear(texture2D(skin,end)).rgb*part.y+(vAt.y>0.?0.:1.)*cream*part.y;
      diffuseColor.rgb*=shell;
      #ifdef BITTEN
      vec3 deep=vAt;vec4 wet=vec4(0.);bool bitten=biteAt(vAt)<0.;gl_FragDepthEXT=gl_FragCoord.z;
      if(bitten){
        vec3 way=normalize(vAt-eye);
        for(int i=0;i<48;i++){float d=-biteAt(deep);if(d<.002)break;deep+=way*max(d*.85,.004);}
        float ice=bodyAt(deep);if(ice>0.)discard;
        vec4 clip=projectionMatrix*modelViewMatrix*vec4(deep,1.);gl_FragDepthEXT=clip.z/clip.w*.5+.5;
        float soft=grain(deep*22.)*.6+grain(deep*60.)*.4;
        diffuseColor.rgb=mix(inner*(.8+.26*soft),speck,smoothstep(.78,.86,grain(deep*58.+7.))*.7);
        diffuseColor.rgb=mix(diffuseColor.rgb,sauceAt(deep)>.02?sauceColor(deep):crust,smoothstep(-.045,-.012,ice));
        diffuseColor.rgb*=mix(1.,.74,smoothstep(.0,.3,-ice));
        wet=wetAt(deep);diffuseColor.rgb=mix(diffuseColor.rgb,wet.rgb*mix(1.12,.9,smoothstep(.0,.3,-ice)),wet.a);
      }
      #endif
`).replace("#include <normal_fragment_begin>", `#include <normal_fragment_begin>
      #ifdef BITTEN
      if(bitten){vec2 e=vec2(.006,0.);vec3 n=vec3(biteAt(deep+e.xyy)-biteAt(deep-e.xyy),biteAt(deep+e.yxy)-biteAt(deep-e.yxy),biteAt(deep+e.yyx)-biteAt(deep-e.yyx));
        n=normalize(n)+(vec3(grain(deep*17.),grain(deep*17.+9.),grain(deep*17.+21.))-.5)*mix(.9,.16,wet.a);normal=normalize(-(modelViewMatrix*vec4(n,0.)).xyz);geometryNormal=normal;}
      #endif
`)
      .replace("#include <roughnessmap_fragment>", "#include <roughnessmap_fragment>\n#ifdef BITTEN\nroughnessFactor=mix(roughnessFactor,.2,wet.a);\n#endif\n")
      .replace("#include <emissivemap_fragment>", "\n#ifdef BITTEN\ntotalEmissiveRadiance+=diffuseColor.rgb*(bitten?mix(.24,.14,wet.a):.09);\n#else\ntotalEmissiveRadiance+=diffuseColor.rgb*.09;\n#endif\n");
  };
  const whole = ice(false), eaten = ice(true), body = new THREE.Mesh(geometry, eaten); body.customDepthMaterial = shadowOf(false); body.userData.also = [whole];      // it changes into this one while nobody has bitten
  body.castShadow = body.receiveShadow = true; group.add(body);

  const place = scatter(geometry, random), dummy = new THREE.Object3D(), up = new THREE.Vector3(0, 0, 1), way = new THREE.Vector3();
  // thousands of tiny faces overlap here, so crumbs use a lighter material than the ice
  const crumbMaterial = new THREE.MeshPhongMaterial({ flatShading: true, specular: 0x1a1a1a, shininess: 18 }), crumbShadow = shadowOf(true);
  crumbMaterial.onBeforeCompile = s => {
    shared(s);
    // bitten crumbs vanish; crumbs under sauce sink into it and take its color
    s.vertexShader = "varying vec3 vAt;varying vec4 vCoat;\n" + CUT_GLSL + s.vertexShader.replace("#include <begin_vertex>", `#include <begin_vertex>
      vec3 seat=(instanceMatrix*vec4(0.,0.,0.,1.)).xyz;float wet=smoothstep(.004,.03,sauceAt(seat));vCoat=vec4(sauceColor(seat),wet);
      transformed*=nearBite(seat)<0.?0.:1.-.3*wet;vAt=(instanceMatrix*vec4(transformed,1.)).xyz;`);
    // crumbs darken where they sink into the ice and crowd each other
    s.fragmentShader = "varying vec3 vAt;varying vec4 vCoat;\n" + BODY_GLSL + s.fragmentShader.replace("#include <color_fragment>", "#include <color_fragment>\ndiffuseColor.rgb*=mix(.38,1.15,smoothstep(-.004,.045,bodyAt(vAt)));diffuseColor.rgb=mix(diffuseColor.rgb,vCoat.rgb,vCoat.a);")
      .replace("#include <emissivemap_fragment>", "totalEmissiveRadiance+=diffuseColor.rgb*vec3(.26,.28,.3);").replace("#include <lights_phong_fragment>", "#include <lights_phong_fragment>\nmaterial.specularColor*=1.+7.*vCoat.a;material.specularShininess+=70.*vCoat.a;");
  };
  const [from, to, base] = flavor.where;
  const add = async (count, shape, low, high, sink) => {
    const found = [[], [], []], rest = makeRest(); let n = 0;                                                        // front, back, edges
    for (let tries = 0; n < count && tries < count * 12; tries++) {
      if (rest.due()) await rest();
      const at = place(), out = normalAt(...at), dark = coverAt(at, out);
      if (random() > smooth(from, to, dark) * (at[1] < -1.12 ? base : 1) + .02) continue;          // the flat bottom stays creamy
      const size = mix(low, high, Math.pow(random(), 1.7)), lift = (random() - sink) * size + smooth(.6, .85, dark) * random() * .022;
      dummy.position.set(at[0] + out[0] * lift, at[1] + out[1] * lift, at[2] + out[2] * lift);
      dummy.quaternion.setFromUnitVectors(up, way.set(...out)); dummy.rotateX((random() - .5) * 1.5); dummy.rotateY((random() - .5) * 1.5); dummy.rotateZ(random() * 6.3);
      dummy.scale.set(size * (.8 + random() * .85), size * (.7 + random() * .5), size * (.5 + random() * .4)); dummy.updateMatrix(); n++;
      found[out[2] > .9 ? 0 : out[2] < -.9 ? 1 : 2].push([dummy.matrix.clone(), linear(flavor.crumbs[Math.floor(Math.pow(random(), 1.15) * flavor.crumbs.length)])]);
    }
    found.forEach((list, face) => {
      if (!list.length) return; const mesh = new THREE.InstancedMesh(shape, crumbMaterial, list.length); list.forEach(([at, color], k) => { mesh.setMatrixAt(k, at); mesh.setColorAt(k, color); });
      mesh.customDepthMaterial = crumbShadow; mesh.castShadow = true; mesh.receiveShadow = high > .02; mesh.frustumCulled = false; mesh.userData.face = face; group.add(mesh);
    });
  };
  const part = few ? .6 : 1, [a, b, c, d] = flavor.sizes;
  if (flavor.big) for (let k = 0; k < 3; k++) await add(Math.round(flavor.big / 3 * part), crumbGeometry(few || k ? 0 : 1, k * 7.3), a, b, .15);
  await add(Math.round(flavor.small * part), crumbGeometry(0, 3.1), c, d, .1);
  const crumbs = group.children.filter(m => m.isInstancedMesh);
  group.userData.view = (eye, bitten) => { const turned = eye.z / eye.length(); body.material = bitten ? eaten : whole; for (const m of crumbs) m.visible = m.userData.face === 0 ? turned > -.45 : m.userData.face === 1 ? turned < .45 : true; };
  return group;
}
// Sauce is a second skin that swells out of the ice wherever it has run.
function makeSauce() {
  const m = new THREE.MeshStandardMaterial({ roughness: .17, envMapIntensity: .7 });
  m.onBeforeCompile = s => {
    shared(s);
    s.vertexShader = "varying vec3 vAt;varying vec3 vOut;\n" + CUT_GLSL + s.vertexShader.replace("#include <begin_vertex>", "#include <begin_vertex>\nvAt=position;vOut=normal;transformed+=normal*sauceAt(position);");
    s.fragmentShader = "varying vec3 vAt;varying vec3 vOut;uniform mat4 modelViewMatrix;\n" + CUT_GLSL + "float thick(vec3 p){return sauceAt(p)+.012*grain(p*13.)+.004*grain(p*31.);}\n"
      + s.fragmentShader.replace("#include <map_fragment>", "float at=sauceAt(vAt);if(at<.004||biteAt(vAt)<0.)discard;diffuseColor.rgb=sauceColor(vAt)*mix(1.25,1.,smoothstep(.01,.04,at));")
        .replace("#include <normal_fragment_begin>", `#include <normal_fragment_begin>
        {vec2 e=vec2(.008,0.);float h=thick(vAt);vec3 n=normalize(vOut),up=vec3(thick(vAt+e.xyy)-h,thick(vAt+e.yxy)-h,thick(vAt+e.yyx)-h)/e.x;
        normal=normalize((modelViewMatrix*vec4(n-(up-n*dot(up,n))*.9,0.)).xyz);geometryNormal=normal;}`)
        .replace("#include <emissivemap_fragment>", "totalEmissiveRadiance+=diffuseColor.rgb*.12;");
  };
  const mesh = new THREE.Mesh(shape, m); mesh.receiveShadow = true; mesh.visible = false; return mesh;
}
function makeStick() {
  const c = document.createElement("canvas"); c.width = 128; c.height = 512; const g = c.getContext("2d"), random = seeded(88);
  g.fillStyle = "#d9853c"; g.fillRect(0, 0, 128, 512);
  for (let n = 0; n < 150; n++) { g.strokeStyle = random() > .45 ? `rgba(120,66,20,${.05 + random() * .16})` : `rgba(255,214,150,${.08 + random() * .2})`; g.lineWidth = .5 + random() * 1.8; const x = random() * 128; g.beginPath(); g.moveTo(x, 0); g.bezierCurveTo(x + 5, 160, x - 6, 340, x + 2, 512); g.stroke(); }
  const map = new THREE.CanvasTexture(c); map.encoding = THREE.sRGBEncoding; map.wrapS = map.wrapT = THREE.RepeatWrapping; map.offset.set(.5, .5); map.repeat.set(2.6, .62);
  const w = .17, s = new THREE.Shape(); s.moveTo(-w, 1.12); s.lineTo(-w, -.62 + w); s.absarc(0, -.62 + w, w, Math.PI, Math.PI * 2, false); s.absarc(0, 1.12, w, 0, Math.PI, false);
  const shape = new THREE.ExtrudeGeometry(s, { depth: .05, bevelEnabled: true, bevelThickness: .016, bevelSize: .016, bevelSegments: 3, curveSegments: 20 }); shape.translate(0, 0, -.025);
  const stick = new THREE.Mesh(shape, new THREE.MeshStandardMaterial({ map, bumpMap: map, bumpScale: .004, roughness: .72, envMapIntensity: .45 }));
  stick.position.y = -1.2; stick.castShadow = stick.receiveShadow = true; stick.customDepthMaterial = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking }); return stick;
}

/* ---------- ingredients that float around ---------- */
// A flat baked shape cut from an outline, with a pattern pressed into its face.
function slab(outline, depth, bevel, map, color) {
  const s = new THREE.Shape(outline.map(p => new THREE.Vector2(...p)));
  const g = new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 3 }); g.translate(0, 0, -depth / 2);
  return new THREE.Mesh(g, new THREE.MeshStandardMaterial(map ? { map, bumpMap: map, bumpScale: .035, roughness: .7, envMapIntensity: .5 } : { color, roughness: .55, envMapIntensity: .5 }));
}
// The pattern is Snow Bar's own snowflake.
function pressed(base, dark, light, square) {
  const c = document.createElement("canvas"); c.width = c.height = 512; const g = c.getContext("2d"), random = seeded(41);
  g.fillStyle = base; g.fillRect(0, 0, 512, 512);
  for (let n = 0; n < 5200; n++) { g.fillStyle = random() > .5 ? dark : light; g.globalAlpha = .05 + random() * .13; g.fillRect(random() * 512, random() * 512, 1 + random() * 4, 1 + random() * 4); }
  g.globalAlpha = 1; g.lineCap = "round";
  const draw = (color, shift) => {
    g.save(); g.translate(256, 256 + shift); g.strokeStyle = g.fillStyle = color; g.lineWidth = square ? 9 : 11;
    if (square) { g.beginPath(); if (g.roundRect) g.roundRect(-196, -96, 392, 192, 34); else g.rect(-196, -96, 392, 192); g.stroke(); }
    else { g.beginPath(); g.arc(0, 0, 150, 0, 7); g.stroke(); for (let n = 0; n < 40; n++) { const a = n / 40 * Math.PI * 2; g.beginPath(); g.moveTo(Math.cos(a) * 182, Math.sin(a) * 182); g.lineTo(Math.cos(a) * 214, Math.sin(a) * 214); g.stroke(); } }
    const r = square ? 66 : 104;
    for (let n = 0; n < 6; n++) { g.save(); g.rotate(n * Math.PI / 3); g.beginPath(); g.moveTo(0, 0); g.lineTo(0, -r); for (const k of [.52, .8]) { g.moveTo(-r * .24, -r * (k + .2)); g.lineTo(0, -r * k); g.lineTo(r * .24, -r * (k + .2)); } g.stroke(); g.restore(); }
    g.restore();
  };
  draw(dark, 5); draw(light, -3);
  const map = new THREE.CanvasTexture(c); map.encoding = THREE.sRGBEncoding; map.repeat.set(.48, .48); map.offset.set(.5, .5); map.anisotropy = 4; return map;
}
function round(size, teeth, bitten) {
  return Array.from({ length: 160 }, (_, n) => {
    const a = n / 160 * Math.PI * 2; let r = size + (teeth ? .022 * Math.cos(a * teeth) : 0);
    if (bitten) { const cx = Math.cos(.7) * 1.02, cy = Math.sin(.7) * 1.02, along = Math.cos(a) * cx + Math.sin(a) * cy, off = 1.0404 - along * along, big = .74 + .05 * Math.abs(Math.sin(a * 11)); if (along > 0 && off < big * big) r = Math.min(r, along - Math.sqrt(big * big - off)); }
    return [Math.cos(a) * r, Math.sin(a) * r];
  });
}
function cookie(map, bitten) {
  const g = new THREE.Group(), top = slab(round(1, 44, bitten), .1, .03, map), back = top.clone(), cream = slab(round(.93, 0, bitten), .12, .03, null, linear(0xfff8ee));
  top.position.z = .17; back.position.z = -.17; back.rotation.x = 0; g.add(top, back, cream); return g;
}
function biscuit(map, broken) {
  const points = [], w = .98, h = .56, r = .16, steps = 176;
  for (let n = 0; n < steps; n++) {                                                         // walk round a soft rectangle, waving in and out
    const a = n / steps * Math.PI * 2, c = Math.cos(a), t = Math.sin(a), k = 1 / Math.pow(Math.pow(Math.abs(c / w), 7) + Math.pow(Math.abs(t / h), 7), 1 / 7);
    const x = c * k, y = t * k, way = Math.hypot(x / w / w, y / h / h) || 1, wave = .028 * Math.cos((Math.abs(y) / h > Math.abs(x) / w ? x : y) * 40);
    let px = x + x / w / w / way * wave, py = y + y / h / h / way * wave;
    if (broken && px > .12) px = .12 + .1 * Math.sin(py * 14) + .05 * Math.sin(py * 37);
    points.push([px, py]);
  }
  return slab(points, .13, .035, map);
}
function pods() {
  const g = new THREE.Group(), m = new THREE.MeshStandardMaterial({ color: linear(0x3b2114), roughness: .42, envMapIntensity: .7 });
  for (const [side, lean] of [[1, .22], [-1, -.1]]) {
    const path = new THREE.CatmullRomCurve3([[-.05, -1.25, 0], [.06 * side, -.5, .05], [.1 * side, .35, 0], [.02, 1, -.04], [-.12 * side, 1.3, 0], [-.24 * side, 1.24, .02]].map(p => new THREE.Vector3(...p)));
    const tube = new THREE.TubeGeometry(path, 60, .085, 9), p = tube.getAttribute("position"), v = new THREE.Vector3(), c = new THREE.Vector3();
    for (let i = 0; i <= 60; i++) { path.getPointAt(i / 60, c); const thin = .25 + .75 * Math.pow(Math.sin(Math.PI * clamp(i / 60 * .94 + .03, 0, 1)), .55) * (1 - .55 * smooth(.72, 1, i / 60)); for (let j = 0; j <= 9; j++) { const n = i * 10 + j; v.fromBufferAttribute(p, n).sub(c).multiplyScalar(thin * (1 + .13 * (j % 2))).add(c); p.setXYZ(n, v.x, v.y, v.z); } }
    tube.computeVertexNormals(); const pod = new THREE.Mesh(tube, m); pod.rotation.z = lean; pod.position.set(side * .12, 0, side * .06); g.add(pod);
  }
  return g;
}
function flower() {
  const g = new THREE.Group(), petal = new THREE.PlaneGeometry(1, 1, 10, 16), p = petal.getAttribute("position"), colors = [], edge = linear(0xfff0b4), heart = linear(0xf0b92e), c = new THREE.Color();
  for (let n = 0; n < p.count; n++) {
    const x = p.getX(n) * 2, t = p.getY(n) + .5, wide = .3 * Math.pow(Math.sin(Math.PI * Math.pow(clamp(t * .97 + .02, 0, 1), .8)), .75) + .02;
    p.setXYZ(n, x * wide, t * 1.12, .34 * t - .5 * t * t + x * x * .09 + .02 * Math.sin(t * 9 + x * 3)); c.copy(heart).lerp(edge, smooth(.05, .5, t)); colors.push(c.r, c.g, c.b);
  }
  petal.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3)); petal.computeVertexNormals();
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: .6, envMapIntensity: .5, emissive: linear(0xfff0b0), emissiveIntensity: .1 });
  for (let n = 0; n < 6; n++) { const one = new THREE.Mesh(petal, m); one.rotation.z = n * Math.PI / 3; one.position.z = n % 2 ? .03 : 0; one.scale.setScalar(n % 2 ? .94 : 1); g.add(one); }
  const cup = new THREE.Mesh(new THREE.CylinderGeometry(.2, .08, .3, 18, 1, true), new THREE.MeshStandardMaterial({ color: linear(0xf7c93f), side: THREE.DoubleSide, roughness: .6 })); cup.rotation.x = Math.PI / 2; cup.position.z = .16; g.add(cup);
  return g;
}
// Where each piece rests, as a share of the view: x, y, depth, size, and whether phones keep it.
const PIECES = {
  oreo: () => { const map = pressed("#33201a", "#170c09", "#5d4238"), chunk = new THREE.MeshStandardMaterial({ color: linear(0x2f1a13), roughness: .7, flatShading: true });
    const whole = cookie(map), bitten = cookie(map, true); return [[whole, -.66, .06, -.6, .4, 1], [bitten, .64, -.02, .3, .4, 1], [whole.clone(), .74, .62, -2.2, .34, 1], [bitten.clone(), -.84, -.3, .5, .27, 0], ...lumps(chunk)]; },
  vanilla: () => [[flower(), -.62, .04, .3, .5, 1], [pods(), .62, .05, -.4, .62, 1], [flower(), .76, .6, -1.6, .34, 1], [pods(), -.84, -.02, -1.8, .5, 0], [flower(), .5, -.36, .8, .2, 0]],
  biscoff: () => { const map = pressed("#a45a16", "#6d360a", "#c98137", true), chunk = new THREE.MeshStandardMaterial({ color: linear(0x99520f), roughness: .8, flatShading: true });
    const whole = biscuit(map), broken = biscuit(map, true); return [[whole, -.66, .04, .1, .5, 1], [broken, .64, -.06, .4, .5, 1], [whole.clone(), .74, .56, -2, .42, 1], [broken.clone(), -.84, -.3, .4, .32, 0], ...lumps(chunk)]; }
};
const lumps = m => [[-.36, .4, -1, .075, 1], [.4, .38, .6, .06, 1], [-.36, -.2, 1, .055, 1], [.88, .2, .4, .085, 0], [-.9, .58, -.5, .07, 0], [.34, .78, -1.2, .05, 0]].map((at, n) => [new THREE.Mesh(crumbGeometry(1, n * 5.7), m), ...at]);

/* ---------- a cup of lemonade ---------- */
// The cup is a cone that widens upward: its radius at any height is CUP.mid + CUP.slope * y.
const CUP = { mid: .758, slope: .1184, low: -1.25, high: 1.24, floor: -1.17, full: .98, wall: .035 };
const wallAt = y => CUP.mid + CUP.slope * y;
const DRINKS = {
  classic: { name: "Classic Lemonade", short: "Classic", price: 250, colors: [0xffe25a, 0xffc61c, 0xf59a00], straw: "#1273d6", slices: true },
  red: { name: "Red Lemonade", short: "Red", price: 280, colors: [0xff6a86, 0xf5274f, 0xe0083c], straw: "#ee1d76" },
  green: { name: "Green Lemonade", short: "Green", price: 280, colors: [0x8ad820, 0x2fc65e, 0x0a5fe0], straw: "#4fb314" }
};
const drink = {
  eye: { value: new THREE.Vector3(0, 0, 9) }, level: { value: new THREE.Vector4(0, 1, 0, CUP.full) }, inv: { value: new THREE.Matrix4() },      // level: which way is up inside the cup, and how high the drink stands
  now: { value: [0, 0, 0].map(() => new THREE.Color()) }, was: { value: [0, 0, 0].map(() => new THREE.Color()) }, wash: { value: 9 }, time: { value: 0 }, stir: { value: 0 }
};
// Everything in the cup asks one question: how much lemonade is between it and your eye? More drink, more color.
const DRINK_GLSL = `
uniform vec3 eye,now[3],was[3];uniform vec4 level;uniform float wash,time;
${NOISE_GLSL}
vec3 three(vec3 top,vec3 mid,vec3 low,float h){return h>.5?mix(mid,top,smoothstep(.5,1.,h)):mix(low,mid,smoothstep(.02,.5,h));}
vec3 flavorAt(float y){float h=clamp((y-(${CUP.floor}))/${(CUP.full - CUP.floor).toFixed(2)},0.,1.);return mix(three(was[0],was[1],was[2],h),three(now[0],now[1],now[2],h),smoothstep(-.1,.1,wash-h));}
float above(vec3 p){return dot(p-vec3(0.,level.w,0.),level.xyz);}
float reach(vec3 p,out vec3 enter){
  vec3 d=p-eye;float b=length(d),a=0.;d/=b;float k=${CUP.slope},m=${(CUP.mid - CUP.wall).toFixed(3)}+k*eye.y;
  float A=d.x*d.x+d.z*d.z-k*k*d.y*d.y,B=eye.x*d.x+eye.z*d.z-k*d.y*m,C=eye.x*eye.x+eye.z*eye.z-m*m,q=B*B-A*C;enter=p;if(q<=0.)return 0.;
  q=sqrt(q);a=max(a,(-B-q)/A);b=min(b,(-B+q)/A);
  float f=((${CUP.floor})-eye.y)/(abs(d.y)<1e-4?1e-4:d.y);if(d.y<0.)b=min(b,f);else a=max(a,f);
  float h=above(eye),v=dot(d,level.xyz);if(abs(v)<1e-4)v=1e-4;if(v>0.)b=min(b,-h/v);else a=max(a,-h/v);
  enter=eye+d*a;return max(0.,b-a);
}
vec3 steep(vec3 color,vec3 p){
  vec3 enter;float l=reach(p,enter);if(l<=0.)return color;
  vec3 n=normalize(vec3(enter.x,0.,enter.z)),d=normalize(eye-p);float face=max(0.,dot(n,d));
  vec3 glow=flavorAt(enter.y+.04)*(.8+.3*sqrt(face)+.16*max(0.,dot(n,normalize(vec3(d.x-.8*d.z,.2,d.z+.8*d.x))))+(grain(enter*vec3(5.,3.5,5.)-vec3(0.,time*.12,0.))-.5)*.2);
  glow+=vec3(.16,.14,.1)*pow(max(0.,1.-face),3.);
  return mix(glow,color*mix(vec3(1.),flavorAt(p.y)*1.25,.35),exp(-l*1.55));
}
`;
const steeped = s => {
  for (const k in drink) s.uniforms[k] = drink[k];
  s.vertexShader = "varying vec3 vAt;uniform mat4 inv;uniform float time,stir;\n" + s.vertexShader.replace("#include <begin_vertex>", `#include <begin_vertex>
    #ifdef TOP
    transformed.z+=(sin(position.x*7.+time*3.1)+sin(position.y*8.3-time*2.6)+sin(length(position.xy)*15.-time*8.))*.016*stir;
    #endif
    #ifdef USE_INSTANCING
    vAt=(inv*modelMatrix*instanceMatrix*vec4(transformed,1.)).xyz;
    #else
    vAt=(inv*modelMatrix*vec4(transformed,1.)).xyz;
    #endif`);
  s.fragmentShader = "varying vec3 vAt;\n" + DRINK_GLSL + s.fragmentShader.replace("#include <map_fragment>", `#include <map_fragment>
    #ifdef BACK
    if(above(vAt)>0.)discard;diffuseColor.rgb=flavorAt(vAt.y)*.7;
    #endif
    #ifdef TOP
    float brim=${(CUP.mid - CUP.wall).toFixed(3)}+${CUP.slope}*vAt.y-length(vAt.xz);if(brim<0.)discard;
    diffuseColor.rgb=mix(flavorAt(vAt.y)*1.08,vec3(1.),.35*(1.-smoothstep(.0,.05,brim)));
    #endif`).replace("#include <emissivemap_fragment>", `
    #ifdef TOP
    totalEmissiveRadiance+=diffuseColor.rgb*.4;
    #endif
    #ifdef ICE
    float rimlit=pow(max(0.,1.-abs(dot(normal,normalize(vViewPosition)))),1.7),crack=smoothstep(.52,.8,grain(vAt*9.+3.));
    diffuseColor.rgb=mix(mix(flavorAt(max(vAt.y,.2)),vec3(1.),.3),vec3(1.),clamp(rimlit*.6+crack*.5,0.,1.));totalEmissiveRadiance+=diffuseColor.rgb*.34;diffuseColor.a=clamp(.66+rimlit*.5+crack*.3+smoothstep(.04,-.04,above(vAt)),0.,1.);
    #endif
    #ifdef FRUIT
    totalEmissiveRadiance+=diffuseColor.rgb*.24;
    #endif`).replace("gl_FragColor = vec4( outgoingLight, diffuseColor.a );", "gl_FragColor=vec4(steep(outgoingLight,vAt),diffuseColor.a);");
};
const soak = (m, kind) => { m.defines = { ...m.defines, [kind]: "" }; m.onBeforeCompile = steeped; return m; };
// Clear plastic, water beads and loose ice: only the light they catch is drawn.
const clear = (edge, base, side) => {
  const m = new THREE.MeshStandardMaterial({ color: 0, roughness: .07, envMapIntensity: 1.5, transparent: true, depthWrite: false, side: side || THREE.FrontSide }); m.defines.EDGE = edge.toFixed(3); m.defines.BASE = base.toFixed(3);
  m.onBeforeCompile = s => { s.fragmentShader = s.fragmentShader.replace("gl_FragColor = vec4( outgoingLight, diffuseColor.a );", "vec3 lit=outgoingLight+vec3(.94,.98,1.)*(BASE+EDGE*pow(max(0.,1.-abs(dot(normal,normalize(vViewPosition)))),2.4));float seen=clamp(max(lit.r,max(lit.g,lit.b)),0.,1.);gl_FragColor=vec4(lit/max(seen,.001),seen);"); };
  return m;
};
let cube = null;
function iceShape() {
  if (cube) return cube; cube = new THREE.BoxGeometry(2, 2, 2, 5, 5, 5); const p = cube.getAttribute("position"), v = new THREE.Vector3(), c = new THREE.Vector3();
  for (let n = 0; n < p.count; n++) { v.fromBufferAttribute(p, n); c.copy(v).clampScalar(-.8, .8); v.sub(c).normalize().multiplyScalar(.2).add(c); v.x += Math.sin(v.y * 2.3 + v.z) * .05; v.y += Math.sin(v.z * 2.1 + v.x * 1.4) * .06; v.z += Math.sin(v.x * 2.7 - v.y) * .05; p.setXYZ(n, v.x, v.y, v.z); }
  cube.computeVertexNormals(); return cube;
}
const CITRUS = {
  lemon: ["#ffbf0a", "#ffd63c", "#fff3bd", "#ffe875", "#ffcf23", "#ffbe0c", "255,246,190", "236,150,0", "#fff6cf", 0xffc107],
  orange: ["#ff7d08", "#ff9d33", "#ffe6c0", "#ffb75a", "#ff8f1c", "#fb7a05", "255,226,170", "214,84,0", "#ffeacb", 0xff7d08]
};
const faces = {};
function citrusFace(kind) {
  if (faces[kind]) return faces[kind]; const [rind, edge, pith, light, mid, dark, shine, shade, core] = CITRUS[kind], c = document.createElement("canvas"); c.width = c.height = 512; const g = c.getContext("2d"), random = seeded(12); g.translate(256, 256);
  const disc = (r, color) => { g.fillStyle = color; g.beginPath(); g.arc(0, 0, r, 0, 7); g.fill(); };
  disc(256, rind); disc(240, edge); disc(228, pith);
  for (let n = 0; n < 10; n++) {
    g.save(); g.rotate(n * Math.PI / 5); const half = Math.PI / 10 - .035, inner = 20, outer = 210, path = () => { g.beginPath(); g.moveTo(inner, 0); g.lineTo(Math.cos(-half) * (outer - 22), Math.sin(-half) * (outer - 22)); g.quadraticCurveTo(Math.cos(-half) * outer, Math.sin(-half) * outer, Math.cos(-half * .72) * outer, Math.sin(-half * .72) * outer); g.arc(0, 0, outer, -half * .72, half * .72); g.quadraticCurveTo(Math.cos(half) * outer, Math.sin(half) * outer, Math.cos(half) * (outer - 22), Math.sin(half) * (outer - 22)); g.closePath(); };
    const juice = g.createLinearGradient(0, 0, outer, 0); juice.addColorStop(0, light); juice.addColorStop(.55, mid); juice.addColorStop(1, dark); g.fillStyle = juice; path(); g.fill(); g.clip();
    for (let k = 0; k < 34; k++) { const a = (random() - .5) * half * 2, from = 30 + random() * 110, to = from + 30 + random() * 70; g.strokeStyle = random() > .4 ? `rgba(${shine},${.2 + random() * .4})` : `rgba(${shade},${.1 + random() * .2})`; g.lineWidth = 2 + random() * 5; g.lineCap = "round"; g.beginPath(); g.moveTo(Math.cos(a) * from, Math.sin(a) * from); g.lineTo(Math.cos(a) * to, Math.sin(a) * to); g.stroke(); }
    g.restore();
  }
  disc(17, core); const map = faces[kind] = new THREE.CanvasTexture(c); map.encoding = THREE.sRGBEncoding; map.anisotropy = 4; return map;
}
function slice(inCup, kind = "lemon") {
  const make = o => { const m = new THREE.MeshStandardMaterial({ roughness: .4, envMapIntensity: .16, ...o }); return inCup ? soak(m, "FRUIT") : Object.assign(m, { emissive: new THREE.Color(1, 1, 1), emissiveMap: o.map || null, emissiveIntensity: o.map ? .26 : 0 }); };
  const g = new THREE.CylinderGeometry(1, 1, .17, 56, 1), face = make({ map: citrusFace(kind) }), mesh = new THREE.Mesh(g, [make({ color: linear(CITRUS[kind][9]) }), face, face]), holder = new THREE.Group(); mesh.rotation.x = Math.PI / 2; holder.add(mesh); return holder;
}
async function makeCup(few) {
  const group = new THREE.Group(), random = seeded(31), tall = CUP.high - CUP.low, art = await picture("assets/treats/cup-logo.webp"), order = (m, n) => { m.renderOrder = n; group.add(m); return m; };
  const cone = (y0, y1, out, open, turns = 64) => { const g = new THREE.CylinderGeometry(wallAt(y1) + out, wallAt(y0) + out, y1 - y0, turns, 1, open); g.translate(0, (y0 + y1) / 2, 0); return g; };
  // the drink: its far wall, and the surface on top
  group.add(new THREE.Mesh(cone(CUP.floor, 1.5, -CUP.wall, false), soak(new THREE.MeshBasicMaterial({ side: THREE.BackSide }), "BACK")));
  const top = new THREE.Mesh(new THREE.RingGeometry(.001, 1.25, 44, 9), soak(new THREE.MeshStandardMaterial({ roughness: .14, envMapIntensity: .3, side: THREE.DoubleSide }), "TOP")); group.add(top);
  // ice that floats, bumps and settles
  const count = 11, ice = new THREE.InstancedMesh(iceShape(), soak(new THREE.MeshStandardMaterial({ roughness: .1, envMapIntensity: .34, transparent: true }), "ICE"), count), o = new THREE.Object3D(); ice.frustumCulled = false; group.add(ice);
  const cubes = Array.from({ length: count }, (_, n) => ({ at: new THREE.Vector3((random() - .5) * .8, .2 + n * .09, (random() - .5) * .8), speed: new THREE.Vector3(), size: .235 + random() * .045, turn: new THREE.Euler(random() * 6, random() * 6, random() * 6), roll: new THREE.Vector3() }));
  // straw
  const stripes = document.createElement("canvas"); stripes.width = 128; stripes.height = 128; const paint = new THREE.CanvasTexture(stripes); paint.encoding = THREE.sRGBEncoding; paint.wrapS = paint.wrapT = THREE.RepeatWrapping; paint.repeat.set(1, 7); paint.anisotropy = 4;
  const foot = new THREE.Vector3(.1, -1.08, .02), tip = new THREE.Vector3(.62, 1.98, -.28), length = foot.distanceTo(tip), straw = new THREE.Mesh(new THREE.CylinderGeometry(.078, .078, length, 20, 1, true), soak(new THREE.MeshStandardMaterial({ map: paint, roughness: .45, envMapIntensity: .16, side: THREE.DoubleSide }), "FRUIT"));
  straw.position.copy(foot).lerp(tip, .5); straw.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), tip.clone().sub(foot).normalize()); group.add(straw);
  // lemon on the rim, and slices in the classic
  const garnish = slice(true); garnish.scale.setScalar(.5); garnish.position.set(-.73, 1.24, .2); garnish.rotation.set(-.06, -.32, .3); group.add(garnish);
  const inside = [[.66, .42, .34], [-.74, -.62, .33]].map(([angle, y, size]) => { const h = slice(true); h.scale.setScalar(size); h.userData = { angle, y, at: y }; group.add(h); return h; });
  // bubbles
  const fizz = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 8, 6), soak(new THREE.MeshBasicMaterial({ color: 0xffffff }), "FIZZ"), few ? 34 : 60); fizz.frustumCulled = false; group.add(fizz);
  const dots = Array.from({ length: fizz.count }, () => ({ a: random() * 6.3, r: .3 + Math.sqrt(random()) * .62, y: random() * 2 - 1.1, v: .12 + random() * .22, s: .008 + random() * .014 }));
  // the plastic: far wall first, then the near wall, ridges, rim and foot
  order(new THREE.Mesh(cone(CUP.low, CUP.high, 0, true), clear(.3, .02, THREE.BackSide)), 1);
  const front = order(new THREE.Mesh(cone(CUP.low, CUP.high, 0, true), clear(.6, .015)), 3); front.name = "cup";
  const ring = (y, out, thick, edge, base) => { const m = order(new THREE.Mesh(new THREE.TorusGeometry(wallAt(y) + out, thick, 10, 72), clear(edge, base)), 5); m.rotation.x = Math.PI / 2; m.position.y = y; };
  ring(CUP.high, .03, .036, .6, .3); ring(.74, .003, .008, .4, .16); ring(-1.0, .003, .009, .4, .2); ring(-1.23, -.01, .026, .6, .24);
  // the printed logo wraps the front
  const print = new THREE.Texture(art); print.encoding = THREE.sRGBEncoding; print.anisotropy = 8; print.needsUpdate = true;
  const wide = 1.36, high = wide * wallAt(-.02) * art.height / art.width, label = new THREE.CylinderGeometry(wallAt(-.02 + high / 2) + .004, wallAt(-.02 - high / 2) + .004, high, 28, 1, true, -wide / 2, wide); label.translate(0, -.02, 0);
  order(new THREE.Mesh(label, new THREE.MeshStandardMaterial({ map: print, transparent: true, roughness: .5, envMapIntensity: .08, emissive: 0xffffff, emissiveMap: print, emissiveIntensity: .5, depthWrite: false })), 4);
  // water beads on the outside; a few let go and run down
  const beads = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 10, 7), clear(.85, .1), few ? 130 : 240), runs = []; beads.frustumCulled = false; order(beads, 6);
  const bead = (n, a, y, size, long) => { const out = wallAt(y) + size * .1; o.position.set(Math.sin(a) * out, y, Math.cos(a) * out); o.rotation.set(0, a, 0); o.scale.set(size, size * long, size * .55); o.updateMatrix(); beads.setMatrixAt(n, o.matrix); };
  for (let n = 0; n < beads.count; n++) { const a = random() * 6.3, y = CUP.low + .1 + random() * (tall - .24), size = .009 + Math.pow(random(), 3) * .03; if (n < 6) runs.push({ n, a, y, size: .026 + random() * .012, wait: random() * 7, v: 0 }); bead(n, a, y, size, 1.25); }

  const up = new THREE.Vector3(0, 1, 0), n = new THREE.Vector3(), way = new THREE.Vector3(), face = new THREE.Vector3(0, 0, 1), axis = tip.clone().sub(foot).normalize();
  // Move the ice a little: it floats if it can, falls if it can't, and never leaves the cup.
  const nudge = (dt, stir) => {
    const lv = drink.level.value; n.set(lv.x, lv.y, lv.z);
    for (const c of cubes) {
      const h = (c.at.x * n.x + (c.at.y - lv.w) * n.y + c.at.z * n.z), wet = h < c.size * .9;
      c.speed.addScaledVector(n, (wet ? clamp((c.size * .1 - h) * 26, -5, 4.5) : -7) * dt); if (wet) { c.speed.multiplyScalar(Math.pow(.9, dt * 60)); c.speed.x += Math.sin(drink.time.value * 3 + c.size * 90) * stir * dt * .8; c.speed.z += Math.cos(drink.time.value * 2.6 + c.size * 70) * stir * dt * .8; } else c.speed.multiplyScalar(Math.pow(.985, dt * 60));
      c.at.addScaledVector(c.speed, dt);
    }
    for (let pass = 0; pass < 3; pass++) {
      for (let i = 0; i < count; i++) for (let j = i + 1; j < count; j++) { const a = cubes[i], b = cubes[j], gap = (a.size + b.size) * 1.02; way.subVectors(b.at, a.at); const d = way.length() || .01; if (d < gap) { way.multiplyScalar((gap - d) / d * .5); a.at.sub(way); b.at.add(way); a.speed.addScaledVector(way, -3); b.speed.addScaledVector(way, 3); } }
      for (const c of cubes) {
        const t = way.subVectors(c.at, foot).dot(axis); way.copy(foot).addScaledVector(axis, t).sub(c.at); const d = Math.hypot(way.x, way.z), gap = c.size * .95 + .07; if (d < gap) { c.at.x -= way.x / (d || 1) * (gap - d); c.at.z -= way.z / (d || 1) * (gap - d); }
        const room = wallAt(Math.min(c.at.y, CUP.high)) - CUP.wall - c.size * 1.16, out = Math.hypot(c.at.x, c.at.z); if (out > room) { c.at.x *= room / out; c.at.z *= room / out; c.speed.x *= .6; c.speed.z *= .6; }
        if (c.at.y < CUP.floor + c.size * 1.05) { c.at.y = CUP.floor + c.size * 1.05; if (c.speed.y < 0) c.speed.y *= -.15; } if (c.at.y > 1.32) { c.at.y = 1.32; c.speed.y = Math.min(0, c.speed.y); }
      }
    }
  };
  for (let k = 0; k < 260; k++) nudge(1 / 60, 0);
  const wear = name => {
    const d = DRINKS[name], g = stripes.getContext("2d"); g.fillStyle = "#fff"; g.fillRect(0, 0, 128, 128); g.fillStyle = d.straw; for (const x of [-128, 0, 128]) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x + 128, 128); g.lineTo(x + 128, 64); g.lineTo(x, -64); g.fill(); }
    g.beginPath(); g.moveTo(0, 128); g.lineTo(0, 64); g.lineTo(64, 128); g.fill(); paint.needsUpdate = true; inside.forEach(s => { s.visible = !!d.slices; });
  };
  const step = (time, dt, sipping) => {
    const lv = drink.level.value, stir = drink.stir.value; n.set(lv.x, lv.y, lv.z);
    top.position.set(0, lv.w, 0); top.quaternion.setFromUnitVectors(face, n);
    if (dt) nudge(dt, stir);
    cubes.forEach((c, k) => { const fast = Math.min(1.5, c.speed.length()); if (!calm) { c.turn.x += c.speed.z * dt * 1.6; c.turn.z -= c.speed.x * dt * 1.6; c.turn.y += fast * dt * .4; } o.position.copy(c.at); o.rotation.copy(c.turn); o.scale.setScalar(c.size); o.updateMatrix(); ice.setMatrixAt(k, o.matrix); }); ice.instanceMatrix.needsUpdate = true;
    for (const s of inside) { const u = s.userData, want = Math.max(CUP.floor + .33, Math.min(u.y, lv.w - .3)); u.at = mix(u.at, want, 1 - Math.pow(.93, dt * 60)); const out = wallAt(u.at) - .13; s.position.set(Math.sin(u.angle) * out, u.at, Math.cos(u.angle) * out); s.rotation.set(-.12, u.angle, u.angle * 2 + (u.y - u.at) * 1.5, "YXZ"); }
    dots.forEach((b, k) => { b.y += (calm ? 0 : b.v * (sipping ? 3.2 : 1)) * dt; if (b.y > lv.w - .02 || b.y < CUP.floor) { b.y = CUP.floor + .03; b.a += 2.4; } const out = (wallAt(b.y) - .06) * b.r; o.position.set(Math.sin(b.a + Math.sin(time * 1.4 + k) * .03) * out, b.y, Math.cos(b.a) * out); o.rotation.set(0, 0, 0); o.scale.setScalar(lv.w < CUP.floor + .08 ? 0 : b.s); o.updateMatrix(); fizz.setMatrixAt(k, o.matrix); }); fizz.instanceMatrix.needsUpdate = true;
    if (!calm) { for (const b of runs) { b.wait -= dt; if (b.wait < 0) { b.v = mix(b.v, .16 + .3 * Math.abs(Math.sin(time * 2 + b.a)), dt * 2); b.y -= b.v * dt; if (b.y < CUP.low + .06) { b.y = CUP.high - .12; b.a = Math.random() * 6.3; b.wait = 2 + Math.random() * 6; b.v = 0; } } bead(b.n, b.a, b.y, b.size, 1.3 + b.v * 2.4); } beads.instanceMatrix.needsUpdate = true; }
  };
  return { group, step, wear, garnish };
}
function floats() {
  const cubeOut = () => new THREE.Mesh(iceShape(), clear(.62, .2));
  return [[slice(), -.66, .02, -.3, .46, 1], [cubeOut(), .62, -.08, .4, .24, 1], [slice(), .72, .3, -1.8, .36, 1], [cubeOut(), -.8, -.3, .7, .26, 1], [cubeOut(), -.42, .56, -1, .15, 1], [slice(), .86, -.28, .5, .25, 0], [cubeOut(), .4, .62, -.8, .13, 0], [cubeOut(), -.88, .5, -.6, .19, 0]];
}
Object.keys(DRINKS).forEach(name => { PIECES[name] = floats; });

/* ---------- getting materials ready without a freeze ---------- */
// Set while the snow cone is on its way, so heavier work can wait until it has landed.
const flight = { until: 0, get on() { return performance.now() < this.until; } };
const beat = () => new Promise(done => { const t = setTimeout(done, 90); requestAnimationFrame(() => { clearTimeout(t); done(); }); });      // the next frame, also in a hidden tab
// Some steps can't be split, so they wait until the page stands still. Nobody sees them then.
let scrolled = -1e4; addEventListener("scroll", () => { scrolled = performance.now(); }, { passive: true });
const quiet = async () => { const from = performance.now(); do await beat(); while ((flight.on || performance.now() - scrolled < 180) && performance.now() - from < 8000); };
const rested = async most => { const from = performance.now(); do await beat(); while (performance.now() - scrolled < 180 && performance.now() - from < most); };      // only the visitor's own scrolling counts
const landed = async () => { for (const from = performance.now(); flight.on && performance.now() - from < 6000;) await beat(); };
// Long work is done in bites that fit in one frame: when rest.due(), wait for the next one.
const makeRest = (from = performance.now()) => Object.assign(async () => { await landed(); await beat(); from = performance.now(); }, { due: () => performance.now() - from > 8 });
// The first time something is drawn, the page stands still until the graphics card has built its shaders, and the page only waits
// because three.js asks about them. So whoever asks too early is turned away here, and comes back when they are done.
const EARLY = {}, sleep = ms => new Promise(done => setTimeout(done, ms));
// Have three.js look at a material again before it is drawn: its program may not have been done yet, or belong to other lights.
const forget = m => { const kept = engine.renderer.properties.get(m); kept.__version = undefined; kept.lightsStateVersion = -1; };
const asking = (work, waiting) => {
  const { gl, later } = engine, { properties } = engine.renderer, real = gl.getProgramParameter, get = properties.get, met = new Set(); if (!later) return work();
  properties.get = o => { if (o.isMaterial) met.add(o); return get.call(properties, o); };
  gl.getProgramParameter = (p, what) => { if (what === gl.ACTIVE_UNIFORMS && !gl.isContextLost() && !real.call(gl, p, later.COMPLETION_STATUS_KHR)) { waiting.add(p); throw EARLY; } return real.call(gl, p, what); };
  try { return work(); } catch (e) { for (const m of met) forget(m); throw e; } finally { delete gl.getProgramParameter; properties.get = get; }
};
// Wait until no more than `few` are still being built.
const finished = async (waiting, few = 0) => {
  const { gl, later, round } = engine, from = performance.now(); if (waiting.round !== round) { if (waiting.round !== undefined) waiting.clear(); waiting.round = round; }      // what was lost with the graphics never gets done
  while (engine.round === round && performance.now() - from < 20000 && !gl.isContextLost() && [...waiting].filter(p => !gl.getProgramParameter(p, later.COMPLETION_STATUS_KHR) || void waiting.delete(p)).length > few) await sleep(12); };
const patiently = async work => { for (let n = 0; n < 12; n++) { const waiting = new Set(); try { return asking(work, waiting); } catch (e) { if (e !== EARLY) throw e; } await finished(waiting); } return work(); };

/* ---------- one engine for the whole page ---------- */
// Starting the graphics takes a browser long, and every engine needs its own copy of everything. So all the scenes share one.
// It draws out of sight, and each scene copies its own picture from there.
let engine = null; const stages = new Set();
function startEngine() {
  if (engine !== null) return engine; engine = false;
  let renderer; try { renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true }); } catch (e) { return engine; }
  const gl = renderer.getContext(); if (!gl) return engine;
  // materials only need to know what kind of light there will be, so they don't have to wait for it
  const dim = new THREE.DataTexture(new Uint8Array(4), 1, 1, THREE.RGBAFormat); dim.mapping = THREE.CubeUVReflectionMapping; dim.encoding = THREE.RGBEEncoding;
  renderer.setPixelRatio(1); renderer.setClearColor(0, 0); renderer.shadowMap.type = THREE.PCFSoftShadowMap; renderer.debug.checkShaderErrors = false; renderer.setScissorTest(true);
  const canvas = renderer.domElement, lamps = {}, size = { w: 0, h: 0 }; let later = gl.getExtension("KHR_parallel_shader_compile");
  engine = {
    renderer, gl, canvas, dim, round: 0, get later() { return later; },
    // as large as the largest scene needs
    fit() { let w = 1, h = 1; for (const s of stages) { w = Math.max(w, s.canvas.width); h = Math.max(h, s.canvas.height); } if (w > size.w || h > size.h || w * h < size.w * size.h * .6) { size.w = w; size.h = h; renderer.setSize(w, h, false); } },
    // the studio light, once for everybody
    light(white) { return lamps[+!!white] || (lamps[+!!white] = shine(white).catch(e => { delete lamps[+!!white]; throw e; })); }
  };
  const graphics = async back => {
    const mine = ++engine.round, over = () => mine !== engine.round || gl.isContextLost();      // lost again while it was coming back
    if (!back) { for (const s of stages) { s.gone = true; if (s.show) s.show(); } return; }
    later = gl.getExtension("KHR_parallel_shader_compile"); for (const k in lamps) delete lamps[k]; renderer.setScissorTest(true);
    // what the visitor is looking at comes back first, and what nobody needs yet comes last
    const all = [...stages].sort((a, b) => b.seen - a.seen); for (const s of all) s.waiting = true;
    for (const s of all) { s.lit = s.relight(); s.hurry = s.seen; await s.prepare(); s.hurry = false; if (over()) return; s.gone = false; if (s.show) s.show(); }
    for (const s of all) { await s.prepare(); if (over()) return; }
  };
  canvas.addEventListener("webglcontextlost", () => graphics(false)); canvas.addEventListener("webglcontextrestored", () => graphics(true));
  return engine;
}
async function shine(white) {
  const { renderer } = engine, room = studio(white), view = new THREE.PerspectiveCamera(), paper = new THREE.WebGLRenderTarget(1, 1, { encoding: THREE.RGBEEncoding });
  const setup = work => () => { renderer.shadowMap.enabled = false; renderer.toneMapping = THREE.NoToneMapping; renderer.outputEncoding = THREE.LinearEncoding; renderer.setRenderTarget(paper); try { return work(); } finally { renderer.setRenderTarget(null); renderer.autoClear = true; } };
  for (const m of room.children) await patiently(setup(() => renderer.compile(m, view)));
  const maker = await patiently(setup(() => new THREE.PMREMGenerator(renderer))); await beat();
  const light = setup(() => maker.fromScene(room, .035))().texture; maker.dispose(); paper.dispose(); return light;
}
// The very first time something is drawn, the graphics card stops everything for a moment. So each piece is drawn by itself once, out of sight.
const alone = (stage, object, m) => {
  const { renderer } = engine, { scene, camera } = stage, solo = new THREE.Scene(), was = [object.material, object.visible, object.frustumCulled]; solo.autoUpdate = false; solo.environment = scene.environment;
  solo.children = [...scene.children.filter(o => o.isLight), object]; object.material = m; object.visible = true; object.frustumCulled = false;
  stage.enter(); renderer.setViewport(0, 0, 4, 4); renderer.setScissor(0, 0, 4, 4); renderer.shadowMap.autoUpdate = false; renderer.shadowMap.needsUpdate = true;
  try { renderer.render(solo, camera); } finally { [object.material, object.visible, object.frustumCulled] = was; forget(m); }
};
// Get everything in `roots` ready to draw. Each piece gets a frame of its own, or the page would stutter while someone scrolls.
// In a `hurry` they go together: that is for the first cone, while its picture is still standing in, and what it has no use for yet (`later`) is left out.
async function prepare(stage, roots) {
  const { renderer, later } = engine, { scene, camera, hurry } = stage, list = new Map(), textures = new Set();
  const fresh = m => !renderer.properties.get(m).currentProgram, all = m => Array.isArray(m) ? m : [m];
  // shadows are drawn with a material of their own, into a picture of their own, and before the lights are counted
  const lamp = { isLight: true, castShadow: true, layers: camera.layers, color: new THREE.Color(0), intensity: 0 };
  const shade = new THREE.WebGLRenderTarget(1, 1), use = (object, m) => {
    stage.enter(); const one = Object.create(scene), dark = m === object.customDepthMaterial; one.traverse = visit => visit(Object.create(object, { material: { value: m } })); if (!dark) { renderer.compile(one, camera); return; }
    one.traverseVisible = visit => visit(lamp); one.environment = null; renderer.setRenderTarget(shade); try { renderer.compile(one, camera); } finally { renderer.setRenderTarget(null); }
  };
  const visit = o => { if (hurry && o.userData.later && !o.visible) return; look(o); o.children.forEach(visit); }, look = o => { if (!o.material) return; for (const m of [...all(o.material), ...(o.userData.also || [])]) { if (fresh(m) && !list.has(m)) list.set(m, o); for (const k of ["map", "bumpMap", "emissiveMap"]) if (m[k] && m[k].image) textures.add(m[k]); } const d = o.customDepthMaterial; if (d && stage.shadows && fresh(d)) list.set(d, o); };
  roots.forEach(visit);
  const waiting = new Set(), rest = makeRest(), pause = () => !hurry || rest.due();
  if (later) { for (const [m, o] of list) { if (pause()) await rest(); if (!hurry) await finished(waiting, 2); if (fresh(m)) try { asking(() => use(o, m), waiting); } catch (e) { if (e !== EARLY) throw e; } } await finished(waiting); }
  for (const [m, o] of list) { if (!fresh(m)) continue; if (pause()) await rest(); await patiently(() => use(o, m)); forget(m); }
  shade.dispose();
  for (const t of textures) if (!renderer.properties.get(t).__webglTexture) { if (pause()) await rest(); renderer.initTexture(t); }
  await stage.lit; scene.updateMatrixWorld();
  for (const [m, o] of list) { if (m === o.customDepthMaterial) continue; if (pause()) await (hurry ? rest() : quiet()); await patiently(() => alone(stage, o, m)); }
}

/* ---------- a stage to show a treat on ---------- */
// The picture fills `host`; the treat itself is fitted to `spot`, a plain element the page lays out.
// `o` says how big the treat is, how it starts out, and whether it stands still.
// `spot` can also be a function that returns a moving box, for a treat that travels.
function makeStage(host, spot, o = {}) {
  if (!startEngine()) return null; const { renderer } = engine, canvas = document.createElement("canvas"), paper = canvas.getContext("2d"); if (!paper) return null; paper.globalCompositeOperation = "copy"; host.appendChild(canvas);
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(24, 1, .1, 40), turn = new THREE.Group(); camera.position.set(0, 0, 8.4); scene.add(turn);
  const key = new THREE.DirectionalLight(0xffefdf, o.vivid ? .5 : 1.4); key.castShadow = !o.vivid;
  key.shadow.mapSize.set(2048, 2048); key.shadow.bias = -.0006; key.shadow.normalBias = .012; key.shadow.radius = 2.5; scene.add(key, key.target);
  scene.add(new THREE.HemisphereLight(0xfff4ec, 0xe9d5cc, o.vivid ? .3 : .5));
  const rim = new THREE.DirectionalLight(o.white ? 0xffffff : 0xbfe9ff, o.vivid ? .3 : .9); rim.position.set(4, 1.5, -4); scene.add(rim);

  const stage = { host, renderer, canvas, scene, camera, turn, size: 1, home: new THREE.Vector3(), view: { w: 1, h: 1 }, look: { x: 0, y: 0, in: false }, pose: { yaw: -.42, pitch: -.3, spin: 0, held: false, ...o.pose }, each: [], strain: 0, seen: true, waiting: true, preparing: 0, gone: engine.gl.isContextLost() };
  stage.shadows = !o.vivid; stages.add(stage); scene.environment = engine.dim;
  stage.relight = () => engine.light(o.white).then(light => { scene.environment = light; if (stage.lamps) return stage.lamps(); }); stage.lit = stage.relight(); stage.lit.catch(() => {});
  stage.drop = () => { stage.draw = () => {}; stage.seen = false; stages.delete(stage); canvas.remove(); };
  // the engine is shared, so every scene sets it up its own way first
  stage.enter = () => { renderer.setRenderTarget(null); renderer.outputEncoding = THREE.sRGBEncoding; renderer.toneMapping = o.vivid ? THREE.NoToneMapping : THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = .98; renderer.shadowMap.enabled = !o.vivid; renderer.setViewport(0, 0, canvas.width, canvas.height); renderer.setScissor(0, 0, canvas.width, canvas.height); };
  const fit = () => {
    const w = host.clientWidth, h = host.clientHeight; if (!w || !h) return;
    const sharp = Math.min(devicePixelRatio || 1, 2, Math.sqrt(2.3e6 / (w * h))) * [1, 1, .8, .62][stage.strain];
    const pw = Math.floor(w * sharp), ph = Math.floor(h * sharp); if (canvas.width !== pw || canvas.height !== ph) { canvas.width = pw; canvas.height = ph; paper.globalCompositeOperation = "copy"; paper.imageSmoothingEnabled = false; } engine.fit(); camera.aspect = w / h; camera.updateProjectionMatrix();
    place(); if (stage.fitted) stage.fitted();
  };
  // Get everything in `roots` ready to draw. Nothing shows until the whole scene has been through here once.
  stage.prepare = async (...roots) => {
    stage.preparing++; try { await prepare(stage, roots.length ? roots : [scene]); await stage.lit; if (!roots.length) { await (stage.hurry ? beat() : quiet()); await patiently(() => stage.draw(performance.now() / 1000, 0)); } } catch (e) { /* then it gets ready as it is drawn */ }
    stage.preparing--; if (!roots.length) stage.waiting = false;
  };
  const travels = typeof spot === "function";
  const place = dt => {
    const w = host.clientWidth, h = host.clientHeight; if (!w || !h) return;
    const box = host.getBoundingClientRect(), at = travels ? spot(dt) : spot.getBoundingClientRect(), unit = 2 * Math.tan(Math.PI / 15) * camera.position.z / h;      // world units in one pixel
    stage.view.h = h * unit / 2; stage.view.w = w * unit / 2;
    stage.size = Math.min(at.height * unit / (o.tall || 3.02), at.width * unit / (o.wide || 2.1));
    stage.home.set((at.left + at.width / 2 - box.left - w / 2) * unit, (h / 2 - (at.top + at.height / 2 - box.top)) * unit + (o.up || .31) * stage.size, 0);
    const r = 1.9 * stage.size; Object.assign(key.shadow.camera, { left: -r, right: r, top: r, bottom: -r, near: 2, far: 13 }); key.shadow.camera.updateProjectionMatrix();
  };
  stage.fit = fit; new ResizeObserver(fit).observe(host); if (!travels) new ResizeObserver(fit).observe(spot); fit();

  // drag to spin, with a little glide; a tap that never moves goes to stage.tap
  const { pose, look } = stage; let x = 0, y = 0, moved = 0, press = 0;
  const holding = on => { clearTimeout(press); if (stage.hold) stage.hold(on); };                                     // a finger that rests on the treat
  const release = () => { holding(false); pose.held = false; };
  const track = e => { const r = host.getBoundingClientRect(); look.x = (e.clientX - r.left) / r.width * 2 - 1; look.y = 1 - (e.clientY - r.top) / r.height * 2; look.in = true; };
  host.addEventListener("pointerdown", e => { if (e.button || e.ctrlKey) return; track(e); pose.held = true; moved = 0; x = e.clientX; y = e.clientY; pose.spin = 0; host.setPointerCapture(e.pointerId); if (stage.hold) press = setTimeout(() => holding(true), 170); });
  host.addEventListener("pointermove", e => {
    track(e); if (!pose.held) return; if (!e.buttons) { release(); return; }
    moved += Math.abs(e.clientX - x) + Math.abs(e.clientY - y);
    if (moved > 7) { clearTimeout(press); pose.spin = (e.clientX - x) * .011; pose.yaw += pose.spin; if (e.pointerType === "mouse") pose.pitch = clamp(pose.pitch + (e.clientY - y) * .006, -.6, .5); }
    x = e.clientX; y = e.clientY;
  });
  host.addEventListener("pointerup", e => { holding(false); if (pose.held && moved <= 7 && stage.tap) { track(e); stage.tap(look.x, look.y); } pose.held = false; if (e.pointerType !== "mouse") look.in = false; });
  host.addEventListener("pointercancel", () => { release(); look.in = false; }); host.addEventListener("lostpointercapture", release);
  host.addEventListener("pointerleave", () => { look.in = false; });
  if (o.hold) host.addEventListener("contextmenu", e => { if (e.pointerType !== "mouse") e.preventDefault(); });           // a long press is for sipping

  new IntersectionObserver(es => { stage.seen = es[es.length - 1].isIntersecting; }, { rootMargin: "-80px 0px -4px" }).observe(o.watch || host);   // the page's top bar hides the first 80px
  let last = 0, slow = 0, frames = 0, shade = 0, awake = 0;
  const frame = now => {
    requestAnimationFrame(frame); const gap = now - last; last = now; if (!stage.seen || document.hidden || stage.waiting) { frames = slow = 0; return; }
    // if the device can't keep up, soften the picture a step at a time, but never while the treat is on its way
    if (!stage.busy && !stage.preparing && !building && !flight.on && gap < 250 && ++frames > 20) { slow += gap; if (frames === 65) { if (slow / 45 > 27 && stage.strain < 3) { stage.strain++; fit(); } frames = slow = 0; } }
    stage.draw(now / 1000, Math.min(gap / 1000, .05));
  };
  stage.draw = (time, dt) => {
    if (travels) place(dt);
    awake = Math.min(1, awake + dt / 2); const sway = smooth(0, 1, awake);                              // starts from rest, exactly like the picture it takes over from
    if (!pose.held) { pose.yaw += pose.spin; pose.spin *= Math.pow(.95, dt * 60); }
    turn.rotation.set(pose.pitch, pose.yaw + (calm ? 0 : Math.sin(time * .53) * .07 * sway), 0);
    turn.position.copy(stage.home); if (!calm && !o.still) turn.position.y += Math.sin(time * .8) * .03 * sway; turn.scale.setScalar(stage.size);
    const ease = 1 - Math.pow(.94, dt * 60);
    look.sx = mix(look.sx || 0, look.in ? look.x : 0, ease); look.sy = mix(look.sy || 0, look.in ? look.y : 0, ease);
    key.position.set(-3 + look.sx * 3.2, 4.4 + look.sy * 1.6, 5.2).add(turn.position); key.target.position.copy(turn.position);
    for (const step of stage.each) step(time, dt);
    renderer.shadowMap.autoUpdate = false; renderer.shadowMap.needsUpdate = !stage.strain || ++shade % (stage.strain + 1) === 0;       // tired devices refresh shadows less often
    stage.enter(); renderer.render(scene, camera); paper.drawImage(engine.canvas, 0, engine.canvas.height - canvas.height, canvas.width, canvas.height, 0, 0, canvas.width, canvas.height); if (stage.after) stage.after();
  };
  requestAnimationFrame(frame); return stage;
}
// Pieces hang in the air, drift, and slide away from the pointer.
function makeDrift(stage) {
  const sets = {}, leaving = [], hand = new THREE.Vector3(), push = new THREE.Vector3(); let on = null;
  stage.each.push((time, dt) => {
    for (let n = leaving.length - 1; n >= 0; n--) { const p = leaving[n]; p.fade -= dt * 4; p.item.scale.multiplyScalar(Math.max(.001, 1 - dt * 9)); if (p.fade <= 0) { p.item.visible = false; leaving.splice(n, 1); } }
    if (!on) return; const narrow = stage.view.w < stage.view.h * .9;
    for (const p of on) {
      p.item.visible = !narrow || p.phone === 1; if (!p.item.visible) continue;
      const far = (stage.camera.position.z - p.z) / stage.camera.position.z, bob = calm ? 0 : 1;
      if (p.near) p.rest.set(stage.home.x + p.x * stage.size, stage.home.y + p.y * stage.size, p.z);                  // stays beside the treat
      else p.rest.set(p.x * (narrow ? 1.12 : 1) * stage.view.w * far, stage.home.y + p.y * (narrow ? 1.05 : 1) * stage.view.h * far, p.z);
      p.rest.x += Math.sin(time * .5 + p.phase) * .06 * bob; p.rest.y += Math.sin(time * .7 + p.phase * 2) * .08 * bob;
      if (stage.look.in && !calm) {
        hand.set(stage.look.x * stage.view.w * far, stage.look.y * stage.view.h * far, p.z); push.subVectors(p.at, hand); const d = push.length() || 1;
        if (d < 1.1) p.speed.addScaledVector(push, (1.1 - d) * 16 * dt / d);
      }
      p.speed.addScaledVector(push.subVectors(p.rest, p.at), 14 * dt).multiplyScalar(Math.pow(.9, dt * 60)); p.at.addScaledVector(p.speed, dt);
      p.grow = calm ? 1 : Math.min(1, p.grow + dt * 2.2); const g = 1 - Math.pow(1 - p.grow, 3);
      p.item.position.copy(p.at); p.item.scale.setScalar(p.size * g * (p.near ? stage.size : (narrow ? .62 : 1) * clamp(stage.view.w / 2.2, .8, 1.15))); if (p.near) { p.item.rotation.z = p.near.turn + Math.sin(time * .9 + p.phase) * .07 * bob; continue; }
      const spin = p.speed.length() * dt * .9 + dt * .1 * bob; p.item.rotation.x += spin * p.roll[0]; p.item.rotation.y += spin * p.roll[1]; p.item.rotation.z += spin * p.roll[2];
    }
  });
  const make = name => {
    if (sets[name]) return sets[name];
    const random = seeded(name.length * 97 + 5);
    sets[name] = PIECES[name]().map(([item, x, y, z, size, phone, near]) => { const holder = new THREE.Group(); holder.add(item); holder.rotation.set(-.35 + random() * .5, (x > 0 ? -1 : 1) * (.25 + random() * .4), random() * 1.4 - .7); if (near) holder.rotation.set(0, 0, near.turn); holder.visible = false; stage.scene.add(holder); return { item: holder, x, y, z, size, phone, near, phase: random() * 6.3, roll: [random() - .5, random() - .5, (random() - .5) * 1.4], at: new THREE.Vector3(), rest: new THREE.Vector3(), speed: new THREE.Vector3(), grow: 0 }; });
    return sets[name];
  };
  const show = name => {                                                                                    // no name: everything leaves
    if (on) for (const p of on) { if (calm || !p.item.visible) p.item.visible = false; else { p.fade = 1; leaving.push(p); } }
    on = name ? make(name) : null; if (!on) return; for (const p of on) { const n = leaving.indexOf(p); if (n >= 0) leaving.splice(n, 1); }
    for (const p of on) { p.grow = 0; p.speed.set(0, 0, 0); if (p.near) p.at.set(stage.home.x + p.x * .5 * stage.size, stage.home.y + p.y * .6 * stage.size, p.z); else p.at.set(p.x * stage.view.w * .4, stage.home.y + p.y * stage.view.h * .4, p.z); }
  };
  show.make = name => make(name).map(p => p.item); return show;
}
// Crumbs that fly off a bite, or drops off a splash.
function makeCrumbs(stage, shape = crumbGeometry(1, 4.4), material = new THREE.MeshStandardMaterial({ roughness: .7, flatShading: true })) {
  const max = 64, mesh = new THREE.InstancedMesh(shape, material, max), bits = [], o = new THREE.Object3D(); let next = 0;
  for (let n = 0; n < max; n++) { bits.push({ at: new THREE.Vector3(), speed: new THREE.Vector3(), life: 0, size: 0, roll: Math.random() * 6 }); mesh.setColorAt(n, new THREE.Color()); }
  mesh.frustumCulled = false; mesh.visible = false; stage.scene.add(mesh);
  stage.each.push((time, dt) => {
    if (!mesh.visible) return; let alive = false;
    bits.forEach((b, n) => { b.life -= dt; if (b.life > 0) { alive = true; b.speed.y -= 7 * dt; b.at.addScaledVector(b.speed, dt); } o.position.copy(b.at); o.rotation.set(b.roll + time * 5, b.roll * 2 + time * 4, 0); o.scale.setScalar(b.life > 0 ? b.size * Math.min(1, b.life * 4) : 0); o.updateMatrix(); mesh.setMatrixAt(n, o.matrix); });
    mesh.instanceMatrix.needsUpdate = true; mesh.visible = alive;
  });
  return (from, way, colors, count, by = 1) => {                                                            // by: how big the treat is on this screen
    if (calm) return;
    for (let n = 0; n < count; n++) {
      const k = next++ % max, b = bits[k]; b.at.copy(from); b.at.x += (Math.random() - .5) * .3 * by; b.at.y += (Math.random() - .5) * .3 * by; b.at.z += Math.random() * .2 * by;
      b.speed.set(way.x * 1.6 + (Math.random() - .5) * 2.8, way.y + 1 + Math.random() * 1.8, way.z * 1.4 + (Math.random() - .2) * 1.4); if (by !== 1) b.speed.multiplyScalar(Math.sqrt(by)); b.life = .7 + Math.random() * .7; b.size = (.016 + Math.random() * Math.random() * .06) * by;
      mesh.setColorAt(k, linear(colors[Math.floor(Math.random() * colors.length)]));
    }
    mesh.instanceColor.needsUpdate = true; mesh.visible = true;
  };
}
// Cold air rolling off the ice.
function makeMist(stage) {
  if (calm) return;
  const c = document.createElement("canvas"); c.width = c.height = 128; const g = c.getContext("2d"), fade = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  fade.addColorStop(0, "rgba(255,255,255,.9)"); fade.addColorStop(.5, "rgba(255,255,255,.32)"); fade.addColorStop(1, "rgba(255,255,255,0)"); g.fillStyle = fade; g.fillRect(0, 0, 128, 128);
  const map = new THREE.CanvasTexture(c), puffs = Array.from({ length: 3 }, (_, n) => { const p = new THREE.Sprite(new THREE.SpriteMaterial({ map, transparent: true, depthWrite: false, opacity: 0 })); stage.scene.add(p); return { p, n, start: n / 3, side: n % 2 ? 1 : -1 }; });
  stage.each.push(time => {
    for (const { p, n, start, side } of puffs) {
      p.visible = stage.strain < 1; const t = (time * .11 + start) % 1, s = stage.size;
      p.position.set(stage.home.x + side * (.35 + t * .75) * s, stage.home.y + (.5 - t * 1.7) * s, (n % 2 ? -.7 : .7) * s); p.scale.set((1.1 + t * 1.3) * s, (.7 + t * .7) * s, 1); p.material.opacity = Math.sin(t * Math.PI) * .2; p.material.rotation = side * t;
    }
  });
}

/* ---------- what both scenes share ---------- */
function openScene(root) {
  const find = q => root.querySelector(q), all = q => [...root.querySelectorAll(q)], hint = find(".treat-hint");
  return {
    find, all, host: find(".treat-stage"), word: find(".treat-word"), flat: find(".treat-flat"), spot: find(".treat-spot"),
    say: text => { hint.textContent = text; }, press: (key, value) => all(`[data-${key}]`).forEach(b => b.setAttribute("aria-pressed", b.dataset[key] === value))
  };
}
// No 3D here: the poster cut-out stays, and leans toward the pointer.
function stayFlat(root, { host, flat }) {
  root.classList.add("no3d"); host.removeAttribute("tabindex"); host.removeAttribute("role"); host.setAttribute("aria-hidden", "true");
  if (!calm) host.addEventListener("pointermove", e => { const r = host.getBoundingClientRect(); flat.style.transform = `perspective(700px) rotateY(${((e.clientX - r.left) / r.width - .5) * 26}deg) rotateX(${(.5 - (e.clientY - r.top) / r.height) * 14}deg)`; });
}
// Arrow keys turn the treat, and screen readers hear which side is showing.
function turnByKeys(host, pose) {
  const facing = () => { const deg = Math.round(((pose.yaw * 180 / Math.PI) % 360 + 360) % 360) % 360; host.setAttribute("aria-valuenow", deg); host.setAttribute("aria-valuetext", deg < 45 || deg > 315 ? "Front" : deg < 135 ? "Left side" : deg < 225 ? "Back" : "Right side"); };
  host.addEventListener("keydown", e => { const step = { ArrowLeft: -.26, ArrowRight: .26 }[e.key]; if (!step) return; e.preventDefault(); pose.yaw += step; facing(); });
  host.addEventListener("pointerup", facing); facing(); return facing;
}
const small = () => innerWidth < 700 || (navigator.hardwareConcurrency || 8) <= 4;

/* ---------- the popsicle scene ---------- */
const SAUCES = { choc: { name: "Chocolate syrup", color: 0x3a1206 }, milk: { name: "Condensed milk", color: 0xecc876 }, caramel: { name: "Caramel", color: 0xb0560a } };
const LAST = 5;                                                                                                        // the fifth bite finishes it
async function popScene(root) {
  const ui = openScene(root), { find, all, host, word, flat, say, press } = ui, flood = find(".treat-flood"), biteButton = find("[data-bite]");
  const names = Object.keys(FLAVORS), pops = {}; let flavor = "oreo", stage = null, dress = null;

  // A flavor is made first. Then milk rises over everything, the flavor changes underneath, and the milk drains away.
  let wave = false, wanted = flavor, ready = null, opened; const built = new Promise(done => { opened = done; });
  const wear = name => {
    flavor = name; root.dataset.flavor = name; word.textContent = FLAVORS[name].name; flat.style.backgroundPosition = names.indexOf(name) * 50 + "% 0";
    if (stage) { fresh(); for (const n in pops) if (pops[n].group) pops[n].group.visible = n === name; dress(name); }
  };
  const go = async name => {
    wanted = name; press("pop", name); if (wave) return; wave = true;                               // already on its way: it will end on the newest choice
    const flows = !calm && flood.animate; let covered = false, worn = false;
    try {
      while (!worn) {
        const next = wanted;
        if (stage) {
          if (!pops[next] || !pops[next].group) say(`Getting your ${FLAVORS[next].name} popsicle.`);
          await built;
          if (stage) try { await ready(next); } catch (e) { if (wanted !== next) continue; wanted = flavor; press("pop", flavor); say("That flavor didn't load. Check your connection and tap it again."); break; }
        }
        if (flows && !covered && wanted === next) { covered = true; sound("wave"); await flood.animate([{ transform: getComputedStyle(flood).transform }, { transform: "translateY(0)" }], { duration: 560, easing: "cubic-bezier(.5,0,.3,1)", fill: "forwards" }).finished; }
        if (wanted === next) { wear(next); worn = true; }
      }
    } finally {
      wave = false; if (worn) say(`${FLAVORS[flavor].name} popsicle. ${stage ? "Tap it to take a bite." : ""}`);
      if (covered) { if (stage) stage.draw(performance.now() / 1000, 0); flood.animate([{ transform: "translateY(0)" }, { transform: "translateY(100%)" }], { duration: 680, easing: "cubic-bezier(.5,0,.25,1)", fill: "forwards" }); }
    }
  };
  all("[data-pop]").forEach(b => b.addEventListener("click", () => { if (b.dataset.pop !== wanted) go(b.dataset.pop); }));

  if (window.THREE) stage = makeStage(host, ui.spot);
  if (!stage) { stayFlat(root, ui); return null; }
  const { turn, camera, pose } = stage, few = small();
  let warm = false; const lean = new THREE.Group(); lean.rotation.z = -.24; turn.add(lean);
  const stick = makeStick(); lean.add(stick);
  ready = name => (pops[name] || (pops[name] = { done: makePop(name, few).then(async group => { group.visible = false; lean.add(group); if (warm) { await stage.prepare(group); await beat(); await stage.prepare(...dress.make(name)); } pops[name].group = group; }) })).done.catch(e => { delete pops[name]; throw e; });
  try { await ready(flavor); } catch (e) { stage.drop(); stage = null; stayFlat(root, ui); opened(); return null; }
  pops[flavor].group.visible = true; await beat();
  const sauce = makeSauce(); lean.add(sauce);
  dress = makeDrift(stage); dress(flavor); const burst = makeCrumbs(stage); makeMist(stage);

  /* bites */
  let count = 0, finishing = false, rise = 0, fall = 0, chomps = []; const kick = new THREE.Vector3(), kickSpeed = new THREE.Vector3(), origin = new THREE.Vector3(), way = new THREE.Vector3(), spotAt = new THREE.Vector3(), back = new THREE.Matrix4();
  const left = () => { const n = LAST - count; return n === 1 ? "1 bite left" : n + " bites left"; };
  const clear = () => { for (const b of cut.bites.value) b.set(0, 0, 0, 0); chomps = []; count = 0; };
  function fresh() { clear(); finishing = false; fall = 0; rise = calm ? 0 : 1; undress(); }
  // Follow a line through the popsicle, bites included, to the first ice it meets.
  const strike = (from, line) => { for (let t = 2, n = 0; n < 160 && t < 30; n++) { const x = from.x + line.x * t, y = from.y + line.y * t, z = from.z + line.z * t, d = Math.max(bodyAt(x, y, z), -biteAt(x, y, z)); if (d < .004) return [x, y, z]; t += Math.max(d * .8, .004); } return null; };
  const eye = () => { lean.updateWorldMatrix(true, false); back.copy(lean.matrixWorld).invert(); return origin.copy(camera.position).applyMatrix4(back); };
  const chomp = hit => {
    if (!hit || finishing || rise > .3) return false;
    const n = normalAt(...hit), c = cut.bites.value[count], w = cut.ways.value[count]; way.normalize(); w.set(way.x - n[0], way.y - n[1], way.z - n[2]).normalize();
    // a bite near an edge starts from that edge and goes right through; one in the middle only scoops
    const side = smooth(.1, .3, Math.abs(hit[0])), top = smooth(.6, .95, Math.abs(hit[1])), edge = Math.max(side, top);
    c.set(hit[0] + Math.sign(hit[0]) * side * .21, hit[1] + Math.sign(hit[1]) * top * .19, hit[2] * (1.5 - 1.4 * edge), .01); chomps.push({ c, to: .44 + Math.random() * .06, age: 0 }); count++;
    spotAt.set(...hit).applyMatrix4(lean.matrixWorld); const push = w.clone().transformDirection(lean.matrixWorld); kickSpeed.addScaledVector(push, calm ? 0 : 2.4);
    sound("bite"); const f = FLAVORS[flavor]; burst(spotAt, push.multiplyScalar(-1), [...(f.big ? f.crumbs : []), f.inside, f.inside], few ? 14 : 24);
    if (count === LAST) { finishing = true; chomps.push({ c: cut.bites.value[LAST], from: spotAt.set(...hit).clone(), to: 3.4, age: -.32, end: true }); say("All gone! Here comes a fresh one."); setTimeout(() => { if (finishing) { fall = .001; sound("gone"); } }, 1500); }
    else say(left() + ".");
    if (on && !drain && flow < 1.3) { const before = land.y; if (Math.abs(aim() - before) > .08) cut.old.value.x = count; }      // the top was bitten off while the sauce is still pouring
    return true;
  };
  stage.tap = (x, y) => { const from = eye(); way.set(x, y, .5).unproject(camera).applyMatrix4(back).sub(from).normalize(); chomp(strike(from, way)); };
  biteButton.addEventListener("click", () => {
    const from = eye(), side = from.z > 0 ? 1 : -1;
    for (const [x, y] of [[-.4, .98], [.42, .72], [-.46, .2], [.44, -.12], [0, -.6], [0, .4], [0, -.9]].slice(count).concat([[0, 0], [.3, -.8], [-.3, -.8]])) { way.set(x * side, y, .2 * side).sub(from).normalize(); const hit = strike(from, way); if (hit) { chomp(hit); return; } }
  });

  /* sauces */
  const pour = cut.pour.value, stream = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 1, 14, 1, true), new THREE.MeshStandardMaterial({ roughness: .13, envMapIntensity: .95 })); stream.visible = false; stage.scene.add(stream);
  let on = null, flow = 0, drain = false, low = FULL; const topAt = new THREE.Vector3(), land = new THREE.Vector3(0, 1.18, 0), old = cut.old.value, above = new THREE.Vector3(), down = new THREE.Vector3(0, -1, 0);
  // Find the highest ice that is left, a little in favor of the middle. Bites count at their full size, even while they still grow.
  function aim() {
    const now = chomps.map(b => b.c.w); let best = -9; for (const b of chomps) if (!b.end) b.c.w = b.to;
    for (let x = -.5; x <= .501; x += .1) for (const z of [0, -.14, .14]) { const hit = strike(above.set(x, 4, z), down); if (hit && hit[1] - Math.abs(x) * .3 - Math.abs(z) * .1 > best) { best = hit[1] - Math.abs(x) * .3 - Math.abs(z) * .1; land.set(...hit); } }
    chomps.forEach((b, n) => { b.c.w = now[n]; }); land.y -= .03; low = Math.min(FULL, land.y - .5); return land.y;
  }
  let bottle = null, held = false;      // the hand that squeezes the sauce comes once everything else is ready
  function undress() { on = null; flow = 0; drain = false; sauce.visible = stream.visible = false; pour.set(9, 0, 0); if (bottle) bottle.stop(); press("sauce", null); }
  all("[data-sauce]").forEach(b => b.addEventListener("click", () => {
    const id = b.dataset.sauce; if (finishing || wave) return;
    if (id === on) { on = null; drain = true; if (bottle) bottle.stop(); press("sauce", null); say(`${SAUCES[id].name} wiped off.`); return; }
    if (on && !drain) { cut.under.value.copy(cut.sauce.value); pour.z = 1; old.y = old.x; old.z = low; } else pour.z = 0;
    aim(); old.x = count; held = !!bottle && bottle.ready; if (held) bottle.start(SAUCES[id].color, 1.35);
    on = id; drain = false; cut.sauce.value.copy(linear(SAUCES[id].color)); stream.material.color.copy(cut.sauce.value); flow = calm ? 9 : held ? -.22 : 0; pour.x = 1.6; pour.y = 0; sauce.visible = true; sound("sauce");
    press("sauce", id); say(`${SAUCES[id].name} poured on.`);
  }));

  /* slow drips from the bottom edge */
  const drops = calm ? [] : [-.36, .3].map((x, n) => { const m = new THREE.Mesh(new THREE.SphereGeometry(1, 14, 10), new THREE.MeshStandardMaterial({ roughness: .25 })); lean.add(m); return { m, x, z: n ? .2 : .12, t: -2 - n * 2.6 }; });

  stage.each.push((time, dt) => {
    for (const b of chomps) { b.age += dt; if (b.age < 0) continue; if (b.end && b.c.w === 0) b.c.set(b.from.x, b.from.y, b.from.z, .01); b.c.w = Math.max(.01, b.to * (1 - Math.pow(1 - clamp(b.age / (b.end ? .5 : .13), 0, 1), 3))); }
    kickSpeed.addScaledVector(kick, -160 * dt).multiplyScalar(Math.pow(.82, dt * 60)); kick.addScaledVector(kickSpeed, dt); turn.position.add(kick);
    if (fall > 0) { fall += dt; turn.position.y -= calm ? 0 : fall * fall * 9; if (fall > .75 || calm) { fresh(); sound("pop"); } }
    if (rise > 0) { rise = Math.max(0, rise - dt * 1.25); const t = 1 - rise, k = t - 1; turn.position.y -= (1 - (1 + 2.4 * k * k * k + 1.4 * k * k)) * 3.4 * stage.size; }
    topAt.copy(land).applyMatrix4(lean.matrixWorld);
    if (bottle && bottle.show > .001) { const room = bottle.show * (innerWidth <= 900 ? .36 : .27); turn.scale.multiplyScalar(1 - room); turn.position.y -= room * 1.25 * stage.size; }      // it ducks to make room for the hand
    if (sauce.visible) {
      if (drain) { pour.x += dt * 2.6; pour.y = Math.max(0, pour.y - dt * 2); pour.z = 0; if (pour.x > 1.6) { drain = false; sauce.visible = false; pour.set(9, 0, 0); } }
      else if (flow < 6) { flow += dt; const a = smooth(.25, 1.9, flow), b = 1 - Math.pow(1 - clamp((flow - .6) / 4.4, 0, 1), 2.4); pour.x = mix(land.y + .42, low, a); pour.y = RUN * b; }
      else { pour.x = low; pour.y = RUN; if (pour.z) pour.z = 0; }
      stream.visible = !drain && flow > 0 && flow < 1.7;
      if (stream.visible) {
        const top = held ? Math.min(bottle.tip.y, topAt.y + .26 * stage.size) : stage.view.h * 1.2, head = Math.max(topAt.y, top - flow * 14), tail = flow > 1.15 ? mix(top, topAt.y, (flow - 1.15) / .5) : top, wide = (held ? .04 : .055) * stage.size * (1 - .5 * smooth(1.1, 1.7, flow));
        stream.scale.set(wide, Math.max(.001, tail - head), wide); stream.position.set((held ? bottle.tip.x : topAt.x) + Math.sin(time * 9) * .006, (head + tail) / 2, topAt.z);
      }
    }
    for (const d of drops) {
      d.t += dt; const grown = clamp(d.t / 3, 0, 1), gone = Math.max(0, d.t - 3), drop = gone * gone * 3.4; d.m.visible = d.t > 0 && !finishing && count < 4 && rise === 0;
      if (d.t <= 0) d.m.material.color.copy(linear(FLAVORS[flavor].inside));
      d.m.position.set(d.x + Math.sin(.24) * drop * .6, -1.185 - grown * .035 - drop, d.z); d.m.scale.set(.028 * grown, .028 * grown * (1 + .5 * grown + Math.min(gone * 3, .6)), .028 * grown); if (d.t > 4.2) d.t = -1.5 - Math.random() * 5;
    }
    lean.updateWorldMatrix(true, false); cut.eye.value.copy(camera.position).applyMatrix4(back.copy(lean.matrixWorld).invert());
    pops[flavor].group.userData.view(cut.eye.value, count > 0 || !warm);
  });

  // prepare the bitten look and the sauce now, so the first bite and the first pour don't stutter
  await stage.prepare(); sauce.visible = true; stage.draw(0, 0); sauce.visible = false; warm = true; stage.draw(0, 0);

  turnByKeys(host, pose);
  stage.show = () => root.classList.toggle("is3d", !stage.gone); stage.show(); opened(); say("Drag to spin it. Tap to take a bite.");
  // make the hand and the other flavors while nobody is waiting
  stage.busy = true;
  if (window.Bottle && !calm) { bottle = Bottle.makeBottle(stage, () => topAt, few, { size: () => innerWidth <= 900 ? .44 : .5, tilt: 2.08, gap: .2 }); bottle.finished.then(() => stage.prepare(bottle.group)).then(() => { bottle.ready = true; }); }
  (async () => { for (const n of names) { await new Promise(done => setTimeout(done, 900)); try { await ready(n); } catch (e) { /* tried again when chosen */ } } stage.busy = false; })();
  return Object.assign(stage, { pops, chomp, strike, eye, cut, go, hand: () => bottle });
}
/* ---------- the lemonade scene ---------- */
const LOOK = .21;                                                                                                      // how far down into the cup you look
async function lemonScene(root) {
  const ui = openScene(root), { find, all, host, word, flat, say, press } = ui, sip = find("[data-sip]"), wash = find(".treat-wash"), rise = find(".treat-rise"), price = find("[data-price]"), names = Object.keys(DRINKS);
  let flavor = "classic", stage = null, cup = null, washing = false;

  // Lemonade climbs the whole scene as you scroll to it.
  if (!calm) {
    let queued = false; const climb = () => { queued = false; const r = root.getBoundingClientRect(), t = clamp((innerHeight * .96 - r.top) / (innerHeight * .8), 0, 1); rise.style.transform = `translateY(${((1 - t * (2 - t)) * 100).toFixed(2)}%)`; };
    const ask = () => { if (!queued) { queued = true; requestAnimationFrame(climb); } }; addEventListener("scroll", ask, { passive: true }); addEventListener("resize", ask); climb();
  }
  const dress = name => { root.dataset.flavor = name; word.textContent = DRINKS[name].short; price.textContent = DRINKS[name].price; flat.style.backgroundPosition = names.indexOf(name) * 50 + "% 0"; };
  let colorIn = () => {};
  const go = async name => {
    flavor = name; press("lemon", name); if (washing) return; washing = true;
    let shown; do {
      shown = flavor; colorIn(shown); wash.dataset.flavor = shown;
      if (stage) sound("wave");
      if (!calm && wash.animate) await wash.animate([{ transform: "translateY(104%)" }, { transform: "translateY(0)" }], { duration: 760, easing: "cubic-bezier(.45,0,.3,1)", fill: "forwards" }).finished;
      dress(shown); wash.getAnimations && wash.getAnimations().forEach(a => a.cancel());
    } while (shown !== flavor);
    washing = false; say(`${DRINKS[flavor].name}, ${DRINKS[flavor].price} birr. ${stage ? "Hold to sip." : ""}`);
  };
  all("[data-lemon]").forEach(b => b.addEventListener("click", () => { if (b.dataset.lemon !== flavor) go(b.dataset.lemon); }));

  if (window.THREE) stage = makeStage(host, ui.spot, { tall: 3.66, wide: 2.5, up: -.24, vivid: true, white: true, still: true, hold: true, pose: { yaw: -.1, pitch: LOOK } });
  if (!stage) { stayFlat(root, ui); return null; }
  const { turn, camera, pose, scene } = stage, few = small(), lean = new THREE.Group(); turn.add(lean);
  try { cup = await makeCup(few); } catch (e) { stage.drop(); stage = null; stayFlat(root, ui); return null; }
  lean.add(cup.group); cup.wear(flavor);
  const paint = (into, name) => into.value.forEach((c, k) => c.copy(linear(DRINKS[name].colors[k]))); paint(drink.now, flavor); paint(drink.was, flavor);
  let straw = flavor, washAt = 9;
  colorIn = name => { drink.was.value.forEach((c, k) => c.copy(drink.now.value[k])); paint(drink.now, name); washAt = calm ? 1.2 : -.2; drink.wash.value = washAt; straw = name; if (calm) cup.wear(name); if (full < .97) refill(); };
  makeDrift(stage)("classic");
  const wetness = new THREE.MeshStandardMaterial({ roughness: .1, envMapIntensity: .6 }), burst = makeCrumbs(stage, new THREE.SphereGeometry(1, 10, 8), wetness);
  const stream = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 1, 16, 1, true), new THREE.MeshStandardMaterial({ roughness: .1, envMapIntensity: .5 })); stream.visible = false; scene.add(stream);

  /* sipping: `full` runs from 1 down to 0 */
  let full = 1, sipping = false, gulp = 0, pouring = 0, empty = 0, started = 0; const at = new THREE.Vector3(), skyward = new THREE.Vector3(0, Math.cos(LOOK), Math.sin(LOOK)), up = new THREE.Vector3(), slosh = new THREE.Vector3(), swing = new THREE.Vector3(), q = new THREE.Quaternion();
  const tell = () => { if (!pouring && !empty) say(full > .97 ? "Hold to sip. Drag to spin." : `${Math.max(1, Math.round(full * 100))}% left.`); };
  const start = () => { if (sipping || pouring || empty) return; sipping = true; started = performance.now(); sip.classList.add("on"); };
  const stop = () => { if (!sipping) return; sipping = false; sip.classList.remove("on"); if (performance.now() - started < 220) { gulp = .12; sound("gulp"); } tell(); };
  function refill() { if (pouring) return; empty = 0; gulp = 0; sipping = false; sip.classList.remove("on"); pouring = .0001; }
  stage.hold = on => { if (on) start(); else stop(); };
  sip.addEventListener("pointerdown", e => { if (e.button) return; sip.setPointerCapture(e.pointerId); start(); });
  for (const end of ["pointerup", "pointercancel", "lostpointercapture", "blur"]) sip.addEventListener(end, stop);
  sip.addEventListener("contextmenu", e => e.preventDefault());
  let byKey = false;
  sip.addEventListener("keydown", e => { if (e.key !== " " && e.key !== "Enter") return; e.preventDefault(); if (!e.repeat) { byKey = true; start(); } });
  sip.addEventListener("keyup", e => { if (e.key === " " || e.key === "Enter") { e.preventDefault(); stop(); byKey = false; } });
  sip.addEventListener("click", e => { if (e.detail === 0 && !byKey && !pouring && !empty) { gulp = .2; sound("gulp"); } });            // screen readers click without pressing

  let straws = null, swung = 0;                                                                                       // the sip you hear, and when the ice last knocked
  let roll = 0, rollSpeed = 0, lastYaw = pose.yaw, lastPitch = pose.pitch, lastRoll = 0;
  stage.each.push((time, dt) => {
    /* the cup leans into a spin and stands back up */
    const spin = dt ? (pose.yaw - lastYaw) / dt : 0; lastYaw = pose.yaw; if (!pose.held) pose.pitch = mix(pose.pitch, LOOK, 1 - Math.pow(.93, dt * 60));
    const lift = calm ? 0 : clamp(-spin * .045, -.34, .34); rollSpeed += ((lift - roll) * 70 - rollSpeed * 9) * dt; roll += rollSpeed * dt;
    lean.rotation.z = roll; lean.position.set(CUP.low * Math.sin(roll), CUP.low - CUP.low * Math.cos(roll), 0);
    /* the drink lags behind the cup, then swings level */
    if (!calm) { slosh.x += clamp(roll - lastRoll, -.05, .05) * 1.1 + spin * dt * .05; slosh.z += clamp(pose.pitch - lastPitch, -.05, .05) * .9; swing.addScaledVector(slosh, -95 * dt).multiplyScalar(Math.pow(.955, dt * 60)); slosh.addScaledVector(swing, dt); slosh.clampLength(0, .42); }
    lastRoll = roll; lastPitch = pose.pitch;

    if (sipping || gulp > 0) { const take = Math.min(full, dt / 3.6, gulp > 0 && !sipping ? gulp : 1); full -= take; if (!sipping) { gulp -= take; if (gulp <= .001) { gulp = 0; tell(); } } if (!calm) swing.x += Math.sin(time * 17) * .05; if (full <= .001) { full = 0; gulp = 0; sipping = false; sip.classList.remove("on"); empty = .001; sound("slurp"); say("All gone! Here comes a refill."); } }
    if (empty > 0) { empty += dt; if (empty > 1.1) refill(); }
    if (pouring > 0) {
      const before = pouring; if (before < .001) sound("pour"); pouring += dt / (calm ? .3 : 1.7); if (pouring > .16) full = Math.max(full, smooth(.16, 1, pouring));
      if (!calm && before < .2 && pouring >= .2) { at.set(-.1, drink.level.value.w + .1, .1).applyMatrix4(cup.group.matrixWorld); burst(at, up.set(0, .7, .3), DRINKS[flavor].colors.slice(0, 2), few ? 16 : 30); }
      if (pouring >= 1) { pouring = 0; full = 1; tell(); if (!calm) { sound("splash"); at.set(0, CUP.high, .2).applyMatrix4(cup.group.matrixWorld); burst(at, up.set(0, 1, .4), DRINKS[flavor].colors.slice(0, 2), few ? 14 : 26); swing.x += 1.1; swing.z += .6; } }
    }
    if (sipping && !straws && window.Sound) straws = Sound.sip() || { set() {}, stop() {} }; else if (!sipping && straws) { straws.stop(); straws = null; } if (straws) straws.set(full);
    if (Math.abs(spin) > 5 && time - swung > .28 && full > .2) { swung = time; sound("clink"); }
    const busy = pouring > 0 ? 1.6 : sipping ? .8 : .35; drink.stir.value = calm ? 0 : mix(drink.stir.value, busy, 1 - Math.pow(.95, dt * 60)); drink.time.value = calm ? 0 : time;
    if (washAt < 1.2) { const before = washAt; washAt += dt / .62; if (before < .5 && washAt >= .5) cup.wear(straw); } drink.wash.value = washAt;

    turn.updateWorldMatrix(true, true); drink.inv.value.copy(cup.group.matrixWorld).invert(); drink.eye.value.copy(camera.position).applyMatrix4(drink.inv.value);
    up.copy(skyward).add(slosh).normalize().applyQuaternion(cup.group.getWorldQuaternion(q).invert()); drink.level.value.set(up.x, up.y, up.z, mix(CUP.floor + .015, CUP.full, full));
    cup.step(time, dt, sipping);

    stream.visible = pouring > 0 && pouring < .86 && !calm;
    if (stream.visible) {
      at.set(-.12, drink.level.value.w, .12).applyMatrix4(cup.group.matrixWorld); const high = stage.view.h * 1.2, head = Math.max(at.y, high - pouring * 26), tail = pouring > .7 ? mix(high, at.y, (pouring - .7) / .16) : high, thick = .085 * stage.size * (1 - .5 * smooth(.65, .86, pouring));
      stream.material.color.copy(drink.now.value[0]); stream.scale.set(thick, Math.max(.001, tail - head), thick); stream.position.set(at.x + Math.sin(time * 11) * .008, (head + tail) / 2, at.z);
    }
  });
  turnByKeys(host, pose); await stage.prepare(); stage.draw(0, 0);
  stage.show = () => root.classList.toggle("is3d", !stage.gone); stage.show(); tell();
  return Object.assign(stage, { cup, go, state: () => ({ full, sipping, pouring, empty, roll, flavor }) });
}
// The scenes get ready one after another once the snow cone is there, long before the visitor reaches them.
// Someone who is quicker than that gets the nearest one first.
const line = []; let opened = false, building = 0;
function next() {
  if (building) return; const job = line.find(j => j.near) || (opened && line[0]); if (!job) return;
  line.splice(line.indexOf(job), 1); building++; if (job.eye) job.eye.disconnect();
  (async () => { try { await landed(); await job.build(job.root); } catch (e) { console.error(e); } building--; next(); })();
}
function whenNear(root, build) {
  const job = { root, build, near: !window.IntersectionObserver }; line.push(job);
  if (!job.near) { job.eye = new IntersectionObserver(es => { if (es.some(e => e.isIntersecting)) { job.near = true; next(); } }, { rootMargin: "700px 0px" }); job.eye.observe(root); } else next();
}
const open = () => { opened = true; next(); };
addEventListener("load", () => setTimeout(open, 9000));                                                                // even if the snow cone never comes
window.Treats = {
  pops: root => whenNear(root, async r => { window.Treats.popStage = await popScene(r); }),
  lemons: root => whenNear(root, async r => { window.Treats.lemonStage = await lemonScene(r); }),
  // shared with the snow cone and the rest of the page
  kit: { clamp, mix, smooth, calm, linear, seeded, picture, small, NOISE_GLSL, clear, slice, iceShape, crumbGeometry, makeStage, makeDrift, makeCrumbs, makeMist, turnByKeys, whenNear, open, rested, light: white => engine.light(white), flight, landed, PIECES }
};
})();
