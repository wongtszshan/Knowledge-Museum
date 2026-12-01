/* Knowledge Museum · v2 visual effects.
   Pure presentation: never touches the catalogue logic in core.js / app.js.
   - Holographic hero painting: crisp foil-lit plane at rest, particle dissolve between pictures
   - Foil + glare on the hall cards
   - Scroll reveal + cursor spotlight on exhibit rows
   - Stats line, back-to-top, arrow trimming for circle buttons
   Everything degrades quietly: no WebGL → static arch; reduced motion → no animation. */
(() => {
  "use strict";
  const $ = s => document.querySelector(s);
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;

  /* ---------- hero art list ----------
     Put your own pictures in assets/hero/ and list them here (portrait 4:5 works best).
     When this list is empty, public-domain paintings are borrowed from the Art Institute of Chicago. */
  const HERO_ART = [
    { src: "assets/hero/knowledge-network.webp", title: "思想的连接", meta: "知识 · 馆藏主题图", href: "archive.html" },
    { src: "assets/hero/history-mountains.webp", title: "远山与古塔", meta: "历史与文明 · 馆藏主题图", href: "category.html?id=history" },
    { src: "assets/hero/science-prism.webp", title: "棱镜与光谱", meta: "科学与原理 · 馆藏主题图", href: "category.html?id=science" },
    { src: "assets/hero/nature-garden.webp", title: "花园剪影", meta: "自然与生命 · 馆藏主题图", href: "category.html?id=nature" },
    { src: "assets/hero/coffee-extraction.webp", title: "萃取", meta: "咖啡与萃取 · 馆藏主题图", href: "category.html?id=coffee" },
    { src: "assets/hero/museum-fragments.webp", title: "收藏的碎片", meta: "博物馆手册 · 馆藏主题图", href: "category.html?id=museum-guides" },
  ];
  const AIC = [
    { id: 24645, zh: "葛饰北斋《神奈川冲浪里》", k: "Wave" },
    { id: 16568, zh: "莫奈《睡莲》", k: "Water Lilies" },
    { id: 27992, zh: "修拉《大碗岛的星期天下午》", k: "Sunday" },
    { id: 28560, zh: "梵高《卧室》", k: "Bedroom" }
  ];

  /* ---------- small UI helpers ---------- */
  function trimArrows(){
    document.querySelectorAll(".circle-link span").forEach(s => { s.textContent = s.textContent.replace(/\s*[→↗]\s*$/, ""); });
  }
  function statLabels(){
    const L = { "en": ["Exhibits", "Collections", "Updated"], "zh-TW": ["展品", "展廳", "最近更新"], "zh-CN": ["展品", "展厅", "最近更新"] };
    const t = L[document.documentElement.lang] || L["zh-CN"];
    document.querySelectorAll("#stats dt").forEach((dt, i) => { dt.textContent = t[i]; });
    const T = { "en": ["Home", "Exhibits", "Halls", "Atlas"], "zh-TW": ["首頁", "館藏", "展廳", "黃頁"], "zh-CN": ["首页", "馆藏", "展厅", "黄页"] };
    const tt = T[document.documentElement.lang] || T["zh-CN"];
    document.querySelectorAll("[data-tab]").forEach(el => { el.textContent = tt[+el.dataset.tab]; });
  }
  function toTop(){
    const b = $("#toTop"); if (!b) return;
    addEventListener("scroll", () => b.classList.toggle("on", scrollY > 300), { passive: true });
    b.addEventListener("click", () => scrollTo({ top: 0, behavior: reduce ? "auto" : "smooth" }));
  }
  async function stats(){
    try {
      const [a, c] = await Promise.all(["data/articles.json", "data/categories.json"].map(u => fetch(u).then(r => r.json())));
      const n = x => (Array.isArray(x) ? x : (x.articles || x.categories || [])).length;
      const arts = Array.isArray(a) ? a : (a.articles || []);
      $("#statArticles").textContent = n(a);
      $("#statHalls").textContent = n(c);
      const last = arts.map(x => x.updated || x.created || "").sort().pop();
      if (last) $("#statUpdated").textContent = last.slice(5).replace("-", ".");
    } catch (e) { /* stats are decoration only */ }
  }

  /* ---------- reveal + spotlight on lists rendered by app.js ---------- */
  function lists(){
    const io = "IntersectionObserver" in window && !reduce
      ? new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { e.target.classList.add("in"); io.unobserve(e.target); } }), { threshold: .12 })
      : null;
    const prep = list => {
      if (!io) return;
      [...list.children].forEach((el, i) => {
        if (el.classList.contains("rv")) return;
        el.classList.add("rv"); el.style.setProperty("--i", i % 8); io.observe(el);
      });
    };
    document.querySelectorAll(".article-list").forEach(list => {
      prep(list);
      new MutationObserver(() => prep(list)).observe(list, { childList: true });
      list.addEventListener("pointermove", e => {
        const row = e.target.closest(".article"); if (!row) return;
        const r = row.getBoundingClientRect();
        row.style.setProperty("--mx", (e.clientX - r.left) + "px");
        row.style.setProperty("--my", (e.clientY - r.top) + "px");
      }, { passive: true });
    });
  }

  function deck(){
    const rail = $(".hall-rail"); if (!rail || reduce || !("IntersectionObserver" in window)) return;
    rail.classList.add("js");
    const io = new IntersectionObserver(es => { if (es[0].isIntersecting) { setTimeout(() => rail.classList.add("in"), 150); io.disconnect(); } }, { threshold: .35 });
    io.observe(rail);
  }

  /* ================= holographic hero =================
     Resting state : a crisp image on a 3D-tilting plane (perspective-correct), with
                     parallax-by-brightness, iridescent foil, a moving glare and glitter.
     Transitions   : the plane hands over to ~45k particles that liquify into iridescent
                     dust and re-form as the next picture. Particles are drawn ONLY while
                     a transition runs, so the idle page stays light on the GPU. */
  const PAL = `vec3 pal(float t){return .5+.5*cos(6.2831*(t+vec3(0.,.33,.67)));}`;
  const VS_P = `
precision highp float;
attribute vec2 aUv;attribute float aR;
uniform sampler2D uA,uB;uniform vec4 uCropA,uCropB;
uniform float uSwap,uProg,uTime,uPS,uCam,uAmb,uDepth;uniform vec2 uTilt,uView,uOff,uPlane;
varying vec3 vC;varying float vA,vP;varying vec2 vUv;
${PAL}
void main(){
  vec4 cr=uSwap<.5?uCropA:uCropB;
  vec2 tuv=aUv*cr.xy+cr.zw;
  vec3 c=uSwap<.5?texture2D(uA,tuv).rgb:texture2D(uB,tuv).rgb;
  float lum=dot(c,vec3(.299,.587,.114));
  float n=sin(aUv.x*9.+aUv.y*6.+aR*2.)*.5+.5;
  float d=aUv.x*.5+(1.-aUv.y)*.15+n*.25+aR*.1;
  float p=clamp(uProg*2.-d,0.,1.);p=p*p*(3.-2.*p);
  float emit=1.;
  if(uAmb>.5){ /* ambient mode: a few points keep peeling off the picture as holographic dust */
    p=fract(uTime*.07*(.55+aR*.9)+aR*13.7);
    emit=smoothstep(.3,.8,lum)*smoothstep(.0,.25,p)*(1.-smoothstep(.65,1.,p));
    p=.3+p*.7;
  }
  vec3 pos=vec3((aUv.x-.5)*uPlane.x,(.5-aUv.y)*uPlane.y,(lum-.45)*uDepth);
  pos.x+=sin(aUv.y*18.+uTime*2.)*.05*p*(1.-p)*4.;
  pos.y+=cos(aUv.x*16.+uTime*1.7)*.04*p*(1.-p)*4.;
  float a=aR*6.2831+uTime*.35+aUv.y*3.;
  vec3 dir=vec3(cos(a)*.75+.25,sin(a)*.5+.4,.5+aR*.8);
  pos+=dir*p*p*(.35+aR*.45);
  float cy=cos(uTilt.x),sy=sin(uTilt.x),cx=cos(uTilt.y),sx=sin(uTilt.y);
  pos.xz=mat2(cy,-sy,sy,cy)*pos.xz;
  pos.yz=mat2(cx,-sx,sx,cx)*pos.yz;
  float w=uCam/(uCam-pos.z);
  gl_Position=vec4(pos.xy*w*uView+uOff,0.,1.);
  float holo=smoothstep(.05,.55,p);
  vec3 h=pal(lum*1.4+aUv.x*.5+aUv.y*.3+uTime*.08+p*.6);
  vC=mix(c,h,holo*.85)+h*holo*.2;
  vA=uAmb>.5?emit*.85:(1.-smoothstep(.6,1.,p))*step(.001,uProg);vP=uAmb>.5?1.:p;vUv=aUv;
  gl_PointSize=uAmb>.5?uPS*w*(.55+aR*.8):uPS*w*mix(1.,.55,p);
}`;
  const FS_P = `
precision mediump float;
varying vec3 vC;varying float vA,vP;varying vec2 vUv;
uniform float uArchY;
void main(){
  float d=length(gl_PointCoord-.5);
  if(d>.5)discard;
  if(vP<.03&&vUv.y<uArchY){vec2 q=vec2((vUv.x-.5)/.5,(vUv.y-uArchY)/uArchY);if(dot(q,q)>1.)discard;}
  gl_FragColor=vec4(vC,vA*mix(1.,smoothstep(.5,0.,d),vP));
}`;
  const VS_Q = `
precision highp float;
attribute vec2 aQ;
uniform sampler2D uTex;uniform vec4 uCrop;
uniform float uCam,uDepth,uTime;uniform vec2 uTilt,uView,uOff,uPlane;
varying vec2 vUv;
float lumAt(vec2 uv){return dot(texture2D(uTex,clamp(uv,0.,1.)*uCrop.xy+uCrop.zw).rgb,vec3(.299,.587,.114));}
void main(){
  /* a real relief: brightness (softly blurred) pushes the surface toward the viewer */
  float b=(lumAt(aQ)*2.+lumAt(aQ+vec2(.03,0.))+lumAt(aQ-vec2(.03,0.))+lumAt(aQ+vec2(0.,.024))+lumAt(aQ-vec2(0.,.024))+lumAt(aQ+vec2(.02,.016))+lumAt(aQ-vec2(.02,.016)))/8.;
  float z=(b-.45)*uDepth+sin(aQ.y*16.-uTime*1.3)*.004;
  vec3 pos=vec3((aQ.x-.5)*uPlane.x,(.5-aQ.y)*uPlane.y,z);
  float cy=cos(uTilt.x),sy=sin(uTilt.x),cx=cos(uTilt.y),sx=sin(uTilt.y);
  pos.xz=mat2(cy,-sy,sy,cy)*pos.xz;
  pos.yz=mat2(cx,-sx,sx,cx)*pos.yz;
  float k=(uCam-pos.z)/uCam;               /* perspective-correct texturing */
  gl_Position=vec4(pos.xy*uView+uOff*k,0.,k);
  vUv=aQ;
}`;
  const FS_Q = `
precision highp float;
varying vec2 vUv;
uniform sampler2D uTex;uniform vec4 uCrop;uniform vec2 uTilt,uPx;
uniform float uTime,uAlpha,uArchY,uFoil;
${PAL}
float L(vec3 c){return dot(c,vec3(.299,.587,.114));}
float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
void main(){
  /* arch mask, anti-aliased */
  /* frame shape: arch when uArchY > 0, plain rectangle otherwise */
  float edge;
  if(uArchY>0.){vec2 q=vec2((vUv.x-.5)/.5,(min(vUv.y,uArchY)-uArchY)/uArchY);edge=1.-length(q);}
  else edge=min(vUv.y/uPx.y,min(vUv.x,1.-vUv.x)/uPx.x)*uPx.x;
  float m=smoothstep(0.,uPx.x*1.5,edge)*smoothstep(0.,uPx.x*1.5,vUv.x)*smoothstep(0.,uPx.x*1.5,1.-vUv.x)*smoothstep(0.,uPx.y*1.5,1.-vUv.y);
  if(m<=0.)discard;
  /* holographic colour fringe: red and blue drift apart as the plate turns */
  vec2 off=uTilt*vec2(-1.,1.)*.006+vec2(.0012*sin(uTime*.7),0.);
  vec3 c=vec3(texture2D(uTex,clamp(vUv+off,0.,1.)*uCrop.xy+uCrop.zw).r,
              texture2D(uTex,vUv*uCrop.xy+uCrop.zw).g,
              texture2D(uTex,clamp(vUv-off,0.,1.)*uCrop.xy+uCrop.zw).b);
  float l=L(c);
  float tl=clamp(length(uTilt)*2.6,0.,1.);
  /* iridescent foil in diagonal bands, strongest on mid-to-light tones */
  float band=.5+.5*sin((vUv.x*1.3+vUv.y)*22.+uTilt.x*16.-uTilt.y*10.);
  vec3 rb=pal(vUv.x*.6+vUv.y*.9+uTilt.x*1.8+uTilt.y*1.2+uTime*.015);
  float fm=smoothstep(.2,.85,l)*(.35+.65*band)*uFoil*(.45+.55*tl);
  c=1.-(1.-c)*(1.-rb*fm*.6);
  /* a scan beam sweeps down every few seconds, plus very fine scanlines */
  float sy=fract(uTime*.11)*1.5-.25;
  float beam=exp(-pow((vUv.y-sy)*16.,2.));
  c+=rb*beam*.22+vec3(beam*.06);
  c*=1.-.045*(.5+.5*sin(vUv.y*1100.-uTime*5.));
  /* glare that slides across the surface */
  vec2 gp=vec2(.5-uTilt.x*1.5,.45+uTilt.y*1.6);
  float g=exp(-dot(vUv-gp,vUv-gp)*9.);
  c+=vec3(1.,.97,.92)*g*(.08+.22*tl);
  /* glitter: a few cells catch the light as the plane turns */
  vec2 cell=floor(vUv*vec2(150.,188.));
  float h=hash(cell);
  float s=step(.982,h)*pow(max(0.,sin(h*90.+uTilt.x*40.+uTilt.y*30.+uTime*1.5)),12.);
  c+=rb*s*(.5+l)*.9*uFoil;
  /* thin bright rim along the arch */
  c+=vec3(1.)*smoothstep(uPx.x*6.,0.,edge)*.18*tl;
  gl_FragColor=vec4(c,m*uAlpha);
}`;

  /* Hero pictures live in data/hero.json (edited by hand or by the admin page); HERO_ART is only the fallback. */
  async function heroList(){
    try { const r = await fetch("data/hero.json", { cache: "no-cache" }); const j = await r.json(); const a = Array.isArray(j) ? j : j.images; if (a && a.length) return a; } catch (e) {}
    return HERO_ART;
  }
  function holo(ART){
    const cv = $("#holo"), arch = $("#arch"), art = $("#heroArt"), status = $("#holoStatus");
    if (!cv || !arch) return;
    const plateNo = $("#plateNo"), plateTitle = $("#plateTitle"), plateMeta = $("#plateMeta"), plateSrc = $("#plateSrc"), nextBtn = $("#holoNext");
    const gl = cv.getContext("webgl", { antialias: true, alpha: true, premultipliedAlpha: false });
    if (!gl || gl.getParameter(gl.MAX_VERTEX_TEXTURE_IMAGE_UNITS) < 1) { cv.remove(); if (status) status.textContent = ""; return; }

    /* frame shape and ratio come from the markup: <div id="arch" data-shape="arch|rect" data-ratio="width/height"> */
    const RATIO = parseFloat(arch.dataset.ratio || "0.8") || .8, SHAPE = arch.dataset.shape || "arch";
    const PW = 1.2, PH = PW / RATIO, ARCHY = SHAPE === "arch" ? .5 * PW / PH : 0;
    const sh = (t, s) => { const o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o); if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) throw gl.getShaderInfoLog(o); return o; };
    const program = (v, f, names) => { const p = gl.createProgram(); gl.attachShader(p, sh(gl.VERTEX_SHADER, v)); gl.attachShader(p, sh(gl.FRAGMENT_SHADER, f)); gl.linkProgram(p);
      if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw gl.getProgramInfoLog(p); const u = {}; names.forEach(n => u[n] = gl.getUniformLocation(p, n)); return { p, u }; };
    let P, Q;
    try {
      P = program(VS_P, FS_P, ["uA","uB","uCropA","uCropB","uSwap","uProg","uTime","uPS","uCam","uTilt","uView","uOff","uPlane","uArchY","uAmb","uDepth"]);
      Q = program(VS_Q, FS_Q, ["uTex","uCrop","uTilt","uPx","uTime","uAlpha","uArchY","uFoil","uCam","uView","uOff","uPlane","uDepth"]);
    } catch (e) { console.warn("holo shader", e); cv.remove(); return; }

    /* particle grid */
    const small = innerWidth < 820 || matchMedia("(pointer: coarse)").matches, COLS = small ? 170 : 240, ROWS = Math.round(COLS * PH / PW);
    const data = new Float32Array(COLS * ROWS * 3); let k = 0;
    for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) { data[k++] = (x + .5) / COLS; data[k++] = (y + .5) / ROWS; data[k++] = Math.random(); }
    const pbuf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, pbuf); gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
    /* relief mesh */
    const GX = small ? 56 : 96, GY = Math.round(GX * PH / PW);
    const mv = new Float32Array((GX + 1) * (GY + 1) * 2); k = 0;
    for (let y = 0; y <= GY; y++) for (let x = 0; x <= GX; x++) { mv[k++] = x / GX; mv[k++] = y / GY; }
    const mi = new Uint16Array(GX * GY * 6); k = 0;
    for (let y = 0; y < GY; y++) for (let x = 0; x < GX; x++) { const i = y * (GX + 1) + x; mi.set([i, i + 1, i + GX + 1, i + 1, i + GX + 2, i + GX + 1], k); k += 6; }
    const qbuf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, qbuf); gl.bufferData(gl.ARRAY_BUFFER, mv, gl.STATIC_DRAW);
    const ibuf = gl.createBuffer(); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibuf); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, mi, gl.STATIC_DRAW);
    /* ambient dust: a small random set of points that keeps drifting off the picture */
    const AMB = small ? 700 : 1500, ad = new Float32Array(AMB * 3);
    for (let i = 0; i < AMB; i++) { ad[i * 3] = Math.random(); ad[i * 3 + 1] = Math.random(); ad[i * 3 + 2] = Math.random(); }
    const abuf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, abuf); gl.bufferData(gl.ARRAY_BUFFER, ad, gl.STATIC_DRAW);
    const DEPTH = .17;
    const aUv = gl.getAttribLocation(P.p, "aUv"), aR = gl.getAttribLocation(P.p, "aR"), aQ = gl.getAttribLocation(Q.p, "aQ");

    const tex = unit => { const t = gl.createTexture(); gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, t);
      [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]].forEach(([a, b]) => gl.texParameteri(gl.TEXTURE_2D, a, b));
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4)); return t; };
    const texA = tex(0), texB = tex(1);
    const upload = (unit, t, img) => { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, t); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img); };
    const crop = (w, h) => { const ia = w / h, ta = PW / PH; return ia > ta ? [ta / ia, 1, (1 - ta / ia) / 2, 0] : [1, ia / ta, 0, (1 - ia / ta) / 2]; };
    gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);

    /* ---- pictures ---- */
    const loadImg = url => new Promise((res, rej) => { const i = new Image(); i.crossOrigin = "anonymous"; i.decoding = "async"; i.onload = () => res(i); i.onerror = rej; i.src = url; });
    const fit = img => { const m = small ? 1280 : 1600, w = img.naturalWidth || img.width, h = img.naturalHeight || img.height, s = Math.min(1, m / Math.max(w, h));
      const c = document.createElement("canvas"); c.width = Math.round(w * s); c.height = Math.round(h * s); c.getContext("2d").drawImage(img, 0, 0, c.width, c.height); return c; };
    const generated = seed => { const c = document.createElement("canvas"); c.width = 640; c.height = 800; const x = c.getContext("2d");
      const hue = [14, 205, 38, 340][seed % 4]; const g = x.createLinearGradient(0, 0, 0, 800);
      g.addColorStop(0, `hsl(${hue + 25},45%,86%)`); g.addColorStop(1, `hsl(${hue},55%,26%)`); x.fillStyle = g; x.fillRect(0, 0, 640, 800);
      for (let i = 0; i < 16; i++) { x.beginPath(); x.fillStyle = `hsla(${hue + i * 8},50%,${28 + i * 3.5}%,.5)`; x.ellipse(320 + Math.sin(i * 2.1 + seed) * 220, 230 + i * 34, 230 - i * 7, 80, Math.sin(i) * .5, 0, 7); x.fill(); }
      return c; };
    const SRC = ART && ART.length ? ART : HERO_ART;
    const list = SRC.length ? SRC.map(a => ({ own: a })) : AIC.map(a => ({ aic: a }));
    const cache = [];
    const get = i => { i = ((i % list.length) + list.length) % list.length; return cache[i] || (cache[i] = (async () => {
      const it = list[i];
      try {
        if (it.own) { const img = await loadImg(it.own.src); return { pic: fit(img), t: it.own.title || "", m: it.own.meta || "", href: it.own.href || "" }; }
        const r = await fetch(`https://api.artic.edu/api/v1/artworks/${it.aic.id}?fields=id,title,artist_title,image_id,is_public_domain,date_display`);
        const j = (await r.json()).data;
        if (!j || !j.is_public_domain || !j.image_id) throw new Error("not public domain");
        const img = await loadImg(`https://www.artic.edu/iiif/2/${j.image_id}/full/843,/0/default.jpg`);
        return { pic: fit(img), t: (j.title || "").includes(it.aic.k) ? it.aic.zh : j.title, m: `${j.artist_title || ""} · ${j.date_display || ""} · CC0`, href: `https://www.artic.edu/artworks/${j.id}` };
      } catch (e) {
        console.warn("hero art", e);
        return { pic: generated(i), t: "代码生成的抽象画", m: "图片暂时无法加载时的替代画面", href: "" };
      }
    })()); };
    const caption = (s, i) => {
      plateNo.textContent = "No. " + String(i + 1).padStart(2, "0") + " / " + String(list.length).padStart(2, "0");
      plateTitle.textContent = s.t; plateMeta.textContent = s.m;
      if (s.href) { plateSrc.href = s.href; plateSrc.hidden = false; if (/^https?:/.test(s.href)) plateSrc.target = "_blank"; else plateSrc.removeAttribute("target"); } else plateSrc.hidden = true;
    };

    /* ---- layout ---- */
    let V = [1, 1], OFF = [0, 0], PS = 2, PX = [.002, .002];
    const resize = () => {
      const dpr = Math.min(devicePixelRatio || 1, small ? 1.5 : 2), cr = cv.getBoundingClientRect(), ar = arch.getBoundingClientRect();
      cv.width = Math.round(cr.width * dpr); cv.height = Math.round(cr.height * dpr);
      gl.viewport(0, 0, cv.width, cv.height);
      const s = ar.width * dpr / PW;
      V = [s / (cv.width / 2), s / (cv.height / 2)];
      const cx = (ar.left + ar.width / 2 - cr.left) * dpr, cy = (ar.top + ar.height / 2 - cr.top) * dpr;
      OFF = [cx / (cv.width / 2) - 1, 1 - cy / (cv.height / 2)];
      PS = s * PW / COLS * 1.7;
      PX = [1 / (ar.width * dpr), 1 / (ar.height * dpr)];
    };
    new ResizeObserver(resize).observe(arch);

    /* ---- state ---- */
    let cur = 0, swap = 0, pr = 0, phase = "idle", t0 = 0, pending = null, cropA = [1, 1, 0, 0], cropB = [1, 1, 0, 0], ready = false;
    let tilt = [0, 0], vel = [0, 0], tiltT = [0, 0], dragging = false, lastAct = 0, gyro = false, visible = true, running = false;
    const DUR = 1500, PEAK = .62;
    const next = () => {
      if (phase !== "idle" || !ready) return;
      lastAct = performance.now(); phase = "out"; t0 = lastAct;
      pending = get(cur + 1); get(cur + 2);
    };

    const drawParticles = (now, amb) => {
      gl.useProgram(P.p);
      gl.bindBuffer(gl.ARRAY_BUFFER, amb ? abuf : pbuf);
      gl.enableVertexAttribArray(aUv); gl.vertexAttribPointer(aUv, 2, gl.FLOAT, false, 12, 0);
      gl.enableVertexAttribArray(aR); gl.vertexAttribPointer(aR, 1, gl.FLOAT, false, 12, 8);
      const u = P.u;
      gl.uniform1i(u.uA, 0); gl.uniform1i(u.uB, 1);
      gl.uniform1f(u.uSwap, swap); gl.uniform1f(u.uProg, pr); gl.uniform1f(u.uTime, now / 1000);
      gl.uniform1f(u.uPS, PS); gl.uniform1f(u.uCam, 2.6); gl.uniform1f(u.uArchY, ARCHY);
      gl.uniform2f(u.uTilt, tilt[0], tilt[1]); gl.uniform2fv(u.uView, V); gl.uniform2fv(u.uOff, OFF); gl.uniform2f(u.uPlane, PW, PH);
      gl.uniform4fv(u.uCropA, cropA); gl.uniform4fv(u.uCropB, cropB);
      gl.uniform1f(u.uAmb, amb ? 1 : 0); gl.uniform1f(u.uDepth, DEPTH);
      gl.drawArrays(gl.POINTS, 0, amb ? AMB : COLS * ROWS);
      gl.disableVertexAttribArray(aR);
    };
    const drawPlane = (now, alpha) => {
      gl.useProgram(Q.p);
      gl.bindBuffer(gl.ARRAY_BUFFER, qbuf);
      gl.enableVertexAttribArray(aQ); gl.vertexAttribPointer(aQ, 2, gl.FLOAT, false, 0, 0);
      const u = Q.u;
      gl.uniform1i(u.uTex, swap > .5 ? 1 : 0); gl.uniform4fv(u.uCrop, swap > .5 ? cropB : cropA);
      gl.uniform2f(u.uTilt, tilt[0], tilt[1]); gl.uniform2fv(u.uPx, PX); gl.uniform1f(u.uTime, now / 1000);
      gl.uniform1f(u.uAlpha, alpha); gl.uniform1f(u.uArchY, ARCHY); gl.uniform1f(u.uFoil, 1);
      gl.uniform1f(u.uCam, 2.6); gl.uniform2fv(u.uView, V); gl.uniform2fv(u.uOff, OFF); gl.uniform2f(u.uPlane, PW, PH); gl.uniform1f(u.uDepth, DEPTH);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibuf);
      gl.drawElements(gl.TRIANGLES, GX * GY * 6, gl.UNSIGNED_SHORT, 0);
    };

    let lastDraw = 0;
    const frame = now => {
      if (!visible || scrolling) { running = false; return; }
      running = true;
      const busy = phase !== "idle" || dragging || now - lastAct < 600;
      if (small && !busy && now - lastDraw < 31) { requestAnimationFrame(frame); return; }
      lastDraw = now;
      if (phase === "out") {
        pr = Math.min(PEAK, (now - t0) / DUR);
        if (pr >= PEAK) {   /* swap pictures while the dust is still in the air, so the arch never sits empty */ phase = "wait"; pending.then(s => { upload(1, texB, s.pic); cropB = crop(s.pic.width, s.pic.height); swap = 1; cur = (cur + 1) % list.length; caption(s, cur); phase = "in"; t0 = performance.now(); }); }
      } else if (phase === "in") {
        pr = PEAK * (1 - Math.min(1, (now - t0) / (DUR * PEAK)));
        if (pr <= 0) { pr = 0; cache[cur].then(s => { upload(0, texA, s.pic); cropA = cropB; swap = 0; }); phase = "idle"; }
      }
      /* spring-damped tilt: overshoots a little and settles, like a real card */
      if (!dragging && !gyro && now - lastAct > 2500 && !reduce) tiltT = [Math.sin(now / 2100) * .2, Math.sin(now / 2900) * .11];
      for (const i of [0, 1]) { vel[i] += (tiltT[i] - tilt[i]) * .07; vel[i] *= .82; tilt[i] += vel[i]; }
      if (art) { art.style.setProperty("--tx", tilt[0].toFixed(3)); art.style.setProperty("--ty", tilt[1].toFixed(3)); }

      gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
      if (ready) {
        const planeA = 1 - Math.min(1, pr / .12);       // plane fades out as the dust takes over
        if (pr > 0 || phase === "wait") drawParticles(now, false);
        if (planeA > 0 && phase !== "wait") drawPlane(now, planeA);
        if (!reduce && planeA > .5) drawParticles(now, true);
      }
      requestAnimationFrame(frame);
    };
    const start = () => { if (visible && !scrolling && !running) requestAnimationFrame(frame); };
    let scrolling = false, scrollT = 0;
    addEventListener("scroll", () => { scrolling = true; clearTimeout(scrollT); scrollT = setTimeout(() => { scrolling = false; start(); }, 160); }, { passive: true });
    new IntersectionObserver(es => { visible = es[0].isIntersecting && !document.hidden; start(); }).observe(cv);
    document.addEventListener("visibilitychange", () => { visible = !document.hidden; start(); });

    get(0).then(s => { upload(0, texA, s.pic); cropA = crop(s.pic.width, s.pic.height); caption(s, 0); resize(); ready = true; if (status) status.style.opacity = 0; get(1); start(); });
    if (!reduce) setInterval(() => { if (visible && performance.now() - lastAct > 7000) next(); }, 9000);

    /* ---- input: drag / mouse = tilt, tap = dissolve, phone tilt = gyro ---- */
    let sx = 0, sy = 0, moved = 0, g0 = null;
    const onOrient = e => {
      if (e.gamma == null) return;
      if (!g0) g0 = [e.gamma, e.beta];
      const cl = v => Math.max(-1, Math.min(1, v));
      tiltT = [cl((e.gamma - g0[0]) / 25) * .42, cl((e.beta - g0[1]) / 25) * .3];
      gyro = true; lastAct = performance.now();
    };
    let gyroAsked = false;
    const askGyro = () => {
      if (gyroAsked || !window.DeviceOrientationEvent || !matchMedia("(pointer: coarse)").matches) return;
      gyroAsked = true;
      const D = window.DeviceOrientationEvent;
      if (typeof D.requestPermission === "function") D.requestPermission().then(r => { if (r === "granted") addEventListener("deviceorientation", onOrient); }).catch(() => {});
      else addEventListener("deviceorientation", onOrient);
    };
    if (window.DeviceOrientationEvent && typeof DeviceOrientationEvent.requestPermission !== "function" && matchMedia("(pointer: coarse)").matches) askGyro();
    cv.addEventListener("pointerdown", e => { askGyro(); dragging = true; moved = 0; sx = e.clientX; sy = e.clientY; lastAct = performance.now(); });
    addEventListener("pointermove", e => {
      const r = arch.getBoundingClientRect();
      if (dragging) { moved += Math.abs(e.clientX - sx) + Math.abs(e.clientY - sy); sx = e.clientX; sy = e.clientY; }
      const inside = e.clientX > r.left - 60 && e.clientX < r.right + 60 && e.clientY > r.top - 60 && e.clientY < r.bottom + 60;
      if (dragging || (e.pointerType === "mouse" && inside)) { tiltT = [((e.clientX - r.left) / r.width - .5) * .75, ((e.clientY - r.top) / r.height - .5) * .5]; lastAct = performance.now(); }
    }, { passive: true });
    addEventListener("pointerup", () => { if (dragging && moved < 8) next(); dragging = false; });
    addEventListener("pointercancel", () => { dragging = false; });
    nextBtn && nextBtn.addEventListener("click", next);
  }

  /* ================= foil on hall cards (CSS does the drawing, JS feeds the angle) ================= */
  function foil(){
    const rail = $(".hall-rail"); if (!rail) return;
    const dress = () => rail.querySelectorAll(".home-category-card").forEach(c => {
      if (c.querySelector(".foil")) return;
      c.insertAdjacentHTML("afterbegin", '<span class="frame" aria-hidden="true"></span>');
      c.insertAdjacentHTML("beforeend", '<span class="foil" aria-hidden="true"></span><span class="glare" aria-hidden="true"></span>');
    });
    /* phone: cover-flow — each card leans and sinks by its distance from the centre */
    const phone = matchMedia("(max-width:600px)");
    let raf = 0;
    const flow = () => {
      raf = 0;
      const cards = rail.querySelectorAll(".home-category-card");
      if (!phone.matches) { cards.forEach(c => { c.style.removeProperty("--cf"); c.style.zIndex = ""; }); return; }
      const rr = rail.getBoundingClientRect(), first = cards[0] && cards[0].getBoundingClientRect(), mid = rr.left + 22 + (first ? first.width / 2 : rr.width / 2);
      cards.forEach(c => {
        const r = c.getBoundingClientRect(), d = Math.max(-2, Math.min(2, (r.left + r.width / 2 - mid) / r.width)), a = Math.abs(d);
        c.style.setProperty("--cf", `translateY(${(a * 14).toFixed(1)}px) rotateY(${(-d * 16).toFixed(1)}deg) rotateZ(${(d * 3).toFixed(1)}deg) scale(${(1 - Math.min(a, 1) * .12).toFixed(3)})`);
        c.style.zIndex = String(100 - Math.round(a * 10));
        c.style.setProperty("--py", (50 + d * 30).toFixed(0) + "%"); c.style.setProperty("--px", (50 - d * 40).toFixed(0) + "%");
      });
    };
    const queue = () => { if (!raf) raf = requestAnimationFrame(flow); };
    rail.addEventListener("scroll", queue, { passive: true });
    addEventListener("resize", queue);
    dress(); new MutationObserver(() => { dress(); queue(); }).observe(rail, { childList: true }); queue();
    if (reduce) return;
    rail.addEventListener("pointermove", e => {
      if (e.pointerType !== "mouse") return;
      const c = e.target.closest(".home-category-card"); if (!c) return;
      const r = c.getBoundingClientRect(), x = (e.clientX - r.left) / r.width, y = (e.clientY - r.top) / r.height;
      c.style.setProperty("--px", (x * 100).toFixed(1) + "%"); c.style.setProperty("--py", (y * 100).toFixed(1) + "%");
      c.style.setProperty("--ry", ((x - .5) * 18).toFixed(2) + "deg"); c.style.setProperty("--rx", ((.5 - y) * 14).toFixed(2) + "deg");
      c.classList.add("tilting");
    }, { passive: true });
    rail.addEventListener("pointerout", e => {
      const c = e.target.closest(".home-category-card"); if (!c || c.contains(e.relatedTarget)) return;
      c.classList.remove("tilting"); ["--px","--py","--rx","--ry"].forEach(p => c.style.removeProperty(p));
    });
  }

  function init(){
    trimArrows();
    statLabels();
    document.addEventListener("km-language-change", () => { trimArrows(); statLabels(); });
    toTop(); stats(); lists(); deck(); foil(); heroList().then(holo);
  }
  if (document.readyState === "complete") init(); else document.addEventListener("DOMContentLoaded", init, { once: true });
})();
