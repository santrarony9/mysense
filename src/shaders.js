export const CRYSTAL_VERT = `
attribute float aCut;
attribute vec4 aPc;
attribute vec3 aLiq;
attribute vec3 aLiqW;
attribute vec3 aRnd;
attribute vec3 aRndN;
attribute float aSub;

uniform float uOwn;
uniform float uRnd;

varying vec3 vLiqW;
varying float vSub;
varying float vOwn;
varying vec3 vLiq;
varying vec2 vUv;
varying float vHasUv;
varying vec3 vN;
varying vec3 vVP;
varying vec3 vObj;
varying vec3 vC;
varying float vRs;
varying float vCut;
varying vec3 vNo;
varying vec3 vDo;
varying vec3 vPC;
varying float vPR;
varying vec3 vM0;
varying vec3 vM1;
varying vec3 vM2;

void main() {
  vec3 pR = position + aRnd * uRnd;
  vec3 nR = dot(aRndN, aRndN) > 0.5 ? normalize(mix(normal, aRndN, uRnd)) : normal;

  vObj = position;
  vM0 = normalMatrix[0];
  vM1 = normalMatrix[1];
  vM2 = normalMatrix[2];
  vCut = aCut;

  vec4 mv = modelViewMatrix * vec4(pR, 1.0);
  vVP = mv.xyz;
  vN = normalize(normalMatrix * nR);

  vC = (modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
  vRs = length((modelViewMatrix * vec4(1.0, 0.0, 0.0, 0.0)).xyz);

  vNo = nR;
  vDo = (vec4(normalize(mv.xyz), 0.0) * modelViewMatrix).xyz;

  vPC = (modelViewMatrix * vec4(aPc.xyz, 1.0)).xyz;
  vPR = aPc.w;

  vec3 lq = dot(aLiq, aLiq) > 0.01 ? aLiq : nR;
  vec3 lw = dot(aLiqW, aLiqW) > 0.01 ? aLiqW : lq;
  vLiq = normalMatrix * normalize(mix(lw, lq, uOwn));
  vLiqW = normalMatrix * normalize(lw);

  vSub = aSub;
  vOwn = uOwn;
  vUv = uv;
  vHasUv = step(1e-7, dot(uv, uv));

  gl_Position = projectionMatrix * mv;
}
`;

export const BACKFACE_NORMALS_FRAG = `
uniform vec4 uCutP[21];
uniform vec3 uScaleU;
uniform float uJoin;
uniform float uOwn;
uniform float uCapK;

varying float vSub;
varying vec3 vN;
varying vec3 vObj;
varying float vCut;
varying vec3 vM0;
varying vec3 vM1;
varying vec3 vM2;
varying vec3 vLiq;

float h13b(vec3 p3) {
  p3 = fract(p3 * 0.1031);
  p3 += dot(p3, p3.zyx + 31.32);
  return fract((p3.x + p3.y) * p3.z);
}

float n3b(vec3 p) {
  vec3 i = floor(p);
  vec3 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(mix(h13b(i), h13b(i + vec3(1, 0, 0)), f.x), mix(h13b(i + vec3(0, 1, 0)), h13b(i + vec3(1, 1, 0)), f.x), f.y),
    mix(mix(h13b(i + vec3(0, 0, 1)), h13b(i + vec3(1, 0, 1)), f.x), mix(h13b(i + vec3(0, 1, 1)), h13b(i + vec3(1, 1, 1)), f.x), f.y),
    f.z
  );
}

void main() {
  float dth = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
  if (vSub > 0.5 && uJoin > dth) discard;

  float dCap = clamp(n3b(vObj * 6.0 + 1.7) * 1.3 - 0.15 + (dth - 0.5) * 0.12, 0.0, 1.0);
  if (vCut > 0.5 && vSub < 0.5 && smoothstep(0.02, 0.6, max(uOwn, uCapK)) < dCap) discard;

  vec3 n = normalize(mix(normalize(vN), -normalize(vLiq), 0.8));
  if (vCut < -1.0) {
    vec3 pu = vObj / uScaleU;
    float f[21];
    float fm = -1e9;
    for (int i = 0; i < 21; i++) {
      f[i] = dot(uCutP[i].xyz, pu) - uCutP[i].w;
      fm = max(fm, f[i]);
    }
    vec3 g = vec3(0.0);
    float ws = 0.0;
    for (int i = 0; i < 21; i++) {
      float w = max(0.0, 1.0 + (f[i] - fm) / 0.036);
      w *= w * w;
      g += uCutP[i].xyz * w;
      ws += w;
    }
    n = normalize(mat3(vM0, vM1, vM2) * normalize((g / ws) / uScaleU));
  }
  gl_FragColor = vec4(n * 0.5 + 0.5, 1.0);
}
`;

export const CRYSTAL_FRAG = `
uniform sampler2D tBack;
uniform vec4 uReg;
uniform vec2 uView;
uniform float uDpr;
uniform float uRpx;
uniform float uK;
uniform float uDream;
uniform float uNight;
uniform float uTime;
uniform float uHold;
uniform float uRing;
uniform float uHover;
uniform float uSeed;
uniform sampler2D tBackN;
uniform vec2 uBufInv;
uniform float uForm;
uniform float uCrack;
uniform float uCrackGlow;
uniform float uCrackA;
uniform vec3 uHit;
uniform vec3 uSeedP[10];
uniform vec3 uScaleU;
uniform vec3 uHovO;
uniform float uHovR;
uniform float uHovK;
uniform float uHovS;
uniform sampler2D tMemA;
uniform sampler2D tMemB;
uniform float uMemMix;
uniform float uMemK;
uniform vec4 uMemS;
uniform vec2 uHasM;
uniform sampler2D tMemC;
uniform float uMemC;
uniform vec2 uMemSC;
uniform vec4 uShN[5];
uniform vec4 uShC[5];
uniform float uApart;
uniform vec4 uCutP[21];
uniform vec4 uPortal;
uniform float uOwnMem;
uniform float uActive;
uniform float uFade;
uniform float uMerge;
uniform float uDockF;
uniform float uCapK;
uniform sampler2D tIceN;
uniform sampler2D tIceM;
uniform float uIce;
uniform float uIceS;
uniform float uClear;
uniform float uLiq;
uniform float uDisp;

#ifdef COARSE
#define SPEC_N 6
#else
#define SPEC_N 12
#endif

uniform float uSeam;
uniform float uHealR;
uniform vec3 uSeamP[10];
uniform float uMask;
uniform float uMiss[10];
uniform vec4 uHideR[6];
uniform float uHideN;

varying vec3 vN;
varying vec3 vVP;
varying vec3 vObj;
varying vec3 vC;
varying float vRs;
varying float vCut;
varying vec3 vNo;
varying vec3 vDo;
varying vec3 vPC;
varying float vPR;
varying vec3 vM0;
varying vec3 vM1;
varying vec3 vM2;
varying vec3 vLiq;
varying vec2 vUv;
varying float vHasUv;
varying vec3 vLiqW;
varying float vOwn;

uniform float uPiece;
uniform float uTirK;
uniform float uMain;
uniform float uHot;
uniform float uDive;
uniform sampler2D tBlkN;
uniform sampler2D tBlkM;
uniform float uBlk;
uniform float uWarp;
uniform vec3 uMkN;
uniform vec3 uMkU;
uniform vec3 uMkC;
uniform float uMkS;
uniform float uMkM;
uniform float uWinR;
uniform float uGo;
uniform float uJoin;
varying float vSub;

float hash(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
}

float vnoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
}

float box(vec3 R, vec3 c, vec2 s, float soft) {
  c = normalize(c);
  float d = dot(R, c);
  if (d <= 0.0) return 0.0;
  vec3 u = normalize(cross(c, vec3(0.0, 1.0, 0.001)));
  vec3 v = cross(u, c);
  vec2 p = vec2(dot(R, u), dot(R, v)) / d;
  vec2 q = abs(p) - s;
  return smoothstep(soft, 0.0, max(q.x, q.y)) * (1.0 - 0.55 * smoothstep(0.0, 1.0, length(p / s)));
}

vec3 env(vec3 R) {
  vec3 dayC = mix(vec3(0.08, 0.085, 0.1), vec3(0.42, 0.44, 0.47), smoothstep(-0.5, 0.3, R.y));
  dayC = mix(dayC, vec3(0.97, 0.97, 0.96), smoothstep(0.15, 0.75, R.y));
  vec3 nightC = mix(vec3(0.008, 0.01, 0.03), vec3(0.06, 0.05, 0.13), smoothstep(-0.5, 0.8, R.y));
  float e = 0.0;
  e += 4.0 * box(R, vec3(-0.45 + 0.22 * sin(uTime * 0.21), 0.62 + 0.08 * cos(uTime * 0.17), 0.65), vec2(0.26, 0.09), 0.05);
  e += 7.0 * box(R, vec3(0.7 + 0.12 * sin(uTime * 0.13 + 1.0), 0.15, 0.7), vec2(0.018, 0.85), 0.012);
  e += 4.0 * box(R, vec3(-0.75, -0.2, 0.62), vec2(0.012, 0.6), 0.01);
  return mix(dayC * 0.82, nightC, uNight) + vec3(e) * mix(0.9, 0.75, uNight);
}

vec3 rainbow(float t) {
  return 0.5 + 0.5 * cos(6.28318 * (t + vec3(0.0, 0.33, 0.67)));
}

vec2 regUv(vec2 p) {
  vec2 uv = (p - uReg.xy) / uReg.zw;
  return clamp(uv, vec2(0.002), vec2(0.998));
}

vec3 page(vec2 p) {
  return texture2D(tBack, regUv(p)).rgb;
}

vec3 pageBlur(vec2 p, float lod) {
  return texture2D(tBack, regUv(p), lod).rgb;
}

float luma(vec3 c) {
  return dot(c, vec3(0.299, 0.587, 0.114));
}

float fbm(vec2 p) {
  float v = 0.0;
  float a = 0.5;
  for (int i = 0; i < 4; i++) {
    v += a * vnoise(p);
    p = p * 2.03 + 17.0;
    a *= 0.5;
  }
  return v;
}

vec3 dreamOf(vec2 p, vec3 c) {
  float l = luma(c);
  float lit = mix(1.0 - l, l, uNight);
  float b1 = luma(pageBlur(p, 3.0));
  float b2 = luma(pageBlur(p, 5.0));
  float g = mix(1.0 - b1, b1, uNight) * 0.55 + mix(1.0 - b2, b2, uNight) * 0.45;
  vec2 q = p / uView.y;
  float n1 = fbm(q * 2.4 + vec2(uTime * 0.025, -uTime * 0.018));
  float n2 = fbm(q * 4.2 - vec2(uTime * 0.03, uTime * 0.012) + 7.0);
  vec3 sky = mix(vec3(0.012, 0.016, 0.05), vec3(0.07, 0.03, 0.15), smoothstep(0.0, 1.2, q.y));
  sky += vec3(0.88, 0.24, 0.62) * 0.42 * smoothstep(0.38, 0.86, n1);
  sky += vec3(0.28, 0.82, 1.0) * 0.3 * smoothstep(0.44, 0.9, n2);
  vec2 sp = floor(p / 2.5);
  float st = hash(sp);
  float tw = 0.45 + 0.55 * sin(uTime * (1.4 + st * 4.0) + st * 50.0);
  float star = step(0.992, st) * tw * (0.6 + 0.4 * step(0.998, st) * 2.0);
  vec3 hue = mix(vec3(0.52, 0.95, 1.0), vec3(1.0, 0.56, 0.9), 0.5 + 0.5 * sin(p.x * 0.005 - p.y * 0.003 + uTime * 0.35));
  float ls = smoothstep(0.08, 0.85, lit);
  vec3 stroke = hue * 0.78 + vec3(0.1) + vec3(0.12) * smoothstep(0.7, 1.0, lit);
  float halo = max(0.0, g - ls * 0.85);
  return sky * (1.0 - 0.85 * ls) + stroke * ls + hue * halo * 1.35 + vec3(star) * (1.0 - ls);
}

float h13(vec3 p3) {
  p3 = fract(p3 * 0.1031);
  p3 += dot(p3, p3.zyx + 31.32);
  return fract((p3.x + p3.y) * p3.z);
}

float n3(vec3 p) {
  vec3 i = floor(p);
  vec3 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(mix(h13(i), h13(i + vec3(1, 0, 0)), f.x), mix(h13(i + vec3(0, 1, 0)), h13(i + vec3(1, 1, 0)), f.x), f.y),
    mix(mix(h13(i + vec3(0, 0, 1)), h13(i + vec3(1, 0, 1)), f.x), mix(h13(i + vec3(0, 1, 1)), h13(i + vec3(1, 1, 1)), f.x), f.y),
    f.z
  );
}

vec3 bevelN(vec3 pu) {
  float f[21];
  float fm = -1e9;
  for (int i = 0; i < 21; i++) {
    f[i] = dot(uCutP[i].xyz, pu) - uCutP[i].w;
    fm = max(fm, f[i]);
  }
  vec3 g = vec3(0.0);
  float ws = 0.0;
  for (int i = 0; i < 21; i++) {
    float w = max(0.0, 1.0 + (f[i] - fm) / 0.036);
    w *= w * w;
    g += uCutP[i].xyz * w;
    ws += w;
  }
  return normalize((g / ws) / uScaleU);
}

vec3 triN(vec3 p, vec3 n) {
  vec3 b = pow(abs(n), vec3(4.0));
  b /= max(b.x + b.y + b.z, 1e-4);
  vec3 tx = texture2D(tIceN, p.zy).xyz * 2.0 - 1.0;
  vec3 ty = texture2D(tIceN, p.xz + 0.37).xyz * 2.0 - 1.0;
  vec3 tz = texture2D(tIceN, p.xy + 0.71).xyz * 2.0 - 1.0;
  tx = vec3(tx.xy + n.zy, abs(tx.z) * n.x);
  ty = vec3(ty.xy + n.xz, abs(ty.z) * n.y);
  tz = vec3(tz.xy + n.xy, abs(tz.z) * n.z);
  return normalize(tx.zyx * b.x + ty.xzy * b.y + tz.xyz * b.z);
}

vec4 triM(vec3 p, vec3 n) {
  vec3 b = pow(abs(n), vec3(4.0));
  b /= max(b.x + b.y + b.z, 1e-4);
  return texture2D(tIceM, p.zy) * b.x + texture2D(tIceM, p.xz + 0.37) * b.y + texture2D(tIceM, p.xy + 0.71) * b.z;
}

float rimOf(vec3 pu) {
  float f1 = -1e9;
  float f2 = -1e9;
  for (int i = 0; i < 21; i++) {
    float f = dot(uCutP[i].xyz, pu) - uCutP[i].w;
    if (f > f1) { f2 = f1; f1 = f; }
    else if (f > f2) { f2 = f; }
  }
  return (1.0 - smoothstep(0.0, 0.05, f1 - f2)) * smoothstep(-0.05, -0.006, f1);
}

vec3 rainbowSpec(float t) {
  return 0.5 + 0.5 * cos(6.28318 * (t + vec3(0.0, 0.33, 0.67)));
}

float memG(vec2 bq, float lod) {
  vec2 ua = bq * uMemS.xy + 0.5;
  vec2 ub = bq * uMemS.zw + 0.5;
  float ina = step(0.0, ua.x) * step(ua.x, 1.0) * step(0.0, ua.y) * step(ua.y, 1.0);
  float inb = step(0.0, ub.x) * step(ub.x, 1.0) * step(0.0, ub.y) * step(ub.y, 1.0);
  float g;
  if (uMemMix < 0.001) g = texture2D(tMemA, clamp(ua, 0.0, 1.0), lod).a * uHasM.x * ina;
  else if (uMemMix > 0.999) g = texture2D(tMemB, clamp(ub, 0.0, 1.0), lod).a * uHasM.y * inb;
  else g = mix(texture2D(tMemA, clamp(ua, 0.0, 1.0), lod).a * uHasM.x * ina, texture2D(tMemB, clamp(ub, 0.0, 1.0), lod).a * uHasM.y * inb, uMemMix);
  if (uMemC > 0.001) {
    vec2 uc = bq * uMemSC + 0.5;
    float inc = step(0.0, uc.x) * step(uc.x, 1.0) * step(0.0, uc.y) * step(uc.y, 1.0);
    g = mix(g, texture2D(tMemC, clamp(uc, 0.0, 1.0), lod).a * inc, uMemC);
  }
  return g;
}

vec3 tbWarp(vec3 p) {
  if (uWarp < 0.5) return p;
  return p + 0.07 * vec3(
    sin(2.1 * p.y + 2.8 * p.z + 0.4) + 0.5 * sin(3.7 * p.z - 3.1 * p.x + 1.9) + 0.25 * sin(6.4 * p.x + 5.6 * p.y + 0.7),
    sin(2.3 * p.z + 2.5 * p.x + 2.2) + 0.5 * sin(3.5 * p.x - 4.0 * p.y + 0.3) + 0.25 * sin(5.9 * p.y + 6.7 * p.z + 2.8),
    sin(2.6 * p.x + 1.9 * p.y + 4.1) + 0.5 * sin(4.1 * p.y - 3.2 * p.z + 5.2) + 0.25 * sin(6.1 * p.z + 5.3 * p.x + 1.1)
  );
}

int cellOf(vec3 pu) {
  int ni = 0;
  float best = 1e9;
  vec3 pw = tbWarp(pu);
  for (int i = 0; i < 10; i++) {
    vec3 d = pw - uSeedP[i];
    float dd = dot(d, d);
    if (dd < best) { best = dd; ni = i; }
  }
  return ni;
}

float insideIce(vec3 x, int own) {
  vec3 xu = x / uScaleU;
  float k = smoothstep(0.56, 0.47, length(xu));
  if (uApart > 0.001 && k > 0.0 && cellOf(xu) != own) k *= 1.0 - uApart;
  return k;
}

float h31(vec3 p) {
  return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453);
}

void main() {
  if (uHideN > 0.5) {
    vec2 sp = vec2(gl_FragCoord.x / uDpr, uView.y - gl_FragCoord.y / uDpr);
    for (int i = 0; i < 6; i++) {
      if (float(i) >= uHideN) break;
      vec4 hr = uHideR[i];
      if (sp.x > hr.x && sp.x < hr.z && sp.y > hr.y && sp.y < hr.w) discard;
    }
  }

  float missA = 1.0;
  if (uMask > 0.5) {
    int cm = cellOf(vObj / uScaleU);
    for (int i = 0; i < 10; i++) {
      if (i == cm) missA = 1.0 - uMiss[i];
    }
    if (missA < 0.004) discard;
  }

  float dth0 = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
  if (vSub > 0.5 && uJoin > dth0) discard;

  float dCap = clamp(n3(vObj * 6.0 + 1.7) * 1.3 - 0.15 + (dth0 - 0.5) * 0.12, 0.0, 1.0);
  if (uPiece > 0.5 && vCut > 0.5 && vSub < 0.5 && smoothstep(0.02, 0.6, max(vOwn, uCapK)) < dCap) discard;

  vec3 V = normalize(-vVP);
  vec3 N0 = normalize(vN);
  if (!gl_FrontFacing) N0 = -N0;

  float pLook = uPiece * smoothstep(0.05, 0.85, vOwn);
  mat3 NM = mat3(vM0, vM1, vM2);
  mat3 NMn = mat3(normalize(vM0), normalize(vM1), normalize(vM2));
  vec3 nBev = normalize(vNo);

  vec3 o = vObj * 4.2 + uSeed * 3.1;
  vec3 rip = vec3(n3(o), n3(o + 5.2), n3(o + 9.7)) - 0.5;
  vec3 rip2 = vec3(n3(o * 0.37 + 2.0), n3(o * 0.37 + 6.1), n3(o * 0.37 + 11.3)) - 0.5;
  vec3 N = normalize(N0 + rip * 0.05 + rip2 * 0.09);
  vec3 Nenv = N;
  vec3 nObjS = gl_FrontFacing ? nBev : -normalize(vNo);

  vec4 iceM = vec4(0.0);
  float rim = 0.0;

  if (vHasUv > 0.5 && uBlk > 0.001) {
    vec3 dp1 = dFdx(vVP);
    vec3 dp2 = dFdy(vVP);
    vec2 du1 = dFdx(vUv);
    vec2 du2 = dFdy(vUv);
    vec3 dp2p = cross(dp2, N0);
    vec3 dp1p = cross(N0, dp1);
    vec3 T = dp2p * du1.x + dp1p * du2.x;
    vec3 Bt = dp2p * du1.y + dp1p * du2.y;
    float inv = inversesqrt(max(dot(T, T), dot(Bt, Bt)));
    vec3 tn = texture2D(tBlkN, vUv, 0.7).xyz * 2.0 - 1.0;
    N = normalize(mat3(T * inv, Bt * inv, N0) * vec3(tn.xy * uBlk, tn.z));
    vec3 tnS = texture2D(tBlkN, vUv, 2.6).xyz * 2.0 - 1.0;
    Nenv = normalize(mat3(T * inv, Bt * inv, N0) * vec3(tnS.xy * uBlk * 0.8, tnS.z));
    vec4 bm = texture2D(tBlkM, vUv, 0.9);
    iceM = vec4(bm.r * 0.85, 0.0, 0.0, 0.0);
    rim = bm.g * 0.5;
  } else if (uIce > 0.001) {
    vec3 pI = vObj * uIceS;
    iceM = triM(pI, nObjS);
    rim = rimOf(vObj / uScaleU) * (gl_FrontFacing ? 1.0 : 0.0) * (1.0 - uBlk);
    if (vCut > 0.5 && uBlk > 0.5) rim = (1.0 - smoothstep(1.0, 1.6, vCut)) * 0.9 * (gl_FrontFacing ? 1.0 : 0.0);
    vec3 nD = triN(pI, nObjS);
    float kN = clamp(uIce * (0.75 + 1.3 * iceM.r + 1.1 * rim), 0.0, 1.0) * (vCut > 0.5 ? 0.33 : 1.0);
    N = normalize(N + NMn * (normalize(mix(nObjS, nD, kN)) - nObjS));
  }

  float edgeL = smoothstep(0.3, 0.75, length(fwidth(normalize(vN))));
  float ndv = clamp(dot(N, V), 0.0, 1.0);
  vec2 scr = gl_FragCoord.xy / uDpr;
  vec2 P = vec2(scr.x, uView.y - scr.y);
  vec2 q = (vVP.xy - vC.xy) / max(vRs, 1e-4);
  float rr0 = length(q);
  vec3 rf0 = refract(-V, N, 1.0 / 1.31);
  float capG = 0.0;

  if (vCut > 0.5) {
    vec3 hp = uSeedP[0] * uScaleU;
    vec3 dv = vObj - hp;
    float rr = length(dv);
    vec3 gO = (dv / max(rr, 1e-4)) * cos(rr * 38.0 + n3(vObj * 4.0) * 3.0) * 0.32 * exp(-rr * 1.2);
    gO += (vec3(n3(vObj * 3.0), n3(vObj * 3.0 + 5.1), n3(vObj * 3.0 + 9.3)) - 0.5) * 0.5;
    vec3 gV = NMn * gO;
    gV -= N0 * dot(gV, N0);
    N = normalize(N + gV * 0.22);

    if (uBlk > 0.5) {
      vec3 pu3 = vObj / uScaleU;
      vec3 pc = pu3 * 48.0;
      vec3 ic = floor(pc);
      vec3 fc = fract(pc);
      float d1 = 8.0;
      vec3 v1 = vec3(0.0);
      vec3 sb = step(0.5, fc) - 1.0;
      for (int z = 0; z <= 1; z++)
        for (int y = 0; y <= 1; y++)
          for (int x = 0; x <= 1; x++) {
            vec3 gq = sb + vec3(float(x), float(y), float(z));
            vec3 oq = vec3(h31(ic + gq), h31(ic + gq + 17.3), h31(ic + gq + 41.9));
            vec3 rq = gq + oq - fc;
            float dq = dot(rq, rq);
            if (dq < d1) { d1 = dq; v1 = rq; }
          }
      float pk = smoothstep(0.42, 0.7, n3(pu3 * 4.2 + 3.7) * 0.75 + n3(pu3 * 11.0 + 1.1) * 0.25);
      vec3 bV = NMn * (v1 * (0.6 + 0.8 * dot(v1, v1)));
      bV -= N0 * dot(bV, N0);
      N = normalize(N + bV * 0.16 * (0.12 + 0.88 * pk));
      float fp = smoothstep(0.52, 0.62, n3(pu3 * 7.0 + 9.1) * 0.7 + n3(pu3 * 21.0 + 2.2) * 0.3);
      rim = max(rim, fp * 0.75 * (gl_FrontFacing ? 1.0 : 0.0));
      capG = 0.2 + 0.8 * pk;
      Nenv = N;
    }
  }

  vec3 nLq = normalize(vLiq);
  if (!gl_FrontFacing) nLq = -nLq;
  if (vCut > 0.5) nLq = normalize(nLq + (N - N0) * 1.6);

  vec3 pw = vObj * 2.1 + uSeed * 1.7;
  float ew = 0.06;
  vec3 gw = vec3(
    n3(pw + vec3(ew, 0.0, 0.0)) - n3(pw - vec3(ew, 0.0, 0.0)),
    n3(pw + vec3(0.0, ew, 0.0)) - n3(pw - vec3(0.0, ew, 0.0)),
    n3(pw + vec3(0.0, 0.0, ew)) - n3(pw - vec3(0.0, 0.0, ew))
  ) / (2.0 * ew);
  vec3 gwV = NM * gw;
  gwV -= nLq * dot(gwV, nLq);
  float rough0 = clamp(iceM.r * 1.4 + rim * 1.2, 0.0, 1.0);
  vec3 Nl = normalize(nLq + gwV * mix(0.16, 0.04, pLook) + (N - N0) * mix(0.12 * (1.0 - rough0), 0.5, step(0.5, vCut) * uBlk));

  vec2 off = vec2(-Nl.x, Nl.y) * uK * 0.62 * uRpx * uLiq;
  vec2 buv = gl_FragCoord.xy * uBufInv + vec2(-N.x, -N.y) * uK * 0.45 * uRpx * uDpr * uBufInv;
  vec4 bt = texture2D(tBackN, buv);
  vec3 nb = bt.a > 0.5 ? normalize(bt.rgb * 2.0 - 1.0) : vec3(0.0, 0.0, -1.0);
  off += vec2(-nb.x, nb.y) * uK * 0.5 * uRpx * uLiq;

  float pieceK = uPiece > 0.5 ? vOwn : uTirK;
  float inner = smoothstep(0.1, 0.42, length(fwidth(bt.rgb * 2.0))) * bt.a * pieceK;
  float cX = dot(rf0, nb);
  float kX = 1.0 - 1.7161 * (1.0 - cX * cX);
  float tir = smoothstep(0.12, -0.2, kX) * bt.a * pieceK;
  vec3 rT = reflect(rf0, -nb);

  off *= 1.0 + uRing * sin(rr0 * 18.0 - (1.0 - uRing) * 20.0) * 0.06;
  vec3 pg = page(P + off);
  float thick0 = 1.0 - smoothstep(0.15, 1.05, rr0);
  float dK = uDisp * (0.12 + 0.9 * pow(1.0 - ndv, 2.0) + 0.2 * thick0) * (1.0 - rough0 * 0.75) * clamp(0.3 / max(uK, 0.05), 0.25, 1.0);

  vec3 acc = vec3(0.0);
  vec3 wsum = vec3(0.0);
  for (int i = 0; i < SPEC_N; i++) {
    float t = (float(i) + 0.5) / float(SPEC_N);
    vec3 w = exp(-pow((vec3(t) - vec3(0.2, 0.5, 0.8)) / 0.19, vec3(2.0)));
    vec2 o = off * (1.0 + (t - 0.5) * dK);
    vec3 c = texture2D(tBack, regUv(P + o), 0.9).rgb;
    acc += c * w;
    wsum += w;
  }
  vec3 col = acc / max(wsum, vec3(1e-4));
  col = mix(col, pageBlur(P + off, 1.5), 0.04);

  float mkA = 0.0;
  vec3 mkI = vec3(0.0);
  if (uMemK > 0.002 && gl_FrontFacing) {
    vec3 nSm = normalize(vLiqW);
    vec3 m0 = normalize(vM0);
    vec3 m1 = normalize(vM1);
    vec3 m2 = normalize(vM2);
    vec3 nSmO = normalize(vec3(dot(m0, nSm), dot(m1, nSm), dot(m2, nSm)));
    vec3 nRO = normalize(vec3(dot(m0, N), dot(m1, N), dot(m2, N)));
    vec3 dRO = normalize(vDo);
    vec3 nMk = normalize(mix(nSmO, nRO, 0.3));
    vec3 rM = normalize(mix(dRO, refract(dRO, nMk, 1.0 / 1.45), 0.2));
    vec3 mN = normalize(uMkN);
    vec3 mU = normalize(uMkU - mN * dot(uMkU, mN));
    vec3 mR = cross(mU, mN);
    float S = max(uMkS, 1e-4);
    float hS = 0.095 * S;
    float fo = dot(vObj - uMkC, mN);
    float dn = dot(rM, mN);
    float km = uMemK * smoothstep(0.06, 0.24, -dot(dRO, mN)) * smoothstep(0.03, 0.25, clamp(dot(nSm, V), 0.0, 1.0)) * step(dn, -0.02);

    if (km > 0.002) {
      float t0e = max(0.0, (hS - fo) / dn);
      float t1e = max(t0e, (-hS - fo) / dn);
      vec3 xe0 = vObj + rM * t0e - uMkC;
      vec3 xe1 = vObj + rM * t1e - uMkC;
      vec2 be0 = vec2(dot(xe0, mR), dot(xe0, mU)) / S;
      vec2 be1 = vec2(dot(xe1, mR), dot(xe1, mU)) / S;
      vec2 ext = max(uHasM.x > 0.5 ? 0.5 / max(uMemS.xy, vec2(1e-3)) : vec2(0.0), uHasM.y > 0.5 ? 0.5 / max(uMemS.zw, vec2(1e-3)) : vec2(0.0));
      if (uMemC > 0.001) ext = max(ext, 0.5 / max(uMemSC, vec2(1e-3)));
      ext += 0.16;
      vec2 lo = min(be0, be1), hi = max(be0, be1);
      if (lo.x > ext.x || hi.x < -ext.x || lo.y > ext.y || hi.y < -ext.y) km = 0.0;
    }

    if (km > 0.002) {
      float t0 = max(0.0, (hS - fo) / dn);
      float t1 = max(t0, (-hS - fo) / dn);
      float frost = clamp(iceM.r * 1.2 + rim, 0.0, 1.0);
      float soft = 2.0 + frost * 0.9;
      vec3 xF = vObj + rM * t0;
      vec2 bqF = vec2(dot(xF - uMkC, mR), dot(xF - uMkC, mU)) / S;
      float ep = 0.02;
      vec2 gF = vec2(memG(bqF + vec2(ep, 0.0), soft + 0.6) - memG(bqF - vec2(ep, 0.0), soft + 0.6), memG(bqF + vec2(0.0, ep), soft + 0.6) - memG(bqF - vec2(0.0, ep), soft + 0.6));
      float wallLit = 0.5 + 0.5 * dot(normalize(-gF + vec2(1e-5)), normalize(vec2(-0.45, 0.9)));
      vec3 faceC = mix(vec3(0.72, 0.745, 0.79), vec3(0.9, 0.91, 0.94), uNight * 0.5);
      vec3 wallC = mix(vec3(0.22, 0.24, 0.29), vec3(0.5, 0.53, 0.6), wallLit);
      float T = 1.0;
      vec3 C = vec3(0.0);
      for (int k = 0; k < 8; k++) {
        float tk = mix(t0, t1, (float(k) + 0.5) / 8.0);
        vec3 xk = vObj + rM * tk;
        vec2 bq = vec2(dot(xk - uMkC, mR), dot(xk - uMkC, mU)) / S;
        float mk = smoothstep(0.3, 0.6, memG(bq, soft + float(k) * 0.12));
        float ak = mk * (k == 0 ? 0.9 : 0.6);
        C += T * ak * (k == 0 ? faceC : wallC * (1.0 - 0.03 * float(k)));
        T *= 1.0 - ak;
      }
      float occ = 1.0 - T;
      vec3 body = C / max(occ, 1e-3);
      float disp = 0.006 + 0.03 * clamp(uMkM, 0.0, 1.0);
      vec3 rR = normalize(mix(dRO, refract(dRO, nMk, 1.0 / (1.45 - disp)), 0.2));
      vec3 rB = normalize(mix(dRO, refract(dRO, nMk, 1.0 / (1.45 + disp)), 0.2));
      vec3 xR = vObj + rR * max(0.0, (hS - fo) / min(dot(rR, mN), -0.02));
      vec3 xB = vObj + rB * max(0.0, (hS - fo) / min(dot(rB, mN), -0.02));
      float mv = clamp(uMkM, 0.0, 1.0);
      vec2 sh = (vec2(dot(xR - xF, mR), dot(xR - xF, mU)) / S) * (1.0 + 5.0 * mv) + vec2(0.012 + 0.03 * mv, 0.004);
      vec2 shB = (vec2(dot(xB - xF, mR), dot(xB - xF, mU)) / S) * (1.0 + 5.0 * mv) - vec2(0.012 + 0.03 * mv, 0.004);
      float sC = soft + 1.8;
      float mG0 = memG(bqF, sC);
      float mR0 = memG(bqF + sh, sC);
      float mB0 = memG(bqF + shB, sC);
      float fk = 0.45 + 0.4 * mv;
      vec3 aC = clamp(vec3(occ + (mR0 - mG0) * fk, occ + (mR0 + mB0 - 2.0 * mG0) * 0.25 * fk, occ + (mB0 - mG0) * fk), 0.0, 1.0) * 0.93 * km;
      col = col * (1.0 - aC) + body * aC;
      mkA = occ * 0.93 * km;
      mkI = body;
    }
  }

  vec3 colM = col;
  vec2 qp0 = (vVP.xy - vPC.xy) / max(vRs * vPR, 1e-4);
  float thick = 1.0 - smoothstep(0.15, 1.05, length(qp0));
  col *= mix(vec3(1.0), vec3(0.86, 0.935, 0.965), 0.25 + thick * 0.65);

  {
    float ndl = clamp(dot(Nl, V), 0.0, 1.0);
    float esc = smoothstep(0.34, 0.95, 1.0 - ndl);
    vec3 rS = refract(-V, Nl, 1.0 / 1.31);
    vec3 studio = mix(vec3(0.3, 0.31, 0.34), vec3(0.66, 0.67, 0.7), smoothstep(-0.4, 0.7, rS.y)) + env(rS) * 0.12;
    studio = mix(studio, vec3(0.84, 0.85, 0.88) + env(rS) * 0.1, pLook * 0.85);
    col = mix(col, mix(studio, vec3(0.4, 0.42, 0.58) * 0.3, uNight), esc * mix(0.88, 0.5, pLook));
  }

  vec3 tirD = mix(vec3(0.42, 0.44, 0.47), vec3(0.86, 0.88, 0.9), smoothstep(-0.3, 0.9, rT.y));
  vec3 tirN = mix(vec3(0.004, 0.006, 0.02), vec3(0.06, 0.05, 0.13), smoothstep(-0.4, 0.8, rT.y));
  vec3 tirC = mix(tirD, tirN, uNight) + env(rT) * 0.25;
  col = mix(col, tirC, tir * mix(0.16, 0.4, pLook * smoothstep(0.55, 1.0, vOwn)) * smoothstep(0.05, 0.3, ndv));
  col *= 1.0 - mix(0.3, 0.1, pLook) * pow(1.0 - ndv, 2.2);

  float frostK = uIce * clamp(iceM.r * 0.8 + rim * 0.45, 0.0, 1.0) * 0.36 * (vCut > 0.5 && uBlk > 0.5 ? 0.55 : 1.0);
  if (frostK > 0.002) {
    col = mix(col, pageBlur(P + off * 0.6, 2.0 + 5.5 * frostK), frostK * 0.6);
    col = mix(col, mix(vec3(0.95, 0.965, 0.98), vec3(0.4, 0.42, 0.58), uNight), frostK * 0.22);
  }
  if (mkA > 0.002) col = mix(col, colM, mkA * mix(0.35, 0.65, pLook));

  vec3 nO = gl_FrontFacing ? nBev : -normalize(vNo);
  vec3 dO = normalize(vDo);
  vec3 rO = refract(dO, nO, 1.0 / 1.31);
  int own = cellOf((vObj + rO * 0.03) / uScaleU);
  vec2 qp = (vVP.xy - vPC.xy) / max(vRs * vPR, 1e-4);
  float day = 1.0 - uNight;

  float shA = 0.0;
  vec3 shC = vec3(0.0);
  float shShade = 0.0;
#ifdef COARSE
  for (int k = 0; k < 3; k++) {
#else
  for (int k = 0; k < 5; k++) {
#endif
    vec3 n = uShN[k].xyz;
    float den = dot(rO, n);
    if (abs(den) < 0.002) continue;
    float t = dot(uShC[k].xyz - vObj, n) / den;
    if (t <= 0.0 || t > 1.6) continue;
    vec3 x = vObj + rO * t;
    float inI = insideIce(x, own);
    if (inI <= 0.0) continue;
    vec3 ea = normalize(cross(n, vec3(0.31, 0.93, 0.17)));
    vec3 eb = cross(n, ea);
    vec3 dx = x - uShC[k].xyz;
    vec2 uv = vec2(dot(dx, ea), dot(dx, eb));
    float rad = length(uv);
    vec2 dir = uv / max(rad, 1e-5);
    float fk = float(k);
    float Rk = uShN[k].w * (0.72 + 0.42 * vnoise(dir * 2.4 + fk * 5.3));
    float rk = rad / Rk;
    float body = smoothstep(1.0, 0.94, rk) * inI;
    if (body <= 0.0) continue;
    float fib = vnoise(dir * 46.0 + fk * 3.1) * 0.6 + vnoise(dir * 120.0 + fk * 1.7 + rad * 4.0) * 0.4;
    float fibre = smoothstep(0.66, 0.9, fib) * smoothstep(0.04, 0.5, rk) * (0.5 + 0.5 * smoothstep(0.4, 0.8, vnoise(vec2(rad * 30.0, fk))));
    float front = smoothstep(0.93, 0.98, rk) * smoothstep(1.0, 0.988, rk);
    float cosv = abs(den);
    float mirror = pow(1.0 - cosv, 3.0);
    float a = body * ((0.06 * fibre + 0.5 * front) * (1.0 - vHasUv) + mix(0.42, 0.12, uNight) * mirror * smoothstep(0.45, 0.85, fib));
    a *= 1.0 - smoothstep(0.7, 1.6, t) * 0.6;
    vec3 c = mix(vec3(0.97, 0.985, 1.0), vec3(0.72, 0.9, 1.0), uNight * 0.6);
    c += rainbowSpec(rad * 3.0 + cosv * 1.7 + fk * 0.21) * 0.18 * mirror;
    float w = a * (1.0 - shA);
    shC += c * w;
    shA += w;
    shShade += body * (0.1 + 0.14 * fibre) * (1.0 - shA);
  }

  float bub = 0.0;
  float bubD = 0.0;
  float g = 0.055;
#ifdef COARSE
  for (int k = 0; k < 2; k++) {
#else
  for (int k = 0; k < 4; k++) {
#endif
    float t = 0.07 + 0.14 * float(k);
    vec3 x = vObj + rO * t;
    vec3 ci = floor(x / g);
    float h = h31(ci + uSeed * 13.0);
    if (h < 0.75) continue;
    float stream = smoothstep(0.5, 0.78, n3(x * 2.6 + uSeed * 7.0 + 3.0));
    if (h < 0.95 - 0.2 * stream) continue;
    vec3 bc = (ci + 0.3 + 0.4 * vec3(h31(ci + 1.3), h31(ci + 2.7), h31(ci + 4.1))) * g;
    float rb = g * (0.04 + 0.12 * h31(ci + 5.9) * h31(ci + 7.3));
    float d = length(cross(bc - vObj, rO));
    if (d > rb || insideIce(bc, own) <= 0.0) continue;
    float s = d / rb;
    float ring = smoothstep(0.55, 0.92, s) * smoothstep(1.0, 0.92, s) * step(0.6, h31(ci + 8.8));
    float spec = smoothstep(0.3, 0.0, length(vec2(s) - vec2(0.42)));
    bub = max(bub, ring * 0.5 + spec * 0.8);
    bubD = max(bubD, smoothstep(1.0, 0.8, s));
  }

  col *= 1.0 - shShade * 0.04;
  col = col * (1.0 - shA) + shC;
  col *= 1.0 - bubD * 0.12 * day;
  col = mix(col, vec3(1.0), bub * (0.6 + 0.3 * uNight));

  if (vHasUv > 0.5 || (vCut > 0.5 && uBlk > 0.5)) {
    vec3 ro = vObj;
    vec3 rd = normalize(rO);
    float vei = 0.0;
    for (int i = 0; i < 6; i++) {
      float t = 0.05 + float(i) * 0.12;
      vec3 p = ro + rd * t;
      float core = 1.0 - smoothstep(0.15, 0.62, length(p * vec3(1.0, 0.72, 1.15)));
      vec3 ps = vec3(p.x * 5.5, p.y * 1.2 + p.x * 0.6, p.z * 5.5) + uSeed * 3.0;
      float st = smoothstep(0.55, 0.85, n3(ps) * 0.65 + n3(ps * 2.1 + 4.0) * 0.35);
      float cl = smoothstep(0.45, 0.8, n3(p * 3.2 + 7.0) * 0.7 + n3(p * 7.5) * 0.3);
      vei += (st * 0.55 + cl * 0.45) * (0.25 + 0.75 * core) * 0.16;
    }
    vei = clamp(vei, 0.0, 0.85);
    col = mix(col, mix(vec3(0.96, 0.975, 0.99), vec3(0.5, 0.52, 0.66), uNight), vei * mix(0.26, 0.13, pLook));
  }

  if (uIce > 0.001 && vHasUv < 0.5 && (uBlk < 0.5 || vCut > 0.5)) {
    float cr = triM((vObj + rO * 0.045) * uIceS, nObjS).b * 0.7 + iceM.b * 0.3;
    col = mix(col, vec3(0.97, 0.985, 1.0), cr * 0.12 * uIce);
    col += vec3(1.0) * cr * pow(1.0 - ndv, 2.0) * 0.12 * uIce;
  }

  if (vCut > 0.01) {
    float fc = smoothstep(0.2, 0.9, vCut);
    float rr = length(vObj - uSeedP[0] * uScaleU);
    float conch = pow(0.5 + 0.5 * sin(rr * 46.0 + n3(vObj * 5.0) * 4.0), 16.0) * smoothstep(0.7, 0.1, rr);
    float grain = n3(vObj * 70.0) * 0.6 + n3(vObj * 150.0) * 0.4;
    vec3 fresh = mix(col, vec3(0.92, 0.95, 0.98), 0.07 * (1.0 - uNight)) + vec3(1.0) * (conch * 0.03 * pow(1.0 - ndv, 1.5) + smoothstep(0.86, 0.99, grain) * 0.06);
    col = mix(col, fresh, fc);
  }

  if (uNight > 0.01) {
    vec3 dl = mix(vec3(0.3, 0.75, 1.0), vec3(0.95, 0.42, 0.8), smoothstep(-0.6, 0.6, -qp0.y + 0.3 * qp0.x));
    col += dl * pow(1.0 - ndv, 3.0) * 0.35 * uNight;
  }

  if (uCrack > 0.002) {
    vec3 pu = tbWarp(vObj / uScaleU);
    int ni = 0; float best = 1e9;
    for (int i = 0; i < 10; i++) {
      vec3 d = pu - uSeedP[i];
      float dd = dot(d, d);
      if (dd < best) { best = dd; ni = i; }
    }
    vec3 si = uSeedP[0];
    for (int i = 0; i < 10; i++) { if (i == ni) si = uSeedP[i]; }
    float dE = 1e9;
    for (int j = 0; j < 10; j++) {
      if (j == ni) continue;
      vec3 sj = uSeedP[j];
      float L2 = max(length(sj - si), 1e-4);
      dE = min(dE, (dot(pu - sj, pu - sj) - dot(pu - si, pu - si)) / (2.0 * L2));
    }
    float front = smoothstep(uCrack * 1.9, uCrack * 1.9 - 0.25, length(pu - uHit) + n3(vObj * 6.0) * 0.25);
    float w = (0.006 + 0.016 * (1.0 - ndv)) * (0.7 + 0.6 * n3(vObj * 26.0));
    float line = (1.0 - smoothstep(0.0, w, abs(dE))) * front * uCrackA;
    float shade = (1.0 - smoothstep(0.0, w * 3.5, abs(dE))) * front * uCrackA;
    vec3 glowC = mix(vec3(0.49, 0.98, 1.0), vec3(1.0, 0.45, 0.78), 0.5 + 0.5 * sin(dot(vObj, vec3(3.0, 2.0, 1.0)) + uTime * 2.0));
    col *= 1.0 - shade * 0.28 * (1.0 - uCrackGlow);
    col = mix(col, mix(vec3(1.0), glowC * 1.6, uCrackGlow), line);
    col += glowC * shade * uCrackGlow * 0.55;
  }

  if (uSeam > 0.002) {
    vec3 pu = tbWarp(vObj / uScaleU);
    int ni = 0; float best = 1e9;
    for (int i = 0; i < 10; i++) {
      vec3 d = pu - uSeamP[i];
      float dd = dot(d, d);
      if (dd < best) { best = dd; ni = i; }
    }
    vec3 si = uSeamP[0];
    for (int i = 0; i < 10; i++) { if (i == ni) si = uSeamP[i]; }
    float dE = 1e9;
    for (int j = 0; j < 10; j++) {
      if (j == ni) continue;
      vec3 sj = uSeamP[j];
      float L2 = max(length(sj - si), 1e-4);
      dE = min(dE, (dot(pu - sj, pu - sj) - dot(pu - si, pu - si)) / (2.0 * L2));
    }
    float rH = length(pu) + (n3(vObj * 4.0) - 0.5) * 0.3;
    float open = smoothstep(uHealR - 0.24, uHealR + 0.03, rH);
    float wS = (0.0065 + 0.009 * (1.0 - ndv)) * (0.88 + 0.24 * n3(vObj * 9.0)) * mix(0.3, 1.0, open);
    float lineS = (1.0 - smoothstep(wS * 0.25, wS * 0.8, abs(dE))) * open * uSeam;
    float haloS = (1.0 - smoothstep(0.0, wS * 4.0, abs(dE))) * open * uSeam;
    float frontS = exp(-pow((rH - uHealR) / 0.07, 2.0)) * (1.0 - smoothstep(0.0, wS * 3.2, abs(dE) * 0.8)) * uSeam;
    float glintS = smoothstep(0.78, 0.9, n3(vObj * 85.0)) * frontS;
    col *= 1.0 - haloS * 0.14;
    col = mix(col, vec3(0.95, 0.98, 1.0), lineS * 0.55);
    col += vec3(0.72, 0.92, 1.0) * (frontS * 0.42 + glintS * 0.55) * (0.65 + 0.35 * uNight);
  }

  if (uDream > 0.002) {
    float a = atan(q.y, q.x);
    float wn = vnoise(vec2(a * 2.2 + uTime * 0.3, uTime * 0.4));
    float edge = mix(0.72, 0.16, uDream) + 0.06 * (wn - 0.5) + 0.7 * uHold;
    edge *= mix(1.0, 0.58, uClear);
    float rrC = rr0 + (n3(vObj * 3.2 + uSeed) - 0.5) * 0.16 * uClear;
    float m = smoothstep(edge + 0.06 + 0.12 * uClear, edge - 0.1 - 0.1 * uClear, rrC) * smoothstep(0.0, 0.25, uDream) * (1.0 - uApart);
    if (m > 0.002) col = mix(col, dreamOf(P + off, pg), m);
  }

  float F = mix(0.02, 0.055, pLook) + 0.98 * pow(1.0 - ndv, 5.0);
  float ndlR = clamp(mix(dot(normalize(vLiq) * (gl_FrontFacing ? 1.0 : -1.0), V), dot(N0, V), pLook), 0.0, 1.0);
  col *= 1.0 - smoothstep(0.93, 0.995, 1.0 - ndlR) * mix(0.35, 0.12, pLook) * (1.0 - uNight);
  col += vec3(1.0) * smoothstep(0.86, 0.975, 1.0 - ndlR) * (1.0 - smoothstep(0.975, 0.995, 1.0 - ndlR)) * 0.6 * (1.0 - uNight * 0.3);

  vec3 eR = env(normalize(reflect(-V, normalize(mix(Nenv, N, 0.2))) + vec3(qp * 0.32, 0.0)));
  eR = mix(eR, max(eR, vec3(0.76, 0.77, 0.8)), pLook * (1.0 - uNight));
  col = col * (1.0 - F * 0.85) + eR * F;

  {
    vec3 Rl = reflect(-V, Nl);
    float st1 = smoothstep(mix(0.7, 0.86, pLook), 0.97, dot(Rl, normalize(vec3(-0.55, 0.62, 0.56)))) * mix(1.0, 0.6, pLook);
    float st2 = smoothstep(0.86, 0.995, dot(Rl, normalize(vec3(0.72, 0.12, 0.68))));
    float along = 0.55 + 0.45 * sin(dot(Rl.xy, vec2(3.1, -1.7)) * 2.0 + 0.6);
    col += vec3(1.0) * (st1 * 0.16 * along + st2 * 0.22) * (1.0 - uNight * 0.5) * (1.0 - frostK * 0.6);
    col = mix(col, col * vec3(0.78, 0.8, 0.84), smoothstep(0.55, 0.95, -Rl.y) * 0.35 * (1.0 - uNight));
  }

  vec3 Rf = reflect(-V, N0);
  float glint = pow(max(dot(Rf, normalize(vec3(-0.42, 0.62, 0.66))), 0.0), 900.0) + 0.7 * pow(max(dot(Rf, normalize(vec3(0.7, 0.18, 0.69))), 0.0), 1400.0);
  col += vec3(1.0, 0.99, 0.97) * glint * 5.0 * (1.0 - uNight * 0.4) * (1.0 - frostK * 0.8) * (1.0 - clamp(iceM.r * 1.4 + rim * 1.2, 0.0, 1.0) * 0.85);

  vec3 Rc = reflect(-V, N);
  float gC = pow(max(dot(Rc, normalize(vec3(-0.42, 0.62, 0.66))), 0.0), 260.0) + 0.6 * pow(max(dot(Rc, normalize(vec3(0.7, 0.18, 0.69))), 0.0), 340.0);
  {
    float rgh = clamp(iceM.r * 1.4 + rim * 1.2, 0.0, 1.0);
    float gS = pow(max(dot(Rc, normalize(vec3(-0.42, 0.62, 0.66))), 0.0), 40.0);
    col += vec3(1.0) * mix(gC * 1.6, gS * 0.22, rgh) * (1.0 - uNight * 0.4);
  }

  col += vec3(1.0) * edgeL * (0.22 + 0.2 * F);

  {
    vec3 nF = normalize(vN);
    if (!gl_FrontFacing) nF = -nF;
    vec3 Ld = normalize(vec3(-0.55, 0.7, 0.45));
    float bevel = length(N0 - nF);
    float facing = dot(N0, Ld) - dot(nF, Ld);
    float lit = smoothstep(0.12, 0.42, facing) * smoothstep(0.1, 0.3, bevel);
    float shd = smoothstep(0.06, 0.45, -facing) * smoothstep(0.05, 0.25, bevel);
    col = mix(col, col * mix(0.5, 0.75, uNight), shd * mix(0.6, 0.3, uNight));
    col += mix(mix(vec3(1.0), vec3(0.75, 0.92, 1.0), uNight), vec3(0.8, 0.7, 1.0), uActive * 0.45) * lit * mix(0.42, 0.8, uNight) * (1.0 + uActive * 0.35);
  }

  if (uPortal.w > 0.5) {
    vec3 Lp = vec3(uPortal.xy, -1630.0) - vVP;
    float dist = length(Lp);
    Lp /= dist;
    float att = 1.0 / (1.0 + pow(dist / (uPortal.w * 1.6), 2.0));
    float spec = pow(max(dot(reflect(-V, N), Lp), 0.0), 18.0);
    float side = max(dot(N, Lp), 0.0);
    float rimP = pow(1.0 - ndv, 2.0) * side;
    vec3 pc = mix(vec3(0.5, 0.85, 1.0), vec3(1.0, 0.52, 0.86), 0.5 + 0.5 * sin(uTime * 0.7 + dot(vObj, vec3(2.0, 1.0, 1.5))));
    col += pc * (spec * 1.1 + rimP * 0.9 + side * 0.06) * att * smoothstep(0.5, 40.0, uPortal.w);
  }

  if (uMerge > 0.001) col += vec3(0.86, 0.92, 1.0) * uMerge * (0.06 + 0.3 * pow(1.0 - ndv, 2.0));

  vec3 rain = rainbowSpec(dot(rip, vec3(2.2)) + dot(N, vec3(1.6, 0.8, 1.2)) * 1.4 + uTime * 0.03);
  col += rain * pow(1.0 - ndv, 4.0) * (0.05 + uHover * 0.12);

  col = mix(col, mix(col * 0.72, col + vec3(0.07, 0.09, 0.12), uNight), inner * mix(0.3, 0.1, pLook) * smoothstep(0.15, 0.6, ndv));
  float sw = fract(uTime * 0.11 + uSeed * 0.27) * 3.0 - 1.0;
  col += vec3(1.0) * exp(-pow((q.x * 0.7 + q.y - sw) / 0.09, 2.0)) * pow(1.0 - ndv, 1.4) * (0.12 + uHover * 0.4);

  if (uForm < 0.999) {
    float fz = smoothstep(uForm * 1.5 - 0.25, uForm * 1.5, rr0 * 0.8 + n3(vObj * 3.0 + 2.0) * 0.35);
    vec3 frost = mix(vec3(0.93, 0.96, 0.99), vec3(1.0), pow(1.0 - ndv, 2.0)) * (0.94 + 0.04 * n3(vObj * 5.0) + 0.02 * n3(vObj * 11.0));
    col = mix(col, frost, fz);
    col += vec3(0.7, 0.9, 1.0) * (1.0 - smoothstep(0.0, 0.06, abs(fz - 0.5))) * 0.5 * (1.0 - uForm);
  }

  if (capG > 0.0) {
    vec3 Ld2 = normalize(vec3(-0.45, 0.62, 0.64));
    float fl = clamp((dot(N, Ld2) - dot(N0, Ld2)) * 2.2, -1.0, 1.0);
    col *= 1.0 + fl * 0.1 * capG * (1.0 - uNight * 0.4);
    float spF = pow(max(dot(reflect(-V, N), Ld2), 0.0), 120.0);
    col += vec3(1.0) * spF * 0.55 * capG * (1.0 - uNight * 0.3);
  }

  {
    vec3 ov = max(col - 0.82, vec3(0.0));
    col = min(col, vec3(0.82)) + ov / (1.0 + ov * 2.2);
  }

  float aOut = 1.0;
  vec2 pcF = vec2(P.x - uView.x * 0.5, uView.y * 0.5 - P.y);
  float inWin = uWinR > 0.5 ? smoothstep(uWinR + 30.0, uWinR - 30.0, length(pcF - uPortal.xy)) * smoothstep(260.0, 420.0, uWinR) : 0.0;
  float diveK = uDive * max(inWin, step(max(uView.x, uView.y) * 1.2, uWinR));
  if (diveK > 0.001) {
    float turnG = pow(1.0 - ndv, 1.5);
    vec2 pb = pcF + vec2(off.x, -off.y) * 1.4 - uPortal.xy;
    float dC = length(pb) / max(220.0, min(uView.x, uView.y) * 0.62);
    vec3 core = mix(vec3(0.86, 0.84, 1.0), vec3(0.6, 0.86, 1.0), 0.25 + 0.25 * sin(atan(pb.y, pb.x) * 3.0 + uTime * 0.4));
    vec3 night = vec3(0.12, 0.09, 0.3);
    vec3 gc = mix(core, night, smoothstep(0.05, 1.0, dC)) * (0.85 + 0.15 * iceM.r) + vec3(0.8, 0.82, 0.95) * (0.05 + 0.32 * turnG);
    gc += rainbowSpec(dC * 2.0 + ndv * 1.3) * pow(1.0 - ndv, 2.0) * 0.12;
    vec3 Rg = reflect(-V, N);
    gc += vec3(1.0) * pow(max(dot(Rg, normalize(vec3(-0.42, 0.62, 0.66))), 0.0), 200.0) * 1.3;
    gc += vec3(0.85, 0.88, 1.0) * F * 0.45;
    gc += vec3(0.95, 0.96, 1.0) * edgeL * 0.6;
    gc += rainbowSpec(ndv * 1.6 + q.x * 0.4) * pow(1.0 - ndv, 3.0) * 0.16;
    gc = mix(gc, mkI, mkA);
    col = mix(col, gc, diveK);
  }

  if (uGo > 0.001) {
    float gk = clamp(uGo, 0.0, 1.0);
    float rimSoft = smoothstep(0.0, 0.12 + 0.75 * gk, ndv);
    col = mix(col, mix(vec3(dot(col, vec3(0.333))), vec3(0.8, 0.8, 0.98), 0.35), gk * 0.55);
    float kGo = rimSoft * (1.0 - gk * gk * (3.0 - 2.0 * gk));
    col *= kGo;
    aOut *= kGo;
  }

  gl_FragColor = vec4(col * uFade * missA, aOut * uFade * missA) * uDockF;
}
`;

export const SHARD_VERT = `
attribute float aA;
varying vec3 vN;
varying vec3 vVP;
varying float vA;

void main() {
  vec4 mv = modelViewMatrix * instanceMatrix * vec4(position, 1.0);
  vVP = mv.xyz;
  vA = aA;
  vN = normalize(normalMatrix * mat3(instanceMatrix) * normal);
  gl_Position = projectionMatrix * mv;
}
`;

export const SHARD_FRAG = `
uniform sampler2D tBack;
uniform vec4 uReg;
uniform vec2 uView;
uniform float uDpr;
uniform float uTime;
uniform float uNight;
uniform float uGlow;
uniform vec4 uHideR[6];
uniform float uHideN;

varying vec3 vN;
varying vec3 vVP;
varying float vA;

float box(vec3 R, vec3 c, vec2 s, float soft) {
  c = normalize(c);
  float d = dot(R, c);
  if (d <= 0.0) return 0.0;
  vec3 u = normalize(cross(c, vec3(0.0, 1.0, 0.001)));
  vec3 v = cross(u, c);
  vec2 p = vec2(dot(R, u), dot(R, v)) / d;
  vec2 q = abs(p) - s;
  return smoothstep(soft, 0.0, max(q.x, q.y));
}

vec2 regUv(vec2 p) {
  vec2 uv = (p - uReg.xy) / uReg.zw;
  return clamp(uv, vec2(0.002), vec2(0.998));
}

void main() {
  if (vA < 0.004) discard;
  vec2 P = vec2(gl_FragCoord.x / uDpr, uView.y - gl_FragCoord.y / uDpr);
  if (uHideN > 0.5) {
    for (int i = 0; i < 6; i++) {
      if (float(i) >= uHideN) break;
      vec4 hr = uHideR[i];
      if (P.x > hr.x && P.x < hr.z && P.y > hr.y && P.y < hr.w) discard;
    }
  }
  vec3 V = normalize(-vVP);
  vec3 N = normalize(vN);
  if (!gl_FrontFacing) N = -N;
  float ndv = clamp(dot(N, V), 0.0, 1.0);
  vec2 oc = vec2(-N.x, N.y) * 14.0;
  vec3 col = vec3(
    texture2D(tBack, regUv(P + oc * 1.12)).r,
    texture2D(tBack, regUv(P + oc)).g,
    texture2D(tBack, regUv(P + oc * 0.88)).b
  ) * vec3(0.95, 0.97, 1.0);
  col = mix(col, vec3(0.95, 0.96, 0.99), 0.12 + 0.3 * pow(1.0 - ndv, 1.6));
  col *= 1.0 - 0.12 * pow(1.0 - ndv, 2.0);
  vec3 R = reflect(-V, N);
  float F = 0.06 + 0.94 * pow(1.0 - ndv, 4.0);
  float e = 5.0 * box(R, vec3(-0.45, 0.62, 0.65), vec2(0.3, 0.12), 0.05) + 6.0 * box(R, vec3(0.7, 0.15, 0.7), vec2(0.03, 0.85), 0.02);
  col = col * (1.0 - F * 0.8) + vec3(e) * F;
  col += vec3(1.0) * smoothstep(0.08, 0.5, length(fwidth(N))) * 0.8;
  col = mix(col, col * 0.35 + vec3(0.6, 0.6, 0.86) * (0.42 + 0.58 * (1.0 - ndv)) + vec3(e) * F * 0.4, uNight * 0.75);
  vec3 dc = mix(vec3(0.49, 0.98, 1.0), vec3(1.0, 0.45, 0.78), 0.5 + 0.5 * sin(vVP.x * 0.01 + uTime));
  col = mix(col, col * 0.85 + dc * 0.35, uGlow * 0.35 * pow(1.0 - ndv, 1.5));
  gl_FragColor = vec4(col * vA, vA);
}
`;

export const DUST_VERT = `
attribute float aS;
attribute float aA;
attribute float aP;
uniform float uDpr;
uniform float uTime;
varying float vA;

void main() {
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mv;
  float tw = 0.45 + 0.55 * sin(uTime * (6.0 + aP * 9.0) + aP * 40.0);
  vA = aA * tw;
  gl_PointSize = aS * uDpr * (0.7 + 0.6 * tw);
}
`;

export const DUST_FRAG = `
uniform float uNight;
uniform float uGlow;
uniform vec2 uView;
uniform float uDpr;
uniform vec4 uHideR[6];
uniform float uHideN;
varying float vA;

void main() {
  if (uHideN > 0.5) {
    vec2 P = vec2(gl_FragCoord.x / uDpr, uView.y - gl_FragCoord.y / uDpr);
    for (int i = 0; i < 6; i++) {
      if (float(i) >= uHideN) break;
      vec4 hr = uHideR[i];
      if (P.x > hr.x && P.x < hr.z && P.y > hr.y && P.y < hr.w) discard;
    }
  }
  vec2 d = gl_PointCoord - 0.5;
  float r = length(d);
  float core = smoothstep(0.5, 0.0, r);
  float star = max(
    smoothstep(0.08, 0.0, abs(d.x)) * smoothstep(0.5, 0.1, abs(d.y)),
    smoothstep(0.08, 0.0, abs(d.y)) * smoothstep(0.5, 0.1, abs(d.x))
  );
  float m = core * core * 0.8 + star * 0.6;
  vec3 c = mix(vec3(0.85, 0.95, 1.0), mix(vec3(0.6, 0.95, 1.0), vec3(1.0, 0.6, 0.85), 0.5), uGlow);
  float lit = 0.35 + 0.65 * max(uNight, uGlow);
  gl_FragColor = vec4(c * m * vA * lit, m * vA * (0.55 - 0.45 * max(uNight, uGlow)));
}
`;
