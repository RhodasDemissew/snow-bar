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
      selected = pending;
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
  host.appendChild(renderer.domElement);
  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(36, 1, .1, 30);
  camera.position.set(0, 0, kind === "pop" ? 7.6 : 7.2);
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
  function meshFromRows(rows, width, height, depth, texture, color, woodStart) {
    const frontVertices = [], frontUV = [], frontIndices = [];
    const backVertices = [], backUV = [], backIndices = [];
    const sides = [{vertices:[],indices:[]},{vertices:[],indices:[]}];
    const xAt = x => (x/width-.5)*3.6;
    const yAt = y => (.5-y/height)*3.6;
    rows.forEach((row, n) => {
      const [y,l,r] = row, x1=xAt(l), x2=xAt(r), yy=yAt(y);
      frontVertices.push(x1,yy,depth,x2,yy,depth);
      backVertices.push(x1,yy,-depth,x2,yy,-depth);
      frontUV.push(l/width,1-y/height,r/width,1-y/height);
      backUV.push(l/width,1-y/height,r/width,1-y/height);
      if (n) {
        const a=(n-1)*2,b=n*2;
        frontIndices.push(a,b,a+1,a+1,b,b+1);
        backIndices.push(a,a+1,b,a+1,b+1,b);
      }
    });
    const face = (verts, uvs, indices) => {
      const g = new THREE.BufferGeometry();
      g.setAttribute("position",new THREE.Float32BufferAttribute(verts,3));
      g.setAttribute("uv",new THREE.Float32BufferAttribute(uvs,2));
      g.setIndex(indices); g.computeVertexNormals(); return g;
    };
    const group = new THREE.Group();
    const photo = new THREE.MeshPhongMaterial({map:texture,transparent:true,alphaTest:.08,side:THREE.DoubleSide,shininess:65});
    group.add(new THREE.Mesh(face(frontVertices,frontUV,frontIndices),photo));
    group.add(new THREE.Mesh(face(backVertices,backUV,backIndices),photo));
    for (let n=1;n<rows.length;n++) {
      const [y0,l0,r0]=rows[n-1], [y1,l1,r1]=rows[n];
      const section = sides[y1 >= woodStart ? 1 : 0];
      for (const edge of [[l0,l1],[r0,r1]]) {
        const [e0,e1]=edge, a=section.vertices.length/3;
        section.vertices.push(xAt(e0),yAt(y0),depth,xAt(e0),yAt(y0),-depth,
                              xAt(e1),yAt(y1),depth,xAt(e1),yAt(y1),-depth);
        section.indices.push(a,a+1,a+2,a+1,a+3,a+2);
      }
    }
    const cap = (y,l,r,section) => {
      const a=section.vertices.length/3;
      section.vertices.push(xAt(l),yAt(y),depth,xAt(r),yAt(y),depth,
                            xAt(l),yAt(y),-depth,xAt(r),yAt(y),-depth);
      section.indices.push(a,a+1,a+2,a+1,a+3,a+2);
    };
    cap(...rows[0],sides[0]); cap(...rows[rows.length-1],sides[1]);
    for (const [section, shade] of sides.map((s,i) => [s,i===0 ? color : 0xdba864])) {
      group.add(new THREE.Mesh(face(section.vertices,[],section.indices),
        new THREE.MeshPhongMaterial({color:shade,side:THREE.DoubleSide,shininess:45})));
    }
    return group;
  }
  function makePop(canvas, index) {
    const ctx=canvas.getContext("2d",{willReadFrequently:true});
    const w=canvas.width,h=canvas.height;
    const pixels=ctx.getImageData(0,0,w,h).data, rows=[];
    // Follow the solid product silhouette. Tiny alpha flecks do not become geometry.
    for (let y=3;y<h-3;y+=3) {
      let bestL=-1,bestR=-1,start=-1;
      for (let x=0;x<=w;x++) {
        const solid=x<w && pixels[(y*w+x)*4+3]>95;
        if (solid && start<0) start=x;
        if ((!solid || x===w) && start>=0) {
          if (x-start>bestR-bestL) {bestL=start;bestR=x;}
          start=-1;
        }
      }
      if (bestR-bestL>6) rows.push([y,bestL,bestR]);
    }
    const colors=[0xf1e9dc,0xf5f2e9,0xdbab5e];
    // The poster already contains the stick. Give that silhouette depth and wood-colored edges.
    const woodRow=rows.find(([y,l,r]) => y>h*.7 && r-l<w*.17);
    return meshFromRows(rows,w,h,.32,textureFrom(canvas),colors[index],woodRow ? woodRow[0] : h*.85);
  }
  function makeLemon(canvas,index) {
    const group=new THREE.Group();
    const colors=[0xffc91f,0xf82258,0x64db18];
    // Wrap the poster's cup photo around the actual cup. Mirroring the second half
    // keeps the same drink and logo visible as the cup turns, without a loose front panel.
    const baseCanvas=document.createElement("canvas");baseCanvas.width=1024;baseCanvas.height=512;
    const bctx=baseCanvas.getContext("2d");
    const bg=bctx.createLinearGradient(0,0,0,512);
    if(index===2){bg.addColorStop(0,"#62df27");bg.addColorStop(.65,"#33c7a8");bg.addColorStop(1,"#087be0");}
    else {bg.addColorStop(0,index===0?"#ffe14f":"#ff587c");bg.addColorStop(1,index===0?"#ffb900":"#f1084c");}
    bctx.fillStyle=bg;bctx.fillRect(0,0,1024,512);
    const cropX=82,cropY=165,cropW=canvas.width-164,cropH=canvas.height-175;
    bctx.drawImage(canvas,cropX,cropY,cropW,cropH,0,0,512,512);
    bctx.save();bctx.translate(1024,0);bctx.scale(-1,1);
    bctx.drawImage(canvas,cropX,cropY,cropW,cropH,0,0,512,512);bctx.restore();
    const liveCanvas=document.createElement("canvas");liveCanvas.width=1024;liveCanvas.height=512;
    const lctx=liveCanvas.getContext("2d");lctx.drawImage(baseCanvas,0,0);
    const liquidTexture=textureFrom(liveCanvas);
    const cup=new THREE.Mesh(new THREE.CylinderGeometry(.88,.67,2.55,64,1,true),
      new THREE.MeshPhongMaterial({map:liquidTexture,shininess:115,specular:0xd6f8ff,side:THREE.FrontSide}));
    cup.rotation.y=-Math.PI/2;group.add(cup);
    const rim=new THREE.Mesh(new THREE.TorusGeometry(.89,.055,10,48),new THREE.MeshPhongMaterial({color:0xe5faff,transparent:true,opacity:.92,shininess:120}));
    rim.rotation.x=Math.PI/2; rim.position.y=1.28; group.add(rim);
    const base=new THREE.Mesh(new THREE.TorusGeometry(.68,.035,8,48),rim.material);
    base.rotation.x=Math.PI/2; base.position.y=-1.27; group.add(base);
    const surface=new THREE.Mesh(new THREE.CircleGeometry(.82,64),
      new THREE.MeshPhongMaterial({color:colors[index],transparent:true,opacity:.88,shininess:130,side:THREE.DoubleSide}));
    surface.rotation.x=-Math.PI/2;surface.position.y=1.24;group.add(surface);
    // A striped straw, citrus wheel and ice are separate meshes with visible depth.
    const stripeCanvas=document.createElement("canvas");stripeCanvas.width=64;stripeCanvas.height=256;
    const sctx=stripeCanvas.getContext("2d");sctx.fillStyle="#f8fbff";sctx.fillRect(0,0,64,256);
    sctx.strokeStyle=["#129cdb","#ee1d76","#51bf14"][index];sctx.lineWidth=30;
    for(let k=-160;k<380;k+=70){sctx.beginPath();sctx.moveTo(0,k);sctx.lineTo(64,k+65);sctx.stroke();}
    const straw=new THREE.Mesh(new THREE.CylinderGeometry(.065,.065,2.05,12),new THREE.MeshPhongMaterial({map:textureFrom(stripeCanvas),shininess:90}));
    straw.position.set(.38,1.52,-.04);straw.rotation.z=-.24;group.add(straw);
    const fruit=new THREE.Group();fruit.position.set(-.82,1.22,-.03);fruit.rotation.y=-.35;
    const rind=new THREE.Mesh(new THREE.CylinderGeometry(.46,.46,.09,32),new THREE.MeshPhongMaterial({color:0xffc329,shininess:45}));
    rind.rotation.x=Math.PI/2;fruit.add(rind);
    const fruitFace=document.createElement("canvas");fruitFace.width=256;fruitFace.height=256;
    const f=fruitFace.getContext("2d");f.fillStyle="#fff9b1";f.beginPath();f.arc(128,128,125,0,Math.PI*2);f.fill();
    f.fillStyle="#ffcf24";f.beginPath();f.arc(128,128,108,0,Math.PI*2);f.fill();
    f.strokeStyle="#fff4b0";f.lineWidth=6;
    for(let k=0;k<10;k++){const a=k*Math.PI/5;f.beginPath();f.moveTo(128,128);f.lineTo(128+106*Math.cos(a),128+106*Math.sin(a));f.stroke();}
    const wheel=new THREE.Mesh(new THREE.CircleGeometry(.46,32),new THREE.MeshBasicMaterial({map:textureFrom(fruitFace),side:THREE.DoubleSide}));
    wheel.position.z=.051;fruit.add(wheel);group.add(fruit);
    const iceMat=new THREE.MeshPhongMaterial({color:0xe9fbff,transparent:true,opacity:.8,shininess:120,flatShading:true});
    const icePieces=[];
    for(let k=0;k<5;k++) {
      const ice=new THREE.Mesh(new THREE.IcosahedronGeometry(.22+(k%2)*.04,0),iceMat);
      ice.position.set(Math.cos(k*2.4)*.43,1.29+(k%2)*.1,Math.sin(k*2.4)*.4);
      ice.rotation.set(k*.4,k*.8,k*.3);group.add(ice);icePieces.push(ice);
    }
    let lastWaterFrame=0;
    group.userData.animate=now=>{
      if(now-lastWaterFrame<40)return;
      lastWaterFrame=now;
      lctx.clearRect(0,0,1024,512);lctx.drawImage(baseCanvas,0,0);
      // Tiny rising bubbles and moving highlights live on the same wrapped cup texture.
      for(let k=0;k<35;k++) {
        const x=(k*197+23)%1024;
        const y=(k*89-now*(.018+(k%5)*.004)%512+512)%512;
        const radius=2+(k%4);
        lctx.beginPath();lctx.arc(x,y,radius,0,Math.PI*2);
        lctx.fillStyle="rgba(255,255,255,.08)";lctx.fill();
        lctx.strokeStyle="rgba(255,255,255,.42)";lctx.lineWidth=1.2;lctx.stroke();
      }
      liquidTexture.needsUpdate=true;
      const wave=surface.geometry.getAttribute("position");
      for(let n=0;n<wave.count;n++) wave.setZ(n,
        Math.sin(wave.getX(n)*5+now*.003)*.035+Math.cos(wave.getY(n)*6-now*.0025)*.025);
      wave.needsUpdate=true;surface.geometry.computeVertexNormals();
      icePieces.forEach((ice,k)=>ice.position.y=1.29+(k%2)*.1+Math.sin(now*.002+k)*.025);
    };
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
        if(p>=.5){models[selected].visible=false;models[pending].visible=true;}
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
