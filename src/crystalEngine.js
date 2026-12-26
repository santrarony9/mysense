import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { CRYSTAL_ASSETS, markKeyForTitle } from './data.js';
import {
  createCrystalField,
  buildFractureSeeds,
  buildFracturePiece,
  buildAllPieces,
  buildSubSeeds,
  buildSubPiece,
  buildParticleCrystal,
  buildLogoTexture,
  applyRoundnessMap,
} from './geometry.js';
import {
  CRYSTAL_VERT,
  CRYSTAL_FRAG,
  BACKFACE_NORMALS_FRAG,
  SHARD_VERT,
  SHARD_FRAG,
  DUST_VERT,
  DUST_FRAG,
} from './shaders.js';

const clamp = (v, min = 0, max = 1) => Math.min(max, Math.max(min, v));
const safeNum = (val, fallback = 0) => (Number.isFinite(val) ? val : fallback);
const smoothstep = (e0, e1, x) => {
  const t = clamp((x - e0) / (e1 - e0));
  return t * t * (3 - 2 * t);
};
const easeIO = (t) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
const easeOut = (t) => 1 - (1 - t) ** 3;
const lerp = (a, b, t) => a + (b - a) * t;
const rand1 = () => Math.random() * 2 - 1;

export function getGridMetrics(w) {
  const mobile = w < 760;
  const cols = mobile ? 6 : 12;
  const m = mobile ? 18 : clamp(w * 0.028, 20, 48);
  const cw = (w - 2 * m) / cols;
  const xs = [];
  for (let i = 0; i <= cols; i++) xs.push(m + i * cw);
  return { mobile, cols, m, cw, xs };
}

export function createDomBackdropPainter(rootEl, ctx) {
  const styleCache = new WeakMap();
  const charCache = new WeakMap();
  const wordCache = new WeakMap();
  const opCache = new WeakMap();

  const sameLayout = (a, b) =>
    a.length === b.length &&
    a.every((x, i) => Math.abs(x.dx - b[i].dx) < 0.3 && Math.abs(x.dy - b[i].dy) < 0.3 && Math.abs(x.w - b[i].w) < 0.3);

  let frame = 0;
  let bdEls = [];
  let bdtEls = [];
  let imgEls = [];
  let pillEls = [];

  const scan = () => {
    bdEls = Array.from(rootEl.querySelectorAll('[data-bd]'));
    bdtEls = Array.from(rootEl.querySelectorAll('[data-bdt]'));
    imgEls = Array.from(rootEl.querySelectorAll('[data-limg]'));
    pillEls = Array.from(rootEl.querySelectorAll('[data-bdp]'));
  };

  const getStyle = (el) => {
    const cached = styleCache.get(el);
    if (cached) return cached;
    const cs = getComputedStyle(el);
    const font = `${cs.fontStyle} ${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
    ctx.font = font;
    const m = ctx.measureText('Hg');
    const fs = parseFloat(cs.fontSize) || 16;
    const stroke = parseFloat(cs.webkitTextStrokeWidth || '0') || 0;
    const fill = cs.webkitTextFillColor || cs.color;
    const res = {
      font,
      color: /rgba?\(0, 0, 0, 0\)|transparent/.test(fill) ? 'transparent' : cs.color,
      A: m.fontBoundingBoxAscent || fs * 0.8,
      D: m.fontBoundingBoxDescent || fs * 0.2,
      stroke,
      strokeColor: cs.webkitTextStrokeColor || cs.color,
      ls: cs.letterSpacing && cs.letterSpacing !== 'normal' ? cs.letterSpacing : '0px',
      pl: parseFloat(cs.paddingLeft) || 0,
      pt: parseFloat(cs.paddingTop) || 0,
      pb: parseFloat(cs.paddingBottom) || 0,
    };
    styleCache.set(el, res);
    return res;
  };

  const getOpacity = (el, ttl = 4) => {
    const cached = opCache.get(el);
    if (cached && frame - cached.n < ttl) return cached.op;
    let op = 1;
    for (let cur = el; cur && cur !== rootEl && op >= 0.01; cur = cur.parentElement) {
      op *= parseFloat(getComputedStyle(cur).opacity || '1');
    }
    opCache.set(el, { n: frame, op });
    return op;
  };

  const xform = (el, str) => (getComputedStyle(el).textTransform === 'uppercase' ? str.toUpperCase() : str);

  const getGlyphs = (el, rect) => {
    const cached = charCache.get(el);
    if (cached && cached.still && frame - cached.n < 45 && Math.abs(cached.w - rect.width) < 0.5) return cached;
    const glyphs = [];
    el.querySelectorAll('.fx-c').forEach((cEl) => {
      const r = cEl.getBoundingClientRect();
      if (!r.width) return;
      const st = getStyle(cEl);
      const sc = cEl.offsetWidth ? r.width / cEl.offsetWidth : 1;
      glyphs.push({
        ch: xform(cEl, cEl.textContent || ''),
        dx: r.left - rect.left + st.pl * sc,
        dy: r.top - rect.top + st.pt * sc,
        w: r.width,
        h: r.height,
        s: sc,
        oh: (cEl.offsetHeight || r.height) - st.pt - st.pb,
        st,
      });
    });
    const entry = { n: frame, w: rect.width, glyphs, still: Boolean(cached && sameLayout(glyphs, cached.glyphs)) };
    charCache.set(el, entry);
    return entry;
  };

  const getWords = (el, rect) => {
    const cached = wordCache.get(el);
    if (cached && cached.still && frame - cached.n < 90 && Math.abs(cached.w - rect.width) < 0.5) return cached;
    const words = [];
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    const range = document.createRange();
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const txt = node.data;
      const pe = node.parentElement;
      if (!pe || !txt.trim()) continue;
      const st = getStyle(pe);
      const re = /\S+/g;
      let match;
      while ((match = re.exec(txt))) {
        range.setStart(node, match.index);
        range.setEnd(node, match.index + match[0].length);
        const rects = range.getClientRects();
        if (!rects.length) continue;
        const r = rects[0];
        words.push({
          t: xform(pe, match[0]),
          dx: r.left - rect.left,
          dy: r.top - rect.top,
          w: r.width,
          h: r.height,
          st,
          pe,
        });
      }
    }
    const entry = { n: frame, w: rect.width, words, still: Boolean(cached && sameLayout(words, cached.words)) };
    wordCache.set(el, entry);
    return entry;
  };

  const overlaps = (r, x, y, w, h) => r.right > x && r.left < x + w && r.bottom > y && r.top < y + h;
  let lastFont = '';
  const setFont = (f) => {
    if (f !== lastFont) {
      ctx.font = f;
      lastFont = f;
    }
  };
  const hasLS = 'letterSpacing' in ctx;

  return {
    paint(reg, scale, vw, vh, skyColors, night) {
      if (frame++ % 30 === 0) scan();
      lastFont = '';
      ctx.setTransform(scale, 0, 0, scale, -reg.x * scale, -reg.y * scale);
      ctx.globalAlpha = 1;

      const grad = ctx.createLinearGradient(0, 0, 0, vh);
      grad.addColorStop(0, `rgb(${skyColors[0].map((v) => Math.round(v)).join(',')})`);
      grad.addColorStop(1, `rgb(${skyColors[1].map((v) => Math.round(v)).join(',')})`);
      ctx.fillStyle = grad;
      ctx.fillRect(reg.x, reg.y, reg.w, reg.h);

      const grid = getGridMetrics(vw);
      ctx.fillStyle = night > 0.5 ? 'rgba(236,234,228,0.07)' : 'rgba(18,18,18,0.07)';
      for (const x of grid.xs) {
        if (x > reg.x - 2 && x < reg.x + reg.w + 2) {
          ctx.fillRect(Math.round(x), reg.y, 1, reg.h);
        }
      }

      for (const el of imgEls) {
        const r = el.getBoundingClientRect();
        if (!overlaps(r, reg.x, reg.y, reg.w, reg.h)) continue;
        const img = el.querySelector('img');
        const op = getOpacity(el, 6);
        if (op < 0.01) continue;
        ctx.globalAlpha = op;
        ctx.fillStyle = 'rgba(18,18,18,0.06)';
        ctx.fillRect(r.left, r.top, r.width, r.height);
        if (img && img.complete && img.naturalWidth && img.style.opacity !== '0') {
          const rAsp = r.width / r.height;
          const iAsp = img.naturalWidth / img.naturalHeight;
          let sw = img.naturalWidth;
          let sh = img.naturalHeight;
          if (iAsp > rAsp) sw = sh * rAsp;
          else sh = sw / rAsp;
          try {
            ctx.drawImage(img, (img.naturalWidth - sw) / 2, (img.naturalHeight - sh) / 2, sw, sh, r.left, r.top, r.width, r.height);
          } catch {}
        }
        ctx.globalAlpha = 1;
      }

      for (const el of pillEls) {
        const r = el.getBoundingClientRect();
        if (!overlaps(r, reg.x, reg.y, reg.w, reg.h)) continue;
        const op = getOpacity(el);
        if (op < 0.01) continue;
        ctx.globalAlpha = op;
        ctx.strokeStyle = getComputedStyle(el).borderTopColor;
        ctx.lineWidth = 1;
        const rad = r.height / 2;
        ctx.beginPath();
        if (ctx.roundRect) ctx.roundRect(r.left + 0.5, r.top + 0.5, r.width - 1, r.height - 1, rad);
        else ctx.rect(r.left + 0.5, r.top + 0.5, r.width - 1, r.height - 1);
        ctx.stroke();
        ctx.globalAlpha = 1;
      }

      ctx.textBaseline = 'alphabetic';
      for (const el of bdEls) {
        const r = el.getBoundingClientRect();
        if (!r.width || !overlaps({ left: r.left - 40, top: r.top - 40, right: r.right + 40, bottom: r.bottom + 40 }, reg.x, reg.y, reg.w, reg.h)) continue;
        const op = getOpacity(el);
        if (op < 0.01) continue;
        const glyphs = el.dataset.bd === 'r' ? getGlyphs(el, r).glyphs : [];
        if (el.dataset.bd !== 'r') {
          el.querySelectorAll('.fx-c').forEach((cEl) => {
            const cr = cEl.getBoundingClientRect();
            if (!cr.width || !overlaps(cr, reg.x, reg.y, reg.w, reg.h)) return;
            const st = getStyle(cEl);
            const sc = cEl.offsetWidth ? cr.width / cEl.offsetWidth : 1;
            glyphs.push({
              ch: xform(cEl, cEl.textContent || ''),
              dx: cr.left - r.left + st.pl * sc,
              dy: cr.top - r.top + st.pt * sc,
              w: cr.width,
              h: cr.height,
              s: sc,
              oh: (cEl.offsetHeight || cr.height) - st.pt - st.pb,
              st,
            });
          });
        }
        for (const g of glyphs) {
          const x = r.left + g.dx;
          const y = r.top + g.dy;
          if (x + g.w < reg.x || x > reg.x + reg.w || y + g.h < reg.y || y > reg.y + reg.h) continue;
          setFont(g.st.font);
          if (hasLS) ctx.letterSpacing = '0px';
          ctx.globalAlpha = op;
          ctx.setTransform(scale * g.s, 0, 0, scale * g.s, (x - reg.x) * scale, (y - reg.y) * scale);
          const base = (g.oh - (g.st.A + g.st.D)) / 2 + g.st.A;
          if (g.st.stroke > 0 && g.st.color === 'transparent') {
            ctx.strokeStyle = g.st.strokeColor;
            ctx.lineWidth = g.st.stroke / g.s;
            ctx.strokeText(g.ch, 0, base);
          } else if (g.st.color !== 'transparent') {
            ctx.fillStyle = g.st.color;
            ctx.fillText(g.ch, 0, base);
          }
        }
        ctx.setTransform(scale, 0, 0, scale, -reg.x * scale, -reg.y * scale);
      }

      for (const el of bdtEls) {
        const r = el.getBoundingClientRect();
        if (!r.width || !overlaps(r, reg.x, reg.y, reg.w, reg.h)) continue;
        const op = getOpacity(el);
        if (op < 0.01) continue;
        const { words } = getWords(el, r);
        for (const w of words) {
          const x = r.left + w.dx;
          const y = r.top + w.dy;
          if (x + w.w < reg.x || x > reg.x + reg.w || y + w.h < reg.y || y > reg.y + reg.h) continue;
          if (w.st.color === 'transparent') continue;
          setFont(w.st.font);
          if (hasLS) ctx.letterSpacing = w.st.ls;
          ctx.globalAlpha = w.pe === el ? op : getOpacity(w.pe);
          ctx.fillStyle = w.st.color;
          ctx.fillText(w.t, x, y + (w.h - (w.st.A + w.st.D)) / 2 + w.st.A);
        }
      }
      if (hasLS) ctx.letterSpacing = '0px';
      ctx.globalAlpha = 1;
    },
  };
}

const FLUTED_BACKDROP_VERT = `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const FLUTED_BACKDROP_FRAG = `
  precision highp float;
  varying vec2 vUv;
  uniform float uTime;
  uniform float uAspect;
  uniform vec3 uPaperColor;
  uniform vec3 uWarmWash;
  uniform vec3 uCoolWash;
  uniform vec3 uRoseWash;
  uniform vec3 uSlateWash;

  float softBlob(vec2 p, vec2 center, vec2 radius, float rot) {
    vec2 d = p - center;
    float cs = cos(rot);
    float sn = sin(rot);
    d = vec2(d.x * cs - d.y * sn, d.x * sn + d.y * cs) / radius;
    return exp(-dot(d, d) * 1.35);
  }

  void main() {
    vec2 p = vec2((vUv.x - 0.5) * uAspect, vUv.y - 0.5);
    float t = uTime * 0.16;

    vec3 col = uPaperColor;

    float wWarm = softBlob(p, vec2(sin(t * 0.72) * 0.34 * uAspect, cos(t * 0.54) * 0.28), vec2(0.56, 0.44), 0.35 + t * 0.10);
    float wCool = softBlob(p, vec2(cos(t * 0.62 + 1.3) * 0.36 * uAspect, sin(t * 0.48 + 0.5) * 0.26), vec2(0.50, 0.54), -0.40 - t * 0.08);
    float wRose = softBlob(p, vec2(sin(t * 0.50 + 2.6) * 0.28 * uAspect, cos(t * 0.64 + 1.7) * 0.24), vec2(0.42, 0.48), 0.22);
    float wSlate = softBlob(p, vec2(cos(t * 0.44 + 3.8) * 0.32 * uAspect, sin(t * 0.58 + 2.3) * 0.28), vec2(0.44, 0.36), -0.55 + t * 0.06);

    float band = 0.5 + 0.5 * sin(p.x * 2.2 + p.y * 0.9 + t * 0.8);
    col = mix(col, uCoolWash, clamp(wCool * 0.62 + band * 0.12, 0.0, 1.0));
    col = mix(col, uWarmWash, clamp(wWarm * 0.64, 0.0, 1.0));
    col = mix(col, uRoseWash, clamp(wRose * 0.46, 0.0, 1.0));
    col = mix(col, uSlateWash, clamp(wSlate * 0.42, 0.0, 1.0));

    // Gentle luminous lift so #efeee9 remains airy under ACES tone mapping
    col *= 1.10;
    gl_FragColor = vec4(col, 1.0);
  }
`;

const HERO_BG_VERT = `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`;

const HERO_BG_FRAG = `
  uniform sampler2D uColorMap;
  uniform sampler2D uDepthMap;
  uniform vec2 uMouse;
  uniform vec2 uParallaxStrength;
  uniform float uViewportAspect;
  uniform float uImageAspect;
  uniform float uOverscan;
  uniform float uZoom;
  uniform float uDollyDepth;

  varying vec2 vUv;

  void main() {
    vec2 p = vUv - 0.5;
    if (uViewportAspect > uImageAspect) {
      p.y *= uImageAspect / max(0.0001, uViewportAspect);
    } else {
      p.x *= uViewportAspect / max(0.0001, uImageAspect);
    }

    vec2 baseUv = p / uOverscan + 0.5;
    vec2 poolPivot = vec2(0.5, 0.46);
    vec2 zoomUv = (baseUv - poolPivot) / max(1.0, uZoom) + poolPivot;

    float depth = texture2D(uDepthMap, clamp(zoomUv, 0.001, 0.999)).r;
    vec2 dollyPush = (zoomUv - poolPivot) * (-depth * uDollyDepth);
    vec2 sampleUv = clamp(zoomUv + dollyPush + (depth * uParallaxStrength * uMouse), 0.001, 0.999);

    vec4 texel = texture2D(uColorMap, sampleUv);
    gl_FragColor = vec4(texel.rgb, 1.0);
    #include <colorspace_fragment>
  }
`;

export function createHeroBgRenderer(canvasEl, heroEl = null) {
  if (!canvasEl) return null;

  const reduced = Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
  const renderer = new THREE.WebGLRenderer({
    canvas: canvasEl,
    antialias: false,
    alpha: false,
    powerPreference: 'high-performance',
  });
  renderer.debug.checkShaderErrors = false;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.NoToneMapping;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setClearColor(0x0b151e, 1);

  const scene = new THREE.Scene();
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);

  const uniforms = {
    uColorMap: { value: null },
    uDepthMap: { value: null },
    uMouse: { value: new THREE.Vector2(0, 0) },
    uParallaxStrength: { value: new THREE.Vector2(0.020, 0.013) },
    uViewportAspect: { value: 16 / 9 },
    uImageAspect: { value: 16 / 9 },
    uOverscan: { value: 1.055 },
    uZoom: { value: 1.0 },
    uDollyDepth: { value: 0.0 },
  };

  const quadGeo = new THREE.PlaneGeometry(2, 2);
  const quadMat = new THREE.ShaderMaterial({
    vertexShader: HERO_BG_VERT,
    fragmentShader: HERO_BG_FRAG,
    uniforms,
    depthTest: false,
    depthWrite: false,
    toneMapped: false,
  });
  const quadMesh = new THREE.Mesh(quadGeo, quadMat);
  quadMesh.frustumCulled = false;
  scene.add(quadMesh);

  let disposed = false;
  let rafId = 0;
  let lastNow = performance.now();
  let colorLoaded = false;
  let depthLoaded = false;
  let colorTex = null;
  let depthTex = null;
  let heroInView = true;
  let targetMouseX = 0;
  let targetMouseY = 0;
  let mouseX = 0;
  let mouseY = 0;
  let curW = 0;
  let curH = 0;
  const syncState = {
    colorImage: null,
    depthImage: null,
    texturesReady: false,
    mouseX: 0,
    mouseY: 0,
    zoom: 1.0,
    dollyDepth: 0.0,
    imageAspect: 16 / 9,
    viewportAspect: 16 / 9,
    curtainOffset: 0,
    curtainLineY: 0.0,
    myCircleLineY: 0.0,
    aboutTopNorm: 2.0,
    aboutStageTopNorm: 2.0,
    aboutVideoEl: null,
  };

  const resize = () => {
    if (disposed) return;
    const rect = canvasEl.getBoundingClientRect();
    const w = Math.max(1, Math.round(rect.width || window.innerWidth || 1));
    const h = Math.max(1, Math.round(rect.height || window.innerHeight || 1));
    if (w !== curW || h !== curH) {
      curW = w;
      curH = h;
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      renderer.setSize(w, h, false);
      uniforms.uViewportAspect.value = w / h;
      syncState.viewportAspect = w / h;
    }
  };

  const isActive = () => !disposed && heroInView && !document.hidden;

  const renderOnce = () => {
    if (disposed || !colorLoaded || !depthLoaded) return;
    resize();
    uniforms.uMouse.value.set(mouseX, mouseY);
    syncState.mouseX = mouseX;
    syncState.mouseY = mouseY;
    renderer.render(scene, camera);
  };

  const tick = (now) => {
    rafId = 0;
    if (!isActive()) return;
    const dt = Math.min(0.05, Math.max(0.001, (now - lastNow) / 1000));
    lastNow = now;
    if (!reduced) {
      const k = 1 - Math.exp(-6.0 * dt);
      mouseX += (targetMouseX - mouseX) * k;
      mouseY += (targetMouseY - mouseY) * k;
    } else {
      mouseX = 0;
      mouseY = 0;
    }
    renderOnce();
    if (isActive()) {
      rafId = requestAnimationFrame(tick);
    }
  };

  const syncLoop = () => {
    if (isActive()) {
      if (!rafId && colorLoaded && depthLoaded) {
        lastNow = performance.now();
        rafId = requestAnimationFrame(tick);
      }
    } else if (rafId) {
      cancelAnimationFrame(rafId);
      rafId = 0;
    }
  };

  const onTexturesReady = () => {
    if (disposed || !colorLoaded || !depthLoaded) return;
    syncState.colorImage = colorTex?.image || null;
    syncState.depthImage = depthTex?.image || null;
    syncState.imageAspect = uniforms.uImageAspect.value;
    syncState.texturesReady = Boolean(syncState.colorImage && syncState.depthImage);
    canvasEl.classList.add('is-ready');
    renderOnce();
    syncLoop();
  };

  const texLoader = new THREE.TextureLoader();
  texLoader.load(
    'assets/hero-bg.jpg',
    (tex) => {
      if (disposed) { tex.dispose(); return; }
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.minFilter = THREE.LinearFilter;
      tex.magFilter = THREE.LinearFilter;
      tex.wrapS = THREE.ClampToEdgeWrapping;
      tex.wrapT = THREE.ClampToEdgeWrapping;
      tex.generateMipmaps = false;
      tex.needsUpdate = true;
      colorTex = tex;
      uniforms.uColorMap.value = tex;
      const img = tex.image;
      if (img && img.width && img.height) {
        uniforms.uImageAspect.value = img.width / img.height;
      }
      colorLoaded = true;
      onTexturesReady();
    },
    undefined,
    (err) => console.warn('[hero-bg] Failed to load assets/hero-bg.jpg:', err)
  );

  texLoader.load(
    'assets/hero-depth.png',
    (tex) => {
      if (disposed) { tex.dispose(); return; }
      tex.colorSpace = THREE.NoColorSpace;
      tex.minFilter = THREE.LinearFilter;
      tex.magFilter = THREE.LinearFilter;
      tex.wrapS = THREE.ClampToEdgeWrapping;
      tex.wrapT = THREE.ClampToEdgeWrapping;
      tex.generateMipmaps = false;
      tex.needsUpdate = true;
      depthTex = tex;
      uniforms.uDepthMap.value = tex;
      depthLoaded = true;
      onTexturesReady();
    },
    undefined,
    (err) => console.warn('[hero-bg] Failed to load assets/hero-depth.png:', err)
  );

  const onPointerMove = (e) => {
    if (reduced || !heroInView) return;
    const w = window.innerWidth || 1;
    const h = window.innerHeight || 1;
    targetMouseX = clamp((e.clientX / w) * 2 - 1, -1, 1);
    targetMouseY = clamp(-((e.clientY / h) * 2 - 1), -1, 1);
  };

  const onPointerLeave = () => {
    targetMouseX = 0;
    targetMouseY = 0;
  };

  const onVisibilityChange = () => syncLoop();

  window.addEventListener('pointermove', onPointerMove, { passive: true });
  document.documentElement.addEventListener('mouseleave', onPointerLeave);
  window.addEventListener('blur', onPointerLeave);
  document.addEventListener('visibilitychange', onVisibilityChange);

  let io = null;
  if (heroEl && 'IntersectionObserver' in window) {
    io = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.target === heroEl) {
            heroInView = entry.isIntersecting;
            syncLoop();
          }
        }
      },
      { threshold: 0 }
    );
    io.observe(heroEl);
  }

  resize();

  const setHeroBgScroll = (dollyProgress = 0, curtainOffset = 0, isVisible = undefined, aboutTopNorm = undefined, aboutMeta = undefined) => {
    if (disposed) return;
    const d = clamp(safeNum(dollyProgress, 0), 0, 1);
    uniforms.uZoom.value = reduced ? 1.0 : lerp(1.0, 1.11, d);
    uniforms.uDollyDepth.value = reduced ? 0.0 : lerp(0.0, 0.032, d);
    syncState.zoom = uniforms.uZoom.value;
    syncState.dollyDepth = uniforms.uDollyDepth.value;
    syncState.curtainOffset = Math.max(0, safeNum(curtainOffset, 0));
    if (Number.isFinite(aboutTopNorm)) {
      syncState.aboutTopNorm = aboutTopNorm;
      syncState.curtainLineY = 1.0 - clamp(aboutTopNorm, 0.0, 1.0);
    }
    if (aboutMeta && typeof aboutMeta === 'object') {
      if (Number.isFinite(aboutMeta.myCircleTopNorm)) {
        syncState.myCircleLineY = 1.0 - clamp(aboutMeta.myCircleTopNorm, 0.0, 1.0);
      }
      if (Number.isFinite(aboutMeta.aboutStageTopNorm)) {
        syncState.aboutStageTopNorm = aboutMeta.aboutStageTopNorm;
      }
      if (aboutMeta.aboutVideoEl !== undefined) {
        syncState.aboutVideoEl = aboutMeta.aboutVideoEl;
      }
    }
    if (typeof isVisible === 'boolean' && isVisible !== heroInView) {
      heroInView = isVisible;
      syncLoop();
    }
  };

  return {
    setHeroBgScroll,
    getSyncState: () => syncState,
    resize,
    destroy() {
      disposed = true;
      if (rafId) cancelAnimationFrame(rafId);
      io?.disconnect();
      window.removeEventListener('pointermove', onPointerMove);
      document.documentElement.removeEventListener('mouseleave', onPointerLeave);
      window.removeEventListener('blur', onPointerLeave);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      quadGeo.dispose();
      quadMat.dispose();
      colorTex?.dispose();
      depthTex?.dispose();
      renderer.dispose();
    },
  };
}

export function createFlutedGlassRenderer(canvasEl, state) {
  const isCoarse = Boolean(window.matchMedia?.('(hover: none), (pointer: coarse)').matches);
  const flutedRenderer = new THREE.WebGLRenderer({
    canvas: canvasEl,
    antialias: true,
    alpha: false,
    powerPreference: 'high-performance',
  });
  const dpr = Math.min(window.devicePixelRatio || 1, isCoarse ? 1.5 : 2);
  flutedRenderer.setPixelRatio(dpr);
  flutedRenderer.toneMapping = THREE.ACESFilmicToneMapping;
  flutedRenderer.toneMappingExposure = 1.05;
  flutedRenderer.outputColorSpace = THREE.SRGBColorSpace;
  if ('transmissionResolutionScale' in flutedRenderer) {
    flutedRenderer.transmissionResolutionScale = 1.0;
  }

  let disposed = false;
  let width = Math.max(1, window.innerWidth);
  let height = Math.max(1, window.innerHeight);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0xefeee9);

  // Low-distortion straight-on camera along +Z so vertical ribs stay strictly parallel
  const camZ = 14.5;
  const camera = new THREE.PerspectiveCamera(30, width / height, 0.25, 60);
  camera.position.set(0, 0, camZ);
  camera.lookAt(0, 0, 0);

  // Procedural studio softbox environment rendered via PMREMGenerator
  const pmremGenerator = new THREE.PMREMGenerator(flutedRenderer);
  const envScene = new THREE.Scene();
  envScene.background = new THREE.Color(0xd2d1cc);

  const domeGeo = new THREE.SphereGeometry(26, 32, 24);
  const domeMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      uZenith: { value: new THREE.Color(0xf4f2ed) },
      uHorizon: { value: new THREE.Color(0xcac9c3) },
      uNadir: { value: new THREE.Color(0xa2a19b) },
    },
    vertexShader: `
      varying vec3 vWorldPos;
      void main() {
        vWorldPos = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      varying vec3 vWorldPos;
      uniform vec3 uZenith;
      uniform vec3 uHorizon;
      uniform vec3 uNadir;
      void main() {
        float h = normalize(vWorldPos).y;
        vec3 col = h >= 0.0
          ? mix(uHorizon, uZenith, smoothstep(0.0, 0.85, h))
          : mix(uHorizon, uNadir, smoothstep(0.0, 0.85, -h));
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  envScene.add(new THREE.Mesh(domeGeo, domeMat));

  const envPanelGeo = new THREE.PlaneGeometry(1, 1);
  const envPanelMats = [];
  const addStudioPanel = (angleDeg, y, radius, scale, colorHex, intensity) => {
    const rad = THREE.MathUtils.degToRad(angleDeg);
    const mat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(colorHex).multiplyScalar(intensity),
      side: THREE.DoubleSide,
    });
    envPanelMats.push(mat);
    const panel = new THREE.Mesh(envPanelGeo, mat);
    panel.position.set(Math.sin(rad) * radius, y, Math.cos(rad) * radius);
    panel.scale.set(scale[0], scale[1], 1);
    panel.lookAt(0, y * 0.25, 0);
    envScene.add(panel);
  };

  // Large oblique vertical softboxes (±35°-50°) for milky vertical crest gradients
  addStudioPanel(38, 0.6, 14.0, [5.4, 20.0], 0xfffcf6, 2.65);
  addStudioPanel(-44, -0.4, 14.0, [4.8, 20.0], 0xf0f6ff, 2.15);
  // Secondary oblique rim softboxes to catch steep valley slopes & beveled outer rim
  addStudioPanel(124, 0.2, 14.0, [3.8, 22.0], 0xfafcff, 2.45);
  addStudioPanel(-126, -0.2, 14.0, [3.6, 22.0], 0xfff9f0, 1.95);
  // Dark charcoal vertical negative-fill strips at steep grazing angles (never pure black)
  addStudioPanel(82, 0.0, 14.0, [3.0, 22.0], 0x242830, 1.0);
  addStudioPanel(-82, 0.0, 14.0, [3.0, 22.0], 0x242830, 1.0);
  addStudioPanel(154, 0.0, 14.0, [3.4, 22.0], 0x282c34, 1.0);
  addStudioPanel(-154, 0.0, 14.0, [3.4, 22.0], 0x282c34, 1.0);

  const envRT = pmremGenerator.fromScene(envScene, 0.028);
  scene.environment = envRT.texture;
  domeGeo.dispose();
  domeMat.dispose();
  envPanelGeo.dispose();
  envPanelMats.forEach((m) => m.dispose());
  pmremGenerator.dispose();

  // Gentle diffuse architectural fill so opaque background elements read cleanly with zero point-light glare
  const bgHemiLight = new THREE.HemisphereLight(0xfefdfb, 0xd2d0c9, 0.78);
  scene.add(bgHemiLight);

  // Swappable depth-layered live background behind the fluted pane (opaque meshes for transmission pass)
  const backgroundGroup = new THREE.Group();
  backgroundGroup.name = 'FlutedGlassBackgroundGroup';
  scene.add(backgroundGroup);

  const defaultBgGroup = new THREE.Group();
  defaultBgGroup.name = 'DefaultArchitecturalDepthBackground';
  backgroundGroup.add(defaultBgGroup);

  // Far Ambient Layer (z = -3.8): warm stone off-white + slowly drifting pastel/editorial light washes
  const farBackdropGeo = new THREE.PlaneGeometry(1, 1);
  const farBackdropUniforms = {
    uTime: { value: 0 },
    uAspect: { value: width / height },
    uPaperColor: { value: new THREE.Color(0xefeee9) },
    uWarmWash: { value: new THREE.Color(0xe6d3bf) },
    uCoolWash: { value: new THREE.Color(0xcfdde5) },
    uRoseWash: { value: new THREE.Color(0xe5d0cb) },
    uSlateWash: { value: new THREE.Color(0x7c8b9b) },
  };
  const farBackdropMat = new THREE.ShaderMaterial({
    vertexShader: FLUTED_BACKDROP_VERT,
    fragmentShader: FLUTED_BACKDROP_FRAG,
    uniforms: farBackdropUniforms,
    transparent: false,
    depthWrite: true,
  });
  const farBackdropMesh = new THREE.Mesh(farBackdropGeo, farBackdropMat);
  farBackdropMesh.position.set(0, 0, -3.8);
  defaultBgGroup.add(farBackdropMesh);

  // Mid/Near Depth Test Elements (z = -0.9 to -2.0) to reveal distance-dependent refraction
  const depthElementsGroup = new THREE.Group();
  depthElementsGroup.name = 'DepthTestElements';
  defaultBgGroup.add(depthElementsGroup);

  const sphereGeo = new THREE.SphereGeometry(1, 48, 36);
  const depthSpecs = [
    { basePos: [-2.8, 0.75, -0.95], scale: 0.92, color: 0x5b6e80, roughness: 0.48, speed: 0.24, amp: [0.45, 0.32, 0.08], phase: 0.2 },
    { basePos: [2.4, -0.85, -1.25], scale: 1.12, color: 0xcda38a, roughness: 0.52, speed: 0.20, amp: [0.55, 0.35, 0.10], phase: 1.7 },
    { basePos: [0.35, 1.35, -1.85], scale: 1.32, color: 0x3a404b, roughness: 0.55, speed: 0.17, amp: [0.65, 0.28, 0.12], phase: 3.1 },
    { basePos: [-1.1, -1.45, -1.98], scale: 1.48, color: 0xf1e9dd, roughness: 0.44, speed: 0.15, amp: [0.60, 0.30, 0.10], phase: 4.4 },
  ];
  const depthMeshes = depthSpecs.map((spec) => {
    const mat = new THREE.MeshStandardMaterial({
      color: spec.color,
      roughness: spec.roughness,
      metalness: 0.02,
      envMapIntensity: 0.85,
      transparent: false,
    });
    const mesh = new THREE.Mesh(sphereGeo, mat);
    mesh.position.set(...spec.basePos);
    mesh.scale.setScalar(spec.scale);
    depthElementsGroup.add(mesh);
    return { mesh, mat, spec };
  });

  // Soft organic curved gradient ribbon spanning horizontally across mid-depth (z = -1.55)
  const ribbonCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-8.5, -0.5, -1.65),
    new THREE.Vector3(-4.2, 0.85, -1.45),
    new THREE.Vector3(0.0, -0.35, -1.55),
    new THREE.Vector3(4.4, 0.95, -1.40),
    new THREE.Vector3(8.5, -0.4, -1.65),
  ]);
  const ribbonGeo = new THREE.TubeGeometry(ribbonCurve, 96, 0.34, 24, false);
  const ribbonMat = new THREE.MeshStandardMaterial({
    color: 0x87998e,
    roughness: 0.5,
    metalness: 0.02,
    envMapIntensity: 0.85,
    transparent: false,
  });
  const ribbonMesh = new THREE.Mesh(ribbonGeo, ribbonMat);
  depthElementsGroup.add(ribbonMesh);

  // Cycles-grade optical fluted glass material
  const flutedGlassMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(0xffffff),
    metalness: 0.0,
    roughness: 0.035,
    transmission: 1.0,
    transparent: false,
    opacity: 1.0,
    ior: 1.50,
    thickness: 0.76,
    attenuationColor: new THREE.Color(0xf4faf8),
    attenuationDistance: 4.5,
    clearcoat: 1.0,
    clearcoatRoughness: 0.03,
    specularIntensity: 1.0,
    specularColor: new THREE.Color(0xffffff),
    envMap: envRT.texture,
    envMapIntensity: 1.45,
    side: THREE.FrontSide,
  });
  if ('dispersion' in flutedGlassMat) {
    flutedGlassMat.dispersion = 0.18;
  }
  flutedGlassMat.customProgramCacheKey = () => 'fluted-glass-fresnel-pinstripes-v1';
  flutedGlassMat.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <opaque_fragment>',
      `{
        vec3 fgN = normalize(normal);
        vec3 fgV = normalize(geometryViewDir);
        float fgNdotV = clamp(dot(fgN, fgV), 0.0, 1.0);
        float fgFresnel = pow(1.0 - fgNdotV, 3.0);
        float fgValley = smoothstep(0.42, 0.04, fgNdotV);
        float fgAsym = smoothstep(-0.25, 0.45, fgN.x);
        // Keep steep flute valleys crisp & luminous (alternating dark-slate / silver-glass pinstripe seams, never solid black)
        vec3 fgMinLum = mix(vec3(0.052, 0.058, 0.066), vec3(0.185, 0.205, 0.220), fgAsym);
        outgoingLight = max(outgoingLight, fgMinLum * fgValley);
        outgoingLight += vec3(0.94, 0.975, 0.985) * (fgFresnel * (0.075 + 0.165 * fgAsym));
      }
      #include <opaque_fragment>`
    );
  };

  const paneGroup = new THREE.Group();
  paneGroup.name = 'FlutedGlassPaneGroup';
  scene.add(paneGroup);

  // Flat, opaque architectural solid-color backing plane (#efeee9) locked behind the right edge of the glass pane
  const rightSolidGeo = new THREE.PlaneGeometry(1, 1);
  rightSolidGeo.translate(0.5, 0, 0);
  const rightSolidMat = new THREE.MeshBasicMaterial({
    color: 0xefeee9,
    toneMapped: false,
    side: THREE.FrontSide,
  });
  const rightSolidPlane = new THREE.Mesh(rightSolidGeo, rightSolidMat);
  rightSolidPlane.name = 'ContactRightSolidBacking';
  rightSolidPlane.position.set(0, 0, -0.25);
  scene.add(rightSolidPlane);

  let paneBaseWidth = 12.0;
  let paneBaseHeight = 8.0;
  let paneWorldWidth = 12.0;
  let paneCoverScale = 1.0;
  let targetSplitProgress = 0;
  let currentSplitProgress = 0;
  let lastRenderSec = -1;
  let loadedPaneRoot = null;

  const syncSplitTransform = () => {
    const paneCenterX = -currentSplitProgress * (paneWorldWidth * 0.5);
    const paneRightX = paneCenterX + paneWorldWidth * 0.5;
    paneGroup.position.x = paneCenterX;

    const zBevel = -0.04 * paneCoverScale;
    const parallaxRatio = (camZ - rightSolidPlane.position.z) / Math.max(0.1, camZ - zBevel);
    const bevelInset = 0.012 * paneCoverScale;
    rightSolidPlane.position.x = (paneRightX - bevelInset) * parallaxRatio;
  };

  const updatePaneFraming = () => {
    const aspect = width / Math.max(1, height);
    const halfFovRad = THREE.MathUtils.degToRad(camera.fov * 0.5);
    const tanHalf = Math.tan(halfFovRad);
    const visH = 2 * camZ * tanHalf;
    const visW = visH * aspect;

    // Frame pane edge-to-edge with subtle overscan so outer bevel sits just off-screen at splitProgress = 0
    paneCoverScale = Math.max(visW / paneBaseWidth, visH / paneBaseHeight) * 1.015;
    paneGroup.scale.setScalar(paneCoverScale);
    paneWorldWidth = paneBaseWidth * paneCoverScale;

    // Size right solid backing plane at z = -0.25 to cover the revealed right half seamlessly
    const planeDist = camZ - rightSolidPlane.position.z;
    const planeVisH = 2 * planeDist * tanHalf;
    const planeVisW = planeVisH * aspect;
    rightSolidPlane.scale.set(Math.max(planeVisW * 1.35, paneWorldWidth), planeVisH * 1.25, 1);
    syncSplitTransform();

    // Oversize far backdrop plane at z = -3.8 so refraction rays never clip an edge
    const farDist = camZ - farBackdropMesh.position.z;
    const farH = 2 * farDist * tanHalf * 1.45;
    const farW = farH * aspect;
    farBackdropMesh.scale.set(farW, farH, 1);
    farBackdropUniforms.uAspect.value = aspect;
  };

  const glassLoader = new GLTFLoader();
  glassLoader.load(
    'assets/fluted-glass.glb',
    (gltf) => {
      if (disposed) {
        gltf.scene.traverse((obj) => {
          if (!obj.isMesh) return;
          obj.geometry?.dispose();
          const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
          mats.forEach((m) => m?.dispose?.());
        });
        return;
      }

      const root = gltf.scene;
      root.traverse((obj) => {
        if (!obj.isMesh) return;
        if (obj.geometry && !obj.geometry.attributes.normal) {
          obj.geometry.computeVertexNormals();
        }
        const prevMats = Array.isArray(obj.material) ? obj.material : [obj.material];
        prevMats.forEach((m) => m?.dispose?.());
        obj.material = flutedGlassMat;
      });

      const box = new THREE.Box3().setFromObject(root);
      const size = new THREE.Vector3();
      const center = new THREE.Vector3();
      box.getSize(size);
      box.getCenter(center);

      paneBaseWidth = Math.max(0.01, size.x);
      paneBaseHeight = Math.max(0.01, size.y);
      root.position.set(-center.x, -center.y, 0);

      loadedPaneRoot = root;
      paneGroup.add(root);
      updatePaneFraming();
    },
    undefined,
    (err) => {
      console.warn('[fluted-glass] Failed to load assets/fluted-glass.glb:', err);
    }
  );

  // Automatic pause when CONTACT section is off-screen
  let inView = false;
  const observedEl = canvasEl.closest('[data-ct]') || canvasEl;
  const io = typeof IntersectionObserver !== 'undefined'
    ? new IntersectionObserver(
        (entries) => {
          inView = entries.some((entry) => entry.isIntersecting);
        },
        { rootMargin: '150px 0px', threshold: 0 }
      )
    : null;
  io?.observe(observedEl);

  let customBgGroup = null;

  const resize = (vw = window.innerWidth, vh = window.innerHeight) => {
    if (disposed) return;
    const rect = canvasEl.getBoundingClientRect();
    width = Math.max(1, Math.round(rect.width || vw || window.innerWidth));
    height = Math.max(1, Math.round(rect.height || vh || window.innerHeight));
    flutedRenderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    updatePaneFraming();
  };

  const setFlutedSplitProgress = (t = 0) => {
    targetSplitProgress = clamp(safeNum(t, 0), 0, 1);
    if (state?.reduced) {
      currentSplitProgress = targetSplitProgress;
      syncSplitTransform();
    }
  };

  const render = (timeSec, vw, vh) => {
    if (disposed) return;
    const rect = canvasEl.getBoundingClientRect();
    const boundsVisible = rect.width > 0 && rect.height > 0 && rect.bottom > -vh * 0.15 && rect.top < vh * 1.15;
    if (!inView && !boundsVisible) {
      lastRenderSec = -1;
      return;
    }

    const targetW = Math.max(1, Math.round(rect.width || vw));
    const targetH = Math.max(1, Math.round(rect.height || vh));
    if (targetW !== width || targetH !== height) resize(targetW, targetH);

    const dt = lastRenderSec >= 0 ? clamp(timeSec - lastRenderSec, 0.001, 0.05) : 1 / 60;
    lastRenderSec = timeSec;
    if (state?.reduced) {
      currentSplitProgress = targetSplitProgress;
    } else {
      const splitAlpha = 1 - Math.exp(-dt * 12);
      currentSplitProgress = lerp(currentSplitProgress, targetSplitProgress, splitAlpha);
      if (Math.abs(targetSplitProgress - currentSplitProgress) < 0.0002) {
        currentSplitProgress = targetSplitProgress;
      }
    }
    syncSplitTransform();

    const animTime = state?.reduced ? 0 : timeSec;
    farBackdropUniforms.uTime.value = animTime;

    if (defaultBgGroup.visible) {
      for (let i = 0; i < depthMeshes.length; i++) {
        const { mesh, spec } = depthMeshes[i];
        const ph = animTime * spec.speed + spec.phase;
        mesh.position.set(
          spec.basePos[0] + Math.sin(ph) * spec.amp[0],
          spec.basePos[1] + Math.cos(ph * 0.82) * spec.amp[1],
          spec.basePos[2] + Math.sin(ph * 0.6) * spec.amp[2]
        );
      }
      ribbonMesh.position.y = Math.sin(animTime * 0.22) * 0.35;
      ribbonMesh.rotation.z = Math.sin(animTime * 0.14) * 0.04;
    }

    flutedRenderer.render(scene, camera);
  };

  resize(window.innerWidth, window.innerHeight);

  return {
    scene,
    camera,
    paneGroup,
    backgroundGroup,
    setBackgroundGroup(groupOrNull) {
      if (customBgGroup && customBgGroup.parent === backgroundGroup) {
        backgroundGroup.remove(customBgGroup);
      }
      customBgGroup = groupOrNull || null;
      if (customBgGroup) {
        defaultBgGroup.visible = false;
        backgroundGroup.add(customBgGroup);
      } else {
        defaultBgGroup.visible = true;
      }
    },
    resetBackground() {
      if (customBgGroup && customBgGroup.parent === backgroundGroup) {
        backgroundGroup.remove(customBgGroup);
      }
      customBgGroup = null;
      defaultBgGroup.visible = true;
    },
    setFlutedSplitProgress,
    resize,
    render,
    destroy() {
      disposed = true;
      io?.disconnect();
      if (loadedPaneRoot) {
        loadedPaneRoot.traverse((obj) => {
          if (obj.isMesh) obj.geometry?.dispose();
        });
      }
      flutedGlassMat.dispose();
      rightSolidGeo.dispose();
      rightSolidMat.dispose();
      farBackdropGeo.dispose();
      farBackdropMat.dispose();
      sphereGeo.dispose();
      depthMeshes.forEach(({ mat }) => mat.dispose());
      ribbonGeo.dispose();
      ribbonMat.dispose();
      envRT.dispose();
      scene.environment = null;
      flutedRenderer.dispose();
    },
  };
}

export function createDonationHelixRenderer(canvasEl, state) {
  const isCoarse = Boolean(window.matchMedia?.('(hover: none), (pointer: coarse)').matches);
  const helixRenderer = new THREE.WebGLRenderer({
    canvas: canvasEl,
    antialias: true,
    alpha: false,
    powerPreference: 'high-performance',
  });
  helixRenderer.debug.checkShaderErrors = false;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  helixRenderer.setPixelRatio(dpr);
  helixRenderer.toneMapping = THREE.ACESFilmicToneMapping;
  helixRenderer.toneMappingExposure = 1.08;
  helixRenderer.outputColorSpace = THREE.SRGBColorSpace;
  helixRenderer.shadowMap.enabled = false;

  let disposed = false;
  let width = Math.max(1, window.innerWidth);
  let height = Math.max(1, window.innerHeight);

  const paperLinear = new THREE.Color(0xefeee9);
  const paperClearSrgb = new THREE.Color().setRGB(0.937255, 0.933333, 0.913725, THREE.LinearSRGBColorSpace);
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0xefeee9);

  // Monumental close-up cinema framing
  const camNear = 0.2;
  const camFar = 32.0;
  const camBaseX = 0;
  const camBaseY = 0.14;
  const camBaseZ = 6.8;
  const camera = new THREE.PerspectiveCamera(38, width / height, camNear, camFar);
  camera.position.set(camBaseX, camBaseY, camBaseZ);
  camera.lookAt(0, -0.1, 0);

  // Studio PMREM softbox reflections for crystal-clear glossy glass catchlights
  const pmremGenerator = new THREE.PMREMGenerator(helixRenderer);
  const envScene = new THREE.Scene();
  envScene.background = new THREE.Color(0xf9f8f4);

  const domeGeo = new THREE.SphereGeometry(24, 28, 20);
  const domeMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      uZenith: { value: new THREE.Color(0xffffff) },
      uHorizon: { value: new THREE.Color(0xfbfaf7) },
      uNadir: { value: new THREE.Color(0xf7f6f2) },
    },
    vertexShader: `
      varying vec3 vWorldPos;
      void main() {
        vWorldPos = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      varying vec3 vWorldPos;
      uniform vec3 uZenith;
      uniform vec3 uHorizon;
      uniform vec3 uNadir;
      void main() {
        float h = normalize(vWorldPos).y;
        vec3 col = h >= 0.0
          ? mix(uHorizon, uZenith, smoothstep(0.0, 0.85, h))
          : mix(uHorizon, uNadir, smoothstep(0.0, 0.85, -h));
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  envScene.add(new THREE.Mesh(domeGeo, domeMat));

  const envPanelGeo = new THREE.PlaneGeometry(1, 1);
  const envPanelMats = [];
  const addSoftbox = (pos, scale, colorHex, intensity) => {
    const mat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(colorHex).multiplyScalar(intensity),
      side: THREE.DoubleSide,
    });
    envPanelMats.push(mat);
    const mesh = new THREE.Mesh(envPanelGeo, mat);
    mesh.position.set(...pos);
    mesh.scale.set(scale[0], scale[1], 1);
    mesh.lookAt(0, 0, 0);
    envScene.add(mesh);
  };
  addSoftbox([0, 12, 4], [18, 8], 0xffffff, 3.4);
  addSoftbox([9, 5, 7], [6, 14], 0xfffaf3, 2.7);
  addSoftbox([-9, 4, 6], [6, 14], 0xf3f9ff, 2.6);
  addSoftbox([0, -10, 6], [18, 8], 0xfbfaf6, 2.2);
  addSoftbox([11, -2, -5], [6, 16], 0xf7f6f2, 1.9);
  addSoftbox([-11, -2, -5], [6, 16], 0xf4f8fc, 1.9);

  const envRT = pmremGenerator.fromScene(envScene, 0.025);
  scene.environment = envRT.texture;
  domeGeo.dispose();
  domeMat.dispose();
  envPanelGeo.dispose();
  envPanelMats.forEach((m) => m.dispose());
  pmremGenerator.dispose();

  const hemiLight = new THREE.HemisphereLight(0xffffff, 0xf7f6f2, 1.2);
  const keyLight = new THREE.DirectionalLight(0xfffdf9, 1.55);
  keyLight.position.set(-4.5, 6.2, 8.5);
  const rimLight = new THREE.DirectionalLight(0xf2f8ff, 1.25);
  rimLight.position.set(6.0, 4.2, -4.5);
  scene.add(hemiLight, keyLight, rimLight);

  // Glossy translucent optical glass material driven by baked COLOR_0 vertex colors
  const glassMat = new THREE.MeshPhysicalMaterial({
    vertexColors: true,
    color: new THREE.Color(0xffffff),
    metalness: 0.0,
    roughness: 0.06,
    clearcoat: 1.0,
    clearcoatRoughness: 0.04,
    ior: 1.48,
    reflectivity: 0.92,
    specularIntensity: 1.0,
    specularColor: new THREE.Color(0xffffff),
    attenuationColor: new THREE.Color(0xfaf8f2),
    attenuationDistance: 2.5,
    iridescence: 0.78,
    iridescenceIOR: 1.32,
    iridescenceThicknessRange: [140, 480],
    envMap: envRT.texture,
    envMapIntensity: 1.65,
  });
  glassMat.customProgramCacheKey = () => 'donation-helix-optical-glass-v4';
  glassMat.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <opaque_fragment>',
      `{
        vec3 dhN = normalize(normal);
        vec3 dhV = normalize(geometryViewDir);
        float dhNdotV = clamp(dot(dhN, dhV), 0.0, 1.0);
        float dhFresnel = pow(1.0 - dhNdotV, 3.0);
        float dhEdgeSoft = pow(1.0 - dhNdotV, 1.55);
        vec3 dhCoreCol = diffuseColor.rgb;
        outgoingLight = mix(outgoingLight, dhCoreCol * 1.18, pow(dhNdotV, 0.85) * 0.28);
        outgoingLight = max(outgoingLight, mix(dhCoreCol, vec3(0.95, 0.945, 0.92), 0.35) * 0.88);
        outgoingLight = mix(outgoingLight, vec3(0.975, 0.972, 0.955), dhEdgeSoft * 0.30);
        outgoingLight += vec3(1.0, 0.996, 0.99) * (dhFresnel * 0.58);
        vec3 dhX = outgoingLight * 1.65 * 0.6;
        outgoingLight = clamp((dhX * (2.51 * dhX + 0.03)) / (dhX * (2.43 * dhX + 0.59) + 0.14), 0.0, 1.0);
      }
      #include <opaque_fragment>`
    );
  };

  // Lightweight linear-depth material for smooth depth-aware separable DOF
  const linearDepthMat = new THREE.ShaderMaterial({
    uniforms: {
      uFar: { value: camFar },
    },
    vertexShader: `
      varying float vViewZ;
      void main() {
        vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
        vViewZ = -mvPos.z;
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: `
      varying float vViewZ;
      uniform float uFar;
      void main() {
        gl_FragColor = vec4(clamp(vViewZ / uFar, 0.0, 1.0), 1.0, 0.0, 1.0);
      }
    `,
  });

  const helixPitchGroup = new THREE.Group();
  helixPitchGroup.name = 'DonationHelixPitch';
  helixPitchGroup.position.set(0, -0.1, 0);
  helixPitchGroup.rotation.set(0.32, 0.08, -0.055);
  scene.add(helixPitchGroup);

  const helixSpinGroup = new THREE.Group();
  helixSpinGroup.name = 'DonationHelixSpin';
  helixSpinGroup.rotation.x = 0.42;
  helixPitchGroup.add(helixSpinGroup);

  const rodEntries = [];
  let loadedGlbRoot = null;

  const glbLoader = new GLTFLoader();
  glbLoader.load(
    'assets/donation-helix.glb',
    (gltf) => {
      if (disposed) {
        gltf.scene.traverse((obj) => {
          if (!obj.isMesh) return;
          obj.geometry?.dispose();
          const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
          mats.forEach((m) => m?.dispose?.());
        });
        return;
      }

      const root = gltf.scene;
      let idx = 0;
      root.traverse((obj) => {
        if (!obj.isMesh) return;
        if (obj.geometry && !obj.geometry.attributes.normal) {
          obj.geometry.computeVertexNormals();
        }
        const prevMats = Array.isArray(obj.material) ? obj.material : [obj.material];
        prevMats.forEach((m) => m?.dispose?.());
        obj.material = glassMat;
        obj.castShadow = false;
        obj.receiveShadow = false;
        rodEntries.push({
          mesh: obj,
          baseY: obj.position.y,
          phase: idx * 0.42,
        });
        idx += 1;
      });

      loadedGlbRoot = root;
      helixSpinGroup.add(root);
    },
    undefined,
    (err) => {
      console.warn('[donation-helix] Failed to load assets/donation-helix.glb:', err);
    }
  );

  // Full-resolution HiDPI + WebGL2 MSAA + 2-Pass Separable Depth-Aware DOF Pipeline
  const isWebGL2 = Boolean(helixRenderer.capabilities?.isWebGL2);
  const canHalfFloat = isWebGL2 && Boolean(
    helixRenderer.extensions?.has('EXT_color_buffer_float') ||
    helixRenderer.extensions?.has('EXT_color_buffer_half_float')
  );
  const rtType = canHalfFloat ? THREE.HalfFloatType : THREE.UnsignedByteType;
  const msaaSamples = isWebGL2 ? 4 : 0;

  let rtW = Math.max(1, Math.floor(width * dpr));
  let rtH = Math.max(1, Math.floor(height * dpr));

  const helixRT = new THREE.WebGLRenderTarget(rtW, rtH, {
    samples: msaaSamples,
    minFilter: THREE.LinearFilter,
    magFilter: THREE.LinearFilter,
    format: THREE.RGBAFormat,
    type: rtType,
    depthBuffer: true,
  });

  const depthRT = new THREE.WebGLRenderTarget(rtW, rtH, {
    minFilter: THREE.LinearFilter,
    magFilter: THREE.LinearFilter,
    format: THREE.RGBAFormat,
    type: rtType,
    depthBuffer: true,
  });

  const bokehTempRT = new THREE.WebGLRenderTarget(rtW, rtH, {
    minFilter: THREE.LinearFilter,
    magFilter: THREE.LinearFilter,
    format: THREE.RGBAFormat,
    type: rtType,
    depthBuffer: false,
  });

  const postScene = new THREE.Scene();
  const postCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const postQuadGeo = new THREE.PlaneGeometry(2, 2);

  const DOF_SHADER_COMMON = `
    varying vec2 vUv;
    uniform sampler2D tDepth;
    uniform vec2 uTexel;
    uniform float uFar;
    uniform float uFocusDepth;
    uniform float uFocusRange;
    uniform float uMaxBlurPx;

    float ign(vec2 p) {
      return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715))));
    }

    float evalCoc(float normDepth, float mask) {
      if (mask < 0.02) return 0.0;
      float viewZ = normDepth * uFar;
      return smoothstep(0.08, 0.72, abs(viewZ - uFocusDepth) / uFocusRange);
    }
  `;

  // Pass 1: Horizontal 15-tap depth-aware Gaussian/bokeh blur with IGN sub-pixel jitter
  const bokehHorizMat = new THREE.ShaderMaterial({
    uniforms: {
      tColor: { value: helixRT.texture },
      tDepth: { value: depthRT.texture },
      uTexel: { value: new THREE.Vector2(1 / rtW, 1 / rtH) },
      uFar: { value: camFar },
      uFocusDepth: { value: 6.75 },
      uFocusRange: { value: 2.3 },
      uMaxBlurPx: { value: (isCoarse ? 10.0 : 14.5) * dpr },
    },
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = vec4(position.xy, 0.0, 1.0);
      }
    `,
    fragmentShader: `
      uniform sampler2D tColor;
      ${DOF_SHADER_COMMON}

      void main() {
        vec3 centerCol = texture2D(tColor, vUv).rgb;
        vec2 centerD = texture2D(tDepth, vUv).rg;
        float centerCoc = evalCoc(centerD.r, centerD.g);

        // Probe neighbor CoC along horizontal axis so foreground blurred tips bleed smoothly over #efeee9
        float probePx = uMaxBlurPx * 0.55;
        vec2 dL = texture2D(tDepth, clamp(vUv - vec2(probePx * uTexel.x, 0.0), vec2(0.001), vec2(0.999))).rg;
        vec2 dR = texture2D(tDepth, clamp(vUv + vec2(probePx * uTexel.x, 0.0), vec2(0.001), vec2(0.999))).rg;
        float neighborCoc = max(evalCoc(dL.r, dL.g), evalCoc(dR.r, dR.g));
        float blurRadius = max(centerCoc, neighborCoc * 0.9) * uMaxBlurPx;

        if (blurRadius < 0.35) {
          gl_FragColor = vec4(centerCol, 1.0);
          return;
        }

        float jitter = (ign(gl_FragCoord.xy) - 0.5) * 0.85;
        float stepPx = blurRadius / 7.0;

        float weights[15];
        weights[0] = 0.0155; weights[1] = 0.0258; weights[2] = 0.0402;
        weights[3] = 0.0585; weights[4] = 0.0796; weights[5] = 0.1011;
        weights[6] = 0.1199; weights[7] = 0.1270; weights[8] = 0.1199;
        weights[9] = 0.1011; weights[10] = 0.0796; weights[11] = 0.0585;
        weights[12] = 0.0402; weights[13] = 0.0258; weights[14] = 0.0155;

        vec3 accum = vec3(0.0);
        float totalW = 0.0;
        for (int i = 0; i < 15; i++) {
          float fi = float(i - 7);
          float off = (fi + (i == 7 ? 0.0 : jitter)) * stepPx * uTexel.x;
          vec2 sUv = clamp(vUv + vec2(off, 0.0), vec2(0.001), vec2(0.999));
          vec3 sCol = texture2D(tColor, sUv).rgb;
          vec2 sD = texture2D(tDepth, sUv).rg;
          float sCoc = evalCoc(sD.r, sD.g);
          // Prevent sharp in-focus rods from bleeding into blurred background while preserving soft outer halos
          float edgeGate = (sD.g > 0.02 && centerD.g < 0.02) ? smoothstep(0.04, 0.25, sCoc) : 1.0;
          float w = weights[i] * edgeGate;
          accum += sCol * w;
          totalW += w;
        }

        vec3 blurredColor = totalW > 0.0001 ? accum / totalW : centerCol;
        gl_FragColor = vec4(blurredColor, 1.0);
      }
    `,
    depthTest: false,
    depthWrite: false,
  });

  // Pass 2: Vertical 15-tap depth-aware Gaussian/bokeh blur + exact #efeee9 composite (NoToneMapping)
  const bokehVertMat = new THREE.ShaderMaterial({
    toneMapped: false,
    uniforms: {
      tBlurH: { value: bokehTempRT.texture },
      tDepth: { value: depthRT.texture },
      uTexel: { value: new THREE.Vector2(1 / rtW, 1 / rtH) },
      uFar: { value: camFar },
      uFocusDepth: { value: 6.75 },
      uFocusRange: { value: 2.3 },
      uMaxBlurPx: { value: (isCoarse ? 10.0 : 14.5) * dpr },
      uPaperLinear: { value: new THREE.Vector3(paperLinear.r, paperLinear.g, paperLinear.b) },
      uHelixAlpha: { value: 1.0 },
    },
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = vec4(position.xy, 0.0, 1.0);
      }
    `,
    fragmentShader: `
      uniform sampler2D tBlurH;
      uniform vec3 uPaperLinear;
      uniform float uHelixAlpha;
      ${DOF_SHADER_COMMON}

      const vec3 PAPER_SRGB = vec3(0.937255, 0.933333, 0.913725);

      vec3 toSrgb(vec3 lin) {
        vec3 c = clamp(lin, 0.0, 1.0);
        vec3 lo = c * 12.92;
        vec3 hi = 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055;
        return mix(lo, hi, step(vec3(0.0031308), c));
      }

      void main() {
        vec3 centerCol = texture2D(tBlurH, vUv).rgb;
        vec2 centerD = texture2D(tDepth, vUv).rg;
        float centerCoc = evalCoc(centerD.r, centerD.g);

        float probePx = uMaxBlurPx * 0.55;
        vec2 dD = texture2D(tDepth, clamp(vUv - vec2(0.0, probePx * uTexel.y), vec2(0.001), vec2(0.999))).rg;
        vec2 dU = texture2D(tDepth, clamp(vUv + vec2(0.0, probePx * uTexel.y), vec2(0.001), vec2(0.999))).rg;
        float neighborCoc = max(evalCoc(dD.r, dD.g), evalCoc(dU.r, dU.g));
        float blurRadius = max(centerCoc, neighborCoc * 0.9) * uMaxBlurPx;

        vec3 blurredColor = centerCol;
        if (blurRadius >= 0.35) {
          float jitter = (ign(gl_FragCoord.xy + vec2(37.0, 17.0)) - 0.5) * 0.85;
          float stepPx = blurRadius / 7.0;

          float weights[15];
          weights[0] = 0.0155; weights[1] = 0.0258; weights[2] = 0.0402;
          weights[3] = 0.0585; weights[4] = 0.0796; weights[5] = 0.1011;
          weights[6] = 0.1199; weights[7] = 0.1270; weights[8] = 0.1199;
          weights[9] = 0.1011; weights[10] = 0.0796; weights[11] = 0.0585;
          weights[12] = 0.0402; weights[13] = 0.0258; weights[14] = 0.0155;

          vec3 accum = vec3(0.0);
          float totalW = 0.0;
          for (int i = 0; i < 15; i++) {
            float fi = float(i - 7);
            float off = (fi + (i == 7 ? 0.0 : jitter)) * stepPx * uTexel.y;
            vec2 sUv = clamp(vUv + vec2(0.0, off), vec2(0.001), vec2(0.999));
            vec3 sCol = texture2D(tBlurH, sUv).rgb;
            vec2 sD = texture2D(tDepth, sUv).rg;
            float sCoc = evalCoc(sD.r, sD.g);
            float edgeGate = (sD.g > 0.02 && centerD.g < 0.02) ? smoothstep(0.04, 0.25, sCoc) : 1.0;
            float w = weights[i] * edgeGate;
            accum += sCol * w;
            totalW += w;
          }
          if (totalW > 0.0001) blurredColor = accum / totalW;
        }

        float bgSnap = 1.0 - smoothstep(0.0, 0.0015, distance(blurredColor, uPaperLinear));
        vec3 blurredSrgb = mix(toSrgb(blurredColor), PAPER_SRGB, bgSnap);
        vec3 finalSrgb = mix(PAPER_SRGB, blurredSrgb, clamp(uHelixAlpha, 0.0, 1.0));
        gl_FragColor = vec4(finalSrgb, 1.0);
      }
    `,
    depthTest: false,
    depthWrite: false,
  });

  const postMesh = new THREE.Mesh(postQuadGeo, bokehHorizMat);
  postScene.add(postMesh);

  let helixVisW = 8.4;
  const updateFraming = () => {
    const aspect = width / Math.max(1, height);
    const halfFovRad = THREE.MathUtils.degToRad(camera.fov * 0.5);
    const visH = 2 * camBaseZ * Math.tan(halfFovRad);
    helixVisW = visH * aspect;
    const groupScale = Math.max(1.0, (helixVisW * 1.08) / 13.8);
    helixPitchGroup.scale.setScalar(groupScale);
  };

  let inView = false;
  const observedEl = canvasEl.closest('[data-ct]') || canvasEl.closest('[data-support]') || canvasEl;
  const io = typeof IntersectionObserver !== 'undefined'
    ? new IntersectionObserver(
        (entries) => {
          inView = entries.some((entry) => entry.isIntersecting);
        },
        { rootMargin: '200px 0px', threshold: 0 }
      )
    : null;
  io?.observe(observedEl);

  // Subtle cursor parallax depth
  let targetMouseX = 0;
  let targetMouseY = 0;
  let dampMouseX = 0;
  let dampMouseY = 0;

  const onPointerMove = (e) => {
    if (disposed || !inView || state?.reduced) return;
    const vwNow = Math.max(1, window.innerWidth);
    const vhNow = Math.max(1, window.innerHeight);
    targetMouseX = clamp((e.clientX / vwNow) * 2 - 1, -1, 1);
    targetMouseY = clamp((e.clientY / vhNow) * 2 - 1, -1, 1);
  };
  const onPointerLeave = () => {
    targetMouseX = 0;
    targetMouseY = 0;
  };
  window.addEventListener('pointermove', onPointerMove, { passive: true });
  document.documentElement.addEventListener('mouseleave', onPointerLeave);

  let lastRenderSec = -1;
  let horizSm = -1;
  let prevHorizSm = 0;

  const resize = (vw = window.innerWidth, vh = window.innerHeight) => {
    if (disposed) return;
    const rect = canvasEl.getBoundingClientRect();
    const targetW = Math.max(1, Math.round(rect.width || vw || window.innerWidth));
    const targetH = Math.max(1, Math.round(rect.height || vh || window.innerHeight));
    const targetDpr = Math.min(window.devicePixelRatio || 1, 2);
    const nextRtW = Math.max(1, Math.floor(targetW * targetDpr));
    const nextRtH = Math.max(1, Math.floor(targetH * targetDpr));
    if (targetW === width && targetH === height && nextRtW === rtW && nextRtH === rtH) return;

    width = targetW;
    height = targetH;
    rtW = nextRtW;
    rtH = nextRtH;

    helixRenderer.setPixelRatio(targetDpr);
    helixRenderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();

    helixRT.setSize(rtW, rtH);
    depthRT.setSize(rtW, rtH);
    bokehTempRT.setSize(rtW, rtH);
    bokehHorizMat.uniforms.uTexel.value.set(1 / rtW, 1 / rtH);
    bokehVertMat.uniforms.uTexel.value.set(1 / rtW, 1 / rtH);
    const scaledBlur = (isCoarse ? 10.0 : 14.5) * targetDpr;
    bokehHorizMat.uniforms.uMaxBlurPx.value = scaledBlur;
    bokehVertMat.uniforms.uMaxBlurPx.value = scaledBlur;

    updateFraming();
  };

  const ro = typeof ResizeObserver !== 'undefined'
    ? new ResizeObserver(() => resize())
    : null;
  ro?.observe(canvasEl);

  const render = (timeSec, vw = window.innerWidth, vh = window.innerHeight) => {
    if (disposed || document.hidden) {
      lastRenderSec = -1;
      return;
    }
    const rect = canvasEl.getBoundingClientRect();
    const boundsVisible = rect.width > 0 && rect.height > 0 && rect.bottom > -200 && rect.top < vh + 200;
    if (!state?.supportVisible && !inView && !boundsVisible) {
      lastRenderSec = -1;
      return;
    }

    const targetW = Math.max(1, Math.round(rect.width || vw));
    const targetH = Math.max(1, Math.round(rect.height || vh));
    if (targetW !== width || targetH !== height) resize(targetW, targetH);

    const dt = lastRenderSec >= 0 ? clamp(timeSec - lastRenderSec, 0.001, 0.05) : 1 / 60;
    lastRenderSec = timeSec;

    const targetHoriz = typeof state?.supportHorizProgress === 'number' ? clamp(state.supportHorizProgress, 0, 1) : 1;
    if (horizSm < 0 || state?.reduced) {
      horizSm = targetHoriz;
      prevHorizSm = horizSm;
    } else {
      horizSm += (targetHoriz - horizSm) * (1 - Math.exp(-dt * 6.5));
    }

    const helixAlpha = state?.reduced
      ? smoothstep(0.05, 0.28, targetHoriz)
      : smoothstep(0.05, 0.28, horizSm);

    if (helixAlpha <= 0.001) {
      helixRenderer.toneMapping = THREE.NoToneMapping;
      helixRenderer.setRenderTarget(null);
      helixRenderer.setClearColor(paperClearSrgb, 1.0);
      helixRenderer.clear(true, false, false);
      prevHorizSm = horizSm;
      return;
    }

    const offscreenRightX = Math.max(10.5, helixVisW * 0.95);
    if (state?.reduced) {
      helixPitchGroup.position.x = 0;
      helixSpinGroup.rotation.x = 0.42;
      dampMouseX = 0;
      dampMouseY = 0;
      camera.position.set(camBaseX, camBaseY, camBaseZ);
      camera.lookAt(0, -0.1, 0);
      bokehHorizMat.uniforms.uFocusDepth.value = 6.75;
      bokehVertMat.uniforms.uFocusDepth.value = 6.75;
      for (let i = 0; i < rodEntries.length; i++) {
        rodEntries[i].mesh.position.y = rodEntries[i].baseY;
      }
    } else {
      const sweepT = easeOut(smoothstep(0.06, 0.85, horizSm));
      helixPitchGroup.position.x = lerp(offscreenRightX, 0, sweepT);

      const horizDelta = clamp(horizSm - prevHorizSm, -0.1, 0.1);
      prevHorizSm = horizSm;
      helixSpinGroup.rotation.x += dt * 0.34 + horizDelta * 3.8;

      const pAlpha = 1 - Math.exp(-dt * 5.2);
      dampMouseX = lerp(dampMouseX, targetMouseX, pAlpha);
      dampMouseY = lerp(dampMouseY, targetMouseY, pAlpha);

      camera.position.set(
        camBaseX + dampMouseX * 0.42,
        camBaseY - dampMouseY * 0.24,
        camBaseZ
      );
      camera.lookAt(0, -0.1, 0);
      const focusD = 6.75 + dampMouseY * 0.28;
      bokehHorizMat.uniforms.uFocusDepth.value = focusD;
      bokehVertMat.uniforms.uFocusDepth.value = focusD;

      for (let i = 0; i < rodEntries.length; i++) {
        const entry = rodEntries[i];
        entry.mesh.position.y = entry.baseY + Math.sin(timeSec * 1.15 + entry.phase) * 0.045;
      }
    }
    bokehVertMat.uniforms.uHelixAlpha.value = helixAlpha;

    // Pass 1A: Render MSAA optical glass helix color into helixRT against opaque #efeee9
    helixRenderer.toneMapping = THREE.ACESFilmicToneMapping;
    helixRenderer.setRenderTarget(helixRT);
    helixRenderer.setClearColor(0xefeee9, 1.0);
    helixRenderer.clear(true, true, false);
    helixRenderer.render(scene, camera);

    // Pass 1B: Render smooth normalized view-space depth + rod mask into depthRT
    scene.overrideMaterial = linearDepthMat;
    helixRenderer.setRenderTarget(depthRT);
    helixRenderer.setClearColor(0xffffff, 1.0);
    helixRenderer.clear(true, true, false);
    helixRenderer.render(scene, camera);
    scene.overrideMaterial = null;

    // Pass 2: Horizontal 15-tap depth-aware separable DOF into bokehTempRT (NoToneMapping)
    helixRenderer.toneMapping = THREE.NoToneMapping;
    postMesh.material = bokehHorizMat;
    helixRenderer.setRenderTarget(bokehTempRT);
    helixRenderer.setClearColor(0xefeee9, 1.0);
    helixRenderer.clear(true, false, false);
    helixRenderer.render(postScene, postCamera);

    // Pass 3: Vertical 15-tap depth-aware separable DOF composite to screen (NoToneMapping, exact #efeee9)
    postMesh.material = bokehVertMat;
    helixRenderer.setRenderTarget(null);
    helixRenderer.setClearColor(paperClearSrgb, 1.0);
    helixRenderer.render(postScene, postCamera);
  };

  resize(window.innerWidth, window.innerHeight);
  updateFraming();

  return {
    scene,
    camera,
    resize,
    render,
    destroy() {
      disposed = true;
      io?.disconnect();
      ro?.disconnect();
      window.removeEventListener('pointermove', onPointerMove);
      document.documentElement.removeEventListener('mouseleave', onPointerLeave);
      if (loadedGlbRoot) {
        loadedGlbRoot.traverse((obj) => {
          if (obj.isMesh) obj.geometry?.dispose();
        });
      }
      glassMat.dispose();
      linearDepthMat.dispose();
      postQuadGeo.dispose();
      bokehHorizMat.dispose();
      bokehVertMat.dispose();
      helixRT.dispose();
      depthRT.dispose();
      bokehTempRT.dispose();
      envRT.dispose();
      scene.environment = null;
      helixRenderer.dispose();
    },
  };
}

function edt1d(f, n, d, v, z) {
  const INF = 1e12;
  let k = 0;
  v[0] = 0;
  z[0] = -INF;
  z[1] = INF;
  for (let q = 1; q < n; q++) {
    let s = ((f[q] + q * q) - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]);
    while (k > 0 && s <= z[k]) {
      k--;
      s = ((f[q] + q * q) - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]);
    }
    k++;
    v[k] = q;
    z[k] = s;
    z[k + 1] = INF;
  }
  k = 0;
  for (let q = 0; q < n; q++) {
    while (z[k + 1] < q) k++;
    const dx = q - v[k];
    d[q] = dx * dx + f[v[k]];
  }
}

function compute2DSDF(insideMask, size, worldSpan) {
  const INF = 1e12;
  const total = size * size;
  const outSq = new Float32Array(total);
  const inSq = new Float32Array(total);
  for (let i = 0; i < total; i++) {
    if (insideMask[i]) {
      outSq[i] = 0;
      inSq[i] = INF;
    } else {
      outSq[i] = INF;
      inSq[i] = 0;
    }
  }

  const colF = new Float32Array(size);
  const rowF = new Float32Array(size);
  const dist1D = new Float32Array(size);
  const v = new Int32Array(size);
  const z = new Float32Array(size + 1);

  const runPass = (grid) => {
    for (let x = 0; x < size; x++) {
      for (let y = 0; y < size; y++) colF[y] = grid[y * size + x];
      edt1d(colF, size, dist1D, v, z);
      for (let y = 0; y < size; y++) grid[y * size + x] = dist1D[y];
    }
    for (let y = 0; y < size; y++) {
      const rowOffset = y * size;
      for (let x = 0; x < size; x++) rowF[x] = grid[rowOffset + x];
      edt1d(rowF, size, dist1D, v, z);
      for (let x = 0; x < size; x++) grid[rowOffset + x] = dist1D[x];
    }
  };

  runPass(outSq);
  runPass(inSq);

  const texelWorld = worldSpan / size;
  const sdf = new Float32Array(total);
  for (let i = 0; i < total; i++) {
    const d = insideMask[i]
      ? -Math.max(0, Math.sqrt(inSq[i]) - 0.5)
      : Math.max(0, Math.sqrt(outSq[i]) - 0.5);
    sdf[i] = d * texelWorld;
  }
  return sdf;
}

export function createContactLogoEmergenceRenderer(canvasEl, state) {
  const isCoarse = Boolean(window.matchMedia?.('(hover: none), (pointer: coarse)').matches);
  const renderer = new THREE.WebGLRenderer({
    canvas: canvasEl,
    antialias: true,
    alpha: false,
    powerPreference: 'high-performance',
  });
  const dpr = Math.min(window.devicePixelRatio || 1, isCoarse ? 1.5 : 2);
  renderer.setPixelRatio(dpr);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.12;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  let disposed = false;
  let width = 1;
  let height = 1;
  let visW = 2;
  let visH = 2.7;
  let camY = -0.58;
  let logoScale = 0.42;
  let logoHalfDepth = 0.08;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0xf0f4fb);

  const camZ = 5.5;
  const camera = new THREE.PerspectiveCamera(28, 1, 0.1, 30);
  camera.position.set(0, camY, camZ);
  camera.lookAt(0, camY, 0);

  // Broad soft directional key light from upper-left + cool pale-blue/gray fill from lower-right
  const keyLight = new THREE.DirectionalLight(0xffffff, 2.15);
  keyLight.position.set(-2.6, 3.4, 4.2);
  keyLight.castShadow = true;
  keyLight.shadow.mapSize.set(1024, 1024);
  keyLight.shadow.radius = 8;
  keyLight.shadow.bias = -0.0005;
  keyLight.shadow.normalBias = 0.015;
  keyLight.shadow.camera.near = 0.5;
  keyLight.shadow.camera.far = 14;
  keyLight.shadow.camera.left = -2.0;
  keyLight.shadow.camera.right = 2.0;
  keyLight.shadow.camera.top = 2.0;
  keyLight.shadow.camera.bottom = -2.0;
  scene.add(keyLight);
  scene.add(keyLight.target);

  const hemiLight = new THREE.HemisphereLight(0xdce6f7, 0xc3d2ea, 1.35);
  scene.add(hemiLight);

  const fillLight = new THREE.DirectionalLight(0xc3d2ea, 0.48);
  fillLight.position.set(2.8, -2.6, 2.4);
  scene.add(fillLight);

  // Shared matte milky-white-to-ice-blue material (zero wet specular glare)
  const logoMat = new THREE.MeshStandardMaterial({
    color: 0xf2f6fc,
    roughness: 0.62,
    metalness: 0.0,
  });

  const placeholderSDF = new THREE.DataTexture(
    new Float32Array([1.0]),
    1,
    1,
    THREE.RedFormat,
    THREE.FloatType
  );
  placeholderSDF.needsUpdate = true;

  let bakedSDFTex = null;
  const liquidUniforms = {
    uRevealTime: { value: 0 },
    uSdfReady: { value: 0 },
    uLogoSDF: { value: placeholderSDF },
    uLogoCenter: { value: new THREE.Vector2(0, 0) },
    uLogoScale: { value: logoScale },
    uPanelCenterY: { value: camY },
    uPanelHalfSize: { value: new THREE.Vector2(1, 1.35) },
  };

  const liquidMat = new THREE.MeshStandardMaterial({
    color: 0xf2f6fc,
    roughness: 0.62,
    metalness: 0.0,
  });
  liquidMat.customProgramCacheKey = () => 'contact-signup-liquid-emergence-v1';
  liquidMat.onBeforeCompile = (shader) => {
    shader.uniforms.uRevealTime = liquidUniforms.uRevealTime;
    shader.uniforms.uSdfReady = liquidUniforms.uSdfReady;
    shader.uniforms.uLogoSDF = liquidUniforms.uLogoSDF;
    shader.uniforms.uLogoCenter = liquidUniforms.uLogoCenter;
    shader.uniforms.uLogoScale = liquidUniforms.uLogoScale;
    shader.uniforms.uPanelCenterY = liquidUniforms.uPanelCenterY;
    shader.uniforms.uPanelHalfSize = liquidUniforms.uPanelHalfSize;

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform float uRevealTime;
        uniform float uSdfReady;
        uniform sampler2D uLogoSDF;
        uniform vec2 uLogoCenter;
        uniform float uLogoScale;
        uniform float uPanelCenterY;
        uniform vec2 uPanelHalfSize;

        float sampleLogoSDF(vec2 p) {
          vec2 clampedP = clamp(p, vec2(-1.46), vec2(1.46));
          float overflow = length(p - clampedP);
          vec2 uv = (clampedP + 1.5) / 3.0;
          vec2 fTex = uv * 128.0 - 0.5;
          vec2 iTex = floor(fTex);
          vec2 frac = fTex - iTex;
          vec2 uv00 = clamp((iTex + 0.5) / 128.0, 0.0, 1.0);
          vec2 uv10 = clamp((iTex + vec2(1.5, 0.5)) / 128.0, 0.0, 1.0);
          vec2 uv01 = clamp((iTex + vec2(0.5, 1.5)) / 128.0, 0.0, 1.0);
          vec2 uv11 = clamp((iTex + vec2(1.5, 1.5)) / 128.0, 0.0, 1.0);
          float s00 = texture2D(uLogoSDF, uv00).r;
          float s10 = texture2D(uLogoSDF, uv10).r;
          float s01 = texture2D(uLogoSDF, uv01).r;
          float s11 = texture2D(uLogoSDF, uv11).r;
          return mix(mix(s00, s10, frac.x), mix(s01, s11, frac.x), frac.y) + overflow;
        }

        float evalLiquidHeight(vec2 worldXY) {
          if (uSdfReady < 0.5 || uRevealTime <= 0.30 || uRevealTime >= 2.90) {
            return 0.0;
          }

          float t = uRevealTime;
          vec2 relWorld = worldXY - uLogoCenter;
          vec2 p = relWorld / max(uLogoScale, 0.001);
          float logoSDF = sampleLogoSDF(p);
          float logoDistWorld = logoSDF * uLogoScale;
          float radialDist = max(0.0, length(relWorld) - uLogoScale * 0.46);
          float radialCircleSDF = length(relWorld) - uLogoScale * 0.46;

          // Stage 2 (0.3s - 0.75s): Soft neumorphic embossed ridge along uLogoSDF ≈ 0
          float s2In = smoothstep(0.30, 0.56, t);
          float s2Out = 1.0 - smoothstep(0.75, 1.12, t);
          float ridgeEnv = s2In * s2Out;
          float ridgeCrest = exp(-pow(logoSDF / 0.13, 2.0));
          float ridgeUnder = -0.34 * exp(-pow((logoSDF - 0.18) / 0.14, 2.0));
          float hRidge = ridgeEnv * 0.042 * (ridgeCrest + ridgeUnder);

          // Stage 3 (0.75s - 1.3s): Localized clinging collar/dip mimicking surface tension at release
          float s3In = smoothstep(0.84, 1.16, t);
          float s3Out = 1.0 - smoothstep(1.24, 1.42, t);
          float tensionEnv = s3In * s3Out;
          float collarPull = exp(-pow((logoSDF - 0.02) / 0.065, 2.0));
          float meniscusDip = -0.52 * exp(-pow((logoSDF - 0.12) / 0.08, 2.0));
          float hTension = tensionEnv * 0.048 * (collarPull + meniscusDip);

          // Stage 4 & 5 (1.3s - 2.2s radiate 3-4 waves, 2.2s - 2.9s damp smoothly to zero)
          float d = mix(logoDistWorld, radialCircleSDF, smoothstep(0.05, 0.28, radialDist));
          float tau = max(0.0, t - 1.24);
          float waveIn = smoothstep(1.24, 1.36, t);
          float waveDamp = 1.0 - smoothstep(2.15, 2.88, t);
          float frontDist = tau * 0.58;
          float dOut = max(-0.06, d);
          float relPhase = dOut - frontDist;
          float frontMask = 1.0 - smoothstep(-0.02, 0.06, relPhase);
          float tailMask = smoothstep(-0.98, -0.62, relPhase);
          float innerMask = smoothstep(-0.14, 0.02, logoDistWorld);
          float waveProfile = sin(relPhase * 24.0 + 1.5707963);
          float distAtten = exp(-max(0.0, dOut) * 1.15);
          float hRipple = waveIn * waveDamp * frontMask * tailMask * innerMask * distAtten * 0.036 * waveProfile;

          // Guarantee ripples flatten completely before touching right-panel borders
          vec2 panelDelta = abs(worldXY - vec2(0.0, uPanelCenterY)) / max(uPanelHalfSize, vec2(0.001));
          float edgeFade = (1.0 - smoothstep(0.66, 0.94, panelDelta.x)) * (1.0 - smoothstep(0.66, 0.94, panelDelta.y));

          return (hRidge + hTension + hRipple) * edgeFade;
        }`
      )
      .replace(
        '#include <beginnormal_vertex>',
        `#include <beginnormal_vertex>
        vec2 _liqWorldXY = position.xy + vec2(0.0, uPanelCenterY);
        float _liqEps = 0.008;
        float _liqHC = evalLiquidHeight(_liqWorldXY);
        float _liqHX = evalLiquidHeight(_liqWorldXY + vec2(_liqEps, 0.0));
        float _liqHY = evalLiquidHeight(_liqWorldXY + vec2(0.0, _liqEps));
        vec2 _liqGrad = vec2(_liqHX - _liqHC, _liqHY - _liqHC) / _liqEps;
        objectNormal = normalize(vec3(-_liqGrad.x, -_liqGrad.y, 1.0));`
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        transformed.z += _liqHC;`
      );
  };

  let planeGeo = new THREE.PlaneGeometry(2, 2.7, 160, 160);
  const liquidPlane = new THREE.Mesh(planeGeo, liquidMat);
  liquidPlane.position.set(0, camY, 0);
  liquidPlane.receiveShadow = true;
  liquidPlane.castShadow = false;
  scene.add(liquidPlane);

  const logoGroup = new THREE.Group();
  logoGroup.visible = false;
  scene.add(logoGroup);

  let logoPivot = null;
  let logoLoaded = false;
  let normLogoSize = new THREE.Vector3(1, 1, 0.2);

  const bakeLogoSDF = (pivotObj) => {
    const sdfSize = 128;
    const span = 3.0;
    const halfSpan = span * 0.5;
    const orthoCam = new THREE.OrthographicCamera(-halfSpan, halfSpan, halfSpan, -halfSpan, 0.1, 10);
    orthoCam.position.set(0, 0, 5);
    orthoCam.lookAt(0, 0, 0);

    const silScene = new THREE.Scene();
    const silMat = new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.DoubleSide });
    const silGroup = pivotObj.clone(true);
    silGroup.traverse((obj) => {
      if (obj.isMesh) obj.material = silMat;
    });
    silScene.add(silGroup);

    const rt = new THREE.WebGLRenderTarget(sdfSize, sdfSize, {
      minFilter: THREE.NearestFilter,
      magFilter: THREE.NearestFilter,
      format: THREE.RGBAFormat,
      type: THREE.UnsignedByteType,
      depthBuffer: true,
    });
    const prevTarget = renderer.getRenderTarget();
    const prevClearAlpha = renderer.getClearAlpha();
    const prevClearColor = renderer.getClearColor(new THREE.Color());

    renderer.setRenderTarget(rt);
    renderer.setClearColor(0x000000, 0);
    renderer.clear();
    renderer.render(silScene, orthoCam);

    const pixels = new Uint8Array(sdfSize * sdfSize * 4);
    renderer.readRenderTargetPixels(rt, 0, 0, sdfSize, sdfSize, pixels);

    renderer.setRenderTarget(prevTarget);
    renderer.setClearColor(prevClearColor, prevClearAlpha);

    rt.dispose();
    silMat.dispose();

    const insideMask = new Uint8Array(sdfSize * sdfSize);
    for (let i = 0; i < sdfSize * sdfSize; i++) {
      insideMask[i] = pixels[i * 4 + 3] > 127 || pixels[i * 4] > 127 ? 1 : 0;
    }

    const sdfData = compute2DSDF(insideMask, sdfSize, span);
    const tex = new THREE.DataTexture(sdfData, sdfSize, sdfSize, THREE.RedFormat, THREE.FloatType);
    tex.minFilter = THREE.NearestFilter;
    tex.magFilter = THREE.NearestFilter;
    tex.wrapS = THREE.ClampToEdgeWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
    tex.generateMipmaps = false;
    tex.needsUpdate = true;

    bakedSDFTex?.dispose();
    bakedSDFTex = tex;
    liquidUniforms.uLogoSDF.value = tex;
    liquidUniforms.uSdfReady.value = 1;
  };

  const glbLoader = new GLTFLoader();
  glbLoader.load(
    'assets/sense-crystal.glb',
    (gltf) => {
      if (disposed) {
        disposeObjectResources(gltf.scene);
        return;
      }
      const root = gltf.scene;
      root.traverse((obj) => {
        if (!obj.isMesh) return;
        if (obj.geometry && !obj.geometry.attributes.normal) {
          obj.geometry.computeVertexNormals();
        }
        const prevMats = Array.isArray(obj.material) ? obj.material : [obj.material];
        for (const m of prevMats) {
          if (!m) continue;
          for (const val of Object.values(m)) {
            if (val && val.isTexture) val.dispose();
          }
          m.dispose();
        }
        obj.material = logoMat;
        obj.castShadow = true;
        obj.receiveShadow = true;
      });

      const pivot = new THREE.Group();
      pivot.add(root);
      pivot.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(pivot);
      const center = box.getCenter(new THREE.Vector3());
      const size = box.getSize(new THREE.Vector3());
      const maxXY = Math.max(size.x, size.y, 0.001);
      const normScale = 1.55 / maxXY;
      pivot.scale.setScalar(normScale);
      pivot.position.copy(center).multiplyScalar(-normScale);

      const bakedRoot = new THREE.Group();
      bakedRoot.add(pivot);
      bakedRoot.updateMatrixWorld(true);
      const bakedBox = new THREE.Box3().setFromObject(bakedRoot);
      bakedBox.getSize(normLogoSize);

      bakeLogoSDF(bakedRoot);
      logoPivot = bakedRoot;
      logoGroup.add(logoPivot);
      logoLoaded = true;
      updateFraming();
    },
    undefined,
    (err) => {
      console.warn('[signup-logo] Failed to load assets/sense-crystal.glb:', err);
    }
  );

  let active = false;
  let revealTime = 0;
  let idleTime = 0;
  let lastRenderSec = -1;
  let planeBuiltW = 0;
  let planeBuiltH = 0;

  const updateFraming = () => {
    const aspect = width / Math.max(1, height);
    const halfFovRad = THREE.MathUtils.degToRad(camera.fov * 0.5);
    visH = 2 * camZ * Math.tan(halfFovRad);
    visW = visH * aspect;

    // Focus straight-on camera slightly downward so (0, 0, 0) sits in upper ~45% of right panel
    camY = -visH * 0.22;
    camera.position.set(0, camY, camZ);
    camera.lookAt(0, camY, 0);

    logoScale = Math.min(visW * 0.30, visH * 0.16);
    logoGroup.scale.setScalar(logoScale);
    logoHalfDepth = Math.max(0.06, normLogoSize.z * 0.5) * logoScale;

    liquidPlane.position.set(0, camY, 0);
    liquidUniforms.uLogoScale.value = logoScale;
    liquidUniforms.uPanelCenterY.value = camY;
    liquidUniforms.uPanelHalfSize.value.set(visW * 0.5, visH * 0.5);

    keyLight.target.position.set(0, 0, 0);
    keyLight.target.updateMatrixWorld();

    const targetPlaneW = visW * 1.06;
    const targetPlaneH = visH * 1.06;
    if (Math.abs(targetPlaneW - planeBuiltW) > 0.01 || Math.abs(targetPlaneH - planeBuiltH) > 0.01) {
      planeBuiltW = targetPlaneW;
      planeBuiltH = targetPlaneH;
      const nextGeo = new THREE.PlaneGeometry(planeBuiltW, planeBuiltH, 160, 160);
      liquidPlane.geometry = nextGeo;
      planeGeo.dispose();
      planeGeo = nextGeo;
    }
  };

  const syncEmergencePose = (t, hoverSec) => {
    liquidUniforms.uRevealTime.value = clamp(t, 0, 2.9);

    if (!logoLoaded) {
      logoGroup.visible = false;
      return;
    }

    if (t < 0.29) {
      logoGroup.visible = false;
      logoGroup.position.set(0, 0, -logoHalfDepth - 0.14);
      logoGroup.rotation.set(-0.46, 0.16, 0);
      return;
    }

    logoGroup.visible = true;

    // Stage 2 (0.3s - 0.75s): edge-on emergence pushing along +Z
    const s2 = smoothstep(0.30, 0.75, t);
    // Stage 3 (0.75s - 1.3s): unfold upright to full 3D depth and clear plane
    const s3 = easeOut(smoothstep(0.75, 1.30, t));
    // Stage 4-5 (1.3s - 2.9s): settle into calm floating hover above plane
    const s45 = smoothstep(1.30, 2.35, t);
    const hoverAmp = smoothstep(2.20, 2.90, t);

    const rotX = lerp(-0.46, 0.0, s3);
    const rotY = lerp(0.16, 0.0, s3);
    logoGroup.rotation.set(rotX, rotY, 0);

    const zStart = -logoHalfDepth - 0.08 * logoScale;
    const zEdgeBreak = 0.015 * logoScale;
    const zClear = logoHalfDepth + 0.085 * logoScale;
    const zHover = logoHalfDepth + 0.12 * logoScale;

    let zPos = lerp(zStart, zEdgeBreak, s2);
    zPos = lerp(zPos, zClear, s3);
    zPos = lerp(zPos, zHover, s45);
    zPos += Math.sin(hoverSec * 1.4) * (0.007 * logoScale) * hoverAmp;

    logoGroup.position.set(0, 0, zPos);
  };

  let inView = false;
  const observedEl = canvasEl.closest('[data-ct]') || canvasEl;
  const io = typeof IntersectionObserver !== 'undefined'
    ? new IntersectionObserver(
        (entries) => {
          inView = entries.some((entry) => entry.isIntersecting);
        },
        { rootMargin: '150px 0px', threshold: 0 }
      )
    : null;
  io?.observe(observedEl);

  const resize = () => {
    if (disposed) return;
    const rect = canvasEl.getBoundingClientRect();
    const targetW = Math.max(1, Math.round(rect.width || 1));
    const targetH = Math.max(1, Math.round(rect.height || 1));
    if (targetW === width && targetH === height && planeBuiltW > 0) return;
    width = targetW;
    height = targetH;
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    updateFraming();
  };

  const trigger = () => {
    if (disposed || active) return;
    active = true;
    revealTime = state?.reduced ? 2.9 : 0;
    idleTime = 0;
    syncEmergencePose(revealTime, idleTime);
  };

  const reset = () => {
    if (disposed) return;
    active = false;
    revealTime = 0;
    idleTime = 0;
    syncEmergencePose(0, 0);
  };

  const render = (timeSec, vw = window.innerWidth, vh = window.innerHeight) => {
    if (disposed) return;
    const rect = canvasEl.getBoundingClientRect();
    const boundsVisible = rect.width > 0 && rect.height > 0 && rect.bottom > -vh * 0.15 && rect.top < vh * 1.15;
    if (!inView && !boundsVisible) {
      lastRenderSec = -1;
      return;
    }

    const targetW = Math.max(1, Math.round(rect.width || 1));
    const targetH = Math.max(1, Math.round(rect.height || 1));
    if (targetW !== width || targetH !== height || planeBuiltW === 0) resize();

    const dt = lastRenderSec >= 0 ? clamp(timeSec - lastRenderSec, 0.001, 0.05) : 1 / 60;
    lastRenderSec = timeSec;

    if (active && logoLoaded) {
      if (state?.reduced) {
        revealTime = 2.9;
        idleTime = 0;
      } else {
        if (revealTime < 2.9) {
          revealTime = Math.min(2.9, revealTime + dt);
        }
        if (revealTime >= 2.2) {
          idleTime += dt;
        }
      }
    }

    syncEmergencePose(revealTime, idleTime);
    renderer.render(scene, camera);
  };

  resize();
  syncEmergencePose(0, 0);

  return {
    scene,
    camera,
    trigger,
    reset,
    resize,
    render,
    destroy() {
      disposed = true;
      io?.disconnect();
      if (logoPivot) disposeObjectResources(logoPivot);
      planeGeo.dispose();
      liquidMat.dispose();
      logoMat.dispose();
      placeholderSDF.dispose();
      bakedSDFTex?.dispose();
      renderer.dispose();
    },
  };
}

export function createCrystalRenderer(rootEl, canvasEl, state) {
  const isCoarse = Boolean(window.matchMedia?.('(hover: none), (pointer: coarse)').matches);
  const renderer = new THREE.WebGLRenderer({
    canvas: canvasEl,
    antialias: !isCoarse,
    alpha: true,
    premultipliedAlpha: true,
    powerPreference: 'high-performance',
  });
  renderer.debug.checkShaderErrors = false;
  renderer.setClearColor(0, 0);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.15;
  const dpr = Math.min(window.devicePixelRatio || 1, isCoarse ? 1.5 : 2);
  renderer.setPixelRatio(dpr);

  const scene = new THREE.Scene();

  // Studio PMREM environment & lighting for PBR pearl clearcoat & iridescence
  const pmremGenerator = new THREE.PMREMGenerator(renderer);
  const envScene = new THREE.Scene();
  // Deep negative-fill studio void for high-contrast core depth
  envScene.background = new THREE.Color(0x050609);
  const studioPanels = [
    // Broad overhead softbox
    { pos: [0, 10, 2], rot: [Math.PI / 2.2, 0, 0], scale: [13, 6.5, 1], color: 0xf4f7ff, intensity: 4.6 },
    // Warm key softbox (upper right-front)
    { pos: [8.5, 4.5, 6.5], rot: [0.22, -Math.PI / 3.1, 0], scale: [5.5, 8.5, 1], color: 0xfff0d8, intensity: 5.2 },
    // Cool rim softbox (left-back)
    { pos: [-8.5, 3.5, -4.5], rot: [-0.15, Math.PI / 2.6, 0], scale: [5.0, 9.0, 1], color: 0xcfe2ff, intensity: 4.4 },
    // Subtle front-left fill strip (separated by dark negative-fill bands)
    { pos: [-6.5, -1.5, 8.0], rot: [-0.1, Math.PI / 4.2, 0], scale: [2.6, 6.5, 1], color: 0xffeef6, intensity: 1.8 },
    // Gentle lower bounce card (prevents pitch-black underside while keeping core contrast)
    { pos: [0, -9.5, 3.5], rot: [-Math.PI / 2.2, 0, 0], scale: [10, 4.5, 1], color: 0xbac4d4, intensity: 0.95 },
  ];
  const envPanelGeo = new THREE.PlaneGeometry(1, 1);
  const envPanelMats = studioPanels.map((p) => {
    const m = new THREE.MeshBasicMaterial({
      color: new THREE.Color(p.color).multiplyScalar(p.intensity),
      side: THREE.DoubleSide,
    });
    const mesh = new THREE.Mesh(envPanelGeo, m);
    mesh.position.set(...p.pos);
    mesh.rotation.set(...p.rot);
    mesh.scale.set(...p.scale);
    envScene.add(mesh);
    return m;
  });
  const envRT = pmremGenerator.fromScene(envScene, 0.02);
  scene.environment = envRT.texture;
  envPanelGeo.dispose();
  envPanelMats.forEach((m) => m.dispose());
  pmremGenerator.dispose();

  const hemiLight = new THREE.HemisphereLight(0xffffff, 0xc8c4bc, 0.85);
  const keyLight = new THREE.DirectionalLight(0xfffaf2, 2.4);
  keyLight.position.set(450, 620, 900);
  const rimLight = new THREE.DirectionalLight(0xdbe8ff, 1.4);
  rimLight.position.set(-520, 320, -400);
  const fillLight = new THREE.DirectionalLight(0xffeef4, 0.9);
  fillLight.position.set(0, -420, 650);
  scene.add(hemiLight, keyLight, rimLight, fillLight);

  // Foreground canvas & renderer for pearl-01.glb during Selected Works (above banners, below header)
  const fgCanvas = document.createElement('canvas');
  fgCanvas.className = 'a7-canvas-fg';
  fgCanvas.setAttribute('aria-hidden', 'true');
  fgCanvas.style.display = 'none';
  (canvasEl.parentNode || document.body).insertBefore(fgCanvas, canvasEl.nextSibling);

  const fgRenderer = new THREE.WebGLRenderer({
    canvas: fgCanvas,
    antialias: !isCoarse,
    alpha: true,
    premultipliedAlpha: true,
    powerPreference: 'high-performance',
  });
  fgRenderer.debug.checkShaderErrors = false;
  fgRenderer.setClearColor(0, 0);
  fgRenderer.toneMapping = THREE.ACESFilmicToneMapping;
  fgRenderer.toneMappingExposure = 1.15;
  fgRenderer.setPixelRatio(dpr);

  const fgScene = new THREE.Scene();
  const fgPmrem = new THREE.PMREMGenerator(fgRenderer);
  const fgEnvScene = new THREE.Scene();
  fgEnvScene.background = new THREE.Color(0x050609);
  const fgEnvGeo = new THREE.PlaneGeometry(1, 1);
  const fgEnvMats = studioPanels.map((p) => {
    const m = new THREE.MeshBasicMaterial({
      color: new THREE.Color(p.color).multiplyScalar(p.intensity),
      side: THREE.DoubleSide,
    });
    const mesh = new THREE.Mesh(fgEnvGeo, m);
    mesh.position.set(...p.pos);
    mesh.rotation.set(...p.rot);
    mesh.scale.set(...p.scale);
    fgEnvScene.add(mesh);
    return m;
  });
  const fgEnvRT = fgPmrem.fromScene(fgEnvScene, 0.02);
  fgScene.environment = fgEnvRT.texture;
  fgEnvGeo.dispose();
  fgEnvMats.forEach((m) => m.dispose());
  fgPmrem.dispose();
  fgScene.add(hemiLight.clone(), keyLight.clone(), rimLight.clone(), fillLight.clone());
  let fgPearlRoot = null;
  let fgActive = false;
  const camZ = 1600;
  const camera = new THREE.PerspectiveCamera(30, 1, 10, 60000);
  camera.position.set(0, 0, camZ);

  let vw = 0;
  let vh = 0;
  let needsResize = true;
  const onResize = () => { needsResize = true; };
  window.addEventListener('resize', onResize);

  const backTarget = new THREE.WebGLRenderTarget(4, 4, { depthBuffer: true });
  const dockBackTarget = new THREE.WebGLRenderTarget(4, 4, { depthBuffer: true });
  const refractionRT = new THREE.WebGLRenderTarget(4, 4, {
    minFilter: THREE.LinearFilter,
    magFilter: THREE.LinearFilter,
    format: THREE.RGBAFormat,
    depthBuffer: true,
  });
  refractionRT.texture.colorSpace = THREE.SRGBColorSpace;
  const backfaceRT = new THREE.WebGLRenderTarget(4, 4, {
    minFilter: THREE.LinearFilter,
    magFilter: THREE.LinearFilter,
    format: THREE.RGBAFormat,
    type: THREE.UnsignedByteType,
    depthBuffer: true,
  });
  backfaceRT.texture.colorSpace = THREE.NoColorSpace;
  const bufInv = new THREE.Vector2(1, 1);

  const backCanvas = document.createElement('canvas');
  const backCtx = backCanvas.getContext('2d', { willReadFrequently: true });
  const backTex = new THREE.CanvasTexture(backCanvas);
  backTex.minFilter = THREE.LinearMipmapLinearFilter;
  backTex.generateMipmaps = true;
  backTex.flipY = false;
  backTex.premultiplyAlpha = true;

  const backSize = isCoarse ? 512 : 1024;
  backCanvas.width = backCanvas.height = backSize;
  const painter = createDomBackdropPainter(rootEl, backCtx);

  const flutedCanvasEl = rootEl?.querySelector('[data-contact-fluted-canvas]') || null;
  let flutedGlass = null;
  if (flutedCanvasEl) {
    try {
      flutedGlass = createFlutedGlassRenderer(flutedCanvasEl, state);
      state.contactGlass = flutedGlass;
    } catch (err) {
      console.warn('[fluted-glass] WebGL unavailable:', err);
    }
  }

  const signupLogoCanvasEl = rootEl?.querySelector('[data-signup-logo-canvas]') || null;
  let contactLogoEmergence = null;
  if (signupLogoCanvasEl) {
    try {
      contactLogoEmergence = createContactLogoEmergenceRenderer(signupLogoCanvasEl, state);
      state.contactLogoEmergence = contactLogoEmergence;
    } catch (err) {
      console.warn('[signup-logo] WebGL unavailable:', err);
    }
  }

  const supportHelixCanvasEl = rootEl?.querySelector('[data-support-helix-canvas]') || null;
  let donationHelix = null;
  if (supportHelixCanvasEl) {
    try {
      donationHelix = createDonationHelixRenderer(supportHelixCanvasEl, state);
      state.donationHelix = donationHelix;
    } catch (err) {
      console.warn('[donation-helix] WebGL unavailable:', err);
    }
  }

  const syncSize = () => {
    if (!needsResize) return;
    needsResize = false;
    const w = window.innerWidth;
    const h = window.innerHeight;
    if (w === vw && h === vh && renderer.domElement.width > 2) return;
    vw = w;
    vh = h;
    renderer.setSize(vw, vh, false);
    fgRenderer.setSize(vw, vh, false);
    const bw = Math.max(1, Math.round(vw * Math.max(1, dpr * 0.6)));
    const bh = Math.max(1, Math.round(vh * Math.max(1, dpr * 0.6)));
    backTarget.setSize(bw, bh);
    dockBackTarget.setSize(bw, bh);
    const rDpr = Math.min(window.devicePixelRatio || 1, 1.5);
    const rw = Math.max(2, Math.round(vw * rDpr));
    const rh = Math.max(2, Math.round(vh * rDpr));
    refractionRT.setSize(rw, rh);
    const bfw = Math.max(2, Math.round(vw * rDpr * 0.75));
    const bfh = Math.max(2, Math.round(vh * rDpr * 0.75));
    backfaceRT.setSize(bfw, bfh);
    heroCrystalUniforms.uHeroResolution.value.set(vw * dpr, vh * dpr);
    bufInv.set(1 / (vw * dpr), 1 / (vh * dpr));
    uniforms.uDpr.value = dpr;
    dustUniforms.uDpr.value = dpr;
    camera.aspect = vw / vh;
    camera.fov = (2 * Math.atan(vh / 2 / camZ) * 180) / Math.PI;
    camera.updateProjectionMatrix();
    flutedGlass?.resize(vw, vh);
    contactLogoEmergence?.resize();
    donationHelix?.resize(vw, vh);
  };

  // Crystal field parameters (used for fracture pieces) & empty placeholder until GLB loads
  const field = createCrystalField(5.17, 0.84, 1.2, 0.74, 0, 0.5, 0.1, 0.12);
  {
    let seed = 30117;
    const rnd = () => (seed = (seed * 9301 + 49297) % 233280) / 233280;
    const jit = (n, amt) => {
      const v = [n[0] + (rnd() - 0.5) * amt, n[1] + (rnd() - 0.5) * amt, n[2] + (rnd() - 0.5) * amt];
      const l = Math.hypot(v[0], v[1], v[2]);
      return [v[0] / l, v[1] / l, v[2] / l];
    };
    [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]].forEach((n, idx) => {
      field.cuts.push({ n: jit(n, 0.26), d: (idx < 2 ? 0.56 : idx < 4 ? 0.62 : 0.54) + rnd() * 0.05 });
    });
    for (let i = 0; i < 15; i++) {
      const n = [(rnd() < 0.5 ? -1 : 1) * (0.4 + rnd() * 0.6), (rnd() < 0.5 ? -1 : 1) * (0.3 + rnd() * 0.7), (rnd() < 0.5 ? -1 : 1) * (0.4 + rnd() * 0.6)];
      field.cuts.push({ n: jit(n, 0.5), d: 0.63 + rnd() * 0.1 });
    }
  }
  field.carve = true;
  {
    const baseSkin = field.skin;
    field.skin = (x, y, z) => baseSkin(x, y, z) + 0.34;
  }

  const crystalCenter = new THREE.Vector3();

  const setPieceAttr = (geo, c, radNorm) => {
    const cnt = geo.attributes.position.count;
    const arr = new Float32Array(cnt * 4);
    for (let i = 0; i < cnt; i++) arr.set([c[0], c[1], c[2], radNorm], i * 4);
    geo.setAttribute('aPc', new THREE.BufferAttribute(arr, 4));
  };

  const shNormals = [];
  const shCenters = [];
  {
    let seed = 7331;
    const rnd = () => (seed = (seed * 9301 + 49297) % 233280) / 233280;
    for (let i = 0; i < 5; i++) {
      const z = rnd() * 2 - 1;
      const a = rnd() * Math.PI * 2;
      const r = Math.sqrt(1 - z * z);
      const rad = 0.2 + rnd() * 0.22;
      const dist = 0.08 + rnd() * 0.22;
      const cz = rnd() * 2 - 1;
      const ca = rnd() * Math.PI * 2;
      const cr = Math.sqrt(1 - cz * cz);
      shNormals.push(new THREE.Vector4(r * Math.cos(a), z, r * Math.sin(a), rad));
      shCenters.push(new THREE.Vector4(cr * Math.cos(ca) * dist * field.sx, cz * dist * field.sy, cr * Math.sin(ca) * dist * field.sz, 0));
    }
  }

  const seedPoints = Array.from({ length: 10 }, () => new THREE.Vector3(99, 99, 99));
  const emptyTex = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1);
  emptyTex.needsUpdate = true;

  // Emblem textures for works + Awards ("18") + Contact ("v2")
  const workEls = Array.from(rootEl.querySelectorAll('[data-work]'));
  const workTitles = workEls.map((el) => el.getAttribute('aria-label') || '');
  const memTextures = workTitles.map((title) => {
    const key = markKeyForTitle(title);
    const logo = buildLogoTexture(key, isCoarse ? 512 : 1024, 0.62);
    const entry = { tex: logo.tex, asp: 1, ok: false };
    logo.ready.then(() => { entry.ok = true; });
    return entry;
  });

  const makeTextMem = (w, h) => {
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    const tex = new THREE.CanvasTexture(c);
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.generateMipmaps = true;
    return { c, g: c.getContext('2d'), t: tex };
  };
  const awardCanvas = makeTextMem(1024, 640);
  let lastCountTxt = '';
  const drawAwardText = (txt) => {
    const { g, t } = awardCanvas;
    g.clearRect(0, 0, 1024, 640);
    g.fillStyle = '#ffffff';
    g.font = '500 400px "Inter Tight", "Helvetica Neue", sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(txt, 512, 332);
    t.needsUpdate = true;
  };
  const awardIdx = memTextures.length;
  const v2Logo = buildLogoTexture('v2', isCoarse ? 512 : 1024, 0.62);
  memTextures.push({ tex: awardCanvas.t, asp: 1.6, ok: false }, { tex: v2Logo.tex, asp: 1, ok: false });
  v2Logo.ready.then(() => { memTextures[awardIdx + 1].ok = true; });

  const uniforms = {
    tBackN: { value: backTarget.texture },
    uBufInv: { value: bufInv },
    tBack: { value: backTex },
    uReg: { value: new THREE.Vector4(0, 0, 1, 1) },
    uView: { value: new THREE.Vector2(1, 1) },
    uDpr: { value: dpr },
    uRpx: { value: 100 },
    uForm: { value: 1 },
    uK: { value: 0.35 },
    uHover: { value: 0 },
    uSeed: { value: 0.37 },
    uCrack: { value: 0 },
    uCrackGlow: { value: 0 },
    uCrackA: { value: 1 },
    uHit: { value: new THREE.Vector3(0.42, 0.22, 0.55) },
    uHovO: { value: new THREE.Vector3() },
    uHovR: { value: 0 },
    uHovK: { value: 0 },
    uHovS: { value: 1 },
    uCapK: { value: 0 },
    uSeedP: { value: seedPoints },
    uScaleU: { value: new THREE.Vector3(field.sx, field.sy, field.sz) },
    tMemA: { value: emptyTex },
    tMemB: { value: emptyTex },
    uMemMix: { value: 0 },
    uMemK: { value: 0 },
    uMemS: { value: new THREE.Vector4(0.3, 0.5, 0.3, 0.5) },
    uHasM: { value: new THREE.Vector2(0, 0) },
    tMemC: { value: emptyTex },
    uMemC: { value: 0 },
    uDockF: { value: 1 },
    uMemSC: { value: new THREE.Vector2(0.5, 0.5) },
    uDream: { value: 0 },
    uNight: { value: 0 },
    uTime: { value: 0 },
    uHold: { value: 0 },
    uRing: { value: 0 },
    uShN: { value: shNormals },
    uShC: { value: shCenters },
    uApart: { value: 0 },
    uSeam: { value: 0 },
    uHealR: { value: 0 },
    uSeamP: { value: seedPoints },
    uMask: { value: 0 },
    uMiss: { value: Array(10).fill(0) },
    uHideR: { value: Array.from({ length: 6 }, () => new THREE.Vector4()) },
    uHideN: { value: 0 },
    uPortal: { value: new THREE.Vector4(0, 0, 0, 0) },
    uOwnMem: { value: 0 },
    uActive: { value: 0 },
    uFade: { value: 1 },
    uMerge: { value: 0 },
    uCutP: { value: field.cuts.slice(0, 21).map((c) => new THREE.Vector4(c.n[0], c.n[1], c.n[2], c.d)) },
    tIceN: { value: new THREE.DataTexture(new Uint8Array([128, 128, 255, 255]), 1, 1) },
    tIceM: { value: new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1) },
    uIce: { value: 0 },
    uOwn: { value: 0 },
    uPiece: { value: 0 },
    uTirK: { value: 1 },
    uMain: { value: 0 },
    uHot: { value: 0 },
    uDive: { value: 0 },
    uWarp: { value: 0 },
    uMkN: { value: new THREE.Vector3(0, 0, 1) },
    uMkU: { value: new THREE.Vector3(0, 1, 0) },
    uMkC: { value: new THREE.Vector3() },
    uMkS: { value: 0.65 },
    uMkM: { value: 0 },
    uWinR: { value: 0 },
    uGo: { value: 0 },
    uJoin: { value: 0 },
    tBlkN: { value: new THREE.DataTexture(new Uint8Array([128, 128, 255, 255]), 1, 1) },
    tBlkM: { value: new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1) },
    uBlk: { value: 0 },
    uLiq: { value: 2 },
    uDisp: { value: 0.72 },
    uIceS: { value: 0.9 },
    uClear: { value: 0 },
  };
  uniforms.tIceN.value.needsUpdate = true;
  uniforms.tIceM.value.needsUpdate = true;
  uniforms.tBlkN.value.needsUpdate = true;
  uniforms.tBlkM.value.needsUpdate = true;

  let iceLoadedAt = 0;
  {
    const texLoader = new THREE.TextureLoader();
    texLoader.setCrossOrigin('anonymous');
    let nIce = 0;
    const onIce = (key) => (tex) => {
      tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
      tex.colorSpace = THREE.NoColorSpace;
      tex.anisotropy = 4;
      tex.minFilter = THREE.LinearMipmapLinearFilter;
      tex.generateMipmaps = true;
      tex.needsUpdate = true;
      uniforms[key].value = tex;
      if (++nIce === 2) iceLoadedAt = performance.now();
    };
    texLoader.load(CRYSTAL_ASSETS.n, onIce('tIceN'));
    texLoader.load(CRYSTAL_ASSETS.m, onIce('tIceM'));

    let nBlk = 0;
    const onBlk = (key) => (tex) => {
      tex.colorSpace = THREE.NoColorSpace;
      tex.anisotropy = 4;
      tex.flipY = false;
      tex.needsUpdate = true;
      uniforms[key].value = tex;
      if (++nBlk === 2) uniforms.uBlk.value = 1;
    };
    texLoader.load(CRYSTAL_ASSETS.bn, onBlk('tBlkN'));
    texLoader.load(CRYSTAL_ASSETS.bm, onBlk('tBlkM'));
  }

  const crystalMat = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: CRYSTAL_VERT,
    fragmentShader: CRYSTAL_FRAG,
    defines: isCoarse ? { COARSE: 1 } : {},
  });

  const backNormalMat = new THREE.ShaderMaterial({
    vertexShader: CRYSTAL_VERT,
    fragmentShader: BACKFACE_NORMALS_FRAG,
    uniforms: {
      uCutP: uniforms.uCutP,
      uScaleU: uniforms.uScaleU,
      uOwn: { value: 0 },
      uRnd: { value: 0 },
      uJoin: { value: 0 },
      uCapK: uniforms.uCapK,
    },
    side: THREE.BackSide,
  });

  const occludeMat = new THREE.MeshBasicMaterial({ colorWrite: false });
  const crystalMesh = new THREE.Mesh(new THREE.BufferGeometry(), crystalMat);
  crystalMesh.frustumCulled = false;
  crystalMesh.rotation.order = 'YXZ';
  crystalMesh.visible = false;
  crystalMesh.scale.setScalar(0);
  scene.add(crystalMesh);

  let disposed = false;
  let crystalLoaded = false;
  let revealStartAt = -1;
  let discStateInit = false;
  let discBlend = 0;
  let crystalHide = 0;
  let orbitOutSm = 0;
  let worksScatterSm = 0;
  let pearlFadeSm = 1;
  let dreamSm = 0;
  let awardsSm = 0;
  let mergeSm = 0;
  let contactSm = 0;
  let orbitSpinY = 0;
  let dreamOrbitSpin = 0;
  let dnaSpinY = 0;
  let shownPearlIdx = 0;
  let queuedPearlIdx = 0;
  let whipPhase = 0;
  let swappedInWhip = false;
  const WHIP_DUR = 0.46;
  const disposeObjectResources = (root) => {
    root.traverse((obj) => {
      if (!obj.isMesh) return;
      obj.geometry?.dispose();
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const m of mats) {
        if (!m) continue;
        for (const val of Object.values(m)) {
          if (val && val.isTexture) val.dispose();
        }
        m.dispose();
      }
    });
  };

  const REFRACTION_BG_VERT = `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = vec4(position.xy, 0.9999, 1.0);
    }
  `;

  const REFRACTION_BG_FRAG = `
    uniform sampler2D uColorMap;
    uniform sampler2D uDepthMap;
    uniform sampler2D uAboutVideoMap;
    uniform sampler2D uAboutPosterMap;
    uniform vec2 uMouse;
    uniform vec2 uParallaxStrength;
    uniform float uViewportAspect;
    uniform float uImageAspect;
    uniform float uAboutVideoAspect;
    uniform float uOverscan;
    uniform float uZoom;
    uniform float uDollyDepth;
    uniform float uCurtainShiftUV;
    uniform float uAboutTopY;
    uniform float uMyCircleTopY;
    uniform float uAboutStageTopNorm;
    uniform vec3 uAboutColor;
    uniform float uHasTextures;
    uniform float uUseAboutVideo;
    uniform float uHasAboutPoster;

    varying vec2 vUv;

    void main() {
      if (vUv.y < uMyCircleTopY) {
        gl_FragColor = vec4(uAboutColor, 1.0);
      } else if (vUv.y < uAboutTopY) {
        vec2 stageUv = vec2(vUv.x, clamp(vUv.y + uAboutStageTopNorm, 0.0, 1.0));
        vec2 p = stageUv - 0.5;
        if (uViewportAspect > uAboutVideoAspect) {
          p.y *= uAboutVideoAspect / max(0.0001, uViewportAspect);
        } else {
          p.x *= uViewportAspect / max(0.0001, uAboutVideoAspect);
        }
        vec2 videoUv = clamp(p + 0.5, 0.001, 0.999);
        if (uUseAboutVideo > 0.5) {
          gl_FragColor = vec4(texture2D(uAboutVideoMap, videoUv).rgb, 1.0);
        } else if (uHasAboutPoster > 0.5) {
          gl_FragColor = vec4(texture2D(uAboutPosterMap, videoUv).rgb, 1.0);
        } else {
          gl_FragColor = vec4(0.051, 0.133, 0.196, 1.0);
        }
      } else if (uHasTextures < 0.5) {
        gl_FragColor = vec4(uAboutColor, 1.0);
      } else {
        vec2 shiftedUv = vec2(vUv.x, clamp(vUv.y - uCurtainShiftUV, 0.0, 1.0));
        vec2 p = shiftedUv - 0.5;
        if (uViewportAspect > uImageAspect) {
          p.y *= uImageAspect / max(0.0001, uViewportAspect);
        } else {
          p.x *= uViewportAspect / max(0.0001, uImageAspect);
        }

        vec2 baseUv = p / uOverscan + 0.5;
        vec2 poolPivot = vec2(0.5, 0.46);
        vec2 zoomUv = (baseUv - poolPivot) / max(1.0, uZoom) + poolPivot;

        float depth = texture2D(uDepthMap, clamp(zoomUv, 0.001, 0.999)).r;
        vec2 dollyPush = (zoomUv - poolPivot) * (-depth * uDollyDepth);
        vec2 sampleUv = clamp(zoomUv + dollyPush + (depth * uParallaxStrength * uMouse), 0.001, 0.999);

        vec4 texel = texture2D(uColorMap, sampleUv);
        gl_FragColor = vec4(texel.rgb, 1.0);
      }
      #include <colorspace_fragment>
    }
  `;

  const refractionBgUniforms = {
    uColorMap: { value: emptyTex },
    uDepthMap: { value: emptyTex },
    uAboutVideoMap: { value: emptyTex },
    uAboutPosterMap: { value: emptyTex },
    uMouse: { value: new THREE.Vector2(0, 0) },
    uParallaxStrength: { value: new THREE.Vector2(0.020, 0.013) },
    uViewportAspect: { value: 16 / 9 },
    uImageAspect: { value: 16 / 9 },
    uAboutVideoAspect: { value: 16 / 9 },
    uOverscan: { value: 1.055 },
    uZoom: { value: 1.0 },
    uDollyDepth: { value: 0.0 },
    uCurtainShiftUV: { value: 0.0 },
    uAboutTopY: { value: 0.0 },
    uMyCircleTopY: { value: 0.0 },
    uAboutStageTopNorm: { value: 2.0 },
    uAboutColor: { value: new THREE.Color('#efeee9') },
    uHasTextures: { value: 0.0 },
    uUseAboutVideo: { value: 0.0 },
    uHasAboutPoster: { value: 0.0 },
  };
  const refractionBgMat = new THREE.ShaderMaterial({
    vertexShader: REFRACTION_BG_VERT,
    fragmentShader: REFRACTION_BG_FRAG,
    uniforms: refractionBgUniforms,
    depthTest: false,
    depthWrite: false,
    toneMapped: false,
  });
  const refractionBgQuad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), refractionBgMat);
  refractionBgQuad.frustumCulled = false;
  refractionBgQuad.visible = false;
  refractionBgQuad.renderOrder = -100;
  scene.add(refractionBgQuad);

  let refractionColorTex = null;
  let refractionDepthTex = null;
  let aboutVideoTex = null;
  let aboutPosterTex = null;
  let aboutPosterLoading = false;
  const ensureAboutPosterTex = () => {
    if (aboutPosterTex || aboutPosterLoading || disposed) return;
    aboutPosterLoading = true;
    const posterLoader = new THREE.TextureLoader();
    posterLoader.load(
      'assets/about-ocean-poster.webp',
      (tex) => {
        if (disposed) { tex.dispose(); return; }
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.minFilter = THREE.LinearFilter;
        tex.magFilter = THREE.LinearFilter;
        tex.wrapS = THREE.ClampToEdgeWrapping;
        tex.wrapT = THREE.ClampToEdgeWrapping;
        tex.generateMipmaps = false;
        tex.needsUpdate = true;
        aboutPosterTex = tex;
        refractionBgUniforms.uAboutPosterMap.value = tex;
        refractionBgUniforms.uHasAboutPoster.value = 1.0;
      },
      undefined,
      () => { aboutPosterLoading = false; }
    );
  };

  const syncRefractionBackdrop = () => {
    const s = state.heroBgSync;
    if (!s) return;
    if (s.texturesReady && !refractionColorTex && s.colorImage && s.depthImage) {
      refractionColorTex = new THREE.Texture(s.colorImage);
      refractionColorTex.colorSpace = THREE.SRGBColorSpace;
      refractionColorTex.minFilter = THREE.LinearFilter;
      refractionColorTex.magFilter = THREE.LinearFilter;
      refractionColorTex.wrapS = THREE.ClampToEdgeWrapping;
      refractionColorTex.wrapT = THREE.ClampToEdgeWrapping;
      refractionColorTex.generateMipmaps = false;
      refractionColorTex.needsUpdate = true;

      refractionDepthTex = new THREE.Texture(s.depthImage);
      refractionDepthTex.colorSpace = THREE.NoColorSpace;
      refractionDepthTex.minFilter = THREE.LinearFilter;
      refractionDepthTex.magFilter = THREE.LinearFilter;
      refractionDepthTex.wrapS = THREE.ClampToEdgeWrapping;
      refractionDepthTex.wrapT = THREE.ClampToEdgeWrapping;
      refractionDepthTex.generateMipmaps = false;
      refractionDepthTex.needsUpdate = true;

      refractionBgUniforms.uColorMap.value = refractionColorTex;
      refractionBgUniforms.uDepthMap.value = refractionDepthTex;
      refractionBgUniforms.uImageAspect.value = s.imageAspect || 16 / 9;
      refractionBgUniforms.uHasTextures.value = 1.0;
    }

    const aboutTopNorm = safeNum(s.aboutTopNorm, 2.0);
    const videoEl = s.aboutVideoEl || null;
    if (aboutTopNorm < 1.35 || (videoEl && videoEl.readyState >= 1)) {
      ensureAboutPosterTex();
    }
    if (videoEl && !aboutVideoTex) {
      aboutVideoTex = new THREE.VideoTexture(videoEl);
      aboutVideoTex.colorSpace = THREE.SRGBColorSpace;
      aboutVideoTex.minFilter = THREE.LinearFilter;
      aboutVideoTex.magFilter = THREE.LinearFilter;
      aboutVideoTex.generateMipmaps = false;
      refractionBgUniforms.uAboutVideoMap.value = aboutVideoTex;
    }

    const hasVideoFrame = Boolean(videoEl && videoEl.readyState >= 2 && videoEl.videoWidth > 0 && videoEl.videoHeight > 0);
    refractionBgUniforms.uUseAboutVideo.value = hasVideoFrame ? 1.0 : 0.0;
    if (hasVideoFrame) {
      refractionBgUniforms.uAboutVideoAspect.value = videoEl.videoWidth / videoEl.videoHeight;
      if (aboutVideoTex && !videoEl.paused) {
        aboutVideoTex.needsUpdate = true;
      }
    } else if (aboutPosterTex?.image?.width && aboutPosterTex?.image?.height) {
      refractionBgUniforms.uAboutVideoAspect.value = aboutPosterTex.image.width / aboutPosterTex.image.height;
    }

    refractionBgUniforms.uMouse.value.set(s.mouseX || 0, s.mouseY || 0);
    refractionBgUniforms.uViewportAspect.value = vw / Math.max(1, vh);
    refractionBgUniforms.uZoom.value = s.zoom || 1.0;
    refractionBgUniforms.uDollyDepth.value = s.dollyDepth || 0.0;
    refractionBgUniforms.uCurtainShiftUV.value = (s.curtainOffset || 0) * 0.38 / Math.max(1, vh);
    refractionBgUniforms.uAboutTopY.value = clamp(safeNum(s.curtainLineY, 0), 0, 1);
    refractionBgUniforms.uMyCircleTopY.value = clamp(safeNum(s.myCircleLineY, 0), 0, 1);
    refractionBgUniforms.uAboutStageTopNorm.value = safeNum(s.aboutStageTopNorm, 2.0);
  };

  const HERO_CRYSTAL_BACKFACE_VERT = `
    uniform float uDepthNear;
    uniform float uDepthRange;

    varying vec3 vViewNormal;
    varying float vViewDepth;

    void main() {
      vec3 nrm = normalMatrix * normal;
      vViewNormal = length(nrm) > 1e-5 ? normalize(nrm) : vec3(0.0, 0.0, -1.0);
      vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
      vViewDepth = clamp((-mvPos.z - uDepthNear) / max(1.0, uDepthRange), 0.0, 1.0);
      gl_Position = projectionMatrix * mvPos;
    }
  `;

  const HERO_CRYSTAL_BACKFACE_FRAG = `
    varying vec3 vViewNormal;
    varying float vViewDepth;

    void main() {
      float nLen = length(vViewNormal);
      vec3 N = nLen > 1e-5 ? vViewNormal / nLen : vec3(0.0, 0.0, -1.0);
      gl_FragColor = vec4(N.xy * 0.5 + 0.5, vViewDepth, 1.0);
    }
  `;

  const crystalBackfaceMat = new THREE.ShaderMaterial({
    vertexShader: HERO_CRYSTAL_BACKFACE_VERT,
    fragmentShader: HERO_CRYSTAL_BACKFACE_FRAG,
    uniforms: {
      uDepthNear: { value: camZ - 350.0 },
      uDepthRange: { value: 700.0 },
    },
    side: THREE.BackSide,
    transparent: false,
    depthWrite: true,
    depthTest: true,
    toneMapped: false,
  });

  // Dedicated coastal dark-field studio envMap for Hero crystal only (leaves scene.environment untouched for pearls)
  const heroPmrem = new THREE.PMREMGenerator(renderer);
  const heroEnvScene = new THREE.Scene();
  const heroDomeGeo = new THREE.SphereGeometry(24, 48, 32);
  const heroDomeMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    toneMapped: false,
    uniforms: {
      uSkyTop: { value: new THREE.Color(0xf6f4ee) },
      uSkyMid: { value: new THREE.Color(0xdfe8ef) },
      uHorizon: { value: new THREE.Color(0x6f8fa3) },
      uTravertine: { value: new THREE.Color(0xdcd2c2) },
    },
    vertexShader: `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform vec3 uSkyTop;
      uniform vec3 uSkyMid;
      uniform vec3 uHorizon;
      uniform vec3 uTravertine;
      varying vec3 vDir;
      void main() {
        float y = clamp(vDir.y, -1.0, 1.0);
        vec3 upper = mix(uSkyMid, uSkyTop, smoothstep(0.08, 0.72, y));
        float horizonBand = exp(-pow((y + 0.02) / 0.14, 2.0));
        vec3 lower = mix(uHorizon, uTravertine, smoothstep(-0.04, -0.45, y));
        vec3 col = y >= 0.0 ? mix(uHorizon, upper, smoothstep(0.0, 0.18, y)) : lower;
        col = mix(col, uHorizon, horizonBand * 0.65);
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  const heroDomeMesh = new THREE.Mesh(heroDomeGeo, heroDomeMat);
  heroEnvScene.add(heroDomeMesh);

  const heroPanelGeo = new THREE.PlaneGeometry(1, 1);
  const heroPanelMats = [];
  const addStudioPanel = (pos, scale, colorHex, intensity = 1.0) => {
    const mat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(colorHex).multiplyScalar(intensity),
      side: THREE.DoubleSide,
    });
    const mesh = new THREE.Mesh(heroPanelGeo, mat);
    mesh.position.set(pos[0], pos[1], pos[2]);
    mesh.scale.set(scale[0], scale[1], 1);
    mesh.lookAt(0, 0, 0);
    heroEnvScene.add(mesh);
    heroPanelMats.push(mat);
  };

  // High-contrast dark-field negative-fill studio flags (#04060a) at asymmetric oblique angles
  addStudioPanel([-9.5, 1.5, 4.2], [5.8, 15.0], 0x04060a, 1.0);
  addStudioPanel([9.8, -0.8, 3.6], [5.6, 15.5], 0x04060a, 1.0);
  addStudioPanel([-6.8, -5.2, -7.8], [7.2, 12.0], 0x04060a, 1.0);
  addStudioPanel([7.2, 3.8, -7.4], [6.4, 13.0], 0x04060a, 1.0);
  addStudioPanel([0.6, -9.2, -4.6], [11.0, 5.2], 0x04060a, 1.0);

  // Razor-sharp HDR white studio softbox strips placed beside the dark flags
  addStudioPanel([-6.4, 7.6, 5.8], [1.65, 12.5], 0xffffff, 9.5);
  addStudioPanel([6.8, 7.2, 5.4], [1.55, 12.0], 0xffffff, 8.8);
  addStudioPanel([0.2, 11.4, 1.8], [13.5, 1.45], 0xffffff, 11.5);
  addStudioPanel([-4.2, -6.8, 8.2], [2.1, 7.8], 0xffffff, 6.5);

  const heroEnvRT = heroPmrem.fromScene(heroEnvScene, 0.0);
  const heroCrystalEnvMap = heroEnvRT.texture;
  heroDomeGeo.dispose();
  heroDomeMat.dispose();
  heroPanelGeo.dispose();
  heroPanelMats.forEach((m) => m.dispose());
  heroPmrem.dispose();

  const heroCrystalUniforms = {
    uHeroRefractionMap: { value: refractionRT.texture },
    uBackfaceMap: { value: backfaceRT.texture },
    uHeroResolution: { value: new THREE.Vector2(1, 1) },
    uDepthNear: { value: camZ - 350.0 },
    uDepthRange: { value: 700.0 },
    uThicknessScale: { value: 5.8 },
    uRefractStrength: { value: 0.088 },
    uDispersionSpread: { value: 0.11 },
  };

  const crystalGlassMat = new THREE.MeshPhysicalMaterial({
    color: 0xffffff,
    metalness: 0.0,
    roughness: 0.02,
    transmission: 1.0,
    ior: 1.50,
    thickness: 1.85,
    dispersion: 5.5,
    clearcoat: 1.0,
    clearcoatRoughness: 0.02,
    specularIntensity: 1.0,
    specularColor: new THREE.Color(0xffffff),
    attenuationColor: new THREE.Color(0xf4f8fc),
    attenuationDistance: 4.5,
    envMap: heroCrystalEnvMap,
    envMapIntensity: 1.55,
    side: THREE.FrontSide,
    transparent: true,
    depthWrite: true,
    depthTest: true,
    opacity: 1.0,
  });
  crystalGlassMat.customProgramCacheKey = () => 'hero-optical-crystal-v1';
  crystalGlassMat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, heroCrystalUniforms);

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <transmission_pars_fragment>',
        `#include <transmission_pars_fragment>
        uniform sampler2D uHeroRefractionMap;
        uniform sampler2D uBackfaceMap;
        uniform vec2 uHeroResolution;
        uniform float uDepthNear;
        uniform float uDepthRange;
        uniform float uThicknessScale;
        uniform float uRefractStrength;
        uniform float uDispersionSpread;

        vec3 heroSpectralWeight(int idx) {
          if (idx == 0) return vec3(0.31803, 0.02796, 0.00006);
          if (idx == 1) return vec3(0.38129, 0.15669, 0.00261);
          if (idx == 2) return vec3(0.18455, 0.35447, 0.03886);
          if (idx == 3) return vec3(0.03626, 0.32373, 0.21273);
          if (idx == 4) return vec3(0.02670, 0.11937, 0.42838);
          return               vec3(0.05317, 0.01777, 0.31735);
        }

        vec3 heroPrismPalette(float x) {
          float p = fract(x);
          vec3 amber  = vec3(1.00, 0.58, 0.14);
          vec3 gold   = vec3(1.00, 0.88, 0.30);
          vec3 cyan   = vec3(0.12, 0.90, 0.96);
          vec3 cobalt = vec3(0.22, 0.36, 1.00);
          vec3 mag    = vec3(0.84, 0.24, 0.90);
          if (p < 0.24) return mix(amber, gold, p / 0.24);
          if (p < 0.48) return mix(gold, cyan, (p - 0.24) / 0.24);
          if (p < 0.74) return mix(cyan, cobalt, (p - 0.48) / 0.26);
          if (p < 0.90) return mix(cobalt, mag, (p - 0.74) / 0.16);
          return mix(mag, amber, (p - 0.90) / 0.10);
        }`
      )
      .replace(
        '#include <transmission_fragment>',
        `vec3 heroTransmittedClean = vec3(0.0);
        #ifdef USE_TRANSMISSION
          material.transmission = transmission;
          material.transmissionAlpha = 1.0;
          material.thickness = thickness;
          material.attenuationDistance = attenuationDistance;
          material.attenuationColor = attenuationColor;

          vec3 heroN = normalize(normal);
          vec3 heroV = normalize(vViewPosition);
          float heroAbsNdotV = abs(dot(heroN, heroV));
          vec2 heroScreenUV = gl_FragCoord.xy / max(uHeroResolution, vec2(1.0));
          vec2 heroAspectFix = vec2(uHeroResolution.y / max(1.0, uHeroResolution.x), 1.0);

          vec4 heroBackSample = texture2D(uBackfaceMap, clamp(heroScreenUV, 0.001, 0.999));
          float heroHasBack = smoothstep(0.05, 0.75, heroBackSample.a);
          vec2 heroBackNxy = heroBackSample.rg * 2.0 - 1.0;
          float heroBackNz = -sqrt(max(0.0, 1.0 - dot(heroBackNxy, heroBackNxy)));
          vec3 heroNBack = normalize(vec3(heroBackNxy, heroBackNz));
          float heroFrontDepth = clamp((vViewPosition.z - uDepthNear) / max(1.0, uDepthRange), 0.0, 1.0);
          float heroT = heroHasBack * clamp((heroBackSample.b - heroFrontDepth) * uThicknessScale, 0.0, 1.0);

          float heroRidgeCurv = clamp(length(fwidth(heroN)) * 2.4, 0.0, 1.0);
          float heroWallDiv = heroHasBack * smoothstep(0.08, 0.55, 1.0 - max(0.0, dot(heroN, -heroNBack)));
          float heroBevelMask = clamp(max(heroRidgeCurv, heroWallDiv), 0.0, 1.0);
          float heroGrazing = pow(1.0 - heroAbsNdotV, 2.0);

          vec3 heroNRefract = normalize(mix(heroN, -heroNBack, 0.42 * heroHasBack));
          float heroBaseShift = uRefractStrength * (0.28 + 1.25 * heroBevelMask + 0.55 * heroGrazing) * (0.32 + 0.88 * heroT);
          float heroDispWeight = clamp(heroBevelMask * (0.45 + 0.55 * heroT) + heroGrazing * (0.35 + 0.65 * heroT), 0.0, 1.4);
          float heroDispVal = 5.5;
          #ifdef USE_DISPERSION
            heroDispVal = material.dispersion;
          #endif
          float heroDispScale = heroDispVal * uDispersionSpread * heroDispWeight;

          vec3 heroRefractCol = vec3(0.0);
          float heroRefractAlpha = 0.0;
          for (int i = 0; i < 6; i++) {
            float tBand = float(i) / 5.0;
            float bandShift = heroBaseShift * (1.0 + (tBand - 0.5) * heroDispScale);
            vec2 tapUV = clamp(heroScreenUV - heroNRefract.xy * bandShift * heroAspectFix, 0.002, 0.998);
            vec4 texTap = texture2D(uHeroRefractionMap, tapUV);
            heroRefractCol += texTap.rgb * heroSpectralWeight(i);
            heroRefractAlpha += texTap.a;
          }
          heroRefractAlpha /= 6.0;

          float heroOpticalDepth = max(0.04, heroT * material.thickness);
          vec3 heroTransmittance = material.diffuseColor * volumeAttenuation(heroOpticalDepth, material.attenuationColor, material.attenuationDistance);
          vec3 heroAttenColor = heroTransmittance * heroRefractCol;

          vec3 pos = vWorldPosition;
          vec3 v = normalize(cameraPosition - pos);
          vec3 n = inverseTransformDirection(normal, viewMatrix);
          vec3 heroF = EnvironmentBRDF(n, v, material.specularColor, material.specularF90, material.roughness);
          float heroTransFactor = (heroTransmittance.r + heroTransmittance.g + heroTransmittance.b) / 3.0;

          vec4 transmitted = vec4((1.0 - heroF) * heroAttenColor, 1.0 - (1.0 - heroRefractAlpha) * heroTransFactor);
          material.transmissionAlpha = mix(material.transmissionAlpha, transmitted.a, material.transmission);
          heroTransmittedClean = transmitted.rgb * material.transmission;

          // High-contrast ink-dark internal reflection bands strictly on thick sidewalls & spiral bevels
          vec3 heroR = reflect(-heroV, heroN);
          float heroDarkEdge = heroBevelMask * smoothstep(0.06, 0.56, 1.0 - heroAbsNdotV);
          float heroFlagBand = smoothstep(0.28, 0.72, abs(heroR.x)) * (0.40 + 0.60 * heroT);
          heroTransmittedClean = mix(heroTransmittedClean, vec3(0.015, 0.022, 0.038), heroDarkEdge * heroFlagBand * 0.78);
          totalDiffuse = mix(totalDiffuse, heroTransmittedClean, material.transmission);

          // Grazing-angle spectral caustic highlight strictly on thick beveled edges & curved sidewalls
          float heroCausticMask = heroBevelMask * pow(1.0 - heroAbsNdotV, 1.65) * smoothstep(0.14, 0.80, heroT);
          float heroPhase = dot(heroR, normalize(vec3(-0.45, 0.68, 0.58))) * 0.52
            + atan(heroNRefract.y, heroNRefract.x) * 0.36
            + (heroNRefract.x * 0.90 - heroNRefract.y * 0.75) * 0.80
            + heroT * 0.70;
          float heroFlare = smoothstep(0.12, 0.90, 0.5 + 0.5 * sin(heroPhase * 12.56637 + 0.4));
          vec3 heroCausticHue = heroPrismPalette(heroPhase);
          totalSpecular += heroCausticHue * (heroCausticMask * (0.28 + 0.52 * heroFlare) * 0.52);
        #endif`
      )
      .replace(
        '#include <tonemapping_fragment>',
        `#ifdef USE_CLEARCOAT
          vec3 heroClearKeep = vec3( 1.0 ) - material.clearcoat * Fcc;
        #else
          vec3 heroClearKeep = vec3( 1.0 );
        #endif
        vec3 heroKeepRefract = heroTransmittedClean * heroClearKeep;
        vec3 heroReflLight = max(gl_FragColor.rgb - heroKeepRefract, vec3(0.0));
        #if defined( TONE_MAPPING )
          heroReflLight = ACESFilmicToneMapping( heroReflLight );
        #endif
        gl_FragColor.rgb = heroKeepRefract + heroReflLight;`
      );
  };

  const crystalMeshes = [];

  const crystalLoader = new GLTFLoader();
  crystalLoader.load(
    'assets/sense-crystal.glb',
    (gltf) => {
      if (disposed) {
        disposeObjectResources(gltf.scene);
        return;
      }
      const crystalRoot = gltf.scene;
      crystalRoot.traverse((obj) => {
        if (!obj.isMesh) return;
        if (obj.geometry && !obj.geometry.attributes.normal) {
          obj.geometry.computeVertexNormals();
        }
        const prevMats = Array.isArray(obj.material) ? obj.material : [obj.material];
        for (const m of prevMats) {
          if (!m) continue;
          for (const key of ['map', 'metalnessMap', 'roughnessMap', 'aoMap']) {
            if (m[key] && m[key].isTexture) {
              m[key].dispose();
              m[key] = null;
            }
          }
          for (const val of Object.values(m)) {
            if (val && val.isTexture) val.dispose();
          }
          m.dispose();
        }
        obj.material = crystalGlassMat;
        obj.frustumCulled = false;
        crystalMeshes.push(obj);
      });

      const crystalPivot = new THREE.Group();
      crystalPivot.add(crystalRoot);
      crystalPivot.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(crystalPivot);
      const center = box.getCenter(new THREE.Vector3());
      const sphere = box.getBoundingSphere(new THREE.Sphere());
      const rad = sphere.radius || 1;
      const normScale = 1.05 / rad;
      crystalPivot.scale.setScalar(normScale);
      crystalPivot.position.copy(center).multiplyScalar(-normScale);
      crystalMesh.add(crystalPivot);

      crystalCenter.set(0, 0, 0);
      crystalLoaded = true;
    },
    undefined,
    (err) => {
      console.warn('Failed to load assets/sense-crystal.glb:', err);
    }
  );

  // 10 natural pearls orbiting around the center sense-crystal.glb logo
  const pearlOrbitGroup = new THREE.Group();
  pearlOrbitGroup.visible = false;
  const pearlRingGroup = new THREE.Group();
  pearlOrbitGroup.add(pearlRingGroup);
  scene.add(pearlOrbitGroup);

  const pearlOrbitTilt = new THREE.Euler();
  const pearlDreamTilt = new THREE.Euler();
  const pearlUpAxis = new THREE.Vector3(0, 1, 0);
  const pearlLocalVec = new THREE.Vector3();
  const pearlWorldVec = new THREE.Vector3();
  const pearlScatterVec = new THREE.Vector3();
  const pearlDreamVec = new THREE.Vector3();
  const pearlDnaLocalVec = new THREE.Vector3();
  const pearlDnaOffsetVec = new THREE.Vector3();
  const pearlMergeVec = new THREE.Vector3();
  const dropOffsets = Array.from({ length: 10 }, () => new THREE.Vector3());
  const dropRadii = new Float32Array(10);

  const LIQUID_MERGE_VERT = `
    uniform float uQuadSize;
    varying vec2 vLocalPos;
    void main() {
      vLocalPos = (uv - 0.5) * uQuadSize;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `;

  const LIQUID_MERGE_FRAG = `
    uniform float uTime;
    uniform float uMerge;
    uniform float uOpacity;
    uniform vec2 uBtnSize;
    uniform float uQuadSize;
    uniform vec3 uDropPos[10];
    uniform float uDropRadius[10];
    varying vec2 vLocalPos;

    float sminPoly(float a, float b, float k) {
      float h = clamp(0.5 + 0.5 * (b - a) / max(k, 0.001), 0.0, 1.0);
      return mix(b, a, h) - k * h * (1.0 - h);
    }

    float sceneSDF(vec3 p) {
      float coreAppear = smoothstep(0.20, 0.46, uMerge);
      float pillStretch = smoothstep(0.40, 0.84, uMerge);
      float settleEnv = exp(-max(0.0, uMerge - 0.72) * 8.0) * smoothstep(0.55, 0.82, uMerge);
      float settleWave = sin(uTime * 3.0 + p.x * 0.045) * 1.4 * settleEnv;

      float d = 1000.0;
      if (coreAppear > 0.005) {
        float pillH = mix(uBtnSize.y * 1.16, uBtnSize.y, pillStretch) * coreAppear;
        float pillW = mix(pillH, uBtnSize.x, pillStretch);
        float rCorner = max(1.0, pillH * 0.5);
        float halfW = max(0.0, pillW * 0.5 - rCorner);
        float depthZ = mix(rCorner * 0.92, rCorner * 0.52, pillStretch);

        vec2 qxy = vec2(max(abs(p.x) - halfW, 0.0), p.y);
        float d2d = length(qxy) - rCorner;
        float bevel = min(rCorner * 0.30, depthZ * 0.48);
        vec2 dPill = vec2(d2d, abs(p.z) - depthZ * 0.55);
        d = length(max(dPill + bevel, 0.0)) + min(max(dPill.x, dPill.y), 0.0) - bevel + settleWave * 0.45;
      }

      float kBridge = mix(14.0, 38.0, smoothstep(0.12, 0.62, uMerge)) * (1.0 - 0.74 * smoothstep(0.68, 0.92, uMerge));
      for (int i = 0; i < 10; i++) {
        float r = uDropRadius[i];
        if (r > 0.25) {
          float dDrop = length(p - uDropPos[i]) - r;
          d = sminPoly(d, dDrop, kBridge);
        }
      }
      return d;
    }

    vec3 calcNormal(vec3 p) {
      const vec2 e = vec2(1.15, -1.15);
      return normalize(
        e.xyy * sceneSDF(p + e.xyy) +
        e.yyx * sceneSDF(p + e.yyx) +
        e.yxy * sceneSDF(p + e.yxy) +
        e.xxx * sceneSDF(p + e.xxx)
      );
    }

    void main() {
      if (uOpacity <= 0.002 || uMerge <= 0.01) discard;
      float edgeFade = 1.0 - smoothstep(uQuadSize * 0.44, uQuadSize * 0.495, max(abs(vLocalPos.x), abs(vLocalPos.y)));
      if (edgeFade <= 0.002) discard;

      vec3 ro = vec3(vLocalPos, 110.0);
      vec3 rd = normalize(vec3(vLocalPos * 0.00055, -1.0));
      float t = 0.0;
      float d = 1000.0;
      float minDist = 1000.0;
      bool hit = false;

      for (int stepIdx = 0; stepIdx < 32; stepIdx++) {
        vec3 p = ro + rd * t;
        d = sceneSDF(p);
        minDist = min(minDist, d);
        if (d < 0.35) {
          hit = true;
          break;
        }
        t += max(d * 0.85, 1.2);
        if (t > 220.0) break;
      }

      if (!hit) {
        // Soft exterior luminous aura around viscous liquid glass
        float aura = exp(-max(minDist, 0.0) * 0.075) * 0.14 * uOpacity * edgeFade;
        if (aura <= 0.003) discard;
        gl_FragColor = vec4(vec3(0.68, 0.84, 1.0) * aura, aura);
        return;
      }

      vec3 hitPos = ro + rd * t;
      vec3 n = calcNormal(hitPos);
      vec3 v = normalize(-rd);
      float ndv = clamp(dot(n, v), 0.0, 1.0);
      float fresnel = pow(1.0 - ndv, 3.2);
      float rimEdge = smoothstep(0.0, 0.56, 1.0 - ndv);

      vec3 l1 = normalize(vec3(-0.55, 0.72, 0.65));
      vec3 h1 = normalize(l1 + v);
      float spec1 = pow(max(dot(n, h1), 0.0), 72.0) * 1.15 + pow(max(dot(n, h1), 0.0), 18.0) * 0.22;

      vec3 l2 = normalize(vec3(0.45, -0.78, 0.52));
      vec3 h2 = normalize(l2 + v);
      float spec2 = pow(max(dot(n, h2), 0.0), 32.0) * 0.55;

      float dispPhase = (1.0 - ndv) * 4.5 + n.x * 1.8 - n.y * 1.4 + uTime * 0.6;
      vec3 prism = 0.5 + 0.5 * cos(dispPhase + vec3(0.0, 2.094, 4.188));
      float neckFactor = clamp(1.0 - abs(n.z), 0.0, 1.0);

      vec3 col = mix(vec3(0.07, 0.08, 0.11), vec3(0.84, 0.92, 1.0), rimEdge * 0.42);
      col += vec3(0.94, 0.98, 1.0) * fresnel * 0.88;
      col += vec3(1.0) * spec1;
      col += vec3(0.78, 0.90, 1.0) * spec2;
      col += prism * (fresnel * 0.28 + neckFactor * 0.14) * (1.0 - 0.35 * smoothstep(0.82, 0.96, uMerge));
      col += vec3(0.98, 0.99, 1.0) * smoothstep(0.35, 0.92, n.y) * fresnel * 0.52;

      float glassAlpha = clamp(0.045 + fresnel * 0.72 + spec1 * 0.55 + spec2 * 0.22, 0.0, 0.92);
      float alpha = glassAlpha * uOpacity * edgeFade * smoothstep(0.01, 0.14, uMerge);
      gl_FragColor = vec4(col * alpha, alpha);
    }
  `;

  const liquidMergeGeo = new THREE.PlaneGeometry(1, 1);
  const liquidMergeMat = new THREE.ShaderMaterial({
    vertexShader: LIQUID_MERGE_VERT,
    fragmentShader: LIQUID_MERGE_FRAG,
    uniforms: {
      uTime: { value: 0 },
      uMerge: { value: 0 },
      uOpacity: { value: 0 },
      uBtnSize: { value: new THREE.Vector2(210, 58) },
      uQuadSize: { value: 460 },
      uDropPos: { value: dropOffsets },
      uDropRadius: { value: dropRadii },
    },
    transparent: true,
    depthWrite: false,
    depthTest: false,
    toneMapped: false,
    premultipliedAlpha: true,
  });
  const liquidMergeMesh = new THREE.Mesh(liquidMergeGeo, liquidMergeMat);
  liquidMergeMesh.visible = false;
  liquidMergeMesh.frustumCulled = false;
  liquidMergeMesh.renderOrder = 4;
  pearlOrbitGroup.add(liquidMergeMesh);

  // Phase B (Selected Works) 3D scatter slots:
  // 4 far/small (-Z), 3 mid-ground/medium, 3 foreground/large framing corners away from center text
  const WORK_SCATTER_SLOTS = [
    { nx: 0.11, ny: 0.24, mx: 0.16, my: 0.20, z: 210, sizeMul: 2.05, hoverAmp: 0.014, hoverSpeed: 0.72, spinSpeed: 0.28, phase: 0.4 },
    { nx: 0.63, ny: 0.84, mx: 0.66, my: 0.84, z: -20, sizeMul: 1.25, hoverAmp: 0.017, hoverSpeed: 0.86, spinSpeed: 0.36, phase: 1.3 },
    { nx: 0.34, ny: 0.20, mx: 0.36, my: 0.16, z: -480, sizeMul: 0.68, hoverAmp: 0.012, hoverSpeed: 0.64, spinSpeed: 0.25, phase: 2.2 },
    { nx: 0.68, ny: 0.28, mx: 0.70, my: 0.27, z: -90, sizeMul: 1.18, hoverAmp: 0.016, hoverSpeed: 0.94, spinSpeed: 0.33, phase: 3.1 },
    { nx: 0.89, ny: 0.82, mx: 0.84, my: 0.82, z: 250, sizeMul: 2.20, hoverAmp: 0.015, hoverSpeed: 0.68, spinSpeed: 0.26, phase: 4.0 },
    { nx: 0.43, ny: 0.62, mx: 0.44, my: 0.56, z: -560, sizeMul: 0.62, hoverAmp: 0.011, hoverSpeed: 0.58, spinSpeed: 0.22, phase: 4.9 },
    { nx: 0.08, ny: 0.56, mx: 0.12, my: 0.50, z: 10, sizeMul: 1.32, hoverAmp: 0.018, hoverSpeed: 0.82, spinSpeed: 0.40, phase: 5.6 },
    { nx: 0.77, ny: 0.53, mx: 0.78, my: 0.48, z: -430, sizeMul: 0.74, hoverAmp: 0.013, hoverSpeed: 0.76, spinSpeed: 0.31, phase: 0.9 },
    { nx: 0.26, ny: 0.86, mx: 0.25, my: 0.86, z: -520, sizeMul: 0.65, hoverAmp: 0.012, hoverSpeed: 0.61, spinSpeed: 0.24, phase: 1.9 },
    { nx: 0.87, ny: 0.19, mx: 0.84, my: 0.18, z: 280, sizeMul: 2.35, hoverAmp: 0.015, hoverSpeed: 0.79, spinSpeed: 0.30, phase: 2.8 },
  ];

  const pearlEntries = [];

  {
    // Per-pearl dual-tone orient, core contrast, and subsurface inner-glow tuning
    const PEARL_LOOKS = [
      // pearl-01: magenta-pink + electric cyan-teal orient, deep dark-plum core contrast
      { orientA: 0xff3ea5, orientB: 0x18e8ff, coreColor: 0x2a1038, innerGlow: 0x5c1f6e, coreStrength: 0.45, glowStrength: 0.08, orientStrength: 0.44, orientSpread: 2.4 },
      // pearl-02: emerald-teal + isolated rose-magenta orient, dark charcoal-green core
      { orientA: 0x18d8a0, orientB: 0xf45ca8, coreColor: 0x0e1a15, innerGlow: 0x174436, coreStrength: 0.50, glowStrength: 0.06, orientStrength: 0.42, orientSpread: 3.4 },
      // pearl-03: milky inner glow + icy-blue/violet-pink orient
      { orientA: 0xaad8ff, orientB: 0xe6a8f5, coreColor: 0xb89ec0, innerGlow: 0xf5ecff, coreStrength: 0.12, glowStrength: 0.24, orientStrength: 0.30, orientSpread: 2.0 },
      // pearl-04: warm champagne-gold crown sheen + lilac-pink midtone
      { orientA: 0xf6d8a6, orientB: 0xe59ec8, coreColor: 0x8d5f68, innerGlow: 0xdca5ae, coreStrength: 0.22, glowStrength: 0.15, orientStrength: 0.32, orientSpread: 2.2 },
      // pearl-05: strong creamy porcelain inner glow + soft rose-pink halo
      { orientA: 0xffd7c2, orientB: 0xf7a4b8, coreColor: 0xc78b73, innerGlow: 0xfff0e4, coreStrength: 0.08, glowStrength: 0.30, orientStrength: 0.26, orientSpread: 1.9 },
      // pearl-06: crisp steel-silver sheen + subtle localized violet/cyan/mint orient flare
      { orientA: 0xc2b8ff, orientB: 0x8ef5e0, coreColor: 0x767c86, innerGlow: 0xd6dde8, coreStrength: 0.24, glowStrength: 0.12, orientStrength: 0.30, orientSpread: 3.8 },
      // pearl-07: velvety olive-bronze core + prominent rose-pink/lavender overtone bands
      { orientA: 0xf294bd, orientB: 0xc5a2f5, coreColor: 0x454a2e, innerGlow: 0x6f744c, coreStrength: 0.38, glowStrength: 0.10, orientStrength: 0.42, orientSpread: 2.6 },
      // pearl-08: radiant warm butter-gold sheen + deep caramel-amber core
      { orientA: 0xffe082, orientB: 0xffb84d, coreColor: 0x7c4a0a, innerGlow: 0xd48b20, coreStrength: 0.42, glowStrength: 0.14, orientStrength: 0.30, orientSpread: 2.0 },
      // pearl-09: creamy ivory highlights + delicate rose-pink and pale-mint orient
      { orientA: 0xffc6d9, orientB: 0xbef5dc, coreColor: 0xab8654, innerGlow: 0xfef4e4, coreStrength: 0.18, glowStrength: 0.20, orientStrength: 0.28, orientSpread: 2.2 },
      // pearl-10: ethereal translucent white inner glow + icy-blue, rose-pink, and faint mint orient
      { orientA: 0xbce6ff, orientB: 0xffcde2, coreColor: 0xd8d6d4, innerGlow: 0xffffff, coreStrength: 0.06, glowStrength: 0.32, orientStrength: 0.34, orientSpread: 2.1 },
    ];

    const applyPearlLook = (m, look, num, envMapTex) => {
      m.envMap = envMapTex;
      m.envMapIntensity = 1.85;
      m.customProgramCacheKey = () => `pearl-orient-${num}`;
      m.onBeforeCompile = (shader) => {
        shader.uniforms.uOrientA = { value: new THREE.Color(look.orientA) };
        shader.uniforms.uOrientB = { value: new THREE.Color(look.orientB) };
        shader.uniforms.uCoreColor = { value: new THREE.Color(look.coreColor) };
        shader.uniforms.uInnerGlow = { value: new THREE.Color(look.innerGlow) };
        shader.uniforms.uPearlParams = {
          value: new THREE.Vector4(
            look.coreStrength,
            look.glowStrength,
            look.orientStrength,
            look.orientSpread
          ),
        };

        shader.fragmentShader = shader.fragmentShader
          .replace(
            '#include <common>',
            `#include <common>
            uniform vec3 uOrientA;
            uniform vec3 uOrientB;
            uniform vec3 uCoreColor;
            uniform vec3 uInnerGlow;
            uniform vec4 uPearlParams;`
          )
          .replace(
            '#include <opaque_fragment>',
            `{
              vec3 pN = normalize(normal);
              vec3 pV = normalize(geometryViewDir);
              float pNdotV = clamp(dot(pN, pV), 0.0, 1.0);
              float pCore = pow(pNdotV, 1.8);
              float pRim = pow(1.0 - pNdotV, 2.5);
              float pMid = smoothstep(0.10, 0.52, pNdotV) * (1.0 - smoothstep(0.52, 0.90, pNdotV));
              float pBandPhase = clamp(0.5 + 0.5 * sin(pN.x * uPearlParams.w + pN.y * 2.2 - pNdotV * 3.14159), 0.0, 1.0);
              vec3 pOrient = mix(uOrientA, uOrientB, pBandPhase);
              float pWrap = smoothstep(-0.35, 0.85, dot(pN, normalize(vec3(0.42, 0.58, 0.70))));
              outgoingLight = mix(outgoingLight, outgoingLight * uCoreColor, pCore * uPearlParams.x);
              outgoingLight += uInnerGlow * uPearlParams.y * (0.35 + 0.65 * pWrap) * (0.45 + 0.55 * pCore);
              outgoingLight += pOrient * uPearlParams.z * (pRim * 0.72 + pMid * 0.55);
            }
            #include <opaque_fragment>`
          );
      };
      m.needsUpdate = true;
    };

    const pearlLoader = new GLTFLoader();
    for (let i = 0; i < 10; i++) {
      const num = String(i + 1).padStart(2, '0');
      const angle = (i / 10) * Math.PI * 2;
      const look = PEARL_LOOKS[i];
      pearlLoader.load(
        `assets/pearls/pearl-${num}.glb`,
        (gltf) => {
          if (disposed) {
            disposeObjectResources(gltf.scene);
            return;
          }
          const pearlRoot = gltf.scene;
          pearlRoot.visible = false;
          pearlRoot.scale.setScalar(0);
          pearlRoot.traverse((obj) => {
            if (!obj.isMesh || !obj.material) return;
            const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
            for (const m of mats) applyPearlLook(m, look, num, envRT.texture);
          });
          pearlRingGroup.add(pearlRoot);

          if (i === 0) {
            const fgClone = pearlRoot.clone(true);
            fgClone.visible = false;
            fgClone.scale.setScalar(0);
            fgClone.traverse((obj) => {
              if (!obj.isMesh) return;
              if (obj.geometry) obj.geometry = obj.geometry.clone();
              if (!obj.material) return;
              if (Array.isArray(obj.material)) {
                obj.material = obj.material.map((m) => {
                  const cm = m.clone();
                  applyPearlLook(cm, look, num, fgEnvRT.texture);
                  return cm;
                });
              } else {
                const cm = obj.material.clone();
                applyPearlLook(cm, look, num, fgEnvRT.texture);
                obj.material = cm;
              }
            });
            fgScene.add(fgClone);
            fgPearlRoot = fgClone;
          }

          pearlEntries.push({
            index: i,
            root: pearlRoot,
            angle,
            spinSpeed: 0.50 + (i % 3) * 0.095,
            phase: i * 0.63,
          });
        },
        undefined,
        (err) => {
          console.warn(`Failed to load assets/pearls/pearl-${num}.glb:`, err);
        }
      );
    }
  }

  // Emblem tracking orientation inside crystal
  const emblemDirs = [
    new THREE.Vector3(0.42, 0.46, 1).normalize(),
    new THREE.Vector3(-0.42, 0.46, 1).normalize(),
    new THREE.Vector3(0.3, 0.54, 1).normalize(),
  ];
  const mainMk = { n: new THREE.Vector3(0, 0, 1), u: new THREE.Vector3(0, 1, 0), t: -1, m: 0 };
  const tmpQ = new THREE.Quaternion();
  const tmpV1 = new THREE.Vector3();
  const tmpV2 = new THREE.Vector3();
  const tmpV3 = new THREE.Vector3();
  const updateMk = (mk, q, tau = 0.8, ref = new THREE.Vector3(0.4, 0.46, 1).normalize()) => {
    const now = performance.now() / 1000;
    tmpQ.copy(q).invert();
    tmpV1.copy(ref).applyQuaternion(tmpQ);
    tmpV2.set(0, 1, 0).applyQuaternion(tmpQ);
    if (mk.t < 0 || now - mk.t > 0.25) {
      mk.n.copy(tmpV1);
      mk.u.copy(tmpV2);
    } else {
      const k = 1 - Math.exp(-Math.max(0, Math.min(0.1, now - mk.t)) / tau);
      const d = mk.n.distanceTo(tmpV1) + mk.u.distanceTo(tmpV2) * 0.5;
      mk.m = (mk.m ?? 0) + (Math.min(1, d * 3.5) - (mk.m ?? 0)) * Math.min(1, k * 4);
      mk.n.lerp(tmpV1, k).normalize();
      mk.u.lerp(tmpV2, k).normalize();
    }
    mk.t = now;
  };

  const memSwap = { a: -1, b: -1, mix: 0 };
  const memAlpha = { a: 0, ia: -2 };
  const swapState = { at: -9, psi: 0, psi0: 0, F: Math.PI, over: false, edge: 1.3, fv: 0 };
  const swapCurve = (t) => (t < 0.4 ? (Math.PI / 2) * (t / 0.4) ** 2 : Math.PI / 2 + (Math.PI / 2) * (1 - (1 - (t - 0.4) / 0.6) ** 3));

  crystalMesh.onBeforeRender = (_r, _s, _c, _g, mat) => {
    if (mat !== crystalMat) return;
    const u = mat.uniforms;
    const dt = performance.now() / 1000 - swapState.at;
    updateMk(mainMk, crystalMesh.quaternion, dt < 1.2 ? 0.02 : 0.02 + 0.78 * smoothstep(1.2, 3, dt));
    u.uMkU.value.copy(mainMk.u);
    const right = tmpV3.crossVectors(mainMk.u, mainMk.n).normalize();
    u.uMkC.value.copy(crystalCenter).addScaledVector(mainMk.u, -0.08).addScaledVector(right, 0.035);
    const camFront = new THREE.Vector3(0, 0, 1).applyQuaternion(tmpQ.copy(crystalMesh.quaternion).invert());
    swapState.edge = Math.atan2(mainMk.n.dot(camFront), -right.dot(camFront));
    u.uMkN.value.copy(mainMk.n).multiplyScalar(Math.cos(swapState.psi)).addScaledVector(right, Math.sin(swapState.psi));
    u.uMkS.value = 0.65;
    u.uMkM.value = Math.max(mainMk.m ?? 0, 0.55 * clamp(swapState.fv / 6.5));
    u.uSeam.value = seamState.seam;
    u.uHealR.value = seamState.healR;
    u.uMask.value = 0;
    u.uDockF.value = 1;
    u.uOwn.value = 0;
    u.uPiece.value = 0;
    u.uTirK.value = seamState.tir;
    u.tBackN.value = backTarget.texture;
    mat.polygonOffset = false;
    mat.blending = THREE.NormalBlending;
    mat.uniformsNeedUpdate = true;
  };

  // Fractured pieces
  const pieces = [];
  const pieceMats = [];
  const getPieceMat = (idx) => pieceMats.find((p) => p.pi === idx)?.m || crystalMat;
  const setPieceFade = (idx, fade) => {
    const found = pieceMats.find((p) => p.pi === idx);
    if (found && found.m.uniforms.uFade.value !== fade) {
      found.m.uniforms.uFade.value = fade;
      found.m.uniformsNeedUpdate = true;
    }
  };

  const seamState = { seam: 0, healR: 0, tir: 1 };
  const calcRmax = (geo) => {
    const arr = geo?.attributes?.position?.array;
    if (!arr) return 0.5;
    let m = 0;
    for (let i = 0; i + 2 < arr.length; i += 3) m = Math.max(m, arr[i] * arr[i] + arr[i + 1] * arr[i + 1] + arr[i + 2] * arr[i + 2]);
    return Math.sqrt(m) || 0.5;
  };

  let piecesReady = false;
  let activeVariant = 0;
  const variants = [];

  const subCache = new Map();
  const subShards = [];
  let subOwner = -1;
  let subBuilt = false;
  let subPending = false;
  let subJoin = 0;
  let subDockF = 1;
  let subReleaseAt = 0;
  let subHealAt = 0;
  let subHealTarget = null;

  const ensureSubMeshes = () => {
    if (subShards.length || !pieces.length) return;
    for (let i = 0; i <= 5; i++) {
      const m = new THREE.Mesh(pieces[0].mesh.geometry, crystalMat);
      m.frustumCulled = false;
      m.matrixAutoUpdate = false;
      m.visible = false;
      m.onBeforeRender = (_r, _s, _c, _g, mat) => {
        const u = mat?.uniforms;
        if (!u) return;
        const rndK = subOwner >= 0 && pieces[subOwner] ? pieces[subOwner].rkS ?? 1 : 1;
        if (mat === backNormalMat) {
          u.uJoin.value = subJoin;
          u.uRnd.value = rndK;
          u.uOwn.value = subOwner >= 0 && pieces[subOwner] ? pieces[subOwner].sep ?? 1 : 1;
          mat.uniformsNeedUpdate = true;
          return;
        }
        if (u.uDockF) {
          u.uJoin && (u.uJoin.value = subJoin);
          u.uRnd && (u.uRnd.value = rndK);
          u.uOwn && subOwner >= 0 && pieces[subOwner] && (u.uOwn.value = pieces[subOwner].sep ?? 1);
          if (u.uMkC) {
            u.uGo && (u.uGo.value = 0);
            u.uMkC.value.set(999, 999, 999);
          }
          const isDock = subDockF < 1;
          u.uDockF.value = subDockF;
          u.tBackN.value = isDock ? dockBackTarget.texture : backTarget.texture;
          mat.polygonOffset = isDock;
          mat.polygonOffsetFactor = -1;
          mat.polygonOffsetUnits = -4;
          mat.uniformsNeedUpdate = true;
        }
      };
      scene.add(m);
      subShards.push({
        mesh: m,
        c: new THREE.Vector3(),
        pos: new THREE.Vector3(),
        vel: new THREE.Vector3(),
        q: new THREE.Quaternion(),
        w: new THREE.Vector3(),
        s: 0,
        rad: 0.5,
        on: false,
        rel: false,
        rp: new THREE.Vector3(),
        rv: new THREE.Vector3(),
        rq: new THREE.Quaternion(),
        rs: 1,
      });
    }
  };

  const getSubPieces = (pieceIdx) => {
    const v = variants[activeVariant];
    const p = pieces[pieceIdx];
    if (!v || !p) return null;
    const key = `${activeVariant}:${pieceIdx}`;
    let entry = subCache.get(key);
    if (!entry) {
      entry = { sub: buildSubSeeds(field, v.seeds, pieceIdx, 6, activeVariant * 31 + pieceIdx + 1), cells: [] };
      subCache.set(key, entry);
    }
    const cRad = Math.max(0.08, (p.mesh.geometry.boundingSphere?.radius || 0.5) / 0.6);
    for (let i = 0; i < entry.sub.length; i++) {
      if (entry.cells[i]) continue;
      const cell = buildSubPiece(field, isCoarse ? 3 : 4, v.seeds, pieceIdx, entry.sub, i);
      const rMap = p.mesh.geometry.userData?.rndMap;
      if (rMap) applyRoundnessMap(cell.geo, rMap);
      cell.geo.computeBoundingSphere();
      setPieceAttr(cell.geo, [p.c.x, p.c.y, p.c.z], cRad);
      entry.cells[i] = { geo: cell.geo, c: cell.c };
    }
    return entry.cells;
  };

  // Init pieces async so page load is instant
  const initPiecesTimer = setTimeout(() => {
    const built = buildAllPieces(field, isCoarse ? 3 : 4);
    built.seeds.forEach((s, i) => i < 10 && seedPoints[i].set(s[0], s[1], s[2]));
    const maxSize = Math.max(...built.pieces.map((p) => p.size));
    built.pieces.forEach((p, idx) => {
      p.geo.computeBoundingSphere();
      setPieceAttr(p.geo, p.c, Math.max(0.08, p.geo.boundingSphere.radius / 0.6));
      const mesh = new THREE.Mesh(p.geo, crystalMat);
      mesh.frustumCulled = false;
      mesh.matrixAutoUpdate = false;
      mesh.visible = false;
      scene.add(mesh);

      const cVec = new THREE.Vector3(p.c[0], p.c[1], p.c[2]);
      const rnd = Math.abs((Math.sin(idx * 91.7 + 3.1) * 43758.5453) % 1);
      const sz = p.size / maxSize;
      const piece = {
        mesh,
        c: cVec,
        dir: cVec.lengthSq() > 1e-6 ? cVec.clone().normalize() : new THREE.Vector3(0, 1, 0),
        size: sz,
        m: Math.max(0.08, sz * sz * sz),
        rnd,
        ax: new THREE.Vector3(Math.sin(idx * 2.1 + 0.3), Math.cos(idx * 1.3), Math.sin(idx * 0.7 + 1)).normalize(),
        pos: new THREE.Vector3(),
        q: new THREE.Quaternion(),
        s: 1,
        vel: new THREE.Vector3(),
        w: new THREE.Vector3(),
        free: false,
        gone: false,
        s0: 1,
        push: new THREE.Vector3(),
        dpos: new THREE.Vector3(),
        dq: new THREE.Quaternion(),
        ds: 0,
        dz: false,
        ta: 0,
        da: 1,
        tb: 0,
        db: 1,
        act: 0,
        co: new THREE.Vector3(),
        home: false,
      };
      pieces.push(piece);

      mesh.onBeforeRender = (_r, _s, _c, _g, mat) => {
        const u = mat?.uniforms;
        if (!u) return;
        const sep = piece.sep ?? 0;
        if (u.uSeam) {
          u.uSeam.value = seamState.seam * (1 - sep);
          u.uHealR.value = seamState.healR;
          u.uMask.value = 0;
        }
        if (u.uOwn) u.uOwn.value = sep;
        if (u.uMkN) {
          piece.mk ||= { n: new THREE.Vector3(0, 0, 1), u: new THREE.Vector3(0, 1, 0), t: -1, m: 0 };
          const rank = state.pieceOrder.indexOf(pieces.indexOf(piece));
          if (piece.qNow) updateMk(piece.mk, piece.qNow, 0.9, emblemDirs[rank] || emblemDirs[0]);
          u.uMkN.value.copy(mainMk.n).lerp(piece.mk.n, sep).normalize();
          u.uMkU.value.copy(mainMk.u).lerp(piece.mk.u, sep).normalize();
          const radN = Math.max(0.08, (piece.mesh.geometry.boundingSphere?.radius || 0.5) / 0.6);
          u.uMkC.value.copy(crystalCenter).addScaledVector(mainMk.u, -0.08).addScaledVector(tmpV3.crossVectors(mainMk.u, mainMk.n).normalize(), 0.035);
          u.uMkS.value = 0.65 + (0.48 * radN - 0.65) * sep;
          u.uMkM.value = (mainMk.m ?? 0) + ((piece.mk.m ?? 0) - (mainMk.m ?? 0)) * sep;
        }
        const fTarget = Math.max(sep, smoothstep(0.55, 0.9, state.L.split || 0));
        const now = performance.now();
        const dt = piece.rkAt ? Math.min(0.1, (now - piece.rkAt) / 1000) : 1;
        piece.rkAt = now;
        piece.rkS = piece.rkS == null ? fTarget : piece.rkS + (fTarget - piece.rkS) * (1 - Math.exp(-dt * 5));
        if (u.uRnd) u.uRnd.value = piece.rkS;
        if (u.uGo) u.uGo.value = piece.go ?? 0;
        if (u.uPiece) u.uPiece.value = 1;
        if (u.uDockF) u.uDockF.value = piece.dockF ?? 1;
        if (u.tBackN) u.tBackN.value = (piece.dockF ?? 1) < 1 ? dockBackTarget.texture : backTarget.texture;
        if (u.uActive) {
          const pm = pieceMats.find((x) => x.m === mat);
          const act = Math.max(pm ? pm.base : 0, piece.act, clamp(state.L.wAct || 0));
          u.uActive.value = act;
          if (u.uHot) u.uHot.value = clamp(act);
        }
        mat.uniformsNeedUpdate = true;
      };
    });

    piecesReady = true;
    state.pieceOrder = pieces.map((p, i) => [p.size, i]).sort((a, b) => b[0] - a[0]).map((x) => x[1]);
    state.pieceSize = pieces.map((p) => p.size);
    state.pieceRad = pieces.map((p) => p.mesh.geometry.boundingSphere?.radius || 0.5);
    state.pieceRmax = pieces.map((p) => calcRmax(p.mesh.geometry));

    state.pieceOrder.slice(0, 3).forEach((pIdx, rank) => {
      const mat = new THREE.ShaderMaterial({
        uniforms: {
          ...uniforms,
          uMkN: { value: new THREE.Vector3(0, 0, 1) },
          uMkU: { value: new THREE.Vector3(0, 1, 0) },
          uMkC: { value: new THREE.Vector3() },
          uMkS: { value: 0.48 },
          uMkM: { value: 0 },
          uGo: { value: 0 },
          uJoin: { value: 0 },
          uOwn: { value: 0 },
          uRnd: { value: 0 },
          uPiece: { value: 1 },
          uMain: { value: 1 },
          uHot: { value: 0 },
          tMemA: { value: emptyTex },
          tMemB: { value: emptyTex },
          uMemMix: { value: 0 },
          uMemK: { value: 0 },
          uMemS: { value: new THREE.Vector4(0.3, 0.5, 0.3, 0.5) },
          uHasM: { value: new THREE.Vector2(0, 0) },
          tMemC: { value: emptyTex },
          uMemC: { value: 0 },
          uMemSC: { value: new THREE.Vector2(0.5, 0.5) },
          uDockF: { value: 1 },
          uOwnMem: { value: 1 },
          uActive: { value: 0 },
          uFade: { value: 1 },
          uSeam: { value: 0 },
          uHealR: { value: 0 },
          uSeamP: { value: seedPoints },
          uMask: { value: 0 },
          uMiss: { value: Array(10).fill(0) },
          uHovO: { value: new THREE.Vector3() },
          uHovR: { value: 0 },
          uHovK: { value: 0 },
          uHovS: { value: 1 },
        },
        vertexShader: CRYSTAL_VERT,
        fragmentShader: CRYSTAL_FRAG,
        defines: isCoarse ? { COARSE: 1 } : {},
        blending: THREE.CustomBlending,
        blendSrc: THREE.OneFactor,
        blendDst: THREE.OneMinusSrcAlphaFactor,
      });
      pieces[pIdx].mesh.material = mat;
      pieceMats.push({ pi: pIdx, k: rank, m: mat, base: 0 });
    });

    variants.push({ seeds: built.seeds, geos: built.pieces.map((p) => ({ geo: p.geo, c: p.c, size: p.size })), ready: true });
  }, 60);

  // Micro shard chips & star dust
  const chipCount = isCoarse ? 36 : 64;
  const chipGeo = buildParticleCrystal();
  const chipAlpha = new Float32Array(chipCount);
  const chipAlphaAttr = new THREE.InstancedBufferAttribute(chipAlpha, 1);
  chipGeo.setAttribute('aA', chipAlphaAttr);
  const chipUniforms = {
    tBack: { value: backTex },
    uReg: uniforms.uReg,
    uView: uniforms.uView,
    uDpr: uniforms.uDpr,
    uTime: uniforms.uTime,
    uNight: uniforms.uNight,
    uGlow: { value: 0 },
    uHideR: uniforms.uHideR,
    uHideN: uniforms.uHideN,
  };
  const chipMesh = new THREE.InstancedMesh(
    chipGeo,
    new THREE.ShaderMaterial({
      uniforms: chipUniforms,
      vertexShader: SHARD_VERT,
      fragmentShader: SHARD_FRAG,
      transparent: true,
      depthWrite: false,
      premultipliedAlpha: true,
      blending: THREE.CustomBlending,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneMinusSrcAlphaFactor,
      side: THREE.DoubleSide,
    }),
    chipCount
  );
  chipMesh.frustumCulled = false;
  chipMesh.renderOrder = 3;
  scene.add(chipMesh);

  const chips = Array.from({ length: chipCount }, () => ({
    on: false, p: new THREE.Vector3(), v: new THREE.Vector3(), q: new THREE.Quaternion(), w: new THREE.Vector3(), s: 1, life: 0, dur: 1, grav: 0, float: false, fd: 90, kd: 0, si: 0,
  }));
  let chipCursor = 0;

  const dustCount = isCoarse ? 90 : 160;
  const dustPos = new Float32Array(dustCount * 3);
  const dustSz = new Float32Array(dustCount);
  const dustAl = new Float32Array(dustCount);
  const dustPh = new Float32Array(dustCount);
  for (let i = 0; i < dustCount; i++) dustPh[i] = Math.random();
  const dustGeo = new THREE.BufferGeometry();
  const dustPosAttr = new THREE.BufferAttribute(dustPos, 3);
  const dustSzAttr = new THREE.BufferAttribute(dustSz, 1);
  const dustAlAttr = new THREE.BufferAttribute(dustAl, 1);
  dustGeo.setAttribute('position', dustPosAttr);
  dustGeo.setAttribute('aS', dustSzAttr);
  dustGeo.setAttribute('aA', dustAlAttr);
  dustGeo.setAttribute('aP', new THREE.BufferAttribute(dustPh, 1));
  const dustUniforms = {
    uDpr: { value: dpr },
    uTime: uniforms.uTime,
    uNight: uniforms.uNight,
    uGlow: chipUniforms.uGlow,
    uView: uniforms.uView,
    uHideR: uniforms.uHideR,
    uHideN: uniforms.uHideN,
  };
  const dustPts = new THREE.Points(
    dustGeo,
    new THREE.ShaderMaterial({
      uniforms: dustUniforms,
      vertexShader: DUST_VERT,
      fragmentShader: DUST_FRAG,
      transparent: true,
      depthWrite: false,
      depthTest: false,
      premultipliedAlpha: true,
      blending: THREE.CustomBlending,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneMinusSrcAlphaFactor,
    })
  );
  dustPts.frustumCulled = false;
  dustPts.renderOrder = 6;
  scene.add(dustPts);

  const dustItems = Array.from({ length: dustCount }, () => ({
    on: false, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, life: 0, dur: 1, s: 2, float: false, fd: 90, kd: 0,
  }));
  let dustCursor = 0;

  const spawnBurst = (cx, cy, cz, radius, nChips, nDust, speed, isFloat = false, dir = null, lifeDur = 90) => {
    for (let i = 0; i < nChips; i++) {
      const c = chips[chipCursor];
      chipCursor = (chipCursor + 1) % chipCount;
      const o = new THREE.Vector3(rand1(), rand1(), rand1() * 0.6);
      if (dir) o.addScaledVector(dir, 1.4);
      o.normalize();
      c.on = true;
      c.p.set(cx + o.x * radius * 0.5, cy + o.y * radius * 0.5, cz + o.z * radius * 0.3);
      const sp = speed * (0.6 + Math.random() * 0.9);
      c.v.set(o.x * sp, o.y * sp, o.z * sp * 0.6);
      c.q.set(rand1(), rand1(), rand1(), 1).normalize();
      c.w.set(rand1() * 12, rand1() * 12, rand1() * 12);
      c.s = radius * (0.026 + 0.1 * Math.random() ** 2.2);
      c.life = 1;
      c.dur = 0.9 + Math.random() * 0.7;
      c.grav = isFloat ? 0 : 900;
      c.float = isFloat;
      c.fd = lifeDur;
      c.kd = state.L.shatterKind || 0;
    }
    for (let i = 0; i < nDust; i++) {
      const d = dustItems[dustCursor];
      dustCursor = (dustCursor + 1) % dustCount;
      const o = new THREE.Vector3(rand1(), rand1(), rand1() * 0.5);
      if (dir) o.addScaledVector(dir, 1.1);
      o.normalize();
      d.on = true;
      d.x = cx + o.x * radius * 0.4;
      d.y = cy + o.y * radius * 0.4;
      d.z = cz;
      const sp = speed * (0.3 + Math.random() * 1.2);
      d.vx = o.x * sp;
      d.vy = o.y * sp;
      d.vz = o.z * sp * 0.4;
      d.life = 1;
      d.dur = 0.8 + Math.random() * 1.1;
      d.s = 1.5 + Math.random() * 3.5;
      d.float = isFloat;
      d.fd = lifeDur;
      d.kd = state.L.shatterKind || 0;
    }
  };

  // Case Study dedicated canvas
  const caseIceCanvas = document.createElement('canvas');
  caseIceCanvas.className = 'aw-case-ice';
  caseIceCanvas.setAttribute('aria-hidden', 'true');
  state.caseIce = caseIceCanvas;
  let caseRenderer = null;
  let caseW = 0, caseH = 0;
  const ensureCaseRenderer = () => {
    if (!caseRenderer && piecesReady) {
      try {
        caseRenderer = new THREE.WebGLRenderer({ canvas: caseIceCanvas, antialias: true, alpha: true, premultipliedAlpha: true, powerPreference: 'high-performance' });
        caseRenderer.debug.checkShaderErrors = false;
        caseRenderer.setClearColor(0, 0);
        caseRenderer.setPixelRatio(dpr);
        caseRenderer.setSize(Math.max(2, vw), Math.max(2, vh), false);
        caseW = vw; caseH = vh;
      } catch {}
    }
  };

  const baseTiltQ = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), (20 * Math.PI) / 180);
  const tmpEuler = new THREE.Euler();
  const tmpAxis = new THREE.Vector3();
  const tmpScale = new THREE.Vector3();
  const tmpMat4 = new THREE.Matrix4();
  const tmpQ2 = new THREE.Quaternion();
  const tmpQ3 = new THREE.Quaternion();
  const tmpP = new THREE.Vector3();
  const tmpP2 = new THREE.Vector3();
  const tmpP3 = new THREE.Vector3();

  const spinStep = (q, w, dt) => {
    const l = w.length();
    if (l >= 1e-5) {
      tmpQ2.setFromAxisAngle(tmpAxis.copy(w).divideScalar(l), l * dt);
      q.premultiply(tmpQ2).normalize();
    }
  };

  const placePiece = (p, pos, q, sc) => {
    (p.qNow ||= new THREE.Quaternion()).copy(q);
    p.mesh.matrix.compose(pos, q, tmpScale.set(sc, sc, sc));
    p.mesh.matrix.multiply(tmpMat4.makeTranslation(-p.c.x, -p.c.y, -p.c.z));
    p.mesh.matrixWorldNeedsUpdate = true;
  };

  let rafId = 0;
  let lastNow = performance.now();
  const startAt = lastNow;
  let lastShatterAt = 0;
  let lastChipAt = 0;
  let lastPaintAt = 0;
  let lastKey = '';
  let cleared = false;
  let wasSplit = false;
  let healStart = 0;
  let mergeTime = 0;
  let fadeVal = 1;
  let splitAmt = 0;
  let splitBlend = 0;
  let rpxSm = 0;
  let crackSm = 0;
  let crackGlowSm = 0;
  let apartSm = 0;
  let regX0 = 0, regY0 = 0, regX1 = 0, regY1 = 0;
  const expandReg = (x, y, r) => {
    regX0 = Math.min(regX0, x - r);
    regY0 = Math.min(regY0, y - r);
    regX1 = Math.max(regX1, x + r);
    regY1 = Math.max(regY1, y + r);
  };
  const regCur = { x: 0, y: 0, w: 1, h: 1 };
  const regTex = { x: 0, y: 0, w: 1, h: 1 };

  const tick = () => {
    rafId = requestAnimationFrame(tick);
    syncSize();
    const now = performance.now();
    const m = (now - startAt) / 1000;
    flutedGlass?.render(m, vw, vh);
    contactLogoEmergence?.render(m, vw, vh);
    donationHelix?.render(m, vw, vh);
    const L = state.L;
    if (state.covered || L.alpha <= 0 || L.R < 2) {
      canvasEl.classList.remove('a7-canvas-behind');
      if (fgActive) {
        fgActive = false;
        fgRenderer.clear();
        fgCanvas.style.display = 'none';
      }
      if (!cleared) { renderer.clear(); cleared = true; }
      return;
    }
    cleared = false;

    const h = now / 1000;
    const dt = Math.min(0.05, Math.max(0.001, (now - lastNow) / 1000));
    lastNow = now;
    const stepDt = Math.min(dt, 1 / 30);

    if (crystalLoaded && revealStartAt < 0) revealStartAt = h;
    const revealElapsed = revealStartAt >= 0 ? Math.max(0, h - revealStartAt) : 0;
    const logoProgress = crystalLoaded ? clamp(revealElapsed / 1.4, 0, 1) : 0;
    const logoEase = 1 - Math.pow(1 - logoProgress, 3);

    const discMode = state.myCircleMode === 'active' || state.myCircleMode === 'after' ? state.myCircleMode : 'before';
    const postDisc = state.postDisc || {};
    const postTransitionT = discMode === 'after' ? clamp(safeNum(postDisc.transitionT, 1), 0, 1) : 0;
    const postOrbitTarget = discMode === 'after' ? clamp(safeNum(postDisc.orbitOut, 0)) : 0;
    const postScatterTarget = discMode === 'after' ? clamp(safeNum(postDisc.worksScatter, 0)) : 0;
    const postFadeTarget = discMode === 'after' ? clamp(safeNum(postDisc.worksFade, 1)) : 1;
    const dreamTarget = discMode === 'after' ? clamp(safeNum(state.mySenseProgress, 0), 0, 1) : 0;
    const awardsTarget = discMode === 'after' ? clamp(safeNum(state.awardsProgress, 0), 0, 1) : 0;
    const mergeTarget = discMode === 'after' ? clamp(safeNum(state.pearlMergeProgress, 0), 0, 1) : 0;
    const contactTarget = discMode === 'after'
      ? clamp(Math.max(safeNum(state.contactRetire, 0), safeNum(state.contactProgress, 0) > 0.001 ? 1 : 0), 0, 1)
      : 0;
    const inDreamOrAwards = dreamTarget > 0.001 || awardsTarget > 0.001 || mergeTarget > 0.001 || contactTarget > 0.001 || dreamSm > 0.001 || awardsSm > 0.001 || mergeSm > 0.001 || contactSm > 0.001;
    const suppressPieces = inDreamOrAwards && !L.caseOn && !L.away;
    const suppressDreamCrystal = suppressPieces;

    const isCrystalSplitNow = !suppressPieces && piecesReady && ((subBuilt && !L.caseOn && subOwner >= 0 && subShards.some((s) => s.on)) || pieces.some((p) => p.free && !p.gone));

    const inDiscOrWorks = discMode === 'active' || (discMode === 'after' && (postFadeTarget > 0.02 || inDreamOrAwards));
    const wantDisc = discMode === 'active' && !isCrystalSplitNow && !L.away && !L.caseOn ? 1 : 0;
    const wantHideCrystal = (inDiscOrWorks || inDreamOrAwards) && !L.away && !L.caseOn ? 1 : 0;
    const targetActiveIdx = clamp(Math.round(safeNum(state.activeCircleIndex, 0)), 0, 9);

    if (!discStateInit) {
      discStateInit = true;
      discBlend = wantDisc;
      crystalHide = wantHideCrystal;
      orbitOutSm = postOrbitTarget;
      worksScatterSm = postScatterTarget;
      pearlFadeSm = 1;
      dreamSm = dreamTarget;
      awardsSm = awardsTarget;
      mergeSm = mergeTarget;
      contactSm = contactTarget;
    } else {
      const discRate = wantDisc ? 3.8 : 4.2;
      discBlend += (wantDisc - discBlend) * (1 - Math.exp(-dt * discRate));
      if (wantDisc === 0 && discBlend < 0.001) discBlend = 0;
      else if (wantDisc === 1 && discBlend > 0.999) discBlend = 1;

      if (suppressDreamCrystal) {
        crystalHide = 1;
      } else {
        const hideRate = wantHideCrystal ? 5.2 : 3.2;
        crystalHide += (wantHideCrystal - crystalHide) * (1 - Math.exp(-dt * hideRate));
        if (wantHideCrystal === 0 && crystalHide < 0.001) crystalHide = 0;
        else if (wantHideCrystal === 1 && crystalHide > 0.999) crystalHide = 1;
      }

      const postRate = 1 - Math.exp(-dt * 11);
      const dreamRate = 1 - Math.exp(-dt * 5.2);
      const mergeRate = 1 - Math.exp(-dt * 4.2);
      const contactRate = 1 - Math.exp(-dt * 12);
      orbitOutSm += (postOrbitTarget - orbitOutSm) * postRate;
      worksScatterSm += (postScatterTarget - worksScatterSm) * postRate;
      pearlFadeSm += (1 - pearlFadeSm) * (1 - Math.exp(-dt * 8));
      dreamSm += (dreamTarget - dreamSm) * dreamRate;
      awardsSm += (awardsTarget - awardsSm) * postRate;
      mergeSm += (mergeTarget - mergeSm) * mergeRate;
      contactSm += (contactTarget - contactSm) * contactRate;
      if (orbitOutSm < 0.001 && postOrbitTarget === 0) orbitOutSm = 0;
      if (worksScatterSm < 0.001 && postScatterTarget === 0) worksScatterSm = 0;
      if (dreamSm < 0.001 && dreamTarget === 0) dreamSm = 0;
      else if (dreamSm > 0.999 && dreamTarget === 1) dreamSm = 1;
      if (awardsSm < 0.001 && awardsTarget === 0) awardsSm = 0;
      else if (awardsSm > 0.999 && awardsTarget === 1) awardsSm = 1;
      if (mergeSm < 0.001 && mergeTarget === 0) mergeSm = 0;
      else if (mergeSm > 0.999 && mergeTarget === 1) mergeSm = 1;
      if (contactSm < 0.001 && contactTarget === 0) contactSm = 0;
      else if (contactSm > 0.999 && contactTarget === 1) contactSm = 1;
    }
    state.pearlMergeSm = mergeSm;

    const isCrystalSplitNowCheck = isCrystalSplitNow;
    const discEase = easeIO(discBlend);
    const orbitOutEase = easeIO(orbitOutSm);
    const scatterEase = easeIO(worksScatterSm);
    const pearlFadeEase = easeIO(pearlFadeSm);
    const effDiscEase = discEase * (1 - orbitOutEase);

    if (targetActiveIdx !== queuedPearlIdx) {
      queuedPearlIdx = targetActiveIdx;
      if (discBlend > 0.35 && orbitOutSm < 0.05) {
        if (whipPhase === 0) {
          whipPhase = 0.0001;
          swappedInWhip = false;
        } else if (swappedInWhip) {
          swappedInWhip = false;
          whipPhase = Math.max(0.05, 1 - whipPhase);
        }
      } else {
        shownPearlIdx = targetActiveIdx;
        whipPhase = 0;
        swappedInWhip = false;
      }
    }

    let whipVel = 0;
    let whipPulse = 1;
    if (whipPhase > 0) {
      whipPhase = Math.min(1, whipPhase + dt / WHIP_DUR);
      if (whipPhase >= 0.5 && !swappedInWhip) {
        shownPearlIdx = queuedPearlIdx;
        swappedInWhip = true;
      }
      const bell = Math.sin(whipPhase * Math.PI);
      whipVel = (state.reduced ? 0 : 18.0) * bell * bell;
      whipPulse = 1 - 0.16 * bell;
      if (whipPhase >= 1) {
        whipPhase = 0;
        swappedInWhip = false;
        if (shownPearlIdx !== queuedPearlIdx) {
          whipPhase = 0.0001;
        }
      }
    }

    const mobileView = vw < 760;
    const minDimView = Math.min(vw, vh);

    const R = L.R * (1 + 0.045 * (L.hov || 0));
    const crystalPresence = 1 - easeIO(clamp(crystalHide / 0.75, 0, 1));
    const crystalExitDriftY = (1 - crystalPresence) * (-R * 0.16);
    const crystalExitRotY = (1 - crystalPresence) * 0.28;
    const crystalExitScale = 0.68 + 0.32 * crystalPresence;

    const revealScale = crystalLoaded ? (0.82 + 0.18 * logoEase) * crystalExitScale : 0;
    const revealRiseY = crystalLoaded ? (1 - logoEase) * (-R * 0.25) + crystalExitDriftY : 0;
    const settleRotX = crystalLoaded ? (1 - logoEase) * 0.18 : 0;
    const settleRotY = crystalLoaded ? (1 - logoEase) * -0.45 + crystalExitRotY : 0;

    crystalMesh.position.set(L.x - vw / 2, -(L.y - vh / 2) + revealRiseY, 0);
    crystalMesh.scale.setScalar(R * revealScale);

    const tMotion = state.reduced ? 0 : m;
    crystalMesh.rotation.set(
      0.32 + settleRotX,
      tMotion * 0.22 + settleRotY,
      0
    );
    crystalMesh.quaternion.premultiply(baseTiltQ);
    crystalMesh.position.sub(tmpP.copy(crystalCenter).multiplyScalar(crystalMesh.scale.x).applyQuaternion(crystalMesh.quaternion));
    crystalMesh.updateMatrix();
    crystalMesh.updateMatrixWorld(true);

    // Update pearl showcase, Phase A spiral-out into 36-deg orbit, and Phase B 3D scatter
    const orbitCenterX = L.x - vw / 2;
    const orbitCenterY = -(L.y - vh / 2);
    const orbitRadius = R * (mobileView ? 1.48 : 1.85);
    const pearlScale = R * 0.16;
    const heroScale = pearlScale * 1.95;
    const scatterBaseScale = R * (mobileView ? 0.185 : 0.16);
    const dissolve = smoothstep(0.38, 0.92, effDiscEase);
    const centerHoverY = state.reduced ? 0 : Math.sin(tMotion * 1.35) * (R * 0.045);

    if (!state.reduced) {
      const spinFactor = (1 - effDiscEase) * (1 - scatterEase) + 0.55 * orbitOutEase * (1 - scatterEase);
      orbitSpinY += dt * 0.22 * spinFactor;
      if (dreamSm > 0.001) dreamOrbitSpin += dt * 0.24 * clamp(dreamSm * 1.4, 0, 1) * (1 - clamp((awardsSm - 0.12) / 0.53, 0, 1));
      if (awardsSm > 0.12) dnaSpinY += dt * 0.72 * clamp((awardsSm - 0.12) / 0.42, 0, 1);
    }
    const dreamBaseR = mobileView
      ? Math.min(vw * 0.25, vh * 0.135)
      : Math.min(vw * 0.17, vh * (vw / vh < 1.55 && vw > vh ? 0.2 : 0.26));
    const dreamLogoHalfW = dreamBaseR * (mobileView ? 1.55 : 1.85) * 0.5;
    const dreamOrbitRadius = Math.min(minDimView * 0.41, Math.max(dreamBaseR * 1.38, dreamLogoHalfW + dreamBaseR * 0.48));
    const dreamPearlScale = dreamBaseR * (mobileView ? 0.22 : 0.185);

    const dnaCenterX = L.x - vw / 2;
    const dnaCenterY = -(L.y - vh / 2);
    const dnaRadius = R * (mobileView ? 0.48 : 0.56);
    const dnaHalfH = R * (mobileView ? 1.05 : 1.22);
    const dnaPearlScale = R * (mobileView ? 0.135 : 0.145);
    const mergeTargetX = vw * (mobileView ? 0.22 : 0.285);
    const mergeTargetY = 0;

    pearlOrbitGroup.position.set(0, 0, 0);
    pearlOrbitGroup.rotation.set(0, 0, 0);
    pearlRingGroup.rotation.set(0, 0, 0);
    pearlOrbitTilt.set(0.36 * (1 - effDiscEase), 0, -0.14 * (1 - effDiscEase));
    const contactHideMul = contactSm >= 0.999 ? 0 : 1 - smoothstep(0.0, 0.85, contactSm);
    const pearlsActive = crystalLoaded && revealStartAt >= 0 && !isCrystalSplitNowCheck && !L.away && !L.caseOn && pearlFadeEase > 0.002 && contactHideMul > 0.002;
    const isWorksScatterLayer = pearlsActive && scatterEase > 0.001 && postTransitionT >= 0.85 && dreamTarget <= 0.001 && dreamSm <= 0.002 && awardsSm <= 0.002 && postFadeTarget > 0.15;
    const useFgPearl01 = isWorksScatterLayer && Boolean(fgPearlRoot);
    canvasEl.classList.toggle('a7-canvas-behind', isWorksScatterLayer);
    pearlOrbitGroup.visible = pearlsActive;

    // Permanently hide Hero/Pearls/Crystal WebGL stage once retired into CONTACT (reverses cleanly if scrolling back up)
    if (contactSm >= 0.999 && !L.caseOn && !L.away) {
      crystalMesh.visible = false;
      pearlOrbitGroup.visible = false;
      for (const entry of pearlEntries) {
        entry.root.visible = false;
        entry.root.scale.setScalar(0);
      }
      if (fgPearlRoot) fgPearlRoot.visible = false;
      if (fgActive) {
        fgActive = false;
        fgRenderer.clear();
        fgCanvas.style.display = 'none';
      }
      if (!cleared) {
        renderer.clear();
        cleared = true;
      }
      return;
    }

    for (const entry of pearlEntries) {
      if (!pearlsActive) {
        entry.root.visible = false;
        entry.root.scale.setScalar(0);
        if (entry.index === 0 && fgPearlRoot) fgPearlRoot.visible = false;
        continue;
      }
      const pRaw = clamp((revealElapsed - entry.index * 0.12) / 1.2, 0, 1);
      if (pRaw <= 0) {
        entry.root.visible = false;
        entry.root.scale.setScalar(0);
        if (entry.index === 0 && fgPearlRoot) fgPearlRoot.visible = false;
        continue;
      }
      const pEase = 1 - Math.pow(1 - pRaw, 3);
      const isShown = entry.index === shownPearlIdx;
      const orbitR = orbitRadius * (1 + (1 - pEase) * 0.95);
      const orbitA = entry.angle - (1 - pEase) * 1.65;
      const orbitY = (1 - pEase) * (R * 0.55) * Math.sin(entry.phase + pEase * 2.0);

      const curRadius = orbitR * (1 - effDiscEase);
      const curAngle = orbitA + effDiscEase * Math.PI * 1.35;
      const curY = lerp(orbitY, centerHoverY, effDiscEase);
      const behindZ = isShown ? 0 : -effDiscEase * R * 0.14;

      pearlLocalVec.set(
        Math.cos(curAngle) * curRadius,
        curY,
        Math.sin(curAngle) * curRadius + behindZ
      );
      pearlLocalVec.applyAxisAngle(pearlUpAxis, orbitSpinY);
      pearlLocalVec.applyEuler(pearlOrbitTilt);
      pearlLocalVec.x += orbitCenterX;
      pearlLocalVec.y += orbitCenterY;

      const slot = WORK_SCATTER_SLOTS[entry.index];
      const sxNorm = mobileView ? slot.mx : slot.nx;
      const syNorm = mobileView ? slot.my : slot.ny;
      const sz = slot.z - (1 - pearlFadeEase) * 140;
      const persp = camZ / Math.max(200, camZ - sz);
      const hoverOffsetY = state.reduced ? 0 : Math.sin(tMotion * slot.hoverSpeed + slot.phase) * (minDimView * slot.hoverAmp);
      pearlScatterVec.set(
        ((sxNorm - 0.5) * vw) / persp,
        ((0.5 - syNorm) * vh) / persp + hoverOffsetY,
        sz
      );

      pearlWorldVec.copy(pearlLocalVec).lerp(pearlScatterVec, scatterEase);

      let pDreamGather = 0;
      let pAwardsDna = 0;
      let pMerge = 0;
      let mergeScaleMul = 1;
      if (dreamSm > 0.0001 || awardsSm > 0.0001 || mergeSm > 0.0001) {
        try {
          // My Sense 3-beat choreography (mySenseProgress 0 -> 1):
          // Beat 1 (0.00 -> 0.35): unhurried spiral gather from Evidences scatter into tilted Hero-angle orbit
          // Beat 2 (0.35 -> 0.55): calm hold revolving in tilted orbit
          // Beat 3 (0.55 -> 0.82): smooth tilt from Hero angle (0.36, 0, -0.14) to flat front-facing XY (PI/2, 0, 0)
          pDreamGather = easeIO(clamp((dreamSm - entry.index * 0.006) / 0.296, 0, 1));
          const pDreamTilt = easeIO(clamp((dreamSm - 0.55) / 0.27, 0, 1));
          if (dreamSm > 0.0001) {
            const dreamAngle = entry.angle + dreamOrbitSpin;
            pearlDreamTilt.set(
              lerp(0.36, Math.PI / 2, pDreamTilt),
              0,
              lerp(-0.14, 0, pDreamTilt)
            );
            pearlDreamVec
              .set(Math.cos(dreamAngle) * dreamOrbitRadius, 0, Math.sin(dreamAngle) * dreamOrbitRadius)
              .applyEuler(pearlDreamTilt);
            pearlWorldVec.lerp(pearlDreamVec, pDreamGather);
            if (pDreamGather < 0.9999) {
              const dreamSwirl = Math.sin(pDreamGather * Math.PI) * 1.15;
              const cs = Math.cos(dreamSwirl);
              const sn = Math.sin(dreamSwirl);
              const sx = pearlWorldVec.x;
              const sy = pearlWorldVec.y;
              pearlWorldVec.x = sx * cs - sy * sn;
              pearlWorldVec.y = sx * sn + sy * cs;
            }
          }

          // Unified My Sense -> (05) AWARDS choreography (awardsProgress 0 -> 1):
          // 1. (0.00 -> 0.12): hold flat, front-facing circular orbit around centered SENSE logo
          // 2. (0.12 -> 0.65): lead with easeOutCubic rightward X shift (clearing SEN) + spiral into 3D DNA double-helix
          // 3. (0.65 -> 1.00+): continue in vertical 3D DNA double-helix on right alongside orbiting text ring
          if (awardsSm > 0.12) {
            const pAwardsShiftRaw = clamp((awardsSm - 0.12) / 0.38, 0, 1);
            const pAwardsShift = 1 - Math.pow(1 - pAwardsShiftRaw, 3);
            pAwardsDna = easeIO(clamp((awardsSm - 0.18 - entry.index * 0.008) / 0.398, 0, 1));

            const rightRestX = vw * (mobileView ? 0.22 : 0.285);
            const trackL = smoothstep(0.15, 0.85, clamp(dnaCenterX / Math.max(1, rightRestX), 0, 1));
            const rightTargetX = lerp(rightRestX, dnaCenterX, trackL);
            const rightTargetY = lerp(0, dnaCenterY, trackL);

            const leftHalfClear = pearlWorldVec.x < 0
              ? Math.min(1, -pearlWorldVec.x / Math.max(1, dreamOrbitRadius * 0.35)) * Math.sin(pAwardsShift * Math.PI)
              : 0;
            const clearSign = pearlWorldVec.y >= 0 ? 1 : -1;

            const rightRingR = lerp(dreamOrbitRadius, dnaRadius * 1.08, pAwardsShift);
            const rightAngle = entry.angle + dreamOrbitSpin;
            pearlDnaOffsetVec.set(
              rightTargetX + Math.cos(rightAngle) * rightRingR,
              rightTargetY + Math.sin(rightAngle) * rightRingR,
              0
            );
            pearlWorldVec.lerp(pearlDnaOffsetVec, pAwardsShift);
            if (leftHalfClear > 0.001) {
              pearlWorldVec.y += clearSign * leftHalfClear * dreamOrbitRadius * 0.85;
            }

            if (pAwardsDna > 0.0001) {
              const rung = Math.floor(entry.index / 2);
              const strand = entry.index % 2;
              const tRung = (rung - 2) / 2;
              const dnaAngle = rung * 0.85 + strand * Math.PI + dnaSpinY;
              const dnaBobY = state.reduced ? 0 : Math.sin(tMotion * 1.1 + rung * 0.7 + strand * Math.PI) * (R * 0.025);
              pearlDnaLocalVec.set(
                rightTargetX + Math.cos(dnaAngle) * dnaRadius,
                rightTargetY + tRung * dnaHalfH + dnaBobY,
                Math.sin(dnaAngle) * dnaRadius
              );
              pearlWorldVec.lerp(pearlDnaLocalVec, pAwardsDna);
              if (pAwardsDna < 0.9999) {
                const dnaSwirl = Math.sin(pAwardsDna * Math.PI) * 0.65;
                const cs = Math.cos(dnaSwirl);
                const sn = Math.sin(dnaSwirl);
                const dx = pearlWorldVec.x - rightTargetX;
                const dz = pearlWorldVec.z;
                pearlWorldVec.x = rightTargetX + dx * cs - dz * sn;
                pearlWorldVec.z = dx * sn + dz * cs;
              }
            }
          }

          // Stage A: Spiral 10 DNA pearls inward toward right-column button focal center & handoff into liquid glass
          if (mergeSm > 0.0001) {
            pMerge = easeIO(clamp((mergeSm - entry.index * 0.014) / 0.52, 0, 1));
            if (pMerge > 0.0001) {
              pearlMergeVec.set(mergeTargetX, mergeTargetY, 0);
              pearlWorldVec.lerp(pearlMergeVec, pMerge);
              if (pMerge < 0.9999) {
                const mergeSwirl = Math.sin(pMerge * Math.PI) * 0.95;
                const cs = Math.cos(mergeSwirl);
                const sn = Math.sin(mergeSwirl);
                const dx = pearlWorldVec.x - mergeTargetX;
                const dy = pearlWorldVec.y - mergeTargetY;
                pearlWorldVec.x = mergeTargetX + dx * cs - dy * sn;
                pearlWorldVec.y = mergeTargetY + dx * sn + dy * cs;
              }
              mergeScaleMul = 1 - smoothstep(0.55, 0.96, pMerge);
            }
          }
        } catch (e) {
          console.error(e);
          pDreamGather = 0;
          pAwardsDna = 0;
          pMerge = 0;
          mergeScaleMul = 1;
          pearlWorldVec.copy(pearlLocalVec).lerp(pearlScatterVec, scatterEase);
        }
      }

      if (!Number.isFinite(pearlWorldVec.x) || !Number.isFinite(pearlWorldVec.y) || !Number.isFinite(pearlWorldVec.z)) {
        pearlWorldVec.copy(pearlLocalVec);
      }

      const dropPersp = camZ / Math.max(200, camZ - pearlWorldVec.z);
      dropOffsets[entry.index].set(
        pearlWorldVec.x * dropPersp - mergeTargetX,
        pearlWorldVec.y * dropPersp - mergeTargetY,
        pearlWorldVec.z * 0.45
      );
      const dropShrink = 1 - smoothstep(0.45, 0.92, pMerge);
      dropRadii[entry.index] = dnaPearlScale * pEase * dropPersp * 0.92 * dropShrink * smoothstep(0.02, 0.22, mergeSm);

      const orbitScale = isShown
        ? lerp(pearlScale * pEase, heroScale * pEase * whipPulse, effDiscEase)
        : pearlScale * pEase * (1 - dissolve);
      const scatterScale = scatterBaseScale * slot.sizeMul * pEase;
      const worksScale = lerp(orbitScale, scatterScale, scatterEase);
      const dreamScale = pDreamGather > 0 ? lerp(worksScale, dreamPearlScale * pEase, pDreamGather) : worksScale;
      const dnaScale = pAwardsDna > 0 ? lerp(dreamScale, dnaPearlScale * pEase, pAwardsDna) : dreamScale;
      const finalScale = safeNum(dnaScale * pearlFadeEase * mergeScaleMul * contactHideMul, 0);

      if (finalScale <= 1e-4) {
        entry.root.visible = false;
        entry.root.scale.setScalar(0);
        if (entry.index === 0 && fgPearlRoot) fgPearlRoot.visible = false;
        continue;
      }

      if (!state.reduced) {
        const baseSpin = lerp(entry.spinSpeed, 0.41, effDiscEase);
        const slotSpin = lerp(baseSpin, slot.spinSpeed, scatterEase);
        const dreamSpin = lerp(slotSpin, 0.32, pDreamGather);
        const targetSpin = lerp(dreamSpin, 0.36, pAwardsDna);
        const extraSpin = isShown ? whipVel * effDiscEase : 0;
        entry.localSpinY = (entry.localSpinY ?? entry.phase) + dt * (targetSpin + extraSpin);
      }
      const modeBlend = Math.max(pDreamGather, pAwardsDna);
      const tiltAmp = lerp(lerp(0.14 * (1 - effDiscEase * 0.65), 0.12, scatterEase), 0.08, modeBlend);
      entry.root.rotation.set(
        Math.sin(tMotion * 0.3 + entry.phase) * tiltAmp,
        entry.localSpinY ?? entry.phase,
        Math.cos(tMotion * 0.23 + entry.phase) * 0.08 * scatterEase * (1 - modeBlend)
      );
      entry.root.position.copy(pearlWorldVec);
      entry.root.scale.setScalar(finalScale);

      if (entry.index === 0 && useFgPearl01) {
        entry.root.visible = false;
        fgPearlRoot.visible = true;
        fgPearlRoot.position.copy(pearlWorldVec);
        fgPearlRoot.scale.setScalar(finalScale);
        fgPearlRoot.rotation.copy(entry.root.rotation);
      } else {
        entry.root.visible = true;
        if (entry.index === 0 && fgPearlRoot) fgPearlRoot.visible = false;
      }
    }

    const mergeShaderAlpha = (1 - smoothstep(0.84, 0.96, mergeSm)) * contactHideMul * pearlFadeEase;
    const showLiquidMerge = pearlsActive && mergeSm > 0.01 && contactHideMul > 0.005 && mergeShaderAlpha > 0.003;
    liquidMergeMesh.visible = showLiquidMerge;
    if (showLiquidMerge) {
      const perspAtZ20 = (camZ - 20) / camZ;
      const quadCssSize = 460;
      const btnW = safeNum(state.pearlMergeBtnRect?.width, 210);
      const btnH = safeNum(state.pearlMergeBtnRect?.height, 58);
      liquidMergeMesh.position.set(mergeTargetX * perspAtZ20, mergeTargetY * perspAtZ20, 20);
      liquidMergeMesh.scale.set(quadCssSize * perspAtZ20, quadCssSize * perspAtZ20, 1);
      liquidMergeMat.uniforms.uTime.value = tMotion;
      liquidMergeMat.uniforms.uMerge.value = mergeSm;
      liquidMergeMat.uniforms.uOpacity.value = mergeShaderAlpha;
      liquidMergeMat.uniforms.uBtnSize.value.set(btnW > 0 ? btnW : 210, btnH > 0 ? btnH : 58);
      liquidMergeMat.uniforms.uQuadSize.value = quadCssSize;
    }

    regX0 = regY0 = 1e9;
    regX1 = regY1 = -1e9;

    let anyFree = false;
    let pieceRadiusSum = 0;
    let splitTarget = 0;

    if (piecesReady) {
      if (suppressPieces) {
        if (L.shatterAt) lastShatterAt = L.shatterAt;
        if (L.chipAt) lastChipAt = L.chipAt;
        pieces.forEach((p) => {
          p.free = false;
          p.kick = false;
          p.hold = null;
          p.caseHeld = false;
          p.vel.set(0, 0, 0);
          p.w.set(0, 0, 0);
          p.mesh.visible = false;
        });
      } else {
      if (L.shatterAt && lastShatterAt !== L.shatterAt) {
        lastShatterAt = L.shatterAt;
        pieces.forEach((p) => { p.kick = true; });
        if (L.shatterKind === 2) {
          const targetIdx = state.pieceOrder[L.caseI];
          const p0 = pieces[targetIdx];
          const sx = p0 && p0.free ? p0.pos.x : (L.hitX || L.x) - vw / 2;
          const sy = p0 && p0.free ? p0.pos.y : -((L.hitY || L.y) - vh / 2);
          for (let i = 0; i < (isCoarse ? 14 : 24); i++) {
            const c = chips[chipCursor];
            chipCursor = (chipCursor + 1) % chipCount;
            const o = new THREE.Vector3(rand1(), rand1(), rand1() * 0.5).normalize();
            c.on = true;
            c.p.set(sx + o.x * R * 0.25, sy + o.y * R * 0.25, o.z * R * 0.2);
            const sp = R * (1.6 + Math.random() * 1.8);
            c.v.set(o.x * sp, o.y * sp, o.z * sp * 0.4);
            c.q.set(rand1(), rand1(), rand1(), 1).normalize();
            c.w.set(rand1() * 9, rand1() * 9, rand1() * 9);
            c.s = R * [0.12, 0.065, 0.034, 0.018][i % 4] * (0.88 + 0.24 * Math.random()) * 1.2;
            c.life = 1; c.dur = 1e9; c.grav = 0; c.float = true; c.fd = 1e9; c.kd = 2; c.si = i;
          }
          spawnBurst(sx, sy, R * 0.2, R * 0.6, 0, isCoarse ? 9 : 14, R * 2.2, false);
          ensureSubMeshes();
          subOwner = targetIdx ?? state.pieceOrder[0];
          subPending = true;
          subBuilt = false;
        } else if (L.shatterKind !== 1) {
          spawnBurst(crystalMesh.position.x, crystalMesh.position.y, crystalMesh.position.z + R * 0.2, R * 0.9, 12, 20, R * 2.4, true, null, 90);
        }
      }

      if (L.chipAt && lastChipAt !== L.chipAt) {
        lastChipAt = L.chipAt;
        const dir = tmpAxis.set(0.4, 0.25, 0.6).applyQuaternion(crystalMesh.quaternion).normalize();
        spawnBurst(crystalMesh.position.x + dir.x * R * 0.6, crystalMesh.position.y + dir.y * R * 0.6, crystalMesh.position.z + R * 0.3, R * 0.6, 4, 17, R * 2.4, false, dir);
      }

      const scr = (state.pieceScr ||= []);
      pieces.forEach((p, idx) => {
        tmpP.copy(p.c).multiplyScalar(R).applyQuaternion(crystalMesh.quaternion).add(crystalMesh.position);
        const sEntry = (scr[idx] ||= [0, 0]);
        sEntry[0] = tmpP.x - crystalMesh.position.x;
        sEntry[1] = crystalMesh.position.y - tmpP.y;

        if (L.caseOn && idx !== state.pieceOrder[L.caseI]) {
          p.hold ||= { pos: (p.free ? p.pos : tmpP).clone(), q: (p.free ? p.q : crystalMesh.quaternion).clone(), s: p.free ? p.s : R };
          p.caseHeld = true;
          if (!p.free) { p.pos.copy(p.hold.pos); p.q.copy(p.hold.q); p.s = p.hold.s; p.free = true; }
          const k = 1 - Math.exp(-stepDt * 10);
          p.pos.lerp(p.hold.pos, k);
          p.q.slerp(p.hold.q, k);
          p.s += (p.hold.s - p.s) * k;
          p.vel.set(0, 0, 0);
          p.w.set(0, 0, 0);
          splitTarget = 1;
          return;
        }
        p.hold = null;

        let tFrac = 0;
        let tPos = tmpP;
        let tS = R;
        tmpQ2.copy(crystalMesh.quaternion);

        const pt = L.pt?.[idx];
        if (L.split > 5e-4 && pt) {
          tFrac = easeIO(clamp(L.split * 1.25 - p.rnd * 0.25));
          tPos = tmpP2.set(pt.x - vw / 2, -(pt.y - vh / 2), pt.z || 0);
          tS = pt.s || R;
          tmpEuler.set(
            pt.rx ?? 0.4 + Math.sin(tMotion * 0.3 + idx) * 0.25,
            (pt.ry ?? 0) + tMotion * (0.06 + p.rnd * 0.08) + idx * 1.7,
            Math.sin(tMotion * 0.21 + idx * 2) * 0.15
          );
          tmpQ2.setFromEuler(tmpEuler);
        }

        const goalP = tmpP3.copy(tmpP).lerp(tPos, tFrac);
        tmpQ3.copy(crystalMesh.quaternion).slerp(tmpQ2, tFrac);
        const goalS = R + (tS - R) * tFrac;

        if (!p.free) {
          if (tFrac > 5e-4) {
            p.pos.copy(tmpP); p.q.copy(crystalMesh.quaternion); p.s = R;
            p.vel.set(0, 0, 0); p.w.set(0, 0, 0);
            p.free = true;
          } else {
            return;
          }
        }

        if (p.kick) {
          p.kick = false;
          if (tFrac > 0 || L.split > 0.001) {
            const diff = tmpAxis.copy(pt ? tmpP2.set(pt.x - vw / 2, -(pt.y - vh / 2), pt.z || 0) : p.pos).sub(tmpP);
            const pushDir = new THREE.Vector3().copy(p.dir).applyQuaternion(crystalMesh.quaternion);
            p.vel.copy(diff).multiplyScalar(2.3).addScaledVector(pushDir, R * (0.5 + (1 - p.size) * 0.7));
            p.w.copy(p.ax).multiplyScalar((1.4 + p.rnd * 1.6) / Math.max(0.5, p.size));
          }
        }

        const kPos = 150 / (0.6 + p.m * 1.6);
        const dPos = 2 * Math.sqrt(kPos) * 0.72;
        p.vel.x += ((goalP.x - p.pos.x) * kPos - p.vel.x * dPos) * stepDt;
        p.vel.y += ((goalP.y - p.pos.y) * kPos - p.vel.y * dPos) * stepDt;
        p.vel.z += ((goalP.z - p.pos.z) * kPos - p.vel.z * dPos) * stepDt;
        p.pos.addScaledVector(p.vel, stepDt);

        const dq = new THREE.Quaternion().copy(tmpQ3).multiply(tmpQ.copy(p.q).invert());
        if (dq.w < 0) dq.set(-dq.x, -dq.y, -dq.z, -dq.w);
        const ang = 2 * Math.acos(clamp(dq.w, -1, 1));
        const sAng = Math.sqrt(Math.max(1e-8, 1 - dq.w * dq.w));
        const kRot = 80 / (0.6 + p.m * 1.4);
        const dRot = 2 * Math.sqrt(kRot) * 0.75;
        p.w.x += ((dq.x / sAng) * ang * kRot - p.w.x * dRot) * stepDt;
        p.w.y += ((dq.y / sAng) * ang * kRot - p.w.y * dRot) * stepDt;
        p.w.z += ((dq.z / sAng) * ang * kRot - p.w.z * dRot) * stepDt;
        p.s += (goalS - p.s) * (1 - Math.exp(-stepDt * 9));
        spinStep(p.q, p.w, stepDt);

        p.homeT = tFrac <= 5e-4 ? (p.homeT || 0) + stepDt : 0;
        if (p.homeT > 0.45) {
          const snap = 1 - Math.exp(-stepDt * 16);
          p.pos.lerp(goalP, snap);
          p.q.slerp(tmpQ3, snap);
          p.s += (goalS - p.s) * snap;
        }

        const docked = tFrac <= 5e-4 && ((p.pos.distanceTo(tmpP) < 0.6 && ang < 0.015 && p.vel.length() < 10) || (p.homeT > 0.45 && p.pos.distanceTo(tmpP) < 1.2 && ang < 0.02) || p.homeT > 1.4);
        p.canDock = docked;
        if (docked && !subBuilt) {
          p.free = false;
          p.dockAt = h;
          p.vel.set(0, 0, 0);
          p.w.set(0, 0, 0);
        } else {
          splitTarget = Math.max(splitTarget, Math.max(tFrac, clamp(p.pos.distanceTo(tmpP) / (R * 0.2))));
        }
      });

      pieces.forEach((p) => {
        const vis = p.free && !p.gone && !L.away && p.s > R * 0.004;
        p.mesh.visible = vis;
        if (vis) {
          placePiece(p, p.pos, p.q, p.s);
          tmpP.copy(p.c).multiplyScalar(R).applyQuaternion(crystalMesh.quaternion).add(crystalMesh.position);
          const sep = clamp(p.pos.distanceTo(tmpP) / (R * 0.45));
          p.sep = sep * sep * (3 - 2 * sep);
          anyFree = true;
          pieceRadiusSum += p.s;
          expandReg(p.pos.x + vw / 2, vh / 2 - p.pos.y, p.s * 1.15);
        }
        p.dockF = 1;
        p.mesh.renderOrder = 0;
      });
      }
    }

    // Sub-shards inside Case Study overlay
    {
      const ownerP = subOwner >= 0 ? pieces[subOwner] : null;
      let oPos = tmpP;
      let oQ = tmpQ2;
      let oS = R;
      if (ownerP) {
        if (ownerP.free) { oPos = ownerP.pos; oQ = ownerP.q; oS = ownerP.s; }
        else { oPos = tmpP.copy(ownerP.c).multiplyScalar(R).applyQuaternion(crystalMesh.quaternion).add(crystalMesh.position); oQ = crystalMesh.quaternion; oS = R; }
      }
      if (subPending && ownerP) {
        const cells = getSubPieces(subOwner);
        if (cells) {
          subPending = false;
          subBuilt = true;
          subShards.forEach((sh, i) => {
            const cell = cells[i];
            sh.mesh.geometry = cell.geo;
            sh.c.set(cell.c[0], cell.c[1], cell.c[2]);
            sh.rad = cell.geo.boundingSphere?.radius || 0.3;
            sh.pos.copy(sh.c).sub(ownerP.c).multiplyScalar(oS).applyQuaternion(oQ).add(oPos);
            sh.q.copy(oQ);
            sh.s = oS;
            const push = new THREE.Vector3().copy(sh.c).sub(ownerP.c).applyQuaternion(oQ).normalize();
            sh.vel.copy(push).multiplyScalar(R * (i === 0 ? 0.25 : 1.1 + Math.random() * 1.1));
            if (ownerP.free) sh.vel.add(ownerP.vel);
            sh.w.set(rand1(), rand1(), rand1()).multiplyScalar(i === 0 ? 0.6 : 2.4 + Math.random() * 2.6);
            sh.on = true;
            sh.rel = false;
          });
        }
      }
      if (subBuilt && !L.caseOn && !subReleaseAt) subReleaseAt = h;
      if (L.caseOn) subReleaseAt = 0;

      let maxErr = 0;
      for (let i = 0; i < subShards.length; i++) {
        const sh = subShards[i];
        if (!sh.on || !ownerP || subPending) { sh.mesh.visible = false; continue; }
        sh.mesh.renderOrder = 0;
        let goalPos = new THREE.Vector3();
        let goalQ = oQ;
        let goalS = oS;
        let kSp = 46;
        if (L.caseOn) {
          kSp = 15;
          if (i === 0) {
            goalPos.copy(oPos);
            goalS = oS * ((ownerP.mesh.geometry.boundingSphere?.radius || 0.5) / sh.rad) * 0.8;
          } else {
            const fr = state.caseFrags?.[i - 1];
            if (fr) { goalPos.set(fr.x - vw / 2, -(fr.y - vh / 2), fr.z || 0); goalS = fr.r / sh.rad; goalQ = null; }
            else goalPos.copy(sh.pos);
          }
          sh.rel = false;
          const damp = 2 * Math.sqrt(kSp) * 0.78;
          sh.vel.x += ((goalPos.x - sh.pos.x) * kSp - sh.vel.x * damp) * stepDt;
          sh.vel.y += ((goalPos.y - sh.pos.y) * kSp - sh.vel.y * damp) * stepDt;
          sh.vel.z += ((goalPos.z - sh.pos.z) * kSp - sh.vel.z * damp) * stepDt;
          sh.pos.addScaledVector(sh.vel, stepDt);
          sh.s += (goalS - sh.s) * (1 - Math.exp(-stepDt * 3.2));
          if (goalQ) {
            sh.w.multiplyScalar(Math.exp(-stepDt * 1.6));
            spinStep(sh.q, sh.w, stepDt);
            sh.q.slerp(goalQ, 1 - Math.exp(-stepDt * 2.4));
          } else {
            sh.w.lerp(new THREE.Vector3(0.14 + (i % 3) * 0.05, 0.22 - (i % 2) * 0.1, 0.05), 1 - Math.exp(-stepDt * 0.9));
            spinStep(sh.q, sh.w, stepDt);
          }
        } else {
          const damp = 2 * Math.sqrt(kSp) * 0.95;
          if (!sh.rel) {
            const invQ = new THREE.Quaternion().copy(oQ).invert();
            sh.rp.copy(sh.pos).sub(oPos).applyQuaternion(invQ).multiplyScalar(1 / oS);
            sh.rv.copy(sh.vel).applyQuaternion(invQ).multiplyScalar(1 / oS);
            sh.rq.copy(invQ).multiply(sh.q);
            sh.rs = sh.s / Math.max(0.001, oS);
            sh.rel = true;
          }
          const targetRel = new THREE.Vector3().copy(sh.c).sub(ownerP.c);
          sh.rv.x += ((targetRel.x - sh.rp.x) * kSp - sh.rv.x * damp) * stepDt;
          sh.rv.y += ((targetRel.y - sh.rp.y) * kSp - sh.rv.y * damp) * stepDt;
          sh.rv.z += ((targetRel.z - sh.rp.z) * kSp - sh.rv.z * damp) * stepDt;
          sh.rp.addScaledVector(sh.rv, stepDt);
          sh.rs += (1 - sh.rs) * (1 - Math.exp(-stepDt * 7));
          sh.w.multiplyScalar(Math.exp(-stepDt * 5));
          spinStep(sh.rq, sh.w, stepDt);
          sh.rq.slerp(new THREE.Quaternion(), 1 - Math.exp(-stepDt * 6.5));
          const settle = smoothstep(0.9, 1.5, subReleaseAt > 0 ? h - subReleaseAt : 0);
          if (settle > 0) {
            const sk = 1 - Math.exp(-stepDt * 9 * settle);
            sh.rp.lerp(targetRel, sk);
            sh.rv.multiplyScalar(1 - sk);
            sh.rs += (1 - sh.rs) * sk;
            sh.rq.slerp(new THREE.Quaternion(), sk);
          }
          sh.pos.copy(sh.rp).multiplyScalar(oS).applyQuaternion(oQ).add(oPos);
          sh.s = sh.rs * oS;
          sh.q.copy(oQ).multiply(sh.rq);
          goalPos.copy(sh.c).sub(ownerP.c).multiplyScalar(oS).applyQuaternion(oQ).add(oPos);
          maxErr = Math.max(maxErr, goalPos.distanceTo(sh.pos) / Math.max(1, R), Math.abs(sh.s - oS) / Math.max(0.001, oS));
        }

        sh.mesh.visible = !L.away;
        sh.mesh.matrix.compose(sh.pos, sh.q, tmpScale.set(sh.s, sh.s, sh.s));
        sh.mesh.matrix.multiply(tmpMat4.makeTranslation(-sh.c.x, -sh.c.y, -sh.c.z));
        sh.mesh.matrixWorldNeedsUpdate = true;
        expandReg(sh.pos.x + vw / 2, vh / 2 - sh.pos.y, sh.s * sh.rad * 1.15);
      }

      subJoin = subBuilt && !L.caseOn ? 1 - smoothstep(0.004, 0.09, maxErr) : 0;
      if (subBuilt && !L.caseOn && ownerP && (maxErr < 0.004 || h - subReleaseAt > 2.4)) {
        subShards.forEach((sh) => { sh.on = false; sh.mesh.visible = false; });
        ownerP.rndK = 1;
        subHealAt = h;
        const pm = pieceMats.find((x) => x.pi === subOwner);
        const sc = subCache.get(`${activeVariant}:${subOwner}`);
        if (pm && sc) {
          const sp = pm.m.uniforms.uSeamP.value;
          for (let i = 0; i < sp.length; i++) {
            const pt = sc.sub[i];
            if (pt) sp[i].set(pt[0], pt[1], pt[2]);
            else sp[i].set(99, 99, 99);
          }
          pm.m.uniforms.uSeam.value = 1;
          pm.m.uniforms.uHealR.value = -0.32;
          subHealTarget = { m: pm.m, at: h };
        }
        subBuilt = false;
        subReleaseAt = 0;
      }
      subDockF = 1;
      if (subHealAt > 0) {
        const t = (h - subHealAt) / 0.35;
        if (!ownerP || subBuilt || t >= 1 || L.away || L.caseOn) subHealAt = 0;
        else {
          subDockF = 1 - easeIO(clamp(t));
          subJoin = 1;
          for (const sh of subShards) {
            const p = new THREE.Vector3().copy(sh.c).sub(ownerP.c).multiplyScalar(oS).applyQuaternion(oQ).add(oPos);
            sh.mesh.matrix.compose(p, oQ, tmpScale.set(oS, oS, oS));
            sh.mesh.matrix.multiply(tmpMat4.makeTranslation(-sh.c.x, -sh.c.y, -sh.c.z));
            sh.mesh.matrixWorldNeedsUpdate = true;
            sh.mesh.visible = true;
            sh.mesh.renderOrder = 2;
          }
        }
      }
      if (ownerP && subBuilt) ownerP.mesh.visible = false;
    }

    // Update chips & dust
    let activeChips = 0;
    chips.forEach((c, idx) => {
      if (suppressDreamCrystal && c.kd === 3) c.on = false;
      if (!c.on) {
        chipAlpha[idx] = 0;
        tmpMat4.makeScale(0, 0, 0);
        chipMesh.setMatrixAt(idx, tmpMat4);
        return;
      }
      if (c.kd === 2) {
        const target = L.caseOn ? state.caseChips?.[c.si || 0] : null;
        let gx = L.x - vw / 2, gy = -(L.y - vh / 2), gz = 0, al = fadeVal;
        if (target) { gx = target.x - vw / 2; gy = -(target.y - vh / 2); gz = target.z || 0; }
        else {
          c.life -= stepDt / 0.75;
          al = clamp(c.life * 1.6) * fadeVal;
          if (c.life <= 0) { c.on = false; chipAlpha[idx] = 0; tmpMat4.makeScale(0, 0, 0); chipMesh.setMatrixAt(idx, tmpMat4); return; }
        }
        const k = target ? 22 : 40;
        const damp = 2 * Math.sqrt(k) * 0.82;
        c.v.x += ((gx - c.p.x) * k - c.v.x * damp) * stepDt;
        c.v.y += ((gy - c.p.y) * k - c.v.y * damp) * stepDt;
        c.v.z += ((gz - c.p.z) * k - c.v.z * damp) * stepDt;
        c.p.addScaledVector(c.v, stepDt);
        c.w.multiplyScalar(Math.exp(-stepDt * 1.2));
        spinStep(c.q, c.w, stepDt);
        const sc = c.s * (target ? 1 : 0.4 + 0.6 * clamp(c.life));
        tmpMat4.compose(c.p, c.q, tmpScale.set(sc, sc, sc));
        chipMesh.setMatrixAt(idx, tmpMat4);
        chipAlpha[idx] = al;
        if (al > 0.01) { expandReg(c.p.x + vw / 2, vh / 2 - c.p.y, sc * 2); activeChips++; }
        return;
      }

      c.life -= c.float ? stepDt / (c.kd === 3 ? ((state.geoOpen || 0) > 0.02 ? c.fd : 1.1) : L.split > 0.4 ? c.fd : 0.45) : stepDt / c.dur;
      if (c.life <= 0) {
        c.on = false;
        chipAlpha[idx] = 0;
        tmpMat4.makeScale(0, 0, 0);
        chipMesh.setMatrixAt(idx, tmpMat4);
        return;
      }
      c.v.y -= c.grav * stepDt;
      if (c.kd === 3) {
        const winR = state.geoWin || 0;
        const r = Math.hypot(c.p.x, c.p.y) || 1;
        if (winR > 0 && r < winR * 1.14) {
          c.v.x += (c.p.x / r) * (winR * 1.14 - r) * 9 * stepDt;
          c.v.y += (c.p.y / r) * (winR * 1.14 - r) * 9 * stepDt;
        }
      }
      c.v.multiplyScalar(Math.exp(-stepDt * (c.float ? 3.2 : 0.6)));
      if (c.float) c.w.multiplyScalar(Math.exp(-stepDt * 0.7));
      c.p.addScaledVector(c.v, stepDt);
      spinStep(c.q, c.w, stepDt);
      tmpMat4.compose(c.p, c.q, tmpScale.set(c.s, c.s, c.s));
      chipMesh.setMatrixAt(idx, tmpMat4);
      chipAlpha[idx] = Math.min(1, c.life * 4) * Math.min(1, c.life * 2);
      expandReg(c.p.x + vw / 2, vh / 2 - c.p.y, c.s * 2);
      activeChips++;
    });
    chipMesh.instanceMatrix.needsUpdate = true;
    chipAlphaAttr.needsUpdate = true;
    chipMesh.visible = activeChips > 0;

    let activeDust = 0;
    dustItems.forEach((d, idx) => {
      if (suppressDreamCrystal && d.kd === 3) d.on = false;
      if (!d.on) { dustAl[idx] = 0; return; }
      d.life -= d.float ? stepDt / (d.kd === 3 ? ((state.geoOpen || 0) > 0.02 ? d.fd : 1.1) : L.split > 0.4 ? d.fd : 0.45) : stepDt / d.dur;
      if (d.life <= 0) { d.on = false; dustAl[idx] = 0; return; }
      if (!d.float) d.vy -= 220 * stepDt;
      const damp = Math.exp(-stepDt * (d.float ? 3 : 1.1));
      d.vx *= damp; d.vy *= damp; d.vz *= damp;
      d.x += d.vx * stepDt; d.y += d.vy * stepDt; d.z += d.vz * stepDt;
      dustPos[idx * 3] = d.x; dustPos[idx * 3 + 1] = d.y; dustPos[idx * 3 + 2] = d.z;
      dustSz[idx] = d.s;
      dustAl[idx] = Math.min(1, d.life * 3);
      activeDust++;
    });
    dustPosAttr.needsUpdate = true;
    dustSzAttr.needsUpdate = true;
    dustAlAttr.needsUpdate = true;
    dustPts.visible = activeDust > 0;

    const isSubActive = Boolean(subBuilt && !L.caseOn && subOwner >= 0 && subShards.some((s) => s.on));
    const isSplit = !suppressPieces && piecesReady && (isSubActive || pieces.some((p) => p.free && !p.gone));
    crystalMesh.visible = crystalLoaded && !suppressDreamCrystal && !isSplit && !L.away && crystalPresence > 0.005;
    if (crystalMesh.visible) {
      expandReg(L.x, L.y, R * 1.65 + 8);
    }

    // Hide rect clipping during Selected Works horizontal scroll
    const hideRects = state.hideRects || [];
    for (let i = 0; i < 6; i++) {
      if (hideRects[i]) uniforms.uHideR.value[i].set(hideRects[i][0], hideRects[i][1], hideRects[i][2], hideRects[i][3]);
    }
    uniforms.uHideN.value = Math.min(6, hideRects.length);

    const effR = isSplit && anyFree ? (pieceRadiusSum + R * pieces.filter((p) => !p.free && !p.gone).length) / Math.max(1, pieces.length) : R;
    const regCx = (regX0 + regX1) / 2;
    const regCy = (regY0 + regY1) / 2;
    const regHalf = Math.min(Math.max(regX1 - regX0, regY1 - regY0) / 2 + 8, Math.max(vw, vh) * 0.75);
    const snapHalf = Math.min(Math.ceil(regHalf / 48) * 48, Math.max(vw, vh) * 0.75);
    regCur.x = Math.floor(regCx - snapHalf);
    regCur.y = Math.floor(regCy - snapHalf);
    regCur.w = regCur.h = Math.ceil(2 * snapHalf);

    const sky0 = state.sky?.[0];
    const key = `${regCur.x}|${regCur.y}|${regCur.w}|${Math.round(window.scrollY)}|${(state.night || 0).toFixed(2)}|${sky0 ? sky0.map(Math.round).join(',') : ''}|${L.caseZ && L.caseOn ? 1 : 0}`;
    if (key !== lastPaintAt || now - lastPaintAt > 30 || state.runOn) {
      if (key !== lastKey || now - lastPaintAt > 24) {
        lastKey = key;
        lastPaintAt = now;
        regTex.x = regCur.x; regTex.y = regCur.y; regTex.w = regCur.w; regTex.h = regCur.h;
        if (L.caseZ && L.caseOn) {
          backCtx.setTransform(1, 0, 0, 1, 0, 0);
          backCtx.globalAlpha = 1;
          backCtx.fillStyle = 'rgb(236,234,228)';
          backCtx.fillRect(0, 0, backSize, backSize);
        } else {
          painter.paint(regCur, backSize / Math.max(1, regCur.w), vw, vh, state.sky, state.night || 0);
        }
        backTex.needsUpdate = true;
      }
    }

    if (L.countTxt && L.countTxt !== lastCountTxt) {
      lastCountTxt = L.countTxt;
      drawAwardText(lastCountTxt);
      memTextures[awardIdx].ok = true;
    }

    uniforms.uReg.value.set(regTex.x, regTex.y, regTex.w, regTex.h);
    uniforms.uView.value.set(vw, vh);
    rpxSm = rpxSm > 0 ? rpxSm + (effR - rpxSm) * (1 - Math.exp(-dt * 5)) : effR;
    uniforms.uRpx.value = rpxSm;
    uniforms.uForm.value = L.frost ?? 1;
    uniforms.uK.value = 0.26 + (L.mag - 1) * 1.1;
    uniforms.uHover.value = L.hov || 0;

    if (wasSplit && !isSplit && piecesReady && !L.away) healStart = h;
    wasSplit = isSplit;
    const healT = healStart > 0 ? (h - healStart) / 1.55 : 2;
    if (isSplit) healStart = 0;
    seamState.seam = !isSplit && healT < 1 ? smoothstep(0, 0.14, healT) * (1 - smoothstep(0.8, 1, healT)) : 0;
    seamState.tir = !isSplit && healT < 1 ? smoothstep(0.7, 1, healT) : 1;
    seamState.healR = !isSplit ? -0.32 + 1.78 * easeIO(clamp((healT - 0.14) / 0.86)) : -0.32;
    if (subHealTarget) {
      const t = (h - subHealTarget.at) / 1.24;
      subHealTarget.m.uniforms.uSeam.value = t < 1 ? 1 - smoothstep(0.8, 1, t) : 0;
      subHealTarget.m.uniforms.uHealR.value = -0.32 + 1.78 * easeIO(clamp((t - 0.12) / 0.88));
      subHealTarget.m.uniformsNeedUpdate = true;
      if (t >= 1) subHealTarget = null;
    }

    const crackTarget = isSplit || suppressDreamCrystal ? 0 : clamp(L.crack || 0);
    const crackGlowTarget = isSplit || suppressDreamCrystal ? 0 : clamp(L.crackGlow || 0);
    crackSm = isSplit || suppressDreamCrystal ? 0 : crackSm + (crackTarget - crackSm) * (1 - Math.exp(-dt * 6));
    crackGlowSm = isSplit || suppressDreamCrystal ? 0 : crackGlowSm + (crackGlowTarget - crackGlowSm) * (1 - Math.exp(-dt * 6));
    uniforms.uCrack.value = crackSm;
    uniforms.uCrackGlow.value = crackGlowSm;
    chipUniforms.uGlow.value = suppressDreamCrystal ? 0 : clamp(L.crackGlow || 0);

    // Emblem transitions inside crystal
    const targetMem = L.memI ?? -1;
    const swapDur = 0.75;
    if (memSwap.mix <= 0 && targetMem !== memSwap.a) {
      if (memSwap.a < 0 || !memTextures[memSwap.a]?.ok || (L.memK || 0) < 0.04) memSwap.a = targetMem;
      else if (targetMem >= 0 && memTextures[targetMem]?.ok) {
        memSwap.b = targetMem;
        swapState.at = h;
        swapState.psi0 = swapState.psi;
        swapState.F = Math.PI - 0.15 - swapState.psi0 - 0.13 * swapDur;
        L.turnV += 4.2;
      }
    }
    if (memSwap.b >= 0) {
      memSwap.mix = Math.min(1, memSwap.mix + dt / swapDur);
      if (memSwap.mix >= 1) {
        memSwap.a = memSwap.b;
        memSwap.b = -1;
        memSwap.mix = 0;
        memAlpha.ia = memSwap.a;
        memAlpha.a = +Boolean(memTextures[memSwap.a]?.ok);
      }
    }
    const texA = memTextures[memSwap.a];
    const texB = memSwap.b >= 0 ? memTextures[memSwap.b] : null;
    uniforms.tMemA.value = texA?.ok ? texA.tex : emptyTex;
    uniforms.tMemB.value = texB?.ok ? texB.tex : emptyTex;
    const hasA = +Boolean(texA?.ok);
    if (memSwap.a !== memAlpha.ia) { memAlpha.ia = memSwap.a; memAlpha.a = (L.memK || 0) < 0.04 ? hasA : 0; }
    memAlpha.a += (hasA - memAlpha.a) * (1 - Math.exp(-dt * 4));
    uniforms.uHasM.value.set(0, 0);
    const setAsp = (asp, vec, offset) => { vec.setComponent(offset, asp >= 1 ? 0.5 : 0.5 / asp); vec.setComponent(offset + 1, asp >= 1 ? 0.5 * asp : 0.5); };
    if (texA?.ok) setAsp(texA.asp, uniforms.uMemS.value, 0);
    if (texB?.ok) setAsp(texB.asp, uniforms.uMemS.value, 2);

    if (memSwap.b >= 0) {
      const psi = swapState.psi0 + 0.13 * memSwap.mix * swapDur + (swapState.F * swapCurve(memSwap.mix)) / Math.PI;
      swapState.fv = 0.13 + ((swapState.F / Math.PI) * (swapCurve(Math.min(1, memSwap.mix + 0.01)) - swapCurve(memSwap.mix))) / 0.01 / swapDur;
      swapState.over = psi >= swapState.edge;
      swapState.psi = swapState.over ? psi - Math.PI : psi;
    } else {
      swapState.fv = 0.13;
      swapState.over = false;
      swapState.psi += 0.13 * dt;
      if (swapState.psi > swapState.edge) swapState.psi -= Math.PI;
    }
    uniforms.uMemMix.value = memSwap.b >= 0 && swapState.over ? 1 : 0;
    splitBlend += (splitTarget - splitBlend) * (1 - Math.exp(-dt * (splitTarget > splitBlend ? 12 : 3.5)));
    uniforms.uMemK.value = 0;

    uniforms.uDream.value = suppressDreamCrystal ? 0 : L.dream;
    uniforms.uNight.value = suppressDreamCrystal ? 0 : L.nightK;
    uniforms.uTime.value = m;
    if (iceLoadedAt > 0) {
      const tIce = Math.min(1, (now - iceLoadedAt) / 900);
      uniforms.uIce.value = tIce * tIce * (3 - 2 * tIce);
    }
    uniforms.uRing.value = L.ring;
    apartSm = isSplit ? 1 : apartSm * Math.exp(-dt * 2);
    if (apartSm < 0.002) apartSm = 0;
    uniforms.uApart.value = apartSm;
    uniforms.uActive.value = clamp(L.wAct || 0);

    // Per-piece logo uniforms
    const pActs = L.pieceAct || [0, 0, 0];
    const mixKeep = 1 - smoothstep(0.3, 0.8, L.split || 0);
    for (const pm of pieceMats) {
      const mt = memTextures[pm.k];
      const u = pm.m.uniforms;
      u.tMemA.value = mt?.ok ? mt.tex : emptyTex;
      u.uHasM.value.set(0, 0);
      if (mt?.ok) setAsp(mt.asp, u.uMemS.value, 0);
      const isSub = subBuilt && pm.pi === subOwner;
      const targetMk = isSub ? 0 : smoothstep(0.3, 0.8, L.split) * (L.pieceMem ?? 0.8) * (pm.cm ?? 1);
      pm.mkS = isSub ? 0 : targetMk > (pm.mkS ?? 0) ? (pm.mkS ?? 0) + (targetMk - (pm.mkS ?? 0)) * (1 - Math.exp(-dt * 1.7)) : targetMk;
      u.uMemK.value = 0;
      const piece = pieces[pm.pi];
      const mixA = isSplit && piece && piece.free && !piece.gone ? mixKeep : 0;
      u.uMemMix.value = mixA;
      u.uOwnMem.value = 1 - mixA;
      u.uMemC.value = mixA * easeIO(memSwap.mix);
      if (mixA > 0) {
        u.tMemB.value = uniforms.tMemA.value;
        u.uHasM.value.y = 0;
        u.uMemS.value.z = uniforms.uMemS.value.x;
        u.uMemS.value.w = uniforms.uMemS.value.y;
        u.tMemC.value = uniforms.tMemB.value;
        u.uMemSC.value.set(uniforms.uMemS.value.z, uniforms.uMemS.value.w);
        u.uMemK.value = 0;
      }
      pm.base = clamp(pActs[pm.k] || 0);
      u.uActive.value = Math.max(pm.base, clamp(L.wAct || 0));
    }

    const visFade = L.caseZ ? clamp(L.caseVis ?? 1) : 1;
    fadeVal += (visFade - fadeVal) * (1 - Math.exp(-dt * 6));
    const crystalFade = suppressDreamCrystal ? 0 : fadeVal * logoEase * crystalPresence;
    uniforms.uFade.value = crystalFade;
    crystalGlassMat.opacity = crystalFade;
    heroCrystalUniforms.uHeroResolution.value.set(vw * dpr, vh * dpr);
    for (const pm of pieceMats) {
      pm.m.uniforms.uFade.value = fadeVal;
      const cmT = L.caseOn ? +(pm.k === L.caseI) : 1;
      pm.cm = (pm.cm ?? 1) + (cmT - (pm.cm ?? 1)) * (1 - Math.exp(-dt * 4));
    }

    // Render pass (main + optional Case Study overlay)
    const useCase = Boolean(L.caseZ && state.caseCanvas === caseIceCanvas && caseIceCanvas.isConnected);
    if (useCase) ensureCaseRenderer();
    else if (caseRenderer) caseRenderer.clear();

    const renderToCase = Boolean(useCase && caseRenderer);
    const renderToMain = !renderToCase || Boolean(L.caseBoth);
    if (caseRenderer && (caseW !== vw || caseH !== vh)) {
      caseW = vw; caseH = vh;
      caseRenderer.setSize(vw, vh, false);
    }

    const renderScene = (targetRenderer, isCasePass = false) => {
      uniforms.uHideN.value = isCasePass ? 0 : Math.min(6, hideRects.length);
      chipMesh.visible = false;
      dustPts.visible = false;
      pearlOrbitGroup.visible = false;

      const hiddenHeld = [];
      const occludeHeld = [];
      if (isCasePass) {
        for (const p of pieces) {
          if ((p.hold || p.caseHeld) && p.mesh.visible) {
            p.mesh.visible = false;
            hiddenHeld.push(p.mesh);
            if (!L.caseOn) occludeHeld.push(p.mesh);
          }
        }
      }

      const cVis = crystalMesh.visible;
      const hasCrystalBackPass = isSplit;
      crystalMesh.visible = false;
      pieces.forEach((p) => (p.mesh.material = backNormalMat));
      subShards.forEach((s) => (s.mesh.material = backNormalMat));

      targetRenderer.setRenderTarget(backTarget);
      targetRenderer.setClearColor(0, 0);
      targetRenderer.clear();
      if (hasCrystalBackPass) targetRenderer.render(scene, camera);
      targetRenderer.setRenderTarget(null);

      crystalMesh.visible = cVis;
      pieces.forEach((p, idx) => (p.mesh.material = getPieceMat(idx)));
      subShards.forEach((s) => (s.mesh.material = subOwner >= 0 ? getPieceMat(subOwner) : crystalMat));
      pearlOrbitGroup.visible = pearlsActive && !isCasePass;

      if (!isCasePass && cVis && crystalFade > 0.001) {
        const depthHalf = Math.max(80, R * 1.35);
        const depthNear = camZ - depthHalf;
        const depthRange = depthHalf * 2.0;
        crystalBackfaceMat.uniforms.uDepthNear.value = depthNear;
        crystalBackfaceMat.uniforms.uDepthRange.value = depthRange;
        heroCrystalUniforms.uDepthNear.value = depthNear;
        heroCrystalUniforms.uDepthRange.value = depthRange;

        // Pass A: Render synced 2.5D Hero backdrop + 10 pearls into refractionRT
        syncRefractionBackdrop();
        crystalMesh.visible = false;
        refractionBgQuad.visible = true;
        targetRenderer.setRenderTarget(refractionRT);
        targetRenderer.setClearColor(0, 0);
        targetRenderer.clear();
        targetRenderer.render(scene, camera);
        targetRenderer.setRenderTarget(null);
        refractionBgQuad.visible = false;

        // Pass B: Render crystal back-face normals + linear depth into backfaceRT
        crystalMesh.visible = true;
        pearlOrbitGroup.visible = false;
        for (const cm of crystalMeshes) cm.material = crystalBackfaceMat;
        targetRenderer.setRenderTarget(backfaceRT);
        targetRenderer.setClearColor(0, 0);
        targetRenderer.clear();
        targetRenderer.render(scene, camera);
        targetRenderer.setRenderTarget(null);
        for (const cm of crystalMeshes) cm.material = crystalGlassMat;
        pearlOrbitGroup.visible = pearlsActive;
      }

      chipMesh.visible = activeChips > 0;
      dustPts.visible = activeDust > 0;

      for (const m of occludeHeld) { m.visible = true; m.material = occludeMat; m.renderOrder = -1; }
      targetRenderer.setClearColor(0, 0);
      targetRenderer.render(scene, camera);
      for (const m of occludeHeld) m.renderOrder = 0;
      for (const m of hiddenHeld) m.visible = true;
    };

    if (renderToMain) renderScene(renderer, false);
    else renderer.clear();

    if (renderToCase) renderScene(caseRenderer, true);

    if (useFgPearl01 && fgPearlRoot?.visible) {
      if (!fgActive) {
        fgActive = true;
        fgCanvas.style.display = 'block';
      }
      fgRenderer.render(fgScene, camera);
    } else if (fgActive) {
      fgActive = false;
      fgRenderer.clear();
      fgCanvas.style.display = 'none';
    }
  };

  rafId = requestAnimationFrame(tick);

  return {
    destroy() {
      disposed = true;
      cancelAnimationFrame(rafId);
      clearTimeout(initPiecesTimer);
      window.removeEventListener('resize', onResize);
      canvasEl.classList.remove('a7-canvas-behind');
      disposeObjectResources(fgScene);
      fgEnvRT.dispose();
      fgScene.environment = null;
      fgRenderer.dispose();
      fgCanvas.remove();
      disposeObjectResources(crystalMesh);
      crystalGlassMat.dispose();
      heroEnvRT.dispose();
      crystalBackfaceMat.dispose();
      refractionBgQuad.geometry.dispose();
      refractionBgMat.dispose();
      refractionColorTex?.dispose();
      refractionDepthTex?.dispose();
      aboutVideoTex?.dispose();
      aboutPosterTex?.dispose();
      refractionRT.dispose();
      backfaceRT.dispose();
      disposeObjectResources(pearlOrbitGroup);
      liquidMergeGeo.dispose();
      liquidMergeMat.dispose();
      scene.remove(pearlOrbitGroup);
      envRT.dispose();
      scene.environment = null;
      pieces.forEach((p) => p.mesh.geometry.dispose());
      chipGeo.dispose();
      dustGeo.dispose();
      crystalMat.dispose();
      chipMesh.material.dispose();
      backNormalMat.dispose();
      backTarget.dispose();
      dockBackTarget.dispose();
      occludeMat.dispose();
      caseRenderer?.dispose();
      caseIceCanvas.remove();
      backTex.dispose();
      awardCanvas.t.dispose();
      memTextures.forEach((m) => m.tex?.dispose());
      flutedGlass?.destroy();
      if (state.contactGlass === flutedGlass) state.contactGlass = null;
      contactLogoEmergence?.destroy();
      if (state.contactLogoEmergence === contactLogoEmergence) state.contactLogoEmergence = null;
      donationHelix?.destroy();
      if (state.donationHelix === donationHelix) state.donationHelix = null;
      renderer.dispose();
    },
  };
}
