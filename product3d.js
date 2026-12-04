/* Poster-matched, volumetric previews for the new releases. */
function makeProduct3D(host, stage, fallback, sprite, kind) {
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  let selected = 0, pending = 0, switchAt = 0, spin = 0, yaw = 0, pitch = 0;
  let dragging = false, lastX = 0, lastY = 0, renderer, scene, camera, turntable;
  const models = [];
  const api = {set(index) {
    if (index === pending) return;
    fallback.dataset.index = index;
    if (!reduce) {
      fallback.classList.remove("switching");
      void fallback.offsetWidth;
      fallback.classList.add("switching");
    }
    if (models.length && !reduce) {
      selected = models.findIndex(model => model.visible);
      if (selected < 0) selected = pending;
      models.forEach((model,i) => model.visible = i === selected);
      pending = index;
      switchAt = performance.now();
    } else {
      selected = pending = index;
      models.forEach((model, i) => model.visible = i === index);
    }
  }};

  // A lightweight poster fallback remains available if WebGL is unavailable.
  let fallbackDrag = false, fallbackX = 0, fallbackY = 0;
  stage.addEventListener("pointerdown", e => {
    if (stage.classList.contains("is3d")) return;
    fallbackDrag = true; fallbackX = e.clientX; fallbackY = e.clientY;
    stage.setPointerCapture(e.pointerId);
  });
  stage.addEventListener("pointermove", e => {
    if (!fallbackDrag) return;
    fallback.style.setProperty("--tilt-y", Math.max(-28, Math.min(28, (e.clientX-fallbackX)/5)) + "deg");
    fallback.style.setProperty("--tilt-x", Math.max(-12, Math.min(12, -(e.clientY-fallbackY)/7)) + "deg");
  });
  const resetFallback = () => {
    fallbackDrag = false;
    fallback.style.setProperty("--tilt-y", "0deg");
    fallback.style.setProperty("--tilt-x", "0deg");
  };
  stage.addEventListener("pointerup", resetFallback);
  stage.addEventListener("pointercancel", resetFallback);
  stage.addEventListener("keydown", e => {
    if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
    e.preventDefault();
    yaw += e.key === "ArrowLeft" ? -.35 : .35;
  });
  if (!window.THREE) return api;
  try { renderer = new THREE.WebGLRenderer({antialias:true, alpha:true}); }
  catch (e) { return api; }
  if (!renderer.getContext()) return api;
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 1.5));
  renderer.setClearColor(0x000000, 0);
  renderer.outputEncoding = THREE.sRGBEncoding;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1;
  host.appendChild(renderer.domElement);
  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(36, 1, .1, 30);
  camera.position.set(0, kind === "lemon" ? .45 : 0, kind === "pop" ? 7.6 : 7.2);
  turntable = new THREE.Group(); scene.add(turntable);
  scene.add(new THREE.AmbientLight(0xffffff, .78));
  const key = new THREE.DirectionalLight(0xffffff, 1.25);
  key.position.set(-3, 5, 6); scene.add(key);
  const rimLight = new THREE.DirectionalLight(0x88d9ff, .65);
  rimLight.position.set(3, 1, -5); scene.add(rimLight);
  const resize = () => {
    const w = host.clientWidth, h = host.clientHeight;
    if (!w || !h) return;
    camera.aspect = w/h; camera.updateProjectionMatrix();
    renderer.setSize(w, h, false);
  };
  new ResizeObserver(resize).observe(host);
  host.addEventListener("pointerdown", e => {
    dragging = true; lastX = e.clientX; lastY = e.clientY;
    host.setPointerCapture(e.pointerId);
  });
  host.addEventListener("pointermove", e => {
    if (!dragging) return;
    yaw += (e.clientX-lastX)*.012;
    pitch = Math.max(-.3, Math.min(.3, pitch+(e.clientY-lastY)*.006));
    lastX = e.clientX; lastY = e.clientY;
  });
  const release = () => {dragging = false;};
  host.addEventListener("pointerup", release);
  host.addEventListener("pointercancel", release);
  renderer.domElement.addEventListener("webglcontextlost", e => {
    e.preventDefault(); stage.classList.remove("is3d");
  });

  function spriteCanvas(img, index) {
    const part = img.width/3;
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(part); canvas.height = img.height;
    const ctx = canvas.getContext("2d", {willReadFrequently:true});
    if (kind === "pop" && index === 1) ctx.filter = "brightness(1.18) saturate(.68)";
    if (kind === "pop" && index === 2) ctx.filter = "brightness(1.12) saturate(.88)";
    ctx.drawImage(img, index*part, 0, part, img.height, 0, 0, canvas.width, canvas.height);
    return canvas;
  }
  function textureFrom(canvas) {
    const tex = new THREE.CanvasTexture(canvas);
    tex.encoding = THREE.sRGBEncoding;
    tex.minFilter = THREE.LinearFilter;
    return tex;
  }
  function roundedSolid(width,height,radius,depth) {
    const x=-width/2,y=-height/2,s=new THREE.Shape();
    s.moveTo(x+radius,y);s.lineTo(x+width-radius,y);
    s.quadraticCurveTo(x+width,y,x+width,y+radius);s.lineTo(x+width,y+height-radius);
    s.quadraticCurveTo(x+width,y+height,x+width-radius,y+height);s.lineTo(x+radius,y+height);
    s.quadraticCurveTo(x,y+height,x,y+height-radius);s.lineTo(x,y+radius);
    s.quadraticCurveTo(x,y,x+radius,y);
    const g=new THREE.ExtrudeGeometry(s,{depth,steps:1,bevelEnabled:true,
      bevelThickness:.045,bevelSize:.045,bevelSegments:3,curveSegments:16});
    g.translate(0,0,-depth/2);return g;
  }
  function makePop(canvas,index) {
    const group=new THREE.Group();group.rotation.z=-.22;
    let seed=9123+index;
    const random=()=>{seed=(seed*1664525+1013904223)>>>0;return seed/4294967296;};
    const bodyColor=new THREE.Color([0xfff7ed,0xfffcf2,0xdba454][index]).convertSRGBToLinear();
    const frost=document.createElement("canvas");frost.width=64;frost.height=128;
    const frostCtx=frost.getContext("2d");frostCtx.fillStyle="#888888";frostCtx.fillRect(0,0,64,128);
    for(let n=0;n<1800;n++){const v=Math.floor(100+random()*90);frostCtx.fillStyle=`rgb(${v},${v},${v})`;frostCtx.fillRect(random()*64,random()*128,1,1);}
    const bodyMat=new THREE.MeshStandardMaterial({color:bodyColor,roughness:.55,bumpMap:textureFrom(frost),bumpScale:.018});
    // Sample a rounded solid on all six faces. The same curved surface carries
    // the coating, so crumbs follow the corners instead of squaring them off.
    const positions=[],normals=[],uvs=[],indices=[];
    const half=[.69,1.2,.36],radius=.34,segments=48;
    for(let face=0;face<6;face++){
      const axis=Math.floor(face/2),sign=face%2?1:-1,u=(axis+1)%3,v=(axis+2)%3,start=positions.length/3;
      for(let j=0;j<=segments;j++)for(let i=0;i<=segments;i++){
        const p=[0,0,0];p[axis]=sign*half[axis];p[u]=(i/segments*2-1)*half[u];p[v]=(j/segments*2-1)*half[v];
        const core=p.map((value,k)=>Math.max(-half[k]+radius,Math.min(half[k]-radius,value)));
        const normal=new THREE.Vector3(...p.map((value,k)=>value-core[k])).normalize();
        const q=core.map((value,k)=>value+normal.getComponent(k)*radius);
        q[2]*=.78;
        if(index===1){
          const fade=Math.pow(Math.max(0,1-Math.pow(q[1]/1.13,8)),2);
          const groove=Math.exp(-Math.pow((q[0]-.27)/.075,2))+Math.exp(-Math.pow((q[0]+.27)/.075,2));
          q[2]-=Math.sign(q[2])*.032*groove*fade*Math.pow(Math.abs(normal.z),4);
        }
        positions.push(...q);normals.push(normal.x,normal.y,normal.z);uvs.push(i/segments,j/segments);
      }
      for(let j=0;j<segments;j++)for(let i=0;i<segments;i++){
        const a=start+j*(segments+1)+i,b=a+1,c=a+segments+1,d=c+1;
        indices.push(...(sign>0?[a,b,d,a,d,c]:[a,d,b,a,c,d]));
      }
    }
    const bodyGeometry=new THREE.BufferGeometry();
    bodyGeometry.setAttribute("position",new THREE.Float32BufferAttribute(positions,3));
    bodyGeometry.setAttribute("normal",new THREE.Float32BufferAttribute(normals,3));
    bodyGeometry.setAttribute("uv",new THREE.Float32BufferAttribute(uvs,2));bodyGeometry.setIndex(indices);
    if(index===1)bodyGeometry.computeVertexNormals();
    const body=new THREE.Mesh(bodyGeometry,bodyMat);
    body.name="popsicle-body";body.position.y=.35;group.add(body);
    const wood=document.createElement("canvas");wood.width=64;wood.height=256;
    const ctx=wood.getContext("2d");ctx.fillStyle="#ddb67e";ctx.fillRect(0,0,64,256);
    for(let n=0;n<45;n++){ctx.strokeStyle=n%2?"rgba(110,67,24,.14)":"rgba(255,237,194,.3)";
      ctx.lineWidth=.7;const x=random()*64;ctx.beginPath();ctx.moveTo(x,0);ctx.bezierCurveTo(x+3,80,x-3,180,x,256);ctx.stroke();}
    const stick=new THREE.Mesh(roundedSolid(.31,1.12,.145,.075),
      new THREE.MeshStandardMaterial({color:0xe9c28c,map:textureFrom(wood),roughness:.85}));
    // One closed piece extends inside the body; no photo alpha or split rows at the joint.
    stick.name="popsicle-stick";stick.position.y=-1.2;group.add(stick);
    if(index!==1){
      const count=index===0?10500:16000,crumbGeo=new THREE.IcosahedronGeometry(1,0);
      const crumbs=new THREE.InstancedMesh(crumbGeo,new THREE.MeshStandardMaterial({roughness:.95}),count);
      const dummy=new THREE.Object3D(),color=new THREE.Color();
      const areas=[],a=new THREE.Vector3(),b=new THREE.Vector3(),c=new THREE.Vector3();let area=0;
      for(let t=0;t<indices.length;t+=3){a.fromArray(positions,indices[t]*3);b.fromArray(positions,indices[t+1]*3);c.fromArray(positions,indices[t+2]*3);area+=b.sub(a).cross(c.sub(a)).length()/2;areas.push(area);}
      for(let n=0;n<count;n++){
        const pick=random()*area;let low=0,high=areas.length-1;
        while(low<high){const mid=(low+high)>>1;if(areas[mid]<pick)low=mid+1;else high=mid;}
        const t=low*3,r=Math.sqrt(random()),s=random();
        a.fromArray(positions,indices[t]*3).multiplyScalar(1-r);
        b.fromArray(positions,indices[t+1]*3).multiplyScalar(r*(1-s));
        c.fromArray(positions,indices[t+2]*3).multiplyScalar(r*s);
        dummy.position.copy(a.add(b).add(c));dummy.position.y+=.35;
        const size=.009+Math.pow(random(),2)*(index===0?.031:.027);
        dummy.scale.set(size*(.7+random()),size*(.7+random()),size*(.5+random()));
        dummy.rotation.set(random()*6,random()*6,random()*6);dummy.updateMatrix();crumbs.setMatrixAt(n,dummy.matrix);
        color.set(index===0?[0x170e0b,0x30201b,0x49332b][n%3]:[0x925017,0xb87927,0xce943f][n%3]);
        color.convertSRGBToLinear();
        crumbs.setColorAt(n,color);
      }
      crumbs.instanceMatrix.needsUpdate=true;crumbs.instanceColor.needsUpdate=true;group.add(crumbs);
    }
    return group;
  }
  function makeLemon(canvas,index) {
    const group=new THREE.Group(),colors=[0xffd638,0xfa3564,0x7ce831];
    const reflection=new THREE.CubeTexture(Array.from({length:6},()=>{
      const c=document.createElement("canvas");c.width=c.height=128;const g=c.getContext("2d");
      g.fillStyle="#06101b";g.fillRect(0,0,128,128);
      const light=g.createLinearGradient(0,0,128,0);
      for(const [at,color] of [[0,"#06101b"],[.25,"#06101b"],[.3,"#d8f6ff"],[.34,"#06101b"],[.78,"#06101b"],[.81,"#ffffff"],[.85,"#06101b"],[1,"#06101b"]])light.addColorStop(at,color);
      g.fillStyle=light;g.fillRect(0,0,128,128);return c;
    }));reflection.encoding=THREE.sRGBEncoding;reflection.needsUpdate=true;
    // A continuous vertical color gradient has no photograph edges or circumference seam.
    const tint=document.createElement("canvas");tint.width=256;tint.height=256;
    const ctx=tint.getContext("2d"),gradient=ctx.createLinearGradient(0,0,0,256);
    if(index===2){gradient.addColorStop(0,"#8be600");gradient.addColorStop(.45,"#60d500");gradient.addColorStop(.64,"#13c867");gradient.addColorStop(.83,"#00bce8");gradient.addColorStop(1,"#0072e6");}
    else{gradient.addColorStop(0,index===0?"#ffe23b":"#ff5078");gradient.addColorStop(1,index===0?"#ffbd00":"#ed0038");}
    ctx.fillStyle=gradient;ctx.fillRect(0,0,256,256);
    // Periodic soft caustics wrap continuously, including the texture seam.
    for(let y=0;y<256;y++)for(let x=0;x<256;x++){
      const light=Math.pow(Math.max(0,Math.sin(x*Math.PI/32+Math.sin(y*.055)*1.8)),16);
      ctx.fillStyle=`rgba(255,255,255,${light*.025})`;ctx.fillRect(x,y,1,1);
    }
    const liquidGeometry=new THREE.CylinderGeometry(.852,.662,2.4,80,12,true);
    const liquidMaterial=new THREE.MeshBasicMaterial({map:textureFrom(tint),transparent:true,opacity:.88,
      toneMapped:false,envMap:reflection,combine:THREE.AddOperation,reflectivity:.07,side:THREE.FrontSide,depthWrite:false});
    const liquid=new THREE.Mesh(liquidGeometry,liquidMaterial);liquid.position.y=-.04;liquid.renderOrder=2;
    liquid.name="continuous-liquid";group.add(liquid);
    const liquidBack=new THREE.Mesh(liquidGeometry,liquidMaterial.clone());
    liquidBack.material.side=THREE.BackSide;liquidBack.material.opacity=.6;liquidBack.position.y=-.04;liquidBack.renderOrder=0;group.add(liquidBack);
    const glassMat=new THREE.MeshPhongMaterial({color:0xe6faff,transparent:true,opacity:.035,shininess:180,
      specular:0xffffff,envMap:reflection,combine:THREE.AddOperation,reflectivity:.55,side:THREE.FrontSide,depthWrite:false});
    const glass=new THREE.Mesh(new THREE.CylinderGeometry(.9,.69,2.57,80,1,true),glassMat);
    glass.renderOrder=3;group.add(glass);
    const drops=new THREE.InstancedMesh(new THREE.SphereGeometry(1,8,6),
      new THREE.MeshPhongMaterial({color:0xffffff,transparent:true,opacity:.28,shininess:180,depthWrite:false}),280);
    const drop=new THREE.Object3D();
    for(let n=0;n<280;n++){
      const noise=Math.sin(n*127.1+43.7)*43758.5453;
      const y=-1.19+(noise-Math.floor(noise))*2.38,angle=n*2.39996323;
      const radius=.69+(y+1.285)/2.57*.21,size=.009+(n%7)*.002;
      drop.position.set(Math.sin(angle)*(radius+.008),y,Math.cos(angle)*(radius+.008));
      drop.scale.set(size,size*1.4,size);drop.updateMatrix();drops.setMatrixAt(n,drop.matrix);
    }
    drops.renderOrder=3;group.add(drops);
    const rimMat=new THREE.MeshPhongMaterial({color:0xf0fcff,transparent:true,opacity:.48,shininess:160});
    for(const [radius,y] of [[.9,1.28],[.69,-1.28]]){
      const ring=new THREE.Mesh(new THREE.TorusGeometry(radius,.028,10,80),rimMat);
      ring.rotation.x=Math.PI/2;ring.position.y=y;ring.renderOrder=3;group.add(ring);
    }
    const surface=new THREE.Mesh(new THREE.CircleGeometry(.852,80),
      new THREE.MeshPhongMaterial({color:colors[index],transparent:true,opacity:.65,shininess:180,side:THREE.DoubleSide,depthWrite:false}));
    surface.rotation.x=-Math.PI/2;surface.position.y=1.16;surface.renderOrder=2;group.add(surface);
    // The same circular logo asset and cylindrical sticker treatment as the cone, once on the front.
    const labelCanvas=document.createElement("canvas");labelCanvas.width=1024;labelCanvas.height=512;
    const labelTex=textureFrom(labelCanvas),logo=new Image();
    logo.onload=()=>{const g=labelCanvas.getContext("2d");g.clearRect(0,0,1024,512);
      g.save();g.beginPath();g.ellipse(512,260,88,88,0,0,Math.PI*2);g.clip();
      g.drawImage(logo,424,172,176,176);g.restore();labelTex.needsUpdate=true;};
    logo.src="assets/logo.jpg";
    const label=new THREE.Mesh(new THREE.CylinderGeometry(.905,.695,2.57,80,1,true,Math.PI,Math.PI*2),
      new THREE.MeshStandardMaterial({map:labelTex,transparent:true,alphaTest:.35,roughness:.4,side:THREE.FrontSide,toneMapped:false}));
    label.name="front-cone-sticker";label.renderOrder=4;group.add(label);
    const stripe=document.createElement("canvas");stripe.width=64;stripe.height=256;
    const s=stripe.getContext("2d");s.fillStyle="#ffffff";s.fillRect(0,0,64,256);
    s.strokeStyle=["#129cdb","#ee1d76","#51bf14"][index];s.lineWidth=30;
    for(let k=-160;k<380;k+=70){s.beginPath();s.moveTo(0,k);s.lineTo(64,k+65);s.stroke();}
    const straw=new THREE.Mesh(new THREE.CylinderGeometry(.055,.055,2.05,16),new THREE.MeshPhongMaterial({map:textureFrom(stripe),shininess:80}));
    straw.position.set(.36,1.5,-.08);straw.rotation.z=-.24;group.add(straw);
    const fruit=new THREE.Group();fruit.position.set(-.72,1.27,-.12);fruit.rotation.y=-.3;
    const rind=new THREE.Mesh(new THREE.CylinderGeometry(.43,.43,.08,48),new THREE.MeshPhongMaterial({color:0xffcf2b}));
    rind.rotation.x=Math.PI/2;fruit.add(rind);
    const citrus=document.createElement("canvas");citrus.width=citrus.height=256;const f=citrus.getContext("2d");
    f.fillStyle="#fff8ba";f.beginPath();f.arc(128,128,126,0,Math.PI*2);f.fill();
    f.fillStyle="#ffd32d";f.beginPath();f.arc(128,128,108,0,Math.PI*2);f.fill();f.strokeStyle="#fff7bc";f.lineWidth=5;
    for(let n=0;n<10;n++){const a=n*Math.PI/5;f.beginPath();f.moveTo(128,128);f.lineTo(128+106*Math.cos(a),128+106*Math.sin(a));f.stroke();}
    for(const direction of [-1,1]){const face=new THREE.Mesh(new THREE.CircleGeometry(.43,48),new THREE.MeshBasicMaterial({map:textureFrom(citrus)}));
      face.position.z=direction*.045;if(direction===-1)face.rotation.y=Math.PI;fruit.add(face);}
    group.add(fruit);
    const icePieces=[],iceMat=new THREE.MeshPhongMaterial({color:0xeeffff,transparent:true,opacity:.36,shininess:180,depthWrite:false});
    for(let k=0;k<6;k++){const ice=new THREE.Mesh(roundedSolid(.31,.29,.045,.25),iceMat);
      ice.position.set(Math.cos(k*2.4)*.43,1.18+(k%2)*.04,Math.sin(k*2.4)*.4);
      ice.rotation.set(k*.4,k*.8,k*.3);ice.renderOrder=3;group.add(ice);icePieces.push(ice);}
    const bubbles=[],bubbleGeo=new THREE.SphereGeometry(1,8,6);
    const bubbleMat=new THREE.MeshPhongMaterial({color:0xeaffff,transparent:true,opacity:.5,shininess:150,depthWrite:false});
    for(let k=0;k<40;k++){const bubble=new THREE.Mesh(bubbleGeo,bubbleMat);
      bubble.scale.setScalar(.012+(k%5)*.005);bubble.renderOrder=1;group.add(bubble);bubbles.push(bubble);}
    const wave=(x,z,t)=>Math.sin(x*5+t*.0025)*.022+Math.cos(z*5-t*.002)*.018;
    group.userData.animate=now=>{
      const p=surface.geometry.getAttribute("position");
      for(let n=0;n<p.count;n++)p.setZ(n,wave(p.getX(n),-p.getY(n),now));
      p.needsUpdate=true;surface.geometry.computeVertexNormals();
      const side=liquidGeometry.getAttribute("position");
      for(let n=0;n<side.count;n++){if(side.getY(n)>1.1)side.setY(n,1.2+wave(side.getX(n),side.getZ(n),now));}
      side.needsUpdate=true;liquidGeometry.computeVertexNormals();
      icePieces.forEach((ice,k)=>ice.position.y=1.18+(k%2)*.04+wave(ice.position.x,ice.position.z,now));
      bubbles.forEach((bubble,k)=>{const angle=k*2.399,rad=.25+(k%4)*.085;
        bubble.position.set(Math.cos(angle)*rad+Math.sin(now*.001+k)*.015,-1.15+((k*.173+now*(.00014+(k%3)*.00003))%2.25),Math.sin(angle)*rad);});
    };
    group.userData.animate(0);
    return group;
  }

  const img=new Image();
  img.onload=()=>{
    for(let i=0;i<3;i++) {
      const model=kind==="pop" ? makePop(spriteCanvas(img,i),i) : makeLemon(spriteCanvas(img,i),i);
      model.visible=i===pending;turntable.add(model);models.push(model);
    }
    selected=pending;resize();stage.classList.add("is3d");
    const frame=now=>{
      requestAnimationFrame(frame);
      if(document.hidden)return;
      let changing=0;
      if(switchAt) {
        const p=Math.min(1,(now-switchAt)/650);
        changing=p*p*(3-2*p);
        if(p>=.5){models.forEach((model,i)=>model.visible=i===pending);}
        if(p>=1){selected=pending;spin+=Math.PI*2;switchAt=0;changing=0;}
      }
      turntable.rotation.y=yaw+spin+changing*Math.PI*2+(!reduce?Math.sin(now/1900)*.05:0);
      turntable.rotation.x=pitch+(!reduce?Math.sin(now/2300)*.025:0);
      turntable.position.y=!reduce?Math.sin(now/1250)*.045:0;
      if(!reduce) models.forEach(model=>{if(model.visible && model.userData.animate)model.userData.animate(now);});
      renderer.render(scene,camera);
    };
    requestAnimationFrame(frame);
  };
  img.onerror=()=>{host.remove();};
  img.src=sprite;
  return api;
}
