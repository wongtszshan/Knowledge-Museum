/* Knowledge Museum · v2 visual effects.
   Pure presentation: never touches the catalogue logic in core.js / app.js.
   - Holographic hero painting (WebGL particles, depth by brightness, dissolve into dust)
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

  /* ================= holographic hero ================= */
  const VS = `
precision highp float;
attribute vec2 aUv;attribute float aR;
uniform sampler2D uA,uB;uniform vec4 uCropA,uCropB;
uniform float uSwap,uProg,uTime,uPS,uCam;uniform vec2 uTilt,uView,uOff,uPlane;
varying vec3 vC;varying float vA,vP;varying vec2 vUv;
vec3 pal(float t){return .5+.5*cos(6.2831*(t+vec3(0.,.33,.67)));}
void main(){
  vec4 cr=uSwap<.5?uCropA:uCropB;
  vec2 tuv=aUv*cr.xy+cr.zw;
  vec3 c=uSwap<.5?texture2D(uA,tuv).rgb:texture2D(uB,tuv).rgb;
  float lum=dot(c,vec3(.299,.587,.114));
  float n=sin(aUv.x*9.+aUv.y*6.+aR*2.)*.5+.5;
  float d=aUv.x*.5+(1.-aUv.y)*.15+n*.25+aR*.1;
  float p=clamp(uProg*2.-d,0.,1.);p=p*p*(3.-2.*p);
  vec3 pos=vec3((aUv.x-.5)*uPlane.x,(.5-aUv.y)*uPlane.y,(lum-.5)*.2);
  pos.z+=sin(aUv.x*6.+uTime*.8)*sin(aUv.y*5.+uTime*.6)*.012;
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
  float sheen=pow(lum,2.)*clamp(length(uTilt)*2.4,0.,1.)*.3;
  vec3 h=pal(lum*1.4+aUv.x*.5+aUv.y*.3+uTime*.08+p*.6);
  vC=mix(c,h,clamp(holo*.85+sheen,0.,1.))+h*holo*.2;
  vA=1.-smoothstep(.6,1.,p);vP=p;vUv=aUv;
  gl_PointSize=uPS*w*mix(1.,.55,p);
}`;
  const FS = `
precision mediump float;
varying vec3 vC;varying float vA,vP;varying vec2 vUv;
uniform float uArchY;
void main(){
  float d=length(gl_PointCoord-.5);
  if(d>.5)discard;
  if(vP<.03&&vUv.y<uArchY){vec2 q=vec2((vUv.x-.5)/.5,(vUv.y-uArchY)/uArchY);if(dot(q,q)>1.)discard;}
  gl_FragColor=vec4(vC,vA*mix(1.,smoothstep(.5,0.,d),vP));
}`;

  function holo(){
    const cv = $("#holo"), arch = $("#arch"), status = $("#holoStatus");
    if (!cv || !arch) return;
    const plateNo = $("#plateNo"), plateTitle = $("#plateTitle"), plateMeta = $("#plateMeta"), plateSrc = $("#plateSrc"), nextBtn = $("#holoNext");
    const gl = cv.getContext("webgl", { antialias: false, alpha: true, premultipliedAlpha: false });
    if (!gl || gl.getParameter(gl.MAX_VERTEX_TEXTURE_IMAGE_UNITS) < 1) { cv.remove(); if (status) status.textContent = ""; return; }

    const PW = 1.2, PH = 1.5; // 4:5 plane, same ratio as the CSS arch
    const sh = (t, s) => { const o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o); if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) throw gl.getShaderInfoLog(o); return o; };
    const prog = gl.createProgram();
    try { gl.attachShader(prog, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FS)); }
    catch (e) { console.warn("holo shader", e); cv.remove(); return; }
    gl.linkProgram(prog); gl.useProgram(prog);
    const U = {};
    ["uA","uB","uCropA","uCropB","uSwap","uProg","uTime","uPS","uCam","uTilt","uView","uOff","uPlane","uArchY"].forEach(n => U[n] = gl.getUniformLocation(prog, n));

    const small = innerWidth < 820, COLS = small ? 180 : 240, ROWS = Math.round(COLS * PH / PW);
    const data = new Float32Array(COLS * ROWS * 3); let k = 0;
    for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) { data[k++] = (x + .5) / COLS; data[k++] = (y + .5) / ROWS; data[k++] = Math.random(); }
    const buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
    const la = gl.getAttribLocation(prog, "aUv"), lr = gl.getAttribLocation(prog, "aR");
    gl.enableVertexAttribArray(la); gl.vertexAttribPointer(la, 2, gl.FLOAT, false, 12, 0);
    gl.enableVertexAttribArray(lr); gl.vertexAttribPointer(lr, 1, gl.FLOAT, false, 12, 8);
    const tex = unit => { const t = gl.createTexture(); gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, t);
      [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]].forEach(([a, b]) => gl.texParameteri(gl.TEXTURE_2D, a, b));
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4)); return t; };
    const texA = tex(0), texB = tex(1);
    gl.uniform1i(U.uA, 0); gl.uniform1i(U.uB, 1);
    const upload = (unit, t, img) => { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, t); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img); };
    const crop = (w, h) => { const ia = w / h, ta = PW / PH; return ia > ta ? [ta / ia, 1, (1 - ta / ia) / 2, 0] : [1, ia / ta, 0, (1 - ia / ta) / 2]; };
    gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);

    /* ---- pictures ---- */
    const loadImg = url => new Promise((res, rej) => { const i = new Image(); i.crossOrigin = "anonymous"; i.decoding = "async"; i.onload = () => res(i); i.onerror = rej; i.src = url; });
    const fit = img => { const m = 1024, w = img.naturalWidth || img.width, h = img.naturalHeight || img.height, s = Math.min(1, m / Math.max(w, h));
      const c = document.createElement("canvas"); c.width = Math.round(w * s); c.height = Math.round(h * s); c.getContext("2d").drawImage(img, 0, 0, c.width, c.height); return c; };
    const generated = seed => { const c = document.createElement("canvas"); c.width = 640; c.height = 800; const x = c.getContext("2d");
      const hue = [14, 205, 38, 340][seed % 4]; const g = x.createLinearGradient(0, 0, 0, 800);
      g.addColorStop(0, `hsl(${hue + 25},45%,86%)`); g.addColorStop(1, `hsl(${hue},55%,26%)`); x.fillStyle = g; x.fillRect(0, 0, 640, 800);
      for (let i = 0; i < 16; i++) { x.beginPath(); x.fillStyle = `hsla(${hue + i * 8},50%,${28 + i * 3.5}%,.5)`; x.ellipse(320 + Math.sin(i * 2.1 + seed) * 220, 230 + i * 34, 230 - i * 7, 80, Math.sin(i) * .5, 0, 7); x.fill(); }
      x.fillStyle = `hsl(${hue + 180},60%,93%)`; x.beginPath(); x.arc(430, 190, 62, 0, 7); x.fill(); return c; };
    const list = HERO_ART.length ? HERO_ART.map(a => ({ own: a })) : AIC.map(a => ({ aic: a }));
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
    let V = [1, 1], OFF = [0, 0], PS = 2;
    const resize = () => {
      const dpr = Math.min(devicePixelRatio || 1, 2), cr = cv.getBoundingClientRect(), ar = arch.getBoundingClientRect();
      cv.width = Math.round(cr.width * dpr); cv.height = Math.round(cr.height * dpr);
      gl.viewport(0, 0, cv.width, cv.height);
      const s = ar.width * dpr / PW;
      V = [s / (cv.width / 2), s / (cv.height / 2)];
      const cx = (ar.left + ar.width / 2 - cr.left) * dpr, cy = (ar.top + ar.height / 2 - cr.top) * dpr;
      OFF = [cx / (cv.width / 2) - 1, 1 - cy / (cv.height / 2)];
      PS = s * PW / COLS * 1.7;
    };
    new ResizeObserver(resize).observe(arch);

    /* ---- animation ---- */
    let cur = 0, swap = 0, pr = 0, phase = "idle", t0 = 0, pending = null, cropA = [1, 1, 0, 0], cropB = [1, 1, 0, 0];
    let tilt = [0, 0], tiltT = [0, 0], dragging = false, lastAct = 0, visible = true, running = false;
    const DUR = 1500;
    const next = () => {
      if (phase !== "idle") return;
      lastAct = performance.now(); phase = "out"; t0 = lastAct;
      pending = get(cur + 1); get(cur + 2);
    };
    const frame = now => {
      if (!visible) { running = false; return; }
      running = true;
      if (phase === "out") {
        pr = reduce ? 1 : Math.min(1, (now - t0) / DUR);
        if (pr >= 1) { phase = "wait"; pending.then(s => { upload(1, texB, s.pic); cropB = crop(s.pic.width, s.pic.height); swap = 1; cur = (cur + 1) % list.length; caption(s, cur); phase = "in"; t0 = performance.now(); }); }
      } else if (phase === "in") {
        pr = reduce ? 0 : 1 - Math.min(1, (now - t0) / DUR);
        if (pr <= 0) { cache[cur].then(s => { upload(0, texA, s.pic); cropA = cropB; swap = 0; }); phase = "idle"; }
      }
      if (!dragging && now - lastAct > 2500 && !reduce) tiltT = [Math.sin(now / 2000) * .16, Math.sin(now / 2700) * .09];
      tilt[0] += (tiltT[0] - tilt[0]) * .06; tilt[1] += (tiltT[1] - tilt[1]) * .06;
      gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
      gl.uniform1f(U.uSwap, swap); gl.uniform1f(U.uProg, pr); gl.uniform1f(U.uTime, now / 1000);
      gl.uniform1f(U.uPS, PS); gl.uniform1f(U.uCam, 2.6); gl.uniform1f(U.uArchY, .5 * PW / PH);
      gl.uniform2f(U.uTilt, tilt[0], tilt[1]); gl.uniform2fv(U.uView, V); gl.uniform2fv(U.uOff, OFF); gl.uniform2f(U.uPlane, PW, PH);
      gl.uniform4fv(U.uCropA, cropA); gl.uniform4fv(U.uCropB, cropB);
      gl.drawArrays(gl.POINTS, 0, COLS * ROWS);
      requestAnimationFrame(frame);
    };
    const start = () => { if (visible && !running) requestAnimationFrame(frame); };
    new IntersectionObserver(es => { visible = es[0].isIntersecting && !document.hidden; start(); }).observe(cv);
    document.addEventListener("visibilitychange", () => { visible = !document.hidden; start(); });

    get(0).then(s => { upload(0, texA, s.pic); cropA = crop(s.pic.width, s.pic.height); caption(s, 0); resize(); if (status) status.style.opacity = 0; get(1); start(); });
    if (!reduce) setInterval(() => { if (visible && performance.now() - lastAct > 7000) next(); }, 9000);

    /* drag = tilt, tap = dissolve */
    let sx = 0, sy = 0, moved = 0;
    cv.addEventListener("pointerdown", e => { dragging = true; moved = 0; sx = e.clientX; sy = e.clientY; lastAct = performance.now(); });
    addEventListener("pointermove", e => {
      const r = arch.getBoundingClientRect();
      if (dragging) { moved += Math.abs(e.clientX - sx) + Math.abs(e.clientY - sy); sx = e.clientX; sy = e.clientY; }
      const inside = e.clientX > r.left - 40 && e.clientX < r.right + 40 && e.clientY > r.top - 40 && e.clientY < r.bottom + 40;
      if (dragging || (e.pointerType === "mouse" && inside)) { tiltT = [((e.clientX - r.left) / r.width - .5) * .8, ((e.clientY - r.top) / r.height - .5) * .55]; lastAct = performance.now(); }
    }, { passive: true });
    addEventListener("pointerup", () => { if (dragging && moved < 8) next(); dragging = false; });
    addEventListener("pointercancel", () => { dragging = false; });
    nextBtn && nextBtn.addEventListener("click", next);
  }

  function init(){
    trimArrows();
    document.addEventListener("km-language-change", trimArrows);
    toTop(); stats(); lists(); deck(); holo();
  }
  if (document.readyState === "complete") init(); else document.addEventListener("DOMContentLoaded", init, { once: true });
})();
