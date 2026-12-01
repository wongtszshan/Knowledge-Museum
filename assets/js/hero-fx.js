/* Knowledge Museum · first-screen effects (presentation only).
   A: ink drops blooming on the wall   B: liquid title   C: slowly flowing marble.
   Pauses off-screen and while scrolling; falls back to the plain title if WebGL text fails. */
  (() => {
    const hero = document.querySelector(".hero2"), copy = hero.querySelector(".hero-copy"), h1 = hero.querySelector(".display");
    const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const small = matchMedia("(pointer: coarse)").matches || innerWidth < 820;
    const dark = () => document.documentElement.dataset.theme === "dark";
    const NOISE = `
float h21(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float vn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
  return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x),f.y);}
float fbm(vec2 p){float v=0.,a=.5;for(int i=0;i<5;i++){v+=a*vn(p);p=p*2.03+vec2(1.7,9.2);a*=.5;}return v;}`;
    const VS = `attribute vec2 p;varying vec2 vUv;void main(){vUv=p*.5+.5;gl_Position=vec4(p,0.,1.);}`;
    function makeGL(cv, fs){
      const gl = cv.getContext("webgl", { premultipliedAlpha: false, alpha: true, antialias: false }); if (!gl) return null;
      const sh = (t, s) => { const o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o); if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) { console.warn(gl.getShaderInfoLog(o)); return null; } return o; };
      const v = sh(gl.VERTEX_SHADER, VS), f = sh(gl.FRAGMENT_SHADER, fs); if (!v || !f) return null;
      const pr = gl.createProgram(); gl.attachShader(pr, v); gl.attachShader(pr, f); gl.linkProgram(pr); gl.useProgram(pr);
      const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1,-1,1,-1,-1,1,1,1]), gl.STATIC_DRAW);
      const a = gl.getAttribLocation(pr, "p"); gl.enableVertexAttribArray(a); gl.vertexAttribPointer(a, 2, gl.FLOAT, false, 0, 0);
      gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      const cache = {}; const U = n => cache[n] || (cache[n] = gl.getUniformLocation(pr, n));
      return { gl, U };
    }

    /* ---------- background canvas: A ink drops + C flowing marble share one shader ---------- */
    const bg = document.createElement("canvas"); bg.className = "fx-bg"; hero.prepend(bg);
    const BG = makeGL(bg, `
precision highp float;
varying vec2 vUv;
uniform vec2 uRes,uMouse;uniform float uTime,uDark,uInk,uMarble;
uniform vec4 uDrop[8];
${NOISE}
vec3 inkCol(float k,float dk){
  vec3 c=k<.5?vec3(.80,.24,.13):k<1.5?vec3(.12,.2,.48):k<2.5?vec3(.08,.07,.07):vec3(.8,.55,.18);
  return dk>.5?(k>1.5&&k<2.5?vec3(.93,.88,.8):c*1.25+.08):c;}
void main(){
  float asp=uRes.x/uRes.y; vec2 p=vec2(vUv.x*asp,vUv.y);
  vec3 col=vec3(0.);float a=0.;
  /* C: marble — domain-warped noise, veins drift slowly, the pointer stirs them */
  if(uMarble>0.){
    float t=uTime*.03;
    vec2 m=vec2(uMouse.x*asp,uMouse.y); float md=length(p-m);
    vec2 sw=(p-m)*exp(-md*3.)*.6; float ang=exp(-md*4.)*1.2;
    vec2 pp=p*1.4+vec2(cos(ang),sin(ang))*sw;
    vec2 q=vec2(fbm(pp+t),fbm(pp+vec2(5.2,1.3)-t));
    vec2 r=vec2(fbm(pp+3.*q+vec2(1.7,9.2)+t*.7),fbm(pp+3.*q+vec2(8.3,2.8)));
    float f=fbm(pp+3.5*r);
    float vein=pow(1.-abs(sin(f*11.+pp.x*1.5)),14.);
    float cloud=smoothstep(.45,.85,f);
    vec3 vc=uDark>.5?vec3(.78,.62,.38):vec3(.48,.38,.33);
    vec3 cc=uDark>.5?vec3(.2,.17,.15):vec3(.88,.82,.76);
    float am=(vein*.55+cloud*.25)*uMarble;
    col=mix(cc,vc,vein/(vein+cloud*.5+1e-3)); a=am*(uDark>.5?.55:.7);
    col+=vec3(.79,.28,.17)*pow(vein,3.)*smoothstep(.6,.9,r.x)*.6;
  }
  /* A: ink drops — each blooms, grows feathery tendrils and a darker rim, then fades */
  if(uInk>0.){
    for(int i=0;i<8;i++){
      vec4 d=uDrop[i]; if(d.z<0.) continue;
      float age=uTime-d.z; if(age<0.) continue;
      vec2 c=vec2(d.x*asp,d.y);
      float R=(.16+fract(d.w*7.3)*.12)*(1.-exp(-age*.7));
      vec2 w=(vec2(fbm(p*3.5+d.w*3.),fbm(p*3.5+d.w*3.+7.))-.5)*(.12+age*.02);
      float dist=length(p-c+w);
      float body=smoothstep(R,R*.35,dist);
      float rim=smoothstep(R*1.04,R*.92,dist)-smoothstep(R*.9,R*.72,dist);
      float ten=smoothstep(.58,.78,fbm((p-c)*10.+d.w*11.+age*.15))*smoothstep(R*1.5,R*.5,dist);
      float fade=smoothstep(0.,.35,age)*exp(-max(0.,age-5.)*.45);
      float grain=fbm(p*9.+d.w*5.);
      float dens=clamp(pow(body,1.4)*.75+rim*.7+ten*.6,0.,1.)*fade*(.45+.75*grain);
      vec3 ic=inkCol(floor(mod(d.w*4.,4.)),uDark);
      col=mix(col,ic,dens/(a+dens+1e-4)); a=a+dens*(1.-a);
    }
  }
  gl_FragColor=vec4(col,min(a*.85,.85));
}`);
    /* ---------- B: liquid title ---------- */
    const tx = document.createElement("canvas"); tx.className = "fx-text"; copy.appendChild(tx);
    tx.addEventListener("webglcontextlost", () => { on.b = false; hero.classList.remove("fx-b"); });
    const TX = makeGL(tx, `
precision highp float;
varying vec2 vUv;
uniform sampler2D uTex;uniform vec2 uRes,uMouse;uniform float uTime,uAmp,uReveal;uniform vec3 uColor;
${NOISE}
void main(){
  vec2 uv=vec2(vUv.x,1.-vUv.y); float asp=uRes.x/uRes.y;
  vec2 dv=uv-uMouse; dv.x*=asp; float dist=length(dv);
  float rip=sin(dist*34.-uTime*6.)*exp(-dist*6.)*uAmp;
  vec2 dir=dist>0.?dv/dist:vec2(0.); dir.x/=asp;
  vec2 lens=uMouse+(uv-uMouse)*(1.-.1*exp(-dist*9.)*uAmp);
  vec2 off=dir*rip*.012+vec2(sin(uv.y*9.+uTime*.9),cos(uv.x*7.+uTime*1.1))*.0016;
  float k=.002+abs(rip)*.008;
  vec2 s=lens+off;
  float ar=texture2D(uTex,s+vec2(k,0.)).a, ag=texture2D(uTex,s).a, ab=texture2D(uTex,s-vec2(k,0.)).a;
  float n=fbm(uv*vec2(5.,2.5)+3.);
  float m=smoothstep(n-.06,n+.06,uReveal*1.25-.1);
  vec3 c=uColor*ag+vec3(.85,.3,.18)*max(ar-ag,0.)+vec3(.2,.35,.75)*max(ab-ag,0.);
  float al=max(max(ar,ag),ab)*m;
  gl_FragColor=vec4(c/max(al,1e-3)*m,al);
}`);

    /* ---------- state ---------- */
    const on = { a: true, b: true, c: true };
    const drops = Array.from({ length: 8 }, () => [0, 0, -1, 0]); let di = 0;
    const t0 = performance.now(); const now = () => (performance.now() - t0) / 1000;
    const drop = (x, y) => { drops[di] = [x, y, now(), Math.random()]; di = (di + 1) % 8; };
    let mouse = [.7, .5], mouseT = [.7, .5], tm = [.5, .5], tmT = [.5, .5], amp = 0, ampT = 0, reveal = 0;
    let tex = null, textReady = false, revealAt = performance.now(), verified = false;

    const sizeBG = () => { const r = hero.getBoundingClientRect(), s = small ? .5 : .75;
      bg.width = Math.max(2, Math.round(innerWidth * s)); bg.height = Math.max(2, Math.round(r.height * s)); if (BG) BG.gl.viewport(0, 0, bg.width, bg.height); };
    const drawText = () => { if (!TX) return;
      const cr = copy.getBoundingClientRect(), hr = h1.getBoundingClientRect(), pad = 24, dpr = Math.min(devicePixelRatio || 1, 2);
      const w = hr.width + pad * 2, h = hr.height + pad * 2;
      Object.assign(tx.style, { left: (hr.left - cr.left - pad) + "px", top: (hr.top - cr.top - pad) + "px", width: w + "px", height: h + "px" });
      tx.width = Math.round(w * dpr); tx.height = Math.round(h * dpr);
      const c = document.createElement("canvas"); c.width = tx.width; c.height = tx.height; const x = c.getContext("2d");
      const span = h1.querySelector("span"), cs = getComputedStyle(h1), fs = parseFloat(cs.fontSize), lh = parseFloat(cs.lineHeight) || fs * 1.04;
      x.scale(dpr, dpr); x.translate(pad, pad); x.scale(1, hr.height / (h1.offsetHeight || hr.height));
      x.font = `${cs.fontWeight} ${fs}px ${cs.fontFamily}`; x.fillStyle = "#fff"; x.textBaseline = "alphabetic";
      const lines = span.textContent.split("\n");
      const m = x.measureText("知Mg"), asc = m.actualBoundingBoxAscent || fs * .8, desc = m.actualBoundingBoxDescent || fs * .2, half = (lh - asc - desc) / 2;
      lines.forEach((ln, i) => x.fillText(ln, 0, i * lh + half + asc));
      const gl = TX.gl; if (!tex) tex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, tex);
      [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]].forEach(([a, b]) => gl.texParameteri(gl.TEXTURE_2D, a, b));
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, c);
      gl.viewport(0, 0, tx.width, tx.height); textReady = true; };
    const relayout = () => { sizeBG(); drawText(); };
    new ResizeObserver(relayout).observe(hero);
    document.fonts && document.fonts.ready.then(relayout);
    document.addEventListener("km-language-change", () => setTimeout(drawText, 30));
    document.addEventListener("km-theme-change", drawText);

    /* ---------- input ---------- */
    let act = 0;
    hero.addEventListener("pointermove", e => {
      const r = hero.getBoundingClientRect(), br = bg.getBoundingClientRect(), tr = tx.getBoundingClientRect();
      mouseT = [(e.clientX - br.left) / br.width, 1 - (e.clientY - br.top) / br.height];
      tmT = [(e.clientX - tr.left) / tr.width, (e.clientY - tr.top) / tr.height];
      const inside = tmT[0] > -.1 && tmT[0] < 1.1 && tmT[1] > -.2 && tmT[1] < 1.2; ampT = inside ? 1 : 0; act = performance.now();
    }, { passive: true });
    hero.addEventListener("pointerleave", () => { ampT = 0; });
    hero.addEventListener("pointerdown", e => {
      if (!on.a || e.target.closest("a,button,input,.hero-art")) return;
      const br = bg.getBoundingClientRect(); drop((e.clientX - br.left) / br.width, 1 - (e.clientY - br.top) / br.height);
    });
    hero.classList.toggle("fx-b", on.b);
    const seed = () => { drop(.12, .72); setTimeout(() => drop(.62, .3), 500); setTimeout(() => drop(.9, .8), 1100); };
    seed();
    setInterval(() => { if (on.a && visible && !reduce) drop(Math.random() < .5 ? .05 + Math.random() * .35 : .55 + Math.random() * .42, .1 + Math.random() * .8); }, 2600);

    /* ---------- loop ---------- */
    let visible = true, scrolling = false, scrollT = 0, running = false, last = 0;
    new IntersectionObserver(es => { visible = es[0].isIntersecting && !document.hidden; start(); }).observe(hero);
    addEventListener("scroll", () => { scrolling = true; clearTimeout(scrollT); scrollT = setTimeout(() => { scrolling = false; start(); }, 160); }, { passive: true });
    const frame = ms => {
      if (!visible || scrolling) { running = false; return; } running = true;
      if (small && ms - last < 31) { requestAnimationFrame(frame); return; } last = ms;
      const t = now();
      for (const i of [0, 1]) { mouse[i] += (mouseT[i] - mouse[i]) * .05; tm[i] += (tmT[i] - tm[i]) * .12; }
      if (performance.now() - act > 2500) { tmT = [.5 + Math.sin(t * .6) * .35, .5 + Math.cos(t * .45) * .3]; ampT = .35; mouseT = [.5 + Math.sin(t * .1) * .3, .5 + Math.cos(t * .13) * .3]; }
      amp += (ampT - amp) * .06; reveal = Math.min(1, (performance.now() - revealAt) / 1800);
      if (BG) { const { gl, U } = BG; gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
        if (on.a || on.c) {
          gl.uniform2f(U("uRes"), bg.width, bg.height); gl.uniform2f(U("uMouse"), mouse[0], mouse[1]); gl.uniform1f(U("uTime"), t);
          gl.uniform1f(U("uDark"), dark() ? 1 : 0); gl.uniform1f(U("uInk"), on.a ? 1 : 0); gl.uniform1f(U("uMarble"), on.c ? 1 : 0);
          gl.uniform4fv(U("uDrop"), drops.flat()); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); } }
      if (TX && on.b && textReady) { const { gl, U } = TX; gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
        const ink = getComputedStyle(document.documentElement).getPropertyValue("--ink").trim(), rgb = ink.match(/\w\w/g);
        const col = rgb && ink.startsWith("#") ? rgb.slice(0, 3).map(h => parseInt(h, 16) / 255) : dark() ? [.94, .91, .87] : [.1, .09, .08];
        gl.uniform2f(U("uRes"), tx.width, tx.height); gl.uniform2f(U("uMouse"), tm[0], tm[1]); gl.uniform1f(U("uTime"), t);
        gl.uniform1f(U("uAmp"), reduce ? 0 : amp); gl.uniform1f(U("uReveal"), reduce ? 1 : reveal); gl.uniform3f(U("uColor"), col[0], col[1], col[2]);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
        if (!verified && reveal >= 1) { verified = true;
          const px = new Uint8Array(tx.width * 4); gl.readPixels(0, Math.round(tx.height / 2), tx.width, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
          const px2 = new Uint8Array(tx.width * 4); gl.readPixels(0, Math.round(tx.height * .3), tx.width, 1, gl.RGBA, gl.UNSIGNED_BYTE, px2);
          let sum = 0; for (let i = 3; i < px.length; i += 4) sum += px[i] + px2[i];
          if (!sum) { console.warn("liquid title drew nothing — showing the normal title"); on.b = false; hero.classList.remove("fx-b");  } } }
      requestAnimationFrame(frame);
    };
    const start = () => { if (visible && !scrolling && !running) requestAnimationFrame(frame); };
    relayout(); start();
  })();
