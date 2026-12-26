/**
 * SENSE Health — Interactive 3D DNA Particle Animation (V4.0)
 * Reference-matched sculptural 3-lobe double helix composed of dual-tone (#FFFFFF / #D1CAB5)
 * 3D-shaded spherical particles in micro, medium, and large sizes, preserving the exact
 * approved single-point opening animation, 24s Y-rotation, floating motion, and original
 * neuron mouse-hover repulsion physics.
 */

/* ========================================================================
   APPROVED MOTION & INTERACTION CONFIGURATION (UNCHANGED)
======================================================================== */
const DNA_CONFIG = {
  // Helical Proportions
  DNA_HEIGHT: 16.0,
  HELIX_RADIUS: 2.55,
  HELIX_TURNS: 1.62,
  INITIAL_PHASE: 0.58 * Math.PI,
  STRAND_THICKNESS: 0.42,

  // Base-Pair Connections
  BASE_PAIR_COUNT: 20,
  BASE_PAIR_BEADS: 15,

  // Particle Budgets
  DESKTOP_PARTICLE_COUNT: 20000,      // >= 1024px
  TABLET_PARTICLE_COUNT: 12000,       // 768px – 1023px
  MOBILE_PARTICLE_COUNT: 7500,        // < 768px

  // Approved Continuous Rotation & Subtle Float
  ROTATION_DURATION: 24,
  FLOAT_AMPLITUDE: 0.08,
  FLOAT_FREQUENCY: 0.6,

  // Approved Single-Point Opening Animation
  INTRO_DURATION: 2.5,
  SCATTER_STRENGTH: 6.5,

  // Approved Original Neuron Mouse-Hover Physics Constants (60 Hz fixed step)
  REPEL: 7.0,
  REPEL_FORCE: 0.010,
  SPRING_STRENGTH: 0.0012,
  VELOCITY_DAMPING: 0.94
};

/* ========================================================================
   CENTRALIZED VISUAL & MATERIAL CONFIGURATION (V4.0)
======================================================================== */
const DNA_VISUAL_CONFIG = {
  lightColor: '#FFFFFF',              // Illuminated porcelain white surface
  shadowColor: '#D1CAB5',             // Warm beige shaded surface (RGB: 209, 202, 181)

  microParticleRatio: 0.40,
  mediumParticleRatio: 0.45,
  largeParticleRatio: 0.15,

  microSizeMin: 0.35,
  microSizeMax: 0.65,

  mediumSizeMin: 0.65,
  mediumSizeMax: 1.0,

  largeSizeMin: 1.0,
  largeSizeMax: 1.45,

  baseSizeDesktop: 0.39,
  baseSizeMobile: 0.40,
  opacity: 1.0,

  lightDirection: [-0.45, 0.65, 0.85],

  sphericalShading: true,
  taperEnds: true
};

(function () {
  let activeCleanup = null;

  /* Deterministic PRNG (Mulberry32) */
  function createRng(seed) {
    let a = seed >>> 0;
    return function () {
      a |= 0;
      a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function clamp(v, min, max) {
    return v < min ? min : (v > max ? max : v);
  }

  function smoothstep(t) {
    const x = clamp(t, 0, 1);
    return x * x * (3 - 2 * x);
  }

  function easeOutCubic(t) {
    const x = 1 - clamp(t, 0, 1);
    return 1 - x * x * x;
  }

  function easeInOutCubic(t) {
    const x = clamp(t, 0, 1);
    return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
  }

  function normalize3(x, y, z) {
    const len = Math.sqrt(x * x + y * y + z * z) || 1;
    return [x / len, y / len, z / len];
  }

  function cross3(ax, ay, az, bx, by, bz) {
    return [
      ay * bz - az * by,
      az * bx - ax * bz,
      ax * by - ay * bx
    ];
  }

  /* Smooth radius taper toward curved top & bottom tips */
  function getHelixRadiusAt(t, cfg, vcfg) {
    if (!vcfg.taperEnds) return cfg.HELIX_RADIUS;
    const endDist = Math.min(t, 1 - t);
    if (endDist >= 0.16) return cfg.HELIX_RADIUS;
    const u = smoothstep(endDist / 0.16);
    return cfg.HELIX_RADIUS * (0.42 + 0.58 * u);
  }

  /* Pick particle size multiplier matching 40% micro / 45% medium / 15% large */
  function sampleSizeCategory(rng, vcfg, bias) {
    // bias < 0 shifts toward smaller particles (edges, tips, rungs); bias > 0 favors larger core spheres
    const r = clamp(rng() + bias, 0, 0.9999);
    const microCut = vcfg.microParticleRatio;
    const medCut = microCut + vcfg.mediumParticleRatio;
    if (r < microCut) {
      return vcfg.microSizeMin + rng() * (vcfg.microSizeMax - vcfg.microSizeMin);
    }
    if (r < medCut) {
      return vcfg.mediumSizeMin + rng() * (vcfg.mediumSizeMax - vcfg.mediumSizeMin);
    }
    return vcfg.largeSizeMin + rng() * (vcfg.largeSizeMax - vcfg.largeSizeMin);
  }

  /* Build reference-matched 3-lobe volumetric DNA double helix with per-particle sizes */
  function buildReferenceDna(cfg, vcfg, totalCount) {
    const rng = createRng(20260411);

    // ~7% dedicated to slender beaded base-pair rungs; ~93% to thick sculpted outer strands
    const bpCount = cfg.BASE_PAIR_COUNT;
    const beadsPerRung = cfg.BASE_PAIR_BEADS;
    const particlesPerBead = Math.max(2, Math.round((totalCount * 0.075) / (bpCount * beadsPerRung)));
    const bpTotalParticles = bpCount * beadsPerRung * particlesPerBead;
    const strandBudget = Math.max(1000, totalCount - bpTotalParticles);
    const strand1Count = Math.floor(strandBudget / 2);
    const strand2Count = strandBudget - strand1Count;

    const rawPts = [];
    const rawSizes = [];
    const rawNormalizedY = [];

    const omega = Math.PI * 2 * cfg.HELIX_TURNS;

    // 1. Two thick, organic outer helical strands with single graceful curved tapered tips:
    // Strand 0 tucks cleanly at bottom crossover (0.11) and sweeps into the upper plume (1.00);
    // Strand 1 sweeps into the lower plume (0.00) and tucks cleanly at top crossover (0.89).
    const strandRanges = [
      { minT: 0.11, maxT: 1.00, phase: cfg.INITIAL_PHASE, count: strand1Count },
      { minT: 0.00, maxT: 0.89, phase: cfg.INITIAL_PHASE + Math.PI, count: strand2Count }
    ];

    for (let s = 0; s < 2; s++) {
      const { minT, maxT, phase, count } = strandRanges[s];
      const span = maxT - minT;

      for (let i = 0; i < count; i++) {
        // Slightly reduce density near the extreme tapered tips
        const uRaw = (i + rng()) / count;
        const centered = uRaw * 2 - 1;
        const uWarped = (centered * (0.93 + 0.07 * centered * centered) + 1) * 0.5;
        const t = clamp(minT + uWarped * span, minT, maxT);

        // Local normalized distance to this strand's own termination ends
        const localEndDist = Math.min(t - minT, maxT - t) / span;
        const endTaper = vcfg.taperEnds && localEndDist < 0.16
          ? 0.24 + 0.76 * smoothstep(localEndDist / 0.16)
          : 1.0;

        const theta = t * omega + phase;
        const cosT = Math.cos(theta);
        const sinT = Math.sin(theta);

        const radius = getHelixRadiusAt(t, cfg, vcfg);
        const cx = radius * cosT;
        const cy = (t - 0.5) * cfg.DNA_HEIGHT;
        const cz = radius * sinT;

        // Tangent T, orthogonal inward normal N, binormal B
        const tx = -radius * omega * sinT;
        const ty = cfg.DNA_HEIGHT;
        const tz = radius * omega * cosT;
        const T = normalize3(tx, ty, tz);
        const N = [-cosT, 0, -sinT];
        const B = cross3(T[0], T[1], T[2], N[0], N[1], N[2]);

        // Cross-sectional radial placement: dense sculptural core + delicate outer edge
        const rChoice = rng();
        const radialNorm = rChoice < 0.72
          ? Math.pow(rng(), 0.78) * 0.82
          : 0.62 + rng() * 0.45;
        const radialDistance = cfg.STRAND_THICKNESS * endTaper * radialNorm;
        const radialAngle = rng() * Math.PI * 2;

        const offN = radialDistance * Math.cos(radialAngle);
        const offB = radialDistance * Math.sin(radialAngle);
        const offT = (rng() - 0.5) * 0.07;

        rawPts.push(
          cx + N[0] * offN + B[0] * offB + T[0] * offT,
          cy + N[1] * offN + B[1] * offB + T[1] * offT,
          cz + N[2] * offN + B[2] * offB + T[2] * offT
        );

        // Larger spheres sit near the strand crest/body; smaller spheres populate edges & tips
        let sizeBias = 0;
        if (radialNorm > 0.78) sizeBias = -0.26;
        else if (radialNorm < 0.42) sizeBias = 0.16;

        let pSize = sampleSizeCategory(rng, vcfg, sizeBias);
        if (vcfg.taperEnds && localEndDist < 0.15) {
          pSize *= 0.42 + 0.58 * smoothstep(localEndDist / 0.15);
        }
        rawSizes.push(pSize);
        rawNormalizedY.push((t - 0.5) * 2);
      }
    }

    // 2. Crisp beaded horizontal base-pair connections (predominantly micro & medium spheres)
    const bpStart = 0.10;
    const bpEnd = 0.89;
    for (let b = 0; b < bpCount; b++) {
      const u = bpCount > 1 ? b / (bpCount - 1) : 0.5;
      const t = bpStart + u * (bpEnd - bpStart);
      const theta = t * omega + cfg.INITIAL_PHASE;
      const radius = getHelixRadiusAt(t, cfg, vcfg);

      const x1 = radius * Math.cos(theta);
      const y  = (t - 0.5) * cfg.DNA_HEIGHT;
      const z1 = radius * Math.sin(theta);
      const x2 = -x1;
      const z2 = -z1;

      for (let k = 0; k < beadsPerRung; k++) {
        const frac = beadsPerRung > 1 ? k / (beadsPerRung - 1) : 0.5;
        const s = 0.05 + frac * 0.90;
        const bx = x1 + (x2 - x1) * s;
        const bz = z1 + (z2 - z1) * s;

        for (let m = 0; m < particlesPerBead; m++) {
          // Tight cluster per bead station so each rung reads as clean individual spheres
          const jScale = m === 0 ? 0.015 : 0.045;
          rawPts.push(
            bx + (rng() - 0.5) * jScale,
            y  + (rng() - 0.5) * jScale,
            bz + (rng() - 0.5) * jScale
          );
          const rungSize = m === 0
            ? vcfg.mediumSizeMin + rng() * (vcfg.mediumSizeMax - vcfg.mediumSizeMin) * 0.72
            : vcfg.microSizeMin + 0.12 + rng() * (vcfg.microSizeMax - vcfg.microSizeMin);
          rawSizes.push(rungSize);
          rawNormalizedY.push((t - 0.5) * 2);
        }
      }
    }

    const particleCount = Math.floor(rawPts.length / 3);
    const originalPositions = new Float32Array(rawPts);
    const positions = new Float32Array(particleCount * 3);
    const startPositions = new Float32Array(particleCount * 3);
    const scatterPositions = new Float32Array(particleCount * 3);
    const velocities = new Float32Array(particleCount * 3);
    const particleSizes = new Float32Array(rawSizes);
    const p2Delays = new Float32Array(particleCount);
    const p3Delays = new Float32Array(particleCount);

    for (let i = 0; i < particleCount; i++) {
      const ix = i * 3;

      // Stage 1: single concentrated point at geometric center (0, 0, 0)
      const sr = 0.015 + rng() * 0.14;
      const sth = rng() * Math.PI * 2;
      const sph = Math.acos(2 * rng() - 1);
      const sx = sr * Math.sin(sph) * Math.cos(sth);
      const sy = sr * Math.sin(sph) * Math.sin(sth);
      const sz = sr * Math.cos(sph);

      startPositions[ix]     = sx;
      startPositions[ix + 1] = sy;
      startPositions[ix + 2] = sz;

      positions[ix]     = sx;
      positions[ix + 1] = sy;
      positions[ix + 2] = sz;

      // Stage 2: organic 3D scatter cloud
      const scTh = rng() * Math.PI * 2;
      const scPh = Math.acos(2 * rng() - 1);
      const scR = cfg.SCATTER_STRENGTH * (0.30 + 0.70 * Math.cbrt(rng()));
      scatterPositions[ix]     = originalPositions[ix]     * 0.30 + scR * Math.sin(scPh) * Math.cos(scTh) * 0.75;
      scatterPositions[ix + 1] = originalPositions[ix + 1] * 0.50 + scR * Math.cos(scPh) * 0.80;
      scatterPositions[ix + 2] = originalPositions[ix + 2] * 0.30 + scR * Math.sin(scPh) * Math.sin(scTh) * 0.75;

      p2Delays[i] = rng() * 0.14;
      const centerProx = 1 - Math.abs(rawNormalizedY[i]);
      p3Delays[i] = clamp(centerProx * 0.14 + rng() * 0.14, 0, 0.28);
    }

    return {
      particleCount,
      originalPositions,
      positions,
      startPositions,
      scatterPositions,
      velocities,
      particleSizes,
      p2Delays,
      p3Delays
    };
  }

  /* Custom Three.js ShaderMaterial rendering 3D-shaded white/warm-beige porcelain spheres */
  function createSphericalDnaMaterial(vcfg, baseSize, initialScale, camZ, helixRadius) {
    const lightDir = new THREE.Vector3(
      vcfg.lightDirection[0],
      vcfg.lightDirection[1],
      vcfg.lightDirection[2]
    ).normalize();

    const uniforms = {
      uLightColor: { value: new THREE.Color(vcfg.lightColor) },
      uShadowColor: { value: new THREE.Color(vcfg.shadowColor) },
      uLightDir: { value: lightDir },
      uBaseSize: { value: baseSize },
      uScale: { value: initialScale },
      uOpacity: { value: vcfg.opacity },
      uDepthNear: { value: camZ - helixRadius * 1.15 },
      uDepthFar: { value: camZ + helixRadius * 1.15 },
      uSphericalShading: { value: vcfg.sphericalShading ? 1.0 : 0.0 }
    };

    const vertexShader = [
      'attribute float aParticleSize;',
      'uniform float uBaseSize;',
      'uniform float uScale;',
      'varying float vViewZ;',
      'void main() {',
      '  vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);',
      '  vViewZ = -mvPosition.z;',
      '  gl_PointSize = uBaseSize * aParticleSize * (uScale / max(-mvPosition.z, 0.1));',
      '  gl_Position = projectionMatrix * mvPosition;',
      '}'
    ].join('\n');

    const fragmentShader = [
      'uniform vec3 uLightColor;',
      'uniform vec3 uShadowColor;',
      'uniform vec3 uLightDir;',
      'uniform float uOpacity;',
      'uniform float uDepthNear;',
      'uniform float uDepthFar;',
      'uniform float uSphericalShading;',
      'varying float vViewZ;',
      'void main() {',
      '  vec2 uv = gl_PointCoord * 2.0 - 1.0;',
      '  float radiusSquared = dot(uv, uv);',
      '  if (radiusSquared > 1.0) discard;',
      '  float r = sqrt(radiusSquared);',
      '  float sphereZ = sqrt(max(0.0, 1.0 - radiusSquared));',
      '  vec3 sphereNormal = normalize(vec3(uv.x, -uv.y, sphereZ));',
      '  float lightAmount = max(dot(sphereNormal, normalize(uLightDir)), 0.0);',
      '  float shading = smoothstep(0.0, 0.95, lightAmount);',
      '  float rim = pow(1.0 - sphereZ, 2.3) * 0.34;',
      '  float depthT = clamp((vViewZ - uDepthNear) / max(uDepthFar - uDepthNear, 0.001), 0.0, 1.0);',
      '  float finalMix = clamp(shading - rim, 0.0, 1.0) * mix(1.0, 0.72, depthT);',
      '  vec3 finalColor = uSphericalShading > 0.5',
      '    ? mix(uShadowColor, uLightColor, finalMix)',
      '    : uShadowColor;',
      '  float alpha = (1.0 - smoothstep(0.84, 1.0, r)) * uOpacity;',
      '  if (alpha < 0.20) discard;',
      '  gl_FragColor = vec4(finalColor, alpha);',
      '  #include <colorspace_fragment>',
      '}'
    ].join('\n');

    return new THREE.ShaderMaterial({
      uniforms,
      vertexShader,
      fragmentShader,
      transparent: true,
      depthTest: true,
      depthWrite: true
    });
  }

  window.__initWovenHero = () => {
    const container = document.getElementById('wovenCanvas');
    if (!container || typeof THREE === 'undefined') return;

    if (typeof activeCleanup === 'function') {
      activeCleanup();
      activeCleanup = null;
    }
    while (container.firstChild) {
      container.removeChild(container.firstChild);
    }

    const cfg = DNA_CONFIG;
    const vcfg = DNA_VISUAL_CONFIG;
    const reducedMotion = !!(
      window.matchMedia &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    );

    const getContainerSize = () => ({
      width: Math.max(container.clientWidth || window.innerWidth || 1, 1),
      height: Math.max(container.clientHeight || window.innerHeight || 1, 1)
    });

    const initialSize = getContainerSize();
    const isMobile = initialSize.width < 768;
    const isTablet = initialSize.width >= 768 && initialSize.width < 1024;
    const targetParticleCount = isMobile
      ? cfg.MOBILE_PARTICLE_COUNT
      : (isTablet ? cfg.TABLET_PARTICLE_COUNT : cfg.DESKTOP_PARTICLE_COUNT);

    /* ── WebGL Renderer ───────────────────────────────────────────────── */
    let renderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: true,
        alpha: true,
        powerPreference: 'high-performance'
      });
    } catch (err) {
      return;
    }

    const pixelRatio = Math.min(window.devicePixelRatio || 1, 2);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.setPixelRatio(pixelRatio);
    renderer.setSize(initialSize.width, initialSize.height);
    container.appendChild(renderer.domElement);

    /* ── Scene & Camera (Approved Framing) ────────────────────────────── */
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(
      70,
      initialSize.width / initialSize.height,
      0.1,
      2000
    );

    let material = null;

    function fitCameraToDna(width, height) {
      const aspect = width / height;
      camera.aspect = aspect;

      const halfFovRad = (70 / 2) * Math.PI / 180;
      const tanHalfFov = Math.tan(halfFovRad);

      const halfHeightNeeded = (cfg.DNA_HEIGHT * 0.5 + cfg.FLOAT_AMPLITUDE) / 0.72;
      const zForHeight = halfHeightNeeded / tanHalfFov;

      const halfWidthNeeded = (cfg.HELIX_RADIUS + cfg.STRAND_THICKNESS) * 1.65;
      const zForWidth = halfWidthNeeded / (tanHalfFov * Math.max(aspect, 0.25));

      const camZ = Math.max(zForHeight, zForWidth, 21.0);
      camera.position.set(0, 0, camZ);
      camera.lookAt(0, 0, 0);
      camera.updateProjectionMatrix();

      if (material) {
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        material.uniforms.uScale.value = height * dpr * 0.5;
        material.uniforms.uDepthNear.value = camZ - cfg.HELIX_RADIUS * 1.15;
        material.uniforms.uDepthFar.value = camZ + cfg.HELIX_RADIUS * 1.15;
      }
    }

    fitCameraToDna(initialSize.width, initialSize.height);

    /* ── DNA Buffers & Spherical ShaderMaterial ───────────────────────── */
    const dna = buildReferenceDna(cfg, vcfg, targetParticleCount);

    if (reducedMotion) {
      dna.positions.set(dna.originalPositions);
    }

    const geometry = new THREE.BufferGeometry();
    const posAttr = new THREE.BufferAttribute(dna.positions, 3);
    posAttr.setUsage(THREE.DynamicDrawUsage);
    geometry.setAttribute('position', posAttr);
    geometry.setAttribute('aParticleSize', new THREE.BufferAttribute(dna.particleSizes, 1));

    const baseSize = isMobile ? vcfg.baseSizeMobile : vcfg.baseSizeDesktop;
    material = createSphericalDnaMaterial(
      vcfg,
      baseSize,
      initialSize.height * pixelRatio * 0.5,
      camera.position.z,
      cfg.HELIX_RADIUS
    );

    const points = new THREE.Points(geometry, material);
    scene.add(points);

    /* ── Static Fallback for prefers-reduced-motion ───────────────────── */
    if (reducedMotion) {
      renderer.render(scene, camera);
      const onReducedResize = () => {
        const s = getContainerSize();
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        renderer.setPixelRatio(dpr);
        renderer.setSize(s.width, s.height);
        fitCameraToDna(s.width, s.height);
        renderer.render(scene, camera);
      };
      window.addEventListener('resize', onReducedResize);
      let ro = null;
      if (typeof ResizeObserver !== 'undefined') {
        ro = new ResizeObserver(onReducedResize);
        ro.observe(container);
      }
      activeCleanup = () => {
        window.removeEventListener('resize', onReducedResize);
        if (ro) ro.disconnect();
        geometry.dispose();
        material.dispose();
        renderer.dispose();
        if (renderer.domElement && renderer.domElement.parentNode === container) {
          container.removeChild(renderer.domElement);
        }
      };
      return;
    }

    /* ── Pointer & Touch State (Smooth Lerp + Window Tracking) ──────── */
    const mouse = new THREE.Vector2(0, 0);
    const hoverMouse = new THREE.Vector2(0, 0);
    const worldMouse = new THREE.Vector3();
    const localMouse = new THREE.Vector3();
    const invWorldMatrix = new THREE.Matrix4();
    let pointerActive = false;
    let hoverMouseInit = false;

    function updatePointerFromClient(clientX, clientY) {
      if (!isInViewport) {
        pointerActive = false;
        hoverMouseInit = false;
        return;
      }
      const rect = renderer.domElement.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) {
        pointerActive = false;
        hoverMouseInit = false;
        return;
      }
      if (
        clientX < rect.left ||
        clientX > rect.right ||
        clientY < rect.top ||
        clientY > rect.bottom
      ) {
        pointerActive = false;
        hoverMouseInit = false;
        return;
      }
      mouse.x = ((clientX - rect.left) / rect.width) * 2 - 1;
      mouse.y = -((clientY - rect.top) / rect.height) * 2 + 1;
      if (!hoverMouseInit) {
        hoverMouse.copy(mouse);
        hoverMouseInit = true;
      }
      pointerActive = true;
    }

    const onPointerMove = (e) => updatePointerFromClient(e.clientX, e.clientY);
    const onMouseMove = (e) => updatePointerFromClient(e.clientX, e.clientY);
    const onMouseLeave = () => { pointerActive = false; hoverMouseInit = false; };
    const onWindowBlur = () => { pointerActive = false; hoverMouseInit = false; };
    const onTouchStart = (e) => {
      if (e.touches && e.touches.length > 0) {
        updatePointerFromClient(e.touches[0].clientX, e.touches[0].clientY);
      }
    };
    const onTouchMove = (e) => {
      if (e.touches && e.touches.length > 0) {
        updatePointerFromClient(e.touches[0].clientX, e.touches[0].clientY);
      }
    };
    const onTouchEnd = () => { pointerActive = false; hoverMouseInit = false; };

    window.addEventListener('pointermove', onPointerMove, { passive: true });
    window.addEventListener('pointercancel', onTouchEnd, { passive: true });
    window.addEventListener('mousemove', onMouseMove, { passive: true });
    document.addEventListener('mouseleave', onMouseLeave);
    window.addEventListener('blur', onWindowBlur);
    window.addEventListener('touchstart', onTouchStart, { passive: true });
    window.addEventListener('touchmove', onTouchMove, { passive: true });
    window.addEventListener('touchend', onTouchEnd, { passive: true });
    window.addEventListener('touchcancel', onTouchEnd, { passive: true });

    /* ── Approved Opening Sequence & 60 Hz Neuron Physics ─────────────── */
    const PHASE1_END = 0.25;
    const PHASE2_END = 0.90;
    const PHASE3_DURATION = Math.max(cfg.INTRO_DURATION - PHASE2_END, 0.1);
    const ROTATION_SPEED = (Math.PI * 2) / cfg.ROTATION_DURATION;
    const FIXED_STEP = 1 / 60;

    const targetSectionEl =
      document.getElementById('my-circle') ||
      document.querySelector('[data-my-circle]') ||
      container;
    const isTargetVisible = () => {
      if (!targetSectionEl) return true;
      const r = targetSectionEl.getBoundingClientRect();
      const vh = window.innerHeight || document.documentElement.clientHeight || 1;
      return r.bottom > 0 && r.top < vh;
    };
    const getScrollProgress = () => {
      const ds = container.dataset && container.dataset.scrollProgress;
      if (ds !== undefined && ds !== '') {
        const parsed = parseFloat(ds);
        if (Number.isFinite(parsed)) return clamp(parsed, 0, 1);
      }
      if (!targetSectionEl || targetSectionEl === container) return 0;
      const r = targetSectionEl.getBoundingClientRect();
      const vh = window.innerHeight || document.documentElement.clientHeight || 1;
      const scrollable = Math.max(1, r.height - vh);
      return clamp(-r.top / scrollable, 0, 1);
    };

    let introElapsed = 0;
    let introComplete = false;
    let continuousElapsed = 0;
    let rotationY = 0;
    let scrollRotationY = 0;
    let physicsAccumulator = 0;
    let isInViewport = isTargetVisible();
    let isDocumentHidden = document.hidden;
    let rafId = null;
    let lastTimestamp = null;
    material.uniforms.uOpacity.value = isInViewport ? vcfg.opacity : 0;

    function updateIntro(t) {
      const {
        particleCount,
        positions,
        startPositions,
        scatterPositions,
        originalPositions,
        velocities,
        p2Delays,
        p3Delays
      } = dna;

      if (t < PHASE1_END) {
        const pulse = 1 + Math.sin((t / PHASE1_END) * Math.PI) * 0.12;
        for (let i = 0; i < particleCount; i++) {
          const ix = i * 3;
          positions[ix]     = startPositions[ix]     * pulse;
          positions[ix + 1] = startPositions[ix + 1] * pulse;
          positions[ix + 2] = startPositions[ix + 2] * pulse;
        }
      } else if (t < PHASE2_END) {
        const baseSpan = PHASE2_END - PHASE1_END;
        for (let i = 0; i < particleCount; i++) {
          const delay = p2Delays[i];
          const u = easeOutCubic((t - PHASE1_END - delay) / Math.max(baseSpan - delay, 0.05));
          const ix = i * 3;
          const sx = startPositions[ix];
          const sy = startPositions[ix + 1];
          const sz = startPositions[ix + 2];
          positions[ix]     = sx + (scatterPositions[ix]     - sx) * u;
          positions[ix + 1] = sy + (scatterPositions[ix + 1] - sy) * u;
          positions[ix + 2] = sz + (scatterPositions[ix + 2] - sz) * u;
        }
      } else if (t < cfg.INTRO_DURATION) {
        for (let i = 0; i < particleCount; i++) {
          const delay = p3Delays[i];
          const u = easeInOutCubic((t - PHASE2_END - delay) / Math.max(PHASE3_DURATION - delay, 0.1));
          const ix = i * 3;
          const cx = scatterPositions[ix];
          const cy = scatterPositions[ix + 1];
          const cz = scatterPositions[ix + 2];
          positions[ix]     = cx + (originalPositions[ix]     - cx) * u;
          positions[ix + 1] = cy + (originalPositions[ix + 1] - cy) * u;
          positions[ix + 2] = cz + (originalPositions[ix + 2] - cz) * u;
        }
      } else {
        positions.set(originalPositions);
        velocities.fill(0);
        introComplete = true;
      }

      return smoothstep((t - (cfg.INTRO_DURATION - 0.45)) / 0.45);
    }

    function stepNeuronPhysics() {
      const { particleCount, positions, originalPositions, velocities } = dna;
      const REPEL = cfg.REPEL;
      const REPEL_FORCE = cfg.REPEL_FORCE;
      const SPRING_STRENGTH = cfg.SPRING_STRENGTH;
      const VELOCITY_DAMPING = cfg.VELOCITY_DAMPING;

      if (pointerActive) {
        hoverMouse.x += (mouse.x - hoverMouse.x) * 0.24;
        hoverMouse.y += (mouse.y - hoverMouse.y) * 0.24;
        const s = getContainerSize();
        const halfH = Math.tan((camera.fov / 2) * Math.PI / 180) * camera.position.z;
        const halfW = halfH * (s.width / s.height);
        const mwx = hoverMouse.x * halfW;
        const mwy = hoverMouse.y * halfH;

        worldMouse.set(mwx, mwy, 0);
        points.updateMatrixWorld(true);
        invWorldMatrix.copy(points.matrixWorld).invert();
        localMouse.copy(worldMouse).applyMatrix4(invWorldMatrix);
      }

      const lmx = localMouse.x;
      const lmy = localMouse.y;
      const lmz = localMouse.z;

      for (let i = 0; i < particleCount; i++) {
        const ix = i * 3;
        const iy = ix + 1;
        const iz = ix + 2;

        if (pointerActive) {
          const dx = positions[ix] - lmx;
          const dy = positions[iy] - lmy;
          const dz = positions[iz] - lmz;
          const dist = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1;

          if (dist < REPEL) {
            const force = (REPEL - dist) * REPEL_FORCE;
            velocities[ix] += (dx / dist) * force;
            velocities[iy] += (dy / dist) * force;
            velocities[iz] += (dz / dist) * force;
          }
        }

        velocities[ix] += (originalPositions[ix] - positions[ix]) * SPRING_STRENGTH;
        velocities[iy] += (originalPositions[iy] - positions[iy]) * SPRING_STRENGTH;
        velocities[iz] += (originalPositions[iz] - positions[iz]) * SPRING_STRENGTH;

        velocities[ix] *= VELOCITY_DAMPING;
        velocities[iy] *= VELOCITY_DAMPING;
        velocities[iz] *= VELOCITY_DAMPING;

        positions[ix] += velocities[ix];
        positions[iy] += velocities[iy];
        positions[iz] += velocities[iz];
      }
    }

    function tick(timestamp) {
      if (!isInViewport || isDocumentHidden) {
        rafId = null;
        return;
      }

      if (lastTimestamp === null) lastTimestamp = timestamp;
      const dt = Math.min(Math.max((timestamp - lastTimestamp) / 1000, 0), 0.05);
      lastTimestamp = timestamp;

      const targetScrollRotY = getScrollProgress() * Math.PI * 1.25;
      scrollRotationY += (targetScrollRotY - scrollRotationY) * (1 - Math.exp(-dt * 8));

      if (!introComplete) {
        introElapsed += dt;
        const rotBlend = updateIntro(introElapsed);
        rotationY = (rotationY + ROTATION_SPEED * rotBlend * dt) % (Math.PI * 2);
        points.rotation.y = rotationY + scrollRotationY * rotBlend;
        points.position.y = 0;
        posAttr.needsUpdate = true;
      } else {
        continuousElapsed += dt;
        rotationY = (rotationY + ROTATION_SPEED * dt) % (Math.PI * 2);
        points.rotation.y = rotationY + scrollRotationY;

        const floatBlend = smoothstep(continuousElapsed / 0.8);
        points.position.y =
          Math.sin(continuousElapsed * cfg.FLOAT_FREQUENCY) * cfg.FLOAT_AMPLITUDE * floatBlend;

        physicsAccumulator += dt;
        let stepped = false;
        while (physicsAccumulator >= FIXED_STEP) {
          stepNeuronPhysics();
          physicsAccumulator -= FIXED_STEP;
          stepped = true;
        }
        if (stepped) {
          posAttr.needsUpdate = true;
        }
      }

      renderer.render(scene, camera);
      rafId = requestAnimationFrame(tick);
    }

    function startLoop() {
      if (rafId !== null || !isInViewport || isDocumentHidden) return;
      lastTimestamp = null;
      rafId = requestAnimationFrame(tick);
    }

    function stopLoop() {
      if (rafId !== null) {
        cancelAnimationFrame(rafId);
        rafId = null;
      }
      lastTimestamp = null;
    }

    renderer.render(scene, camera);
    startLoop();

    /* ── Resize Handling ──────────────────────────────────────────────── */
    const handleResize = () => {
      const s = getContainerSize();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      renderer.setPixelRatio(dpr);
      renderer.setSize(s.width, s.height);
      fitCameraToDna(s.width, s.height);
      if (!isInViewport || isDocumentHidden) {
        renderer.render(scene, camera);
      }
    };

    window.addEventListener('resize', handleResize);
    let resizeObserver = null;
    if (typeof ResizeObserver !== 'undefined') {
      resizeObserver = new ResizeObserver(handleResize);
      resizeObserver.observe(container);
    }

    /* ── Viewport & Visibility Pausing ────────────────────────────────── */
    let intersectionObserver = null;
    if ('IntersectionObserver' in window && targetSectionEl) {
      intersectionObserver = new IntersectionObserver(
        ([entry]) => {
          isInViewport = entry.isIntersecting;
          material.uniforms.uOpacity.value = isInViewport ? vcfg.opacity : 0;
          if (isInViewport) {
            startLoop();
          } else {
            pointerActive = false;
            hoverMouseInit = false;
            stopLoop();
          }
        },
        { threshold: 0 }
      );
      intersectionObserver.observe(targetSectionEl);
    }

    const onVisibilityChange = () => {
      isDocumentHidden = document.hidden;
      if (isDocumentHidden) {
        pointerActive = false;
        hoverMouseInit = false;
        stopLoop();
      } else {
        startLoop();
      }
    };
    document.addEventListener('visibilitychange', onVisibilityChange);

    /* ── Resource Disposal ────────────────────────────────────────────── */
    activeCleanup = () => {
      stopLoop();
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointercancel', onTouchEnd);
      window.removeEventListener('mousemove', onMouseMove);
      document.removeEventListener('mouseleave', onMouseLeave);
      window.removeEventListener('blur', onWindowBlur);
      window.removeEventListener('touchstart', onTouchStart);
      window.removeEventListener('touchmove', onTouchMove);
      window.removeEventListener('touchend', onTouchEnd);
      window.removeEventListener('touchcancel', onTouchEnd);
      window.removeEventListener('resize', handleResize);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      if (resizeObserver) resizeObserver.disconnect();
      if (intersectionObserver) intersectionObserver.disconnect();
      geometry.dispose();
      material.dispose();
      renderer.dispose();
      if (renderer.domElement && renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  };

  window.__destroyWovenHero = () => {
    if (typeof activeCleanup === 'function') {
      activeCleanup();
      activeCleanup = null;
    }
  };

  (function () {
    if (!document.getElementById('wovenCanvas')) return;
    const saveData = navigator.connection && navigator.connection.saveData;
    const lowMem = navigator.deviceMemory && navigator.deviceMemory <= 2;
    if (saveData || lowMem) return;

    function loadThree() {
      if (typeof THREE !== 'undefined') {
        window.__initWovenHero();
        return;
      }
      const s = document.createElement('script');
      s.src = 'https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.min.js';
      s.onload = function () {
        window.__initWovenHero();
      };
      document.body.appendChild(s);
    }

    function whenIdle() {
      (window.requestIdleCallback || function (f) { setTimeout(f, 16); })(loadThree, { timeout: 400 });
    }

    if (document.readyState === 'complete') {
      whenIdle();
    } else {
      window.addEventListener('load', whenIdle);
    }
  })();
})();
