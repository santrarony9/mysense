import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { SVG_MARKS } from './data.js';

const SUB_STEP = 0.05;
const SUB_RAMP_1 = 0.006;
const SUB_RAMP_2 = 0.05;
const SUB_BLEND_1 = 0.14;
const SUB_BLEND_2 = 0.05;
const WARP_AMP = 0.07;
const WARP_VEC = [0, 0, 0];

export function createCrystalField(seed, sx, sy, sz, nCuts, dBase, dSpan, skinAmp) {
  let state = (Math.floor(seed * 7919) % 233280) + 1;
  const rnd = () => (state = (state * 9301 + 49297) % 233280) / 233280;

  const h = (x, y, z) => {
    const v = Math.sin(x * 12.9898 + y * 78.233 + z * 37.719 + seed * 4.13) * 43758.5453;
    return v - Math.floor(v);
  };

  const noise = (x, y, z) => {
    const ix = Math.floor(x);
    const iy = Math.floor(y);
    const iz = Math.floor(z);
    const fx = x - ix;
    const fy = y - iy;
    const fz = z - iz;
    const ux = fx * fx * (3 - 2 * fx);
    const uy = fy * fy * (3 - 2 * fy);
    const uz = fz * fz * (3 - 2 * fz);
    const lerp = (a, b, t) => a + (b - a) * t;
    return lerp(
      lerp(
        lerp(h(ix, iy, iz), h(ix + 1, iy, iz), ux),
        lerp(h(ix, iy + 1, iz), h(ix + 1, iy + 1, iz), ux),
        uy
      ),
      lerp(
        lerp(h(ix, iy, iz + 1), h(ix + 1, iy, iz + 1), ux),
        lerp(h(ix, iy + 1, iz + 1), h(ix + 1, iy + 1, iz + 1), ux),
        uy
      ),
      uz
    );
  };

  const skin = (x, y, z) =>
    0.92 +
    (noise(x * 1.7 + seed, y * 1.7, z * 1.7) - 0.5) * skinAmp +
    (noise(x * 4.1, y * 4.1 + seed, z * 4.1) - 0.5) * 0.06;

  const cuts = [];
  for (let i = 0; i < nCuts; i++) {
    const z = rnd() * 2 - 1;
    const a = rnd() * Math.PI * 2;
    const r = Math.sqrt(1 - z * z);
    cuts.push({ n: [r * Math.cos(a), z, r * Math.sin(a)], d: dBase + rnd() * dSpan });
  }

  return { seed, sx, sy, sz, cuts, skin };
}

function warpField(x, y, z) {
  WARP_VEC[0] =
    Math.sin(2.1 * y + 2.8 * z + 0.4) +
    0.5 * Math.sin(3.7 * z - 3.1 * x + 1.9) +
    0.25 * Math.sin(6.4 * x + 5.6 * y + 0.7);
  WARP_VEC[1] =
    Math.sin(2.3 * z + 2.5 * x + 2.2) +
    0.5 * Math.sin(3.5 * x - 4.0 * y + 0.3) +
    0.25 * Math.sin(5.9 * y + 6.7 * z + 2.8);
  WARP_VEC[2] =
    Math.sin(2.6 * x + 1.9 * y + 4.1) +
    0.5 * Math.sin(4.1 * y - 3.2 * z + 5.2) +
    0.25 * Math.sin(6.1 * z + 5.3 * x + 1.1);
  return WARP_VEC;
}

function unwarpPoint(p) {
  let x = p[0];
  let y = p[1];
  let z = p[2];
  for (let i = 0; i < 14; i++) {
    const w = warpField(x, y, z);
    x = p[0] - WARP_AMP * w[0];
    y = p[1] - WARP_AMP * w[1];
    z = p[2] - WARP_AMP * w[2];
  }
  return [x, y, z];
}

function hashInt(x, y, z) {
  let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(z, 1440662683)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function noiseInt(x, y, z) {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fy = y - iy;
  const fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);
  const uz = fz * fz * (3 - 2 * fz);
  const c = (dx, dy, dz) => hashInt(ix + dx, iy + dy, iz + dz);
  const a = c(0, 0, 0) + (c(1, 0, 0) - c(0, 0, 0)) * ux;
  const b = c(0, 1, 0) + (c(1, 1, 0) - c(0, 1, 0)) * ux;
  const d = c(0, 0, 1) + (c(1, 0, 1) - c(0, 0, 1)) * ux;
  const e = c(0, 1, 1) + (c(1, 1, 1) - c(0, 1, 1)) * ux;
  const p = a + (b - a) * uy;
  return p + (d + (e - d) * uy - p) * uz;
}

function ridgeNoise(x, y, z) {
  const a = noiseInt(x * 2.2 + 3.1, y * 2.2 + 1.7, z * 2.2 + 5.3) - 0.5;
  const b = noiseInt(x * 5.3 + 9.2, y * 5.3 + 2.4, z * 5.3 + 7.7) - 0.5;
  const c = 1 - Math.abs(noiseInt(x * 8.5 + 4.4, y * 8.5 + 8.1, z * 8.5 + 1.3) * 2 - 1);
  const dx = x - 0.32;
  const dy = y - 0.22;
  const dz = z - 0.41;
  const r = Math.sqrt(dx * dx + dy * dy + dz * dz);
  const wave = Math.sin(r * 26 + a * 5) * Math.exp(-r * 1.4);
  return a * 1.1 + b * 0.5 + (c * c - 0.45) * 0.35 + wave * 0.22;
}

function getCarveField(field) {
  if (field.__field) return field.__field;
  let state = 90217;
  const rnd = () => (state = (state * 9301 + 49297) % 233280) / 233280;
  const h = (x, y, z) => {
    const v = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453;
    return v - Math.floor(v);
  };
  const n = (x, y, z) => {
    const ix = Math.floor(x);
    const iy = Math.floor(y);
    const iz = Math.floor(z);
    const fx = x - ix;
    const fy = y - iy;
    const fz = z - iz;
    const ux = fx * fx * (3 - 2 * fx);
    const uy = fy * fy * (3 - 2 * fy);
    const uz = fz * fz * (3 - 2 * fz);
    const lerp = (a, b, t) => a + (b - a) * t;
    return lerp(
      lerp(
        lerp(h(ix, iy, iz), h(ix + 1, iy, iz), ux),
        lerp(h(ix, iy + 1, iz), h(ix + 1, iy + 1, iz), ux),
        uy
      ),
      lerp(
        lerp(h(ix, iy, iz + 1), h(ix + 1, iy, iz + 1), ux),
        lerp(h(ix, iy + 1, iz + 1), h(ix + 1, iy + 1, iz + 1), ux),
        uy
      ),
      uz
    );
  };
  const fbm = (x, y, z) =>
    n(x, y, z) * 0.55 + n(x * 2.03 + 5.2, y * 2.03, z * 2.03 + 1.1) * 0.3 + n(x * 4.1 + 2.3, y * 4.1 + 1.7, z * 4.1) * 0.15;

  const { sx, sy, sz } = field;
  const rndPt = () => {
    const z = rnd() * 2 - 1;
    const a = rnd() * Math.PI * 2;
    const r = Math.sqrt(1 - z * z);
    return [r * Math.cos(a) * sx * 0.92, z * sy * 0.92, r * Math.sin(a) * sz * 0.92];
  };
  const norm = (v) => {
    const l = Math.hypot(v[0], v[1], v[2]) || 1;
    return [v[0] / l, v[1] / l, v[2] / l];
  };

  const planes = [];
  const ext = [sx * 0.58, sy * 0.63, sz * 0.56];
  for (let i = 0; i < 120; i++) {
    const p = rnd();
    const c = [0, 0, 0];
    const dir = [0, 0, 0];
    if (p < 0.62) {
      const axis = Math.floor(rnd() * 3);
      for (let k = 0; k < 3; k++) {
        if (k === axis) {
          c[k] = (rnd() * 2 - 1) * ext[k] * 0.92;
          dir[k] = (rnd() - 0.5) * 0.5;
        } else {
          const sgn = rnd() < 0.5 ? -1 : 1;
          c[k] = sgn * ext[k];
          dir[k] = sgn * (0.6 + rnd() * 0.8);
        }
      }
    } else if (p < 0.8) {
      for (let k = 0; k < 3; k++) {
        const sgn = rnd() < 0.5 ? -1 : 1;
        c[k] = sgn * ext[k];
        dir[k] = sgn * (0.5 + rnd());
      }
    } else {
      const axis = Math.floor(rnd() * 3);
      const sgn = rnd() < 0.5 ? -1 : 1;
      for (let k = 0; k < 3; k++) {
        c[k] = k === axis ? sgn * ext[k] : (rnd() * 2 - 1) * ext[k] * 0.8;
        dir[k] = k === axis ? sgn : (rnd() - 0.5) * 0.7;
      }
    }
    const big = i < 22;
    planes.push({
      c,
      n: norm(dir),
      r: big ? 0.22 + rnd() * 0.22 : 0.07 + rnd() * rnd() * 0.18,
      d: big ? 0.06 + rnd() * 0.07 : 0.015 + rnd() * 0.04,
    });
  }

  const grooves = [];
  for (let i = 0; i < 18; i++) {
    const a = rndPt();
    const dv = [rnd() - 0.5, rnd() - 0.5, rnd() - 0.5];
    const len = 0.35 + rnd() * 0.6;
    const dl = Math.hypot(dv[0], dv[1], dv[2]) || 1;
    grooves.push({
      a,
      b: [a[0] + (dv[0] / dl) * len, a[1] + (dv[1] / dl) * len, a[2] + (dv[2] / dl) * len],
      r: 0.035 + rnd() * 0.05,
      d: 0.008 + rnd() * 0.02,
    });
  }

  field.__field = {
    D: (x, y, z) => {
      const rr = Math.hypot(x / sx, y / sy, z / sz);
      const t = Math.min(1, Math.max(0, (rr - 0.4) / 0.42));
      const mask = t * t * (3 - 2 * t);
      if (mask <= 0) return [0, 0, 0];

      let best = 0;
      let bestN = [0, 0, 0];
      for (const pl of planes) {
        const dx = x - pl.c[0];
        const dy = y - pl.c[1];
        const dz = z - pl.c[2];
        const s = (dx * dx + dy * dy + dz * dz) / (pl.r * pl.r);
        if (s >= 1) continue;
        const dist = dx * pl.n[0] + dy * pl.n[1] + dz * pl.n[2] + pl.d;
        if (dist <= 0) continue;
        const val = dist * (1 - s * s) * (1 + 0.06 * Math.sin(Math.sqrt(s) * 26));
        if (val > best) {
          best = val;
          bestN = pl.n;
        }
      }

      let gMax = 0;
      for (const gr of grooves) {
        const ab = [gr.b[0] - gr.a[0], gr.b[1] - gr.a[1], gr.b[2] - gr.a[2]];
        const ap = [x - gr.a[0], y - gr.a[1], z - gr.a[2]];
        const u = Math.max(
          0,
          Math.min(1, (ap[0] * ab[0] + ap[1] * ab[1] + ap[2] * ab[2]) / (ab[0] * ab[0] + ab[1] * ab[1] + ab[2] * ab[2]))
        );
        const rx = ap[0] - ab[0] * u;
        const ry = ap[1] - ab[1] * u;
        const rz = ap[2] - ab[2] * u;
        const s = (rx * rx + ry * ry + rz * rz) / (gr.r * gr.r);
        if (s < 1) {
          gMax = Math.max(gMax, gr.d * (1 - s) * Math.sin(Math.PI * Math.min(1, u * 1.2)));
        }
      }

      const disp = mask * ((fbm(x * 1.7 + 3, y * 1.7, z * 1.7) - 0.5) * 0.022 + (fbm(x * 5, y * 5 + 7, z * 5) - 0.5) * 0.012 - gMax);
      const len = Math.hypot(x, y, z) || 1;
      return [
        (x / len) * disp - bestN[0] * best * mask,
        (y / len) * disp - bestN[1] * best * mask,
        (z / len) * disp - bestN[2] * best * mask,
      ];
    },
  };
  return field.__field;
}

function buildIcoCrystal(field, detail, origin = [0, 0, 0], extraCuts = []) {
  const ico = new THREE.IcosahedronGeometry(1, detail);
  const geo = ico.index ? ico.toNonIndexed() : ico;
  const pos = geo.attributes.position;
  const cuts = field.cuts.concat(extraCuts);
  const sdf = (x, y, z) => {
    const r = Math.hypot(x, y, z) || 1e-6;
    return r - field.skin(x / r, y / r, z / r);
  };
  const cache = new Map();
  const normals = new Float32Array(pos.count * 3);
  const cutAttr = new Float32Array(pos.count);
  const baseCutLen = field.cuts.length;
  const { sx, sy, sz } = field;

  for (let i = 0; i < pos.count; i++) {
    const vx = pos.getX(i);
    const vy = pos.getY(i);
    const vz = pos.getZ(i);
    const key = `${Math.round(vx * 1e5)},${Math.round(vy * 1e5)},${Math.round(vz * 1e5)}`;
    let v = cache.get(key);
    if (!v) {
      let bestT = 3;
      let hitIdx = -1;
      cuts.forEach((c, idx) => {
        const denom = c.n[0] * vx + c.n[1] * vy + c.n[2] * vz;
        if (denom > 1e-6) {
          const t = (c.d - (c.n[0] * origin[0] + c.n[1] * origin[1] + c.n[2] * origin[2])) / denom;
          if (t > 0 && t < bestT) {
            bestT = t;
            hitIdx = idx;
          }
        }
      });
      let tFinal = bestT;
      if (sdf(origin[0] + vx * bestT, origin[1] + vy * bestT, origin[2] + vz * bestT) > 0) {
        let lo = 0;
        let hi = bestT;
        for (let s = 0; s < 14; s++) {
          const mid = (lo + hi) / 2;
          if (sdf(origin[0] + vx * mid, origin[1] + vy * mid, origin[2] + vz * mid) > 0) hi = mid;
          else lo = mid;
        }
        tFinal = (lo + hi) / 2;
        hitIdx = -1;
      }
      const px = origin[0] + vx * tFinal;
      const py = origin[1] + vy * tFinal;
      const pz = origin[2] + vz * tFinal;
      let nx, ny, nz;
      if (hitIdx >= 0) {
        nx = cuts[hitIdx].n[0];
        ny = cuts[hitIdx].n[1];
        nz = cuts[hitIdx].n[2];
      } else {
        const eps = 0.001;
        nx = sdf(px + eps, py, pz) - sdf(px - eps, py, pz);
        ny = sdf(px, py + eps, pz) - sdf(px, py - eps, pz);
        nz = sdf(px, py, pz + eps) - sdf(px, py, pz - eps);
      }
      nx /= sx;
      ny /= sy;
      nz /= sz;
      const nl = Math.hypot(nx, ny, nz) || 1;
      v = [px * sx, py * sy, pz * sz, nx / nl, ny / nl, nz / nl, +(hitIdx >= baseCutLen)];
      cache.set(key, v);
    }
    pos.setXYZ(i, v[0], v[1], v[2]);
    normals[i * 3] = v[3];
    normals[i * 3 + 1] = v[4];
    normals[i * 3 + 2] = v[5];
    cutAttr[i] = v[6];
  }
  geo.setAttribute('aCut', new THREE.BufferAttribute(cutAttr, 1));
  pos.needsUpdate = true;
  geo.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  geo.computeBoundingSphere();

  let cx = 0, cy = 0, cz = 0;
  cache.forEach((v) => { cx += v[0]; cy += v[1]; cz += v[2]; });
  const n = Math.max(1, cache.size);
  return { geo, c: [cx / n, cy / n, cz / n] };
}

function applyCarveField(geo, field) {
  const { D } = getCarveField(field);
  const pos = geo.attributes.position;
  const nrm = geo.attributes.normal;
  const cache = new Map();
  const sample = (x, y, z) => {
    const key = `${Math.round(x * 2e4)},${Math.round(y * 2e4)},${Math.round(z * 2e4)}`;
    let v = cache.get(key);
    if (!v) {
      const d = D(x, y, z);
      v = [x + d[0], y + d[1], z + d[2]];
      cache.set(key, v);
    }
    return v;
  };
  const eps = 0.004;
  const newPos = new Float32Array(pos.count * 3);
  const newNrm = new Float32Array(pos.count * 3);
  const liq = new Float32Array(pos.count * 3);
  const rx = field.sx * 0.6;
  const ry = field.sy * 0.66;
  const rz = field.sz * 0.58;

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const nx = nrm.getX(i);
    const ny = nrm.getY(i);
    const nz = nrm.getZ(i);
    let tx = ny * 0 - nz * 1;
    let ty = nz * 0 - nx * 0;
    let tz = nx * 1 - ny * 0;
    if (Math.abs(ny) > 0.9) { tx = 1; ty = 0; tz = 0; }
    const tl = Math.hypot(tx, ty, tz) || 1;
    tx /= tl; ty /= tl; tz /= tl;
    const bx = ny * tz - nz * ty;
    const by = nz * tx - nx * tz;
    const bz = nx * ty - ny * tx;

    const p0 = sample(x, y, z);
    const p1 = sample(x + tx * eps, y + ty * eps, z + tz * eps);
    const p2 = sample(x - tx * eps, y - ty * eps, z - tz * eps);
    const p3 = sample(x + bx * eps, y + by * eps, z + bz * eps);
    const p4 = sample(x - bx * eps, y - by * eps, z - bz * eps);
    const dux = p1[0] - p2[0], duy = p1[1] - p2[1], duz = p1[2] - p2[2];
    const dvx = p3[0] - p4[0], dvy = p3[1] - p4[1], dvz = p3[2] - p4[2];
    let cx = duy * dvz - duz * dvy;
    let cy = duz * dvx - dux * dvz;
    let cz = dux * dvy - duy * dvx;
    if (cx * nx + cy * ny + cz * nz < 0) { cx = -cx; cy = -cy; cz = -cz; }
    const cl = Math.hypot(cx, cy, cz) || 1;
    newPos.set(p0, i * 3);
    newNrm.set([cx / cl, cy / cl, cz / cl], i * 3);

    const lx = (Math.sign(x) * Math.abs(x / rx) ** 3) / rx;
    const ly = (Math.sign(y) * Math.abs(y / ry) ** 3) / ry;
    const lz = (Math.sign(z) * Math.abs(z / rz) ** 3) / rz;
    const ll = Math.hypot(lx, ly, lz) || 1;
    liq.set([lx / ll, ly / ll, lz / ll], i * 3);
  }

  const nTris = pos.count / 3;
  const triN = new Float32Array(nTris * 3);
  const triArea = new Float32Array(nTris);
  for (let t = 0; t < nTris; t++) {
    const b = t * 9;
    const ax = newPos[b + 3] - newPos[b], ay = newPos[b + 4] - newPos[b + 1], az = newPos[b + 5] - newPos[b + 2];
    const bx = newPos[b + 6] - newPos[b], by = newPos[b + 7] - newPos[b + 1], bz = newPos[b + 8] - newPos[b + 2];
    const fnx = ay * bz - az * by;
    const fny = az * bx - ax * bz;
    const fnz = ax * by - ay * bx;
    const area = Math.hypot(fnx, fny, fnz) || 1e-9;
    const avgX = newNrm[b] + newNrm[b + 3] + newNrm[b + 6];
    const avgY = newNrm[b + 1] + newNrm[b + 4] + newNrm[b + 7];
    const avgZ = newNrm[b + 2] + newNrm[b + 5] + newNrm[b + 8];
    const sgn = fnx * avgX + fny * avgY + fnz * avgZ < 0 ? -1 : 1;
    triN[t * 3] = (fnx / area) * sgn;
    triN[t * 3 + 1] = (fny / area) * sgn;
    triN[t * 3 + 2] = (fnz / area) * sgn;
    triArea[t] = area;
  }

  const vMap = new Map();
  const vKey = (idx) =>
    `${Math.round(newPos[idx * 3] * 1e5)},${Math.round(newPos[idx * 3 + 1] * 1e5)},${Math.round(newPos[idx * 3 + 2] * 1e5)}`;
  for (let i = 0; i < pos.count; i++) {
    const k = vKey(i);
    const arr = vMap.get(k);
    if (arr) arr.push(Math.floor(i / 3));
    else vMap.set(k, [Math.floor(i / 3)]);
  }
  const cosThresh = Math.cos((38 * Math.PI) / 180);
  for (let i = 0; i < pos.count; i++) {
    const t = Math.floor(i / 3);
    const sx0 = triN[t * 3], sy0 = triN[t * 3 + 1], sz0 = triN[t * 3 + 2];
    let ax = 0, ay = 0, az = 0;
    for (const u of vMap.get(vKey(i)) || [t]) {
      const ux = triN[u * 3], uy = triN[u * 3 + 1], uz = triN[u * 3 + 2];
      if (ux * sx0 + uy * sy0 + uz * sz0 >= cosThresh) {
        ax += ux * triArea[u];
        ay += uy * triArea[u];
        az += uz * triArea[u];
      }
    }
    const al = Math.hypot(ax, ay, az) || 1;
    newNrm[i * 3] = ax / al;
    newNrm[i * 3 + 1] = ay / al;
    newNrm[i * 3 + 2] = az / al;
  }

  geo.setAttribute('position', new THREE.BufferAttribute(newPos, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(newNrm, 3));
  geo.setAttribute('aLiq', new THREE.BufferAttribute(liq, 3));
  geo.computeBoundingSphere();
}

function getBlockData(field) {
  if (field.__blk) return field.__blk;
  const glbGeo = globalThis.__tbBlock;
  if (!glbGeo) return null;
  const pos = glbGeo.attributes.position;
  const nrm = glbGeo.attributes.normal;
  const uv = glbGeo.attributes.uv;
  const count = pos.count;
  const { sx, sy, sz } = field;
  const P = new Float64Array(count * 3);
  const Nn = new Float32Array(count * 3);
  const U = new Float32Array(count * 2);
  const Lq = new Float32Array(count * 3);
  const ext = [0, 0, 0];
  for (let i = 0; i < count; i++) {
    ext[0] = Math.max(ext[0], Math.abs(pos.getX(i)));
    ext[1] = Math.max(ext[1], Math.abs(pos.getY(i)));
    ext[2] = Math.max(ext[2], Math.abs(pos.getZ(i)));
  }
  for (let i = 0; i < count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    P[i * 3] = x / sx;
    P[i * 3 + 1] = y / sy;
    P[i * 3 + 2] = z / sz;
    Nn[i * 3] = nrm.getX(i);
    Nn[i * 3 + 1] = nrm.getY(i);
    Nn[i * 3 + 2] = nrm.getZ(i);
    if (uv) { U[i * 2] = uv.getX(i); U[i * 2 + 1] = uv.getY(i); }
    const lx = (Math.sign(x) * Math.abs(x / ext[0]) ** 3) / ext[0];
    const ly = (Math.sign(y) * Math.abs(y / ext[1]) ** 3) / ext[1];
    const lz = (Math.sign(z) * Math.abs(z / ext[2]) ** 3) / ext[2];
    const ll = Math.hypot(lx, ly, lz) || 1;
    Lq[i * 3] = lx / ll;
    Lq[i * 3 + 1] = ly / ll;
    Lq[i * 3 + 2] = lz / ll;
  }
  let I;
  if (glbGeo.index) I = glbGeo.index.array;
  else {
    I = new Uint32Array(count);
    for (let i = 0; i < count; i++) I[i] = i;
  }
  const Wd = new Int32Array(count);
  const seen = new Map();
  for (let i = 0; i < count; i++) {
    const k = `${Math.round(P[i * 3] * 1e5)},${Math.round(P[i * 3 + 1] * 1e5)},${Math.round(P[i * 3 + 2] * 1e5)}`;
    const prev = seen.get(k);
    if (prev === undefined) { seen.set(k, i); Wd[i] = i; }
    else Wd[i] = prev;
  }
  field.__blk = { P, Nn, U, Lq, I, Wd, nT: I.length / 3, sx, sy, sz };
  return field.__blk;
}

function tessellateCutCap(poly, nrms, planeN, sx, sy, sz, pushTri, weights) {
  const sgn = planeN[0] * 0.5772 + planeN[1] * 0.6183 + planeN[2] * 0.5332 >= 0 ? 1 : -1;
  const pn = [planeN[0] * sgn, planeN[1] * sgn, planeN[2] * sgn];
  const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
  const pts = [];
  const pNrms = [];
  const pW = [];
  for (let i = 0; i < poly.length; i++) {
    if (!pts.length || dist(poly[i], pts[pts.length - 1]) > 1e-7) {
      pts.push(poly[i]);
      pNrms.push(nrms[i]);
      pW.push(weights ? weights[i] : 1);
    }
  }
  while (pts.length > 2 && dist(pts[0], pts[pts.length - 1]) <= 1e-7) {
    pts.pop(); pNrms.pop(); pW.pop();
  }
  if (pts.length < 3) return false;

  let ax = 0, ay = 0, az = 0;
  for (let i = 1; i + 1 < pts.length; i++) {
    const u = [pts[i][0] - pts[0][0], pts[i][1] - pts[0][1], pts[i][2] - pts[0][2]];
    const v = [pts[i + 1][0] - pts[0][0], pts[i + 1][1] - pts[0][1], pts[i + 1][2] - pts[0][2]];
    ax += u[1] * v[2] - u[2] * v[1];
    ay += u[2] * v[0] - u[0] * v[2];
    az += u[0] * v[1] - u[1] * v[0];
  }
  if (ax * pn[0] + ay * pn[1] + az * pn[2] < 0) {
    pts.reverse(); pNrms.reverse(); pW.reverse();
  }

  const subP = [], subN = [], subW = [];
  for (let i = 0; i < pts.length; i++) {
    const j = (i + 1) % pts.length;
    subP.push(pts[i]); subN.push(pNrms[i]); subW.push(pW[i]);
    if (pNrms[i] && pNrms[j]) continue;
    const steps = Math.ceil(dist(pts[i], pts[j]) / SUB_STEP);
    for (let k = 1; k < steps; k++) {
      const t = k / steps;
      subP.push([
        pts[i][0] + (pts[j][0] - pts[i][0]) * t,
        pts[i][1] + (pts[j][1] - pts[i][1]) * t,
        pts[i][2] + (pts[j][2] - pts[i][2]) * t,
      ]);
      subN.push(null);
      subW.push(pW[i] + (pW[j] - pW[i]) * t);
    }
  }

  let minIdx = 0;
  const quant = (p) => [Math.round(p[0] * 1e6), Math.round(p[1] * 1e6), Math.round(p[2] * 1e6)];
  for (let i = 1; i < subP.length; i++) {
    const a = quant(subP[i]), b = quant(subP[minIdx]);
    if (a[0] < b[0] || (a[0] === b[0] && (a[1] < b[1] || (a[1] === b[1] && a[2] < b[2])))) minIdx = i;
  }
  const fPts = subP.slice(minIdx).concat(subP.slice(0, minIdx));
  const fNrm = subN.slice(minIdx).concat(subN.slice(0, minIdx));
  const fW = subW.slice(minIdx).concat(subW.slice(0, minIdx));

  const m = fPts.length;
  const perim = new Float64Array(m + 1);
  let ctr = [0, 0, 0];
  let totalL = 0;
  for (let i = 0; i < m; i++) {
    const a = fPts[i], b = fPts[(i + 1) % m];
    const d = dist(a, b);
    perim[i + 1] = perim[i] + d;
    ctr[0] += (a[0] + b[0]) * 0.5 * d;
    ctr[1] += (a[1] + b[1]) * 0.5 * d;
    ctr[2] += (a[2] + b[2]) * 0.5 * d;
    totalL += d;
  }
  const L = perim[m];
  if (L < 1e-5) return false;
  ctr = ctr.map((v) => v / totalL);

  let U = Math.abs(pn[0]) < 0.9 ? [0, pn[2], -pn[1]] : [-pn[2], 0, pn[0]];
  const ul = Math.hypot(U[0], U[1], U[2]);
  U = [U[0] / ul, U[1] / ul, U[2] / ul];
  const V = [pn[1] * U[2] - pn[2] * U[1], pn[2] * U[0] - pn[0] * U[2], pn[0] * U[1] - pn[1] * U[0]];
  const proj2 = fPts.map((p) => [
    (p[0] - fPts[0][0]) * U[0] + (p[1] - fPts[0][1]) * U[1] + (p[2] - fPts[0][2]) * U[2],
    (p[0] - fPts[0][0]) * V[0] + (p[1] - fPts[0][1]) * V[1] + (p[2] - fPts[0][2]) * V[2],
  ]);

  let area2 = 0, cx2 = 0, cy2 = 0;
  for (let i = 0; i < m; i++) {
    const a = proj2[i], b = proj2[(i + 1) % m];
    const cr = a[0] * b[1] - b[0] * a[1];
    area2 += cr;
    cx2 += (a[0] + b[0]) * cr;
    cy2 += (a[1] + b[1]) * cr;
  }
  if (Math.abs(area2) > 1e-10) {
    const rx = cx2 / (3 * area2);
    const ry = cy2 / (3 * area2);
    ctr = [fPts[0][0] + U[0] * rx + V[0] * ry, fPts[0][1] + U[1] * rx + V[1] * ry, fPts[0][2] + U[2] * rx + V[2] * ry];
  }

  let maxR = 0;
  let star = true;
  for (let i = 0; i < m && star; i++) {
    const a = fPts[i], b = fPts[(i + 1) % m];
    const r0 = [a[0] - ctr[0], a[1] - ctr[1], a[2] - ctr[2]];
    const r1 = [b[0] - ctr[0], b[1] - ctr[1], b[2] - ctr[2]];
    if ((r0[1] * r1[2] - r0[2] * r1[1]) * pn[0] + (r0[2] * r1[0] - r0[0] * r1[2]) * pn[1] + (r0[0] * r1[1] - r0[1] * r1[0]) * pn[2] <= 1e-10) {
      star = false;
    }
    maxR = Math.max(maxR, dist(a, ctr));
  }
  for (let i = 0; i < m; i++) maxR = Math.max(maxR, dist(fPts[i], ctr));

  let curW = 1;
  const samplePerim = (u) => {
    const target = u * L;
    let lo = 0, hi = m - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (perim[mid] <= target) lo = mid;
      else hi = mid - 1;
    }
    const a = fPts[lo], b = fPts[(lo + 1) % m];
    const seg = perim[lo + 1] - perim[lo];
    const f = seg > 1e-12 ? (target - perim[lo]) / seg : 0;
    curW = fW[lo] + (fW[(lo + 1) % m] - fW[lo]) * f;
    return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f];
  };

  const verts = [], depthW = [], tris = [];
  if (star) {
    const rings = Math.max(2, Math.min(14, Math.round(maxR / SUB_STEP)));
    const addV = (pt, d, exact, frac = 1, w = 1) => {
      const base = exact || unwarpPoint(pt);
      const t1 = Math.min(1, d / SUB_RAMP_2);
      const t2 = Math.min(1, d / SUB_BLEND_1);
      const k1 = 1 + (t1 * t1 * (3 - 2 * t1) - 1) * w;
      const k2 = 1 + (t2 * t2 * (3 - 2 * t2) - 1) * w;
      const off = exact
        ? 0
        : SUB_RAMP_1 * ridgeNoise(base[0] * 2, base[1] * 2, base[2] * 2) * k1 +
          SUB_BLEND_2 * (noiseInt(base[0] * 1.5 + 7.3, base[1] * 1.5 + 2.9, base[2] * 1.5 + 5.1) - 0.5) * k2;
      verts.push([base[0] + pn[0] * off, base[1] + pn[1] * off, base[2] + pn[2] * off]);
      depthW.push(d);
      return verts.length - 1;
    };

    const layers = [{ i: [addV(ctr, maxR, null, 0)], u: [0] }];
    for (let r = 1; r < rings; r++) {
      const frac = r / rings;
      const cnt = Math.max(6, Math.round((L * frac) / SUB_STEP));
      const idxArr = [], uArr = [];
      for (let k = 0; k < cnt; k++) {
        const u = k / cnt;
        const p = samplePerim(u);
        idxArr.push(
          addV([ctr[0] + (p[0] - ctr[0]) * frac, ctr[1] + (p[1] - ctr[1]) * frac, ctr[2] + (p[2] - ctr[2]) * frac], (1 - frac) * dist(p, ctr), null, frac, curW)
        );
        uArr.push(u);
      }
      layers.push({ i: idxArr, u: uArr });
    }
    const rimIdx = [], rimU = [];
    for (let i = 0; i < m; i++) {
      rimIdx.push(addV(fPts[i], 0, fW[i] < 0.5 ? null : fNrm[i] || unwarpPoint(fPts[i]), 1, fW[i]));
      rimU.push(perim[i] / L);
    }
    layers.push({ i: rimIdx, u: rimU });

    const first = layers[1];
    for (let k = 0; k < first.i.length; k++) {
      tris.push(layers[0].i[0], first.i[k], first.i[(k + 1) % first.i.length]);
    }
    for (let r = 1; r < layers.length - 1; r++) {
      const A = layers[r], B = layers[r + 1];
      let ia = 0, ib = 0;
      while (ia < A.i.length || ib < B.i.length) {
        const ua = ia < A.i.length ? (ia + 1 < A.i.length ? A.u[ia + 1] : 1) : Infinity;
        const ub = ib < B.i.length ? (ib + 1 < B.i.length ? B.u[ib + 1] : 1) : Infinity;
        if (ia < A.i.length && ua <= ub) {
          tris.push(A.i[ia], B.i[ib % B.i.length], A.i[(ia + 1) % A.i.length]);
          ia++;
        } else {
          tris.push(A.i[ia % A.i.length], B.i[ib], B.i[(ib + 1) % B.i.length]);
          ib++;
        }
      }
    }
  } else {
    for (let i = 0; i < m; i++) {
      verts.push(fNrm[i] || unwarpPoint(fPts[i]));
      depthW.push(0.05);
    }
    let idxTris = [];
    try {
      idxTris = THREE.ShapeUtils.triangulateShape(proj2.map((p) => new THREE.Vector2(p[0], p[1])), []);
    } catch { idxTris = []; }
    if (!idxTris.length) return false;
    for (const tri of idxTris) {
      const p0 = fPts[tri[0]], p1 = fPts[tri[1]], p2 = fPts[tri[2]];
      const a = [p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]];
      const b = [p2[0] - p0[0], p2[1] - p0[1], p2[2] - p0[2]];
      const dot = (a[1] * b[2] - a[2] * b[1]) * pn[0] + (a[2] * b[0] - a[0] * b[2]) * pn[1] + (a[0] * b[1] - a[1] * b[0]) * pn[2];
      if (dot >= 0) tris.push(tri[0], tri[1], tri[2]);
      else tris.push(tri[0], tri[2], tri[1]);
    }
  }

  const baseN = [planeN[0] / sx, planeN[1] / sy, planeN[2] / sz];
  const bnl = Math.hypot(baseN[0], baseN[1], baseN[2]);
  const N0 = baseN.map((v) => v / bnl);
  const vNrms = verts.map(() => [0, 0, 0]);
  const scaled = verts.map((v) => [v[0] * sx, v[1] * sy, v[2] * sz]);
  for (let i = 0; i < tris.length; i += 3) {
    const p0 = scaled[tris[i]], p1 = scaled[tris[i + 1]], p2 = scaled[tris[i + 2]];
    const a = [p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]];
    const b = [p2[0] - p0[0], p2[1] - p0[1], p2[2] - p0[2]];
    const f = [(a[1] * b[2] - a[2] * b[1]) * sgn, (a[2] * b[0] - a[0] * b[2]) * sgn, (a[0] * b[1] - a[1] * b[0]) * sgn];
    for (const vi of [tris[i], tris[i + 1], tris[i + 2]]) {
      vNrms[vi][0] += f[0]; vNrms[vi][1] += f[1]; vNrms[vi][2] += f[2];
    }
  }
  const makeVert = (vi) => {
    let n = vNrms[vi];
    const nl = Math.hypot(n[0], n[1], n[2]);
    n = nl > 1e-12 ? n.map((x) => x / nl) : N0;
    if (n[0] * N0[0] + n[1] * N0[1] + n[2] * N0[2] < 0.05) n = N0;
    return [verts[vi][0], verts[vi][1], verts[vi][2], n[0], n[1], n[2], 0, 0, n[0], n[1], n[2]];
  };
  const cutVal = (vi) => 1 + Math.min(1, depthW[vi] / 0.1);
  for (let i = 0; i < tris.length; i += 3) {
    const i0 = tris[i];
    const i1 = sgn > 0 ? tris[i + 1] : tris[i + 2];
    const i2 = sgn > 0 ? tris[i + 2] : tris[i + 1];
    pushTri(makeVert(i0), cutVal(i0));
    pushTri(makeVert(i1), cutVal(i1));
    pushTri(makeVert(i2), cutVal(i2));
  }
  return true;
}

function jacobi3(m) {
  const a = m.map((r) => r.slice());
  const v = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
  for (let it = 0; it < 24; it++) {
    let off = 0;
    for (let i = 0; i < 2; i++) for (let j = i + 1; j < 3; j++) off += a[i][j] * a[i][j];
    if (off < 1e-20) break;
    for (let p = 0; p < 2; p++) {
      for (let q = p + 1; q < 3; q++) {
        if (Math.abs(a[p][q]) < 1e-18) continue;
        const tau = (a[q][q] - a[p][p]) / (2 * a[p][q]);
        const t = Math.sign(tau || 1) / (Math.abs(tau) + Math.sqrt(tau * tau + 1));
        const c = 1 / Math.sqrt(t * t + 1);
        const s = t * c;
        for (let k = 0; k < 3; k++) {
          const kp = a[k][p], kq = a[k][q];
          a[k][p] = c * kp - s * kq; a[k][q] = s * kp + c * kq;
        }
        for (let k = 0; k < 3; k++) {
          const pk = a[p][k], qk = a[q][k];
          a[p][k] = c * pk - s * qk; a[q][k] = s * pk + c * qk;
        }
        for (let k = 0; k < 3; k++) {
          const vp = v[k][p], vq = v[k][q];
          v[k][p] = c * vp - s * vq; v[k][q] = s * vp + c * vq;
        }
      }
    }
  }
  return { vec: [0, 1, 2].map((i) => [v[0][i], v[1][i], v[2][i]]), val: [a[0][0], a[1][1], a[2][2]] };
}

function projectBasis(v, vec, scl) {
  const out = [0, 0, 0];
  for (let i = 0; i < 3; i++) {
    const b = vec[i];
    const p = (v[0] * b[0] + v[1] * b[1] + v[2] * b[2]) * scl[i];
    out[0] += b[0] * p; out[1] += b[1] * p; out[2] += b[2] * p;
  }
  return out;
}

function computeRoundness(posArr, nrmArr) {
  const nVerts = posArr.length / 3;
  const rnd = new Float32Array(posArr.length);
  const rndN = new Float32Array(posArr.length);
  if (nVerts < 3) return { rnd, rndN };

  let areaSum = 0;
  const ctr = [0, 0, 0];
  const triA = new Float64Array(nVerts / 3);
  for (let t = 0; t < nVerts / 3; t++) {
    const b = t * 9;
    const ax = posArr[b + 3] - posArr[b], ay = posArr[b + 4] - posArr[b + 1], az = posArr[b + 5] - posArr[b + 2];
    const bx = posArr[b + 6] - posArr[b], by = posArr[b + 7] - posArr[b + 1], bz = posArr[b + 8] - posArr[b + 2];
    const a = 0.5 * Math.hypot(ay * bz - az * by, az * bx - ax * bz, ax * by - ay * bx);
    triA[t] = a;
    areaSum += a;
    ctr[0] += a * ((posArr[b] + posArr[b + 3] + posArr[b + 6]) / 3);
    ctr[1] += a * ((posArr[b + 1] + posArr[b + 4] + posArr[b + 7]) / 3);
    ctr[2] += a * ((posArr[b + 2] + posArr[b + 5] + posArr[b + 8]) / 3);
  }
  if (areaSum < 1e-12) return { rnd, rndN };
  ctr[0] /= areaSum; ctr[1] /= areaSum; ctr[2] /= areaSum;

  const cov = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
  for (let t = 0; t < nVerts / 3; t++) {
    for (let k = 0; k < 3; k++) {
      const idx = t * 9 + k * 3;
      const d = [posArr[idx] - ctr[0], posArr[idx + 1] - ctr[1], posArr[idx + 2] - ctr[2]];
      for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) cov[i][j] += (triA[t] / 3) * d[i] * d[j];
    }
  }
  const eig = jacobi3(cov);
  const sd = eig.val.map((v) => Math.sqrt(Math.max(v / areaSum, 1e-12)));
  const dists = new Float64Array(nVerts);
  let maxD = 0;
  for (let i = 0; i < nVerts; i++) {
    const d = [posArr[i * 3] - ctr[0], posArr[i * 3 + 1] - ctr[1], posArr[i * 3 + 2] - ctr[2]];
    let s = 0;
    for (let k = 0; k < 3; k++) {
      const p = (d[0] * eig.vec[k][0] + d[1] * eig.vec[k][1] + d[2] * eig.vec[k][2]) / sd[k];
      s += p * p;
    }
    dists[i] = Math.sqrt(s);
    maxD = Math.max(maxD, dists[i]);
  }
  const r0 = maxD * 0.8;
  const w = (maxD - r0) * 0.42;
  const order = [0, 1, 2].sort((a, b) => sd[b] - sd[a]);
  const ratio = sd[order[0]] / Math.max(1e-9, sd[order[1]]);
  const sc0 = ratio > 1.2 ? (1.2 / ratio) ** 0.95 : 1;
  const sc1 = Math.min(1.2, 1 / Math.sqrt(sc0));
  const scl = [1, 1, 1];
  scl[order[0]] = sc0;
  scl[order[1]] = sc1;
  scl[order[2]] = Math.min(1.1, sc1);

  for (let i = 0; i < nVerts; i++) {
    let f = 1;
    if (dists[i] > r0 && w > 1e-9) f = (r0 + w * Math.tanh((dists[i] - r0) / w)) / dists[i];
    const p = projectBasis([(posArr[i * 3] - ctr[0]) * f, (posArr[i * 3 + 1] - ctr[1]) * f, (posArr[i * 3 + 2] - ctr[2]) * f], eig.vec, scl);
    rnd[i * 3] = ctr[0] + p[0] - posArr[i * 3];
    rnd[i * 3 + 1] = ctr[1] + p[1] - posArr[i * 3 + 1];
    rnd[i * 3 + 2] = ctr[2] + p[2] - posArr[i * 3 + 2];
  }

  for (let i = 0; i < nVerts; i++) {
    const nx = nrmArr[i * 3], ny = nrmArr[i * 3 + 1], nz = nrmArr[i * 3 + 2];
    const di = dists[i];
    if (!(di > r0) || w <= 1e-9) {
      rndN[i * 3] = nx; rndN[i * 3 + 1] = ny; rndN[i * 3 + 2] = nz;
      continue;
    }
    const d = [posArr[i * 3] - ctr[0], posArr[i * 3 + 1] - ctr[1], posArr[i * 3 + 2] - ctr[2]];
    const th = Math.tanh((di - r0) / w);
    const g = r0 + w * th;
    const dg = 1 - th * th;
    const f = g / di;
    const df = (dg * di - g) / (di * di);
    const grad = [0, 0, 0];
    for (let k = 0; k < 3; k++) {
      const b = eig.vec[k];
      const u = (d[0] * b[0] + d[1] * b[1] + d[2] * b[2]) / (sd[k] * sd[k]);
      grad[0] += b[0] * u; grad[1] += b[1] * u; grad[2] += b[2] * u;
    }
    const gv = [(df * grad[0]) / di, (df * grad[1]) / di, (df * grad[2]) / di];
    const denom = f + (gv[0] * d[0] + gv[1] * d[1] + gv[2] * d[2]);
    const scale = (d[0] * nx + d[1] * ny + d[2] * nz) / denom;
    const ox = nx - gv[0] * scale;
    const oy = ny - gv[1] * scale;
    const oz = nz - gv[2] * scale;
    const ol = Math.hypot(ox, oy, oz) || 1;
    rndN[i * 3] = ox / ol; rndN[i * 3 + 1] = oy / ol; rndN[i * 3 + 2] = oz / ol;
  }

  const invScl = scl.map((x) => 1 / x);
  for (let i = 0; i < nVerts; i++) {
    const rn = projectBasis([rndN[i * 3], rndN[i * 3 + 1], rndN[i * 3 + 2]], eig.vec, invScl);
    const l = Math.hypot(rn[0], rn[1], rn[2]) || 1;
    rndN[i * 3] = rn[0] / l; rndN[i * 3 + 1] = rn[1] / l; rndN[i * 3 + 2] = rn[2] / l;
  }
  return { rnd, rndN, map: { c: ctr, vec: eig.vec, sd, r0, w, scl } };
}

export function applyRoundnessMap(geo, map) {
  const pos = geo.attributes.position;
  const nrm = geo.attributes.normal;
  if (!pos || !nrm) return;
  const nVerts = pos.count;
  const rnd = new Float32Array(nVerts * 3);
  const rndN = new Float32Array(nVerts * 3);
  const scl = map.scl || [1, 1, 1];
  const invScl = scl.map((x) => 1 / x);
  for (let i = 0; i < nVerts; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const d = [x - map.c[0], y - map.c[1], z - map.c[2]];
    let s = 0;
    for (let k = 0; k < 3; k++) {
      const p = (d[0] * map.vec[k][0] + d[1] * map.vec[k][1] + d[2] * map.vec[k][2]) / map.sd[k];
      s += p * p;
    }
    const di = Math.sqrt(s);
    let f = 1;
    let nv = [nrm.getX(i), nrm.getY(i), nrm.getZ(i)];
    if (di > map.r0 && map.w > 1e-9) {
      const th = Math.tanh((di - map.r0) / map.w);
      const g = map.r0 + map.w * th;
      const dg = 1 - th * th;
      f = g / di;
      const df = (dg * di - g) / (di * di);
      const grad = [0, 0, 0];
      for (let k = 0; k < 3; k++) {
        const b = map.vec[k];
        const u = (d[0] * b[0] + d[1] * b[1] + d[2] * b[2]) / (map.sd[k] * map.sd[k]);
        grad[0] += b[0] * u; grad[1] += b[1] * u; grad[2] += b[2] * u;
      }
      const gv = [(df * grad[0]) / di, (df * grad[1]) / di, (df * grad[2]) / di];
      const sc = (d[0] * nv[0] + d[1] * nv[1] + d[2] * nv[2]) / (f + (gv[0] * d[0] + gv[1] * d[1] + gv[2] * d[2]));
      nv = [nv[0] - gv[0] * sc, nv[1] - gv[1] * sc, nv[2] - gv[2] * sc];
    }
    const p = projectBasis([d[0] * f, d[1] * f, d[2] * f], map.vec, scl);
    rnd[i * 3] = map.c[0] + p[0] - x;
    rnd[i * 3 + 1] = map.c[1] + p[1] - y;
    rnd[i * 3 + 2] = map.c[2] + p[2] - z;
    const rn = projectBasis(nv, map.vec, invScl);
    const l = Math.hypot(rn[0], rn[1], rn[2]) || 1;
    rndN[i * 3] = rn[0] / l; rndN[i * 3 + 1] = rn[1] / l; rndN[i * 3 + 2] = rn[2] / l;
  }
  geo.setAttribute('aRnd', new THREE.BufferAttribute(rnd, 3));
  geo.setAttribute('aRndN', new THREE.BufferAttribute(rndN, 3));
}

function buildClippedBlock(field, planes) {
  const blk = getBlockData(field);
  const { P, Nn, U, Lq, I, Wd, nT, sx, sy, sz } = blk;
  if (!blk.Pw) {
    const Pw = new Float64Array(P.length);
    for (let i = 0; i < P.length; i += 3) {
      const w = warpField(P[i], P[i + 1], P[i + 2]);
      Pw[i] = P[i] + WARP_AMP * w[0];
      Pw[i + 1] = P[i + 1] + WARP_AMP * w[1];
      Pw[i + 2] = P[i + 2] + WARP_AMP * w[2];
    }
    blk.Pw = Pw;
  }
  const Pw = blk.Pw;
  if (!blk.grid) {
    const mn = [1e9, 1e9, 1e9];
    const mx = [-1e9, -1e9, -1e9];
    for (let i = 0; i < Pw.length; i += 3) {
      for (let k = 0; k < 3; k++) {
        mn[k] = Math.min(mn[k], Pw[i + k]);
        mx[k] = Math.max(mx[k], Pw[i + k]);
      }
    }
    const triCell = new Int32Array(nT);
    const counts = new Int32Array(729);
    for (let t = 0; t < nT; t++) {
      const a = I[t * 3] * 3, b = I[t * 3 + 1] * 3, c = I[t * 3 + 2] * 3;
      let cell = 0;
      for (let k = 0; k < 3; k++) {
        const avg = (Pw[a + k] + Pw[b + k] + Pw[c + k]) / 3;
        const bin = Math.min(8, Math.max(0, Math.floor(((avg - mn[k]) / Math.max(1e-9, mx[k] - mn[k])) * 9)));
        cell = cell * 9 + bin;
      }
      triCell[t] = cell;
      counts[cell]++;
    }
    const buckets = Array.from({ length: 729 }, (_, idx) => (counts[idx] ? new Int32Array(counts[idx]) : null));
    const ptr = new Int32Array(729);
    for (let t = 0; t < nT; t++) {
      const c = triCell[t];
      buckets[c][ptr[c]++] = t;
    }
    const grid = [];
    for (const tris of buckets) {
      if (!tris) continue;
      const bMn = [1e9, 1e9, 1e9], bMx = [-1e9, -1e9, -1e9];
      for (let i = 0; i < tris.length; i++) {
        const t = tris[i];
        for (let v = 0; v < 3; v++) {
          const base = I[t * 3 + v] * 3;
          for (let k = 0; k < 3; k++) {
            const val = Pw[base + k];
            if (val < bMn[k]) bMn[k] = val;
            if (val > bMx[k]) bMx[k] = val;
          }
        }
      }
      grid.push({ tris, mn: bMn, mx: bMx });
    }
    blk.grid = grid;
  }

  const grid = blk.grid;
  const nP = planes.length;
  const nVert = P.length / 3;
  const pVals = planes.map((pl) => {
    const arr = new Float64Array(nVert);
    for (let i = 0; i < nVert; i++) {
      const val = pl.n[0] * Pw[i * 3] + pl.n[1] * Pw[i * 3 + 1] + pl.n[2] * Pw[i * 3 + 2] - pl.d;
      arr[i] = val === 0 ? 1e-9 : val;
    }
    return arr;
  });

  const pN = planes.map((pl) => pl.n);
  const pD = planes.map((pl) => pl.d);
  const evalP = (pi, x, y, z) => pN[pi][0] * x + pN[pi][1] * y + pN[pi][2] * z - pD[pi];

  const outPos = [], outNrm = [], outUv = [], outLiq = [], outCut = [], outSub = [];
  let curSub = 0;
  const pushTri = (v, cut) => {
    outSub.push(curSub);
    outPos.push(v[0] * sx, v[1] * sy, v[2] * sz);
    outNrm.push(v[3], v[4], v[5]);
    outUv.push(v[6], v[7]);
    outLiq.push(v[8], v[9], v[10]);
    outCut.push(cut);
  };
  const vData = (idx) => [
    P[idx * 3], P[idx * 3 + 1], P[idx * 3 + 2],
    Nn[idx * 3], Nn[idx * 3 + 1], Nn[idx * 3 + 2],
    U[idx * 2], U[idx * 2 + 1],
    Lq[idx * 3], Lq[idx * 3 + 1], Lq[idx * 3 + 2],
    Pw[idx * 3], Pw[idx * 3 + 1], Pw[idx * 3 + 2],
  ];
  const lerpV = (a, b, t) => a.map((x, idx) => x + (b[idx] - x) * t);
  const minBox = (pi, box) => {
    const n = pN[pi];
    return (n[0] > 0 ? n[0] * box.mn[0] : n[0] * box.mx[0]) + (n[1] > 0 ? n[1] * box.mn[1] : n[1] * box.mx[1]) + (n[2] > 0 ? n[2] * box.mn[2] : n[2] * box.mx[2]) - pD[pi];
  };
  const maxBox = (pi, box) => {
    const n = pN[pi];
    return (n[0] > 0 ? n[0] * box.mx[0] : n[0] * box.mn[0]) + (n[1] > 0 ? n[1] * box.mx[1] : n[1] * box.mn[1]) + (n[2] > 0 ? n[2] * box.mx[2] : n[2] * box.mn[2]) - pD[pi];
  };

  for (const box of grid) {
    let skip = false, insideAll = true;
    for (let pi = 0; pi < nP; pi++) {
      if (minBox(pi, box) > 0) { skip = true; break; }
      if (maxBox(pi, box) > 0) insideAll = false;
    }
    if (skip) continue;
    for (let ti = 0; ti < box.tris.length; ti++) {
      const t = box.tris[ti];
      const i0 = I[t * 3], i1 = I[t * 3 + 1], i2 = I[t * 3 + 2];
      if (insideAll) {
        pushTri(vData(i0), 0); pushTri(vData(i1), 0); pushTri(vData(i2), 0);
        continue;
      }
      let out = false, inAll = true;
      for (let pi = 0; pi < nP && !out; pi++) {
        const pv = pVals[pi];
        const s0 = pv[i0], s1 = pv[i1], s2 = pv[i2];
        if (s0 > 0 && s1 > 0 && s2 > 0) out = true;
        else if (s0 > 0 || s1 > 0 || s2 > 0) inAll = false;
      }
      if (out) continue;
      if (inAll) {
        pushTri(vData(i0), 0); pushTri(vData(i1), 0); pushTri(vData(i2), 0);
        continue;
      }
      let poly = [vData(i0), vData(i1), vData(i2)];
      for (let pi = 0; pi < nP && poly.length >= 3; pi++) {
        const next = [];
        for (let k = 0; k < poly.length; k++) {
          const a = poly[k], b = poly[(k + 1) % poly.length];
          const da = evalP(pi, a[11], a[12], a[13]);
          const db = evalP(pi, b[11], b[12], b[13]);
          if (da <= 0) next.push(a);
          if ((da <= 0) !== (db <= 0)) next.push(lerpV(a, b, da / (da - db)));
        }
        poly = next;
      }
      for (let k = 1; k + 1 < poly.length; k++) {
        pushTri(poly[0], 0); pushTri(poly[k], 0); pushTri(poly[k + 1], 0);
      }
    }
  }

  for (let pi = 0; pi < nP; pi++) {
    const pn = pN[pi];
    const pv = pVals[pi];
    curSub = +Boolean(planes[pi].sub);
    const edgePts = new Map();
    const adj = new Map();
    const edgeKey = (a, b) => (a < b ? a * 4194304 + b : b * 4194304 + a);
    const getEdgePt = (a, b) => {
      const k = edgeKey(a, b);
      if (!edgePts.has(k)) {
        const t = pv[a] / (pv[a] - pv[b]);
        edgePts.set(k, [
          P[a * 3] + (P[b * 3] - P[a * 3]) * t,
          P[a * 3 + 1] + (P[b * 3 + 1] - P[a * 3 + 1]) * t,
          P[a * 3 + 2] + (P[b * 3 + 2] - P[a * 3 + 2]) * t,
          Pw[a * 3] + (Pw[b * 3] - Pw[a * 3]) * t,
          Pw[a * 3 + 1] + (Pw[b * 3 + 1] - Pw[a * 3 + 1]) * t,
          Pw[a * 3 + 2] + (Pw[b * 3 + 2] - Pw[a * 3 + 2]) * t,
        ]);
      }
      return k;
    };
    for (const box of grid) {
      if (minBox(pi, box) > 0 || maxBox(pi, box) <= 0) continue;
      for (let ti = 0; ti < box.tris.length; ti++) {
        const t = box.tris[ti];
        const i0 = Wd[I[t * 3]], i1 = Wd[I[t * 3 + 1]], i2 = Wd[I[t * 3 + 2]];
        const b0 = pv[i0] > 0, b1 = pv[i1] > 0, b2 = pv[i2] > 0;
        if (b0 === b1 && b1 === b2) continue;
        let ea = -1, eb = -1;
        if (b0 !== b1) { const k = getEdgePt(i0, i1); if (ea < 0) ea = k; else eb = k; }
        if (b1 !== b2) { const k = getEdgePt(i1, i2); if (ea < 0) ea = k; else eb = k; }
        if (b2 !== b0) { const k = getEdgePt(i2, i0); if (ea < 0) ea = k; else eb = k; }
        if (ea < 0 || eb < 0) continue;
        if (!adj.has(ea)) adj.set(ea, []);
        if (!adj.has(eb)) adj.set(eb, []);
        adj.get(ea).push(eb);
        adj.get(eb).push(ea);
      }
    }
    if (!adj.size) continue;

    const up = Math.abs(pn[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0];
    let U2 = [pn[1] * up[2] - pn[2] * up[1], pn[2] * up[0] - pn[0] * up[2], pn[0] * up[1] - pn[1] * up[0]];
    const ul2 = Math.hypot(U2[0], U2[1], U2[2]);
    U2 = U2.map((x) => x / ul2);
    const V2 = [pn[1] * U2[2] - pn[2] * U2[1], pn[2] * U2[0] - pn[0] * U2[2], pn[0] * U2[1] - pn[1] * U2[0]];
    const org = [pn[0] * pD[pi], pn[1] * pD[pi], pn[2] * pD[pi]];
    const to2D = (p) => [(p[0] - org[0]) * U2[0] + (p[1] - org[1]) * U2[1] + (p[2] - org[2]) * U2[2], (p[0] - org[0]) * V2[0] + (p[1] - org[1]) * V2[1] + (p[2] - org[2]) * V2[2]];
    const to3D = (p) => [org[0] + U2[0] * p[0] + V2[0] * p[1], org[1] + U2[1] * p[0] + V2[1] * p[1], org[2] + U2[2] * p[0] + V2[2] * p[1]];

    const visited = new Set();
    for (const startKey of adj.keys()) {
      if (visited.has(startKey)) continue;
      const loop = [];
      let cur = startKey, prev = -1;
      for (let s = 0; s < 200000; s++) {
        visited.add(cur);
        loop.push(cur);
        const nb = adj.get(cur) || [];
        const nxt = nb[0] === prev ? nb[1] : nb[0];
        if (nxt === undefined || nxt === startKey || visited.has(nxt)) break;
        prev = cur;
        cur = nxt;
      }
      if (loop.length < 3) continue;
      let poly2 = loop.map((k) => {
        const pt = edgePts.get(k);
        const c2 = to2D([pt[3], pt[4], pt[5]]);
        return [c2[0], c2[1], pt[0], pt[1], pt[2], 1, 1];
      });
      for (let pj = 0; pj < nP && poly2.length >= 3; pj++) {
        if (pj === pi) continue;
        const ev = (q) => {
          const p3 = to3D(q);
          return evalP(pj, p3[0], p3[1], p3[2]);
        };
        const nxt = [];
        for (let k = 0; k < poly2.length; k++) {
          const a = poly2[k], b = poly2[(k + 1) % poly2.length];
          const da = ev(a), db = ev(b);
          if (da <= 0) nxt.push(a);
          if ((da <= 0) !== (db <= 0)) {
            const t = da / (da - db);
            nxt.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, 0, 0, 0, 0, +!planes[pj].sub]);
          }
        }
        poly2 = nxt;
      }
      if (poly2.length < 3) continue;
      const resolve3D = (q) => (q[5] ? [q[2], q[3], q[4]] : unwarpPoint(to3D(q)));
      if (tessellateCutCap(poly2.map((q) => to3D(q)), poly2.map((q) => (q[5] ? [q[2], q[3], q[4]] : null)), pn, sx, sy, sz, pushTri, poly2.map((q) => q[6] ?? 1))) {
        continue;
      }
      const shapes = poly2.map((q) => new THREE.Vector2(q[0], q[1]));
      let tris = [];
      try { tris = THREE.ShapeUtils.triangulateShape(shapes, []); } catch { tris = []; }
      for (const tri of tris) {
        const p0 = resolve3D(poly2[tri[0]]), p1 = resolve3D(poly2[tri[1]]), p2 = resolve3D(poly2[tri[2]]);
        const a = [p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]];
        const b = [p2[0] - p0[0], p2[1] - p0[1], p2[2] - p0[2]];
        const cr = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
        const flip = cr[0] * pn[0] + cr[1] * pn[1] + cr[2] * pn[2] < 0;
        let nv = [pn[0] / sx, pn[1] / sy, pn[2] / sz];
        const nl = Math.hypot(nv[0], nv[1], nv[2]);
        nv = nv.map((x) => x / nl);
        const mk = (pt) => [pt[0], pt[1], pt[2], nv[0], nv[1], nv[2], 0, 0, nv[0], nv[1], nv[2]];
        if (flip) { pushTri(mk(p0), 1); pushTri(mk(p2), 1); pushTri(mk(p1), 1); }
        else { pushTri(mk(p0), 1); pushTri(mk(p1), 1); pushTri(mk(p2), 1); }
      }
    }
  }

  const outLiqW = outLiq.slice();
  {
    const mn = [1e9, 1e9, 1e9], mx = [-1e9, -1e9, -1e9];
    for (let i = 0; i < outPos.length; i += 3) {
      for (let k = 0; k < 3; k++) {
        mn[k] = Math.min(mn[k], outPos[i + k]);
        mx[k] = Math.max(mx[k], outPos[i + k]);
      }
    }
    const mid = [(mn[0] + mx[0]) / 2, (mn[1] + mx[1]) / 2, (mn[2] + mx[2]) / 2];
    const half = [Math.max(0.001, (mx[0] - mn[0]) / 2), Math.max(0.001, (mx[1] - mn[1]) / 2), Math.max(0.001, (mx[2] - mn[2]) / 2)];
    for (let i = 0; i < outPos.length; i += 3) {
      const lx = (Math.sign((outPos[i] - mid[0]) / half[0]) * Math.abs((outPos[i] - mid[0]) / half[0]) ** 3) / half[0];
      const ly = (Math.sign((outPos[i + 1] - mid[1]) / half[1]) * Math.abs((outPos[i + 1] - mid[1]) / half[1]) ** 3) / half[1];
      const lz = (Math.sign((outPos[i + 2] - mid[2]) / half[2]) * Math.abs((outPos[i + 2] - mid[2]) / half[2]) ** 3) / half[2];
      const ll = Math.hypot(lx, ly, lz) || 1;
      outLiq[i] = lx / ll; outLiq[i + 1] = ly / ll; outLiq[i + 2] = lz / ll;
    }
  }

  let rMap = null;
  if (planes.length) {
    rMap = computeRoundness(outPos, outNrm);
    for (let i = 0; i < outLiq.length; i += 3) {
      const lx = rMap.rndN[i] * 0.75 + outLiq[i] * 0.25;
      const ly = rMap.rndN[i + 1] * 0.75 + outLiq[i + 1] * 0.25;
      const lz = rMap.rndN[i + 2] * 0.75 + outLiq[i + 2] * 0.25;
      const ll = Math.hypot(lx, ly, lz) || 1;
      outLiq[i] = lx / ll; outLiq[i + 1] = ly / ll; outLiq[i + 2] = lz / ll;
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(outPos), 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(outNrm), 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(outUv), 2));
  if (rMap) {
    geo.setAttribute('aRnd', new THREE.BufferAttribute(rMap.rnd, 3));
    geo.setAttribute('aRndN', new THREE.BufferAttribute(rMap.rndN, 3));
    geo.userData.rndMap = rMap.map;
  }
  geo.setAttribute('aLiq', new THREE.BufferAttribute(new Float32Array(planes.length ? outLiq : outLiqW), 3));
  geo.setAttribute('aLiqW', new THREE.BufferAttribute(new Float32Array(outLiqW), 3));
  geo.setAttribute('aCut', new THREE.BufferAttribute(new Float32Array(outCut), 1));
  if (outSub.some((x) => x > 0)) {
    geo.setAttribute('aSub', new THREE.BufferAttribute(new Float32Array(outSub), 1));
  }
  geo.computeBoundingSphere();

  let vx = 0, vy = 0, vz = 0, vol = 0, ax = 0, ay = 0, az = 0, areaS = 0;
  for (let i = 0; i + 8 < outPos.length; i += 9) {
    const x0 = outPos[i], y0 = outPos[i + 1], z0 = outPos[i + 2];
    const x1 = outPos[i + 3], y1 = outPos[i + 4], z1 = outPos[i + 5];
    const x2 = outPos[i + 6], y2 = outPos[i + 7], z2 = outPos[i + 8];
    const u = x0 * (y1 * z2 - z1 * y2) - y0 * (x1 * z2 - z1 * x2) + z0 * (x1 * y2 - y1 * x2);
    vol += u; vx += u * (x0 + x1 + x2); vy += u * (y0 + y1 + y2); vz += u * (z0 + z1 + z2);
    const dx1 = x1 - x0, dy1 = y1 - y0, dz1 = z1 - z0;
    const dx2 = x2 - x0, dy2 = y2 - y0, dz2 = z2 - z0;
    const ar = Math.hypot(dy1 * dz2 - dz1 * dy2, dz1 * dx2 - dx1 * dz2, dx1 * dy2 - dy1 * dx2);
    areaS += ar; ax += ar * (x0 + x1 + x2); ay += ar * (y0 + y1 + y2); az += ar * (z0 + z1 + z2);
  }
  return {
    geo,
    c: Math.abs(vol) > 1e-9 ? [vx / (4 * vol), vy / (4 * vol), vz / (4 * vol)] : areaS > 0 ? [ax / (3 * areaS), ay / (3 * areaS), az / (3 * areaS)] : [0, 0, 0],
  };
}

export function buildCrystal(field, detail, origin = [0, 0, 0], extraCuts = []) {
  if (field.carve && globalThis.__tbBlock) return buildClippedBlock(field, extraCuts);
  const res = buildIcoCrystal(field, detail, origin, extraCuts);
  if (field.carve) applyCarveField(res.geo, field);
  return res;
}

export function buildFractureSeeds(field, variant = 0, hit = [0.42, 0.22, 0.55], nExtra = 2) {
  let state = (((Math.floor(field.seed * 3571 + variant * 7919) % 233280) + 233280) % 233280) + 7;
  const rnd = () => (state = (state * 9301 + 49297) % 233280) / 233280;
  const inside = (p) => field.cuts.every((c) => c.n[0] * p[0] + c.n[1] * p[1] + c.n[2] * p[2] < c.d - 0.06);
  const pullIn = (p) => {
    let s = 1;
    for (let k = 0; k < 14; k++) {
      const q = [p[0] * s, p[1] * s, p[2] * s];
      if (inside(q)) return q;
      s *= 0.88;
    }
    return [p[0] * s, p[1] * s, p[2] * s];
  };
  const angY = variant ? rnd() * Math.PI * 2 : 0;
  const angX = variant ? (rnd() - 0.5) * 1.1 : 0;
  const cy = Math.cos(angY), sy = Math.sin(angY), cx = Math.cos(angX), sx = Math.sin(angX);
  const rot = (p) => {
    const x1 = p[0] * cy + p[2] * sy;
    const z1 = -p[0] * sy + p[2] * cy;
    return [x1, p[1] * cx - z1 * sx, p[1] * sx + z1 * cx];
  };
  const seeds = [];
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2 + rnd() * 0.5;
    seeds.push(pullIn(rot([Math.cos(a) * 0.5, (rnd() - 0.5) * 0.35, Math.sin(a) * 0.5])));
  }
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2 + Math.PI / 3 + rnd() * 0.4;
    seeds.push(pullIn(rot([Math.cos(a) * 0.32, i % 2 ? 0.55 : -0.5, Math.sin(a) * 0.32])));
  }
  for (let i = 0; i < nExtra; i++) {
    seeds.push(pullIn([hit[0] + (rnd() - 0.5) * 0.24, hit[1] + (rnd() - 0.5) * 0.24, hit[2] + (rnd() - 0.5) * 0.18]));
  }
  return seeds;
}

function voronoiPlanes(seeds, idx) {
  const s = seeds[idx];
  const planes = [];
  seeds.forEach((o, j) => {
    if (j === idx) return;
    const d = [o[0] - s[0], o[1] - s[1], o[2] - s[2]];
    const l = Math.hypot(d[0], d[1], d[2]) || 1;
    const n = [d[0] / l, d[1] / l, d[2] / l];
    const mid = [(s[0] + o[0]) / 2, (s[1] + o[1]) / 2, (s[2] + o[2]) / 2];
    planes.push({ n, d: n[0] * mid[0] + n[1] * mid[1] + n[2] * mid[2] });
  });
  return planes;
}

export function buildFracturePiece(field, detail, seeds, idx) {
  const planes = voronoiPlanes(seeds, idx);
  const res = buildCrystal(field, detail, seeds[idx], planes);
  const pos = res.geo.attributes.position;
  let maxR = 0;
  for (let i = 0; i < pos.count; i += 3) {
    maxR = Math.max(maxR, Math.hypot(pos.getX(i) - res.c[0], pos.getY(i) - res.c[1], pos.getZ(i) - res.c[2]));
  }
  return { geo: res.geo, c: res.c, size: maxR };
}

export function buildAllPieces(field, detail, variant = 0, hit) {
  const seeds = buildFractureSeeds(field, variant, hit);
  return {
    pieces: seeds.map((_, idx) => buildFracturePiece(field, detail, seeds, idx)),
    seeds,
  };
}

export function buildSubSeeds(field, seeds, idx, count, salt) {
  const planes = voronoiPlanes(seeds, idx);
  let state = (((Math.floor(salt * 7919 + field.seed * 1013) % 233280) + 233280) % 233280) + 11;
  const rnd = () => (state = (state * 9301 + 49297) % 233280) / 233280;
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const inside = (p, pad) => {
    if (!planes.every((c) => dot(c.n, p) < c.d - pad) || !field.cuts.every((c) => dot(c.n, p) < c.d - pad)) return false;
    const r = Math.hypot(p[0], p[1], p[2]) || 1e-6;
    return r < field.skin(p[0] / r, p[1] / r, p[2] / r) - pad;
  };
  const s0 = seeds[idx];
  const dir = () => {
    const z = rnd() * 2 - 1;
    const a = rnd() * Math.PI * 2;
    const r = Math.sqrt(1 - z * z);
    return [r * Math.cos(a), z, r * Math.sin(a)];
  };
  let rMax = 0.08;
  for (let i = 0; i < 48; i++) {
    const d = dir();
    let t = 0;
    while (t < 2 && inside([s0[0] + d[0] * t, s0[1] + d[1] * t, s0[2] + d[2] * t], 0)) t += 0.015;
    rMax = Math.max(rMax, t);
  }
  const out = [s0.slice()];
  let sep = rMax * 0.4;
  for (let i = 0; out.length < count && i < 6000; i++) {
    if (i % 500 === 499) sep *= 0.82;
    const d = dir();
    const len = rMax * (0.3 + 0.7 * rnd());
    const p = [s0[0] + d[0] * len, s0[1] + d[1] * len, s0[2] + d[2] * len];
    if (inside(p, 0.012)) {
      if (Math.hypot(p[0] - s0[0], p[1] - s0[1], p[2] - s0[2]) >= rMax * 0.34 &&
          !out.some((o) => Math.hypot(p[0] - o[0], p[1] - o[1], p[2] - o[2]) < sep)) {
        out.push(p);
      }
    }
  }
  return out;
}

export function buildSubPiece(field, detail, seeds, idx, subSeeds, subIdx) {
  const planes = voronoiPlanes(seeds, idx);
  const s = subSeeds[subIdx];
  subSeeds.forEach((o, j) => {
    if (j === subIdx) return;
    const d = [o[0] - s[0], o[1] - s[1], o[2] - s[2]];
    const l = Math.hypot(d[0], d[1], d[2]) || 1;
    const n = [d[0] / l, d[1] / l, d[2] / l];
    const mid = [(s[0] + o[0]) / 2, (s[1] + o[1]) / 2, (s[2] + o[2]) / 2];
    planes.push({ n, d: n[0] * mid[0] + n[1] * mid[1] + n[2] * mid[2], sub: true });
  });
  const res = buildCrystal(field, detail, s, planes);
  const pos = res.geo.attributes.position;
  let maxR = 0;
  for (let i = 0; i < pos.count; i += 3) {
    maxR = Math.max(maxR, Math.hypot(pos.getX(i) - res.c[0], pos.getY(i) - res.c[1], pos.getZ(i) - res.c[2]));
  }
  return { geo: res.geo, c: res.c, size: maxR };
}

export function buildParticleCrystal() {
  const ico = new THREE.IcosahedronGeometry(1, 1);
  const geo = ico.index ? ico.toNonIndexed() : ico;
  const pos = geo.attributes.position;
  const cuts = [
    [0.62, 0.55, 0.56, 0.5],
    [-0.7, 0.18, 0.69, 0.56],
    [0.1, -0.86, -0.5, 0.44],
  ].map((c) => {
    const l = Math.hypot(c[0], c[1], c[2]);
    return [c[0] / l, c[1] / l, c[2] / l, c[3]];
  });
  const cache = new Map();
  for (let i = 0; i < pos.count; i++) {
    const k = `${pos.getX(i).toFixed(3)},${pos.getY(i).toFixed(3)},${pos.getZ(i).toFixed(3)}`;
    let v = cache.get(k);
    if (!v) {
      const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
      const s = 0.86 + 0.34 * noiseInt(x * 1.7 + 4.1, y * 1.7 + 2.3, z * 1.7 + 6.7);
      v = [x * s, y * s, z * s];
      for (const c of cuts) {
        const d = v[0] * c[0] + v[1] * c[1] + v[2] * c[2] - c[3];
        if (d > 0) v = [v[0] - c[0] * d, v[1] - c[1] * d, v[2] - c[2] * d];
      }
      v = [v[0] * 0.9, v[1] * 1.25, v[2] * 0.62];
      cache.set(k, v);
    }
    pos.setXYZ(i, v[0], v[1], v[2]);
  }
  geo.computeVertexNormals();
  return geo;
}

export function buildLogoTexture(markKey, size = 1024, fillRatio = 0.62) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const tex = new THREE.CanvasTexture(canvas);
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  const svg = SVG_MARKS[markKey];
  const ready = new Promise((resolve) => {
    if (!svg) return resolve();
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => {
      const g = canvas.getContext('2d');
      if (g) {
        const sc = (size * fillRatio) / Math.max(img.width || 1, img.height || 1);
        const w = (img.width || 1) * sc;
        const h = (img.height || 1) * sc;
        g.clearRect(0, 0, size, size);
        g.drawImage(img, (size - w) / 2, (size - h) / 2, w, h);
        tex.needsUpdate = true;
      }
      resolve();
    };
    img.onerror = () => resolve();
    img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  });
  return { tex, ready };
}

/**
 * Loads a GLB model, merges its meshes, normalizes scale/center, and attaches
 * the vertex attributes expected by the crystal shader.
 */
export async function loadCrystalGlbGeometry(url, targetRadius = 1.05) {
  const loader = new GLTFLoader();
  const gltf = await loader.loadAsync(url);
  gltf.scene.updateMatrixWorld(true);

  const parts = [];
  gltf.scene.traverse((obj) => {
    if (!obj.isMesh || !obj.geometry) return;
    const g = obj.geometry.index ? obj.geometry.toNonIndexed() : obj.geometry.clone();
    g.applyMatrix4(obj.matrixWorld);
    if (!g.attributes.normal) g.computeVertexNormals();
    for (const name of Object.keys(g.attributes)) {
      if (name !== 'position' && name !== 'normal') g.deleteAttribute(name);
    }
    parts.push(g);
  });

  if (!parts.length) throw new Error(`No mesh geometry found in ${url}`);
  const merged = parts.length === 1 ? parts[0] : mergeGeometries(parts, false);
  if (parts.length > 1) parts.forEach((p) => p.dispose());
  if (!merged) throw new Error(`Failed to merge geometry from ${url}`);

  merged.computeBoundingBox();
  const center = merged.boundingBox.getCenter(new THREE.Vector3());
  merged.translate(-center.x, -center.y, -center.z);
  merged.computeBoundingSphere();
  const rad = merged.boundingSphere?.radius || 1;
  const s = targetRadius / rad;
  merged.scale(s, s, s);
  merged.computeBoundingBox();
  merged.computeBoundingSphere();

  const count = merged.attributes.position.count;
  const nrmArr = merged.attributes.normal.array;
  const zeros3 = new Float32Array(count * 3);
  const zeros1 = new Float32Array(count);
  merged.setAttribute('aCut', new THREE.BufferAttribute(zeros1, 1));
  merged.setAttribute('aSub', new THREE.BufferAttribute(zeros1.slice(), 1));
  merged.setAttribute('aRnd', new THREE.BufferAttribute(zeros3, 3));
  merged.setAttribute('aRndN', new THREE.BufferAttribute(new Float32Array(nrmArr), 3));
  merged.setAttribute('aLiq', new THREE.BufferAttribute(new Float32Array(nrmArr), 3));
  merged.setAttribute('aLiqW', new THREE.BufferAttribute(new Float32Array(nrmArr), 3));
  return merged;
}
