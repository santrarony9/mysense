import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const OUTPUT_DIR = path.resolve(process.cwd(), 'assets/pearls');

/**
 * Convert sRGB hex color (#rrggbb) to linear RGB [r, g, b, 1.0] for glTF 2.0 baseColorFactor.
 */
function hexToLinearRgba(hex) {
  const clean = hex.replace('#', '');
  const r = parseInt(clean.slice(0, 2), 16) / 255;
  const g = parseInt(clean.slice(2, 4), 16) / 255;
  const b = parseInt(clean.slice(4, 6), 16) / 255;
  const toLinear = (c) => (c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
  return [toLinear(r), toLinear(g), toLinear(b), 1.0];
}

/**
 * Deterministic 3D smooth organic noise using layered trigonometric harmonics.
 */
function organicNoise3D(x, y, z, seed) {
  const s1 = seed * 1.37;
  const s2 = seed * 2.91;
  const n1 = Math.sin(x * 2.1 + s1) * Math.cos(y * 1.9 - s2) * Math.sin(z * 2.3 + s1 * 0.5);
  const n2 = Math.sin((x + y) * 3.4 - s2) * Math.cos((y - z) * 3.1 + s1);
  const n3 = Math.cos((z + x) * 5.2 + s1 * 1.7) * Math.sin(y * 4.7 + s2);
  return n1 * 0.55 + n2 * 0.3 + n3 * 0.15;
}

/**
 * Micro-nacre surface variation for subtle natural pearl skin.
 */
function microNacreNoise3D(x, y, z, seed) {
  const s = seed * 4.13;
  const a = Math.sin(x * 13.0 + y * 9.0 + s) * Math.cos(z * 11.0 - x * 7.0);
  const b = Math.sin(y * 19.0 - z * 15.0 + s * 0.7) * Math.cos(x * 17.0 + y * 5.0);
  return (a + b) * 0.5;
}

/**
 * Generate a high-segment organic natural pearl sphere (96x96 segments).
 * Returns typed arrays for POSITION, NORMAL, TANGENT, TEXCOORD_0, INDICES.
 */
function createPearlGeometry(seed, widthSegments = 96, heightSegments = 96) {
  const cols = widthSegments + 1;
  const rows = heightSegments + 1;
  const vertexCount = cols * rows;

  const positions = new Float32Array(vertexCount * 3);
  const normals = new Float32Array(vertexCount * 3);
  const tangents = new Float32Array(vertexCount * 4);
  const uvs = new Float32Array(vertexCount * 2);

  // Subtle natural pearl aspect & organic asymmetry (1.5% - 3.0%)
  const asymmetryAmp = 0.015 + (((seed - 1) % 10) / 9) * 0.015;
  const squashY = 0.968 + ((seed * 7) % 10) * 0.0035;
  const equatorBulge = 0.008 + ((seed * 3) % 5) * 0.003;
  const sideFlattenAngle = seed * 1.17;
  const sideFlattenAmp = 0.010 + ((seed * 5) % 4) * 0.003;

  for (let iy = 0; iy < rows; iy++) {
    const v = iy / heightSegments;
    const theta = v * Math.PI;
    const sinTheta = Math.sin(theta);
    const cosTheta = Math.cos(theta);

    for (let ix = 0; ix < cols; ix++) {
      const u = ix / widthSegments;
      const phi = u * Math.PI * 2;
      const sinPhi = Math.sin(phi);
      const cosPhi = Math.cos(phi);

      const nx = -cosPhi * sinTheta;
      const ny = cosTheta;
      const nz = sinPhi * sinTheta;

      const lowFreq = organicNoise3D(nx, ny, nz, seed);
      const equator = Math.pow(sinTheta, 2.0) * equatorBulge;
      const sideDir = nx * Math.cos(sideFlattenAngle) + nz * Math.sin(sideFlattenAngle);
      const sideFlatten = -Math.pow(Math.max(0, sideDir), 2.0) * sideFlattenAmp;
      const radius = 1.0 + lowFreq * asymmetryAmp + equator + sideFlatten;

      const idx = iy * cols + ix;
      positions[idx * 3] = nx * radius;
      positions[idx * 3 + 1] = ny * radius * squashY;
      positions[idx * 3 + 2] = nz * radius;

      uvs[idx * 2] = u;
      uvs[idx * 2 + 1] = 1.0 - v;
    }
  }

  const indexCount = widthSegments * heightSegments * 6;
  const indices = new Uint16Array(indexCount);
  let ptr = 0;
  for (let iy = 0; iy < heightSegments; iy++) {
    for (let ix = 0; ix < widthSegments; ix++) {
      const a = iy * cols + ix;
      const b = a + 1;
      const c = (iy + 1) * cols + ix;
      const d = c + 1;

      indices[ptr++] = a;
      indices[ptr++] = c;
      indices[ptr++] = b;

      indices[ptr++] = b;
      indices[ptr++] = c;
      indices[ptr++] = d;
    }
  }

  // Accumulate smooth face normals
  for (let i = 0; i < indices.length; i += 3) {
    const ia = indices[i] * 3;
    const ib = indices[i + 1] * 3;
    const ic = indices[i + 2] * 3;

    const ax = positions[ia], ay = positions[ia + 1], az = positions[ia + 2];
    const bx = positions[ib], by = positions[ib + 1], bz = positions[ib + 2];
    const cx = positions[ic], cy = positions[ic + 1], cz = positions[ic + 2];

    const abx = bx - ax, aby = by - ay, abz = bz - az;
    const acx = cx - ax, acy = cy - ay, acz = cz - az;

    const fnx = aby * acz - abz * acy;
    const fny = abz * acx - abx * acz;
    const fnz = abx * acy - aby * acx;

    normals[ia] += fnx; normals[ia + 1] += fny; normals[ia + 2] += fnz;
    normals[ib] += fnx; normals[ib + 1] += fny; normals[ib + 2] += fnz;
    normals[ic] += fnx; normals[ic + 1] += fny; normals[ic + 2] += fnz;
  }

  // Seam-average normals along u=0 and u=1 so there is no shading seam
  for (let iy = 0; iy < rows; iy++) {
    const i0 = (iy * cols) * 3;
    const i1 = (iy * cols + widthSegments) * 3;
    const sx = normals[i0] + normals[i1];
    const sy = normals[i0 + 1] + normals[i1 + 1];
    const sz = normals[i0 + 2] + normals[i1 + 2];
    normals[i0] = normals[i1] = sx;
    normals[i0 + 1] = normals[i1 + 1] = sy;
    normals[i0 + 2] = normals[i1 + 2] = sz;
  }

  // Normalize normals and compute orthogonal tangents
  let minX = Infinity, minY = Infinity, minZ = Infinity;
  let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;

  for (let i = 0; i < vertexCount; i++) {
    const pIdx = i * 3;
    const px = positions[pIdx], py = positions[pIdx + 1], pz = positions[pIdx + 2];
    if (px < minX) minX = px; if (px > maxX) maxX = px;
    if (py < minY) minY = py; if (py > maxY) maxY = py;
    if (pz < minZ) minZ = pz; if (pz > maxZ) maxZ = pz;

    let nx = normals[pIdx], ny = normals[pIdx + 1], nz = normals[pIdx + 2];
    const nLen = Math.hypot(nx, ny, nz) || 1;
    nx /= nLen; ny /= nLen; nz /= nLen;
    normals[pIdx] = nx; normals[pIdx + 1] = ny; normals[pIdx + 2] = nz;

    // Approximate azimuthal tangent orthogonalized against normal
    const ix = i % cols;
    const phi = (ix / widthSegments) * Math.PI * 2;
    let tx = Math.sin(phi);
    let ty = 0;
    let tz = Math.cos(phi);
    const dot = tx * nx + ty * ny + tz * nz;
    tx -= nx * dot; ty -= ny * dot; tz -= nz * dot;
    const tLen = Math.hypot(tx, ty, tz) || 1;
    tangents[i * 4] = tx / tLen;
    tangents[i * 4 + 1] = ty / tLen;
    tangents[i * 4 + 2] = tz / tLen;
    tangents[i * 4 + 3] = 1.0;
  }

  return {
    positions,
    normals,
    tangents,
    uvs,
    indices,
    vertexCount,
    indexCount,
    min: [minX, minY, minZ],
    max: [maxX, maxY, maxZ],
  };
}

/**
 * Minimal PNG encoder (RGBA 8-bit) using Node's built-in zlib.
 */
function encodePngRgba(width, height, rgbaData) {
  const crcTable = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) {
      c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    }
    crcTable[n] = c >>> 0;
  }
  const crc32 = (buf) => {
    let c = 0xffffffff;
    for (let i = 0; i < buf.length; i++) {
      c = crcTable[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
    }
    return (c ^ 0xffffffff) >>> 0;
  };
  const makeChunk = (type, data) => {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length, 0);
    const typeBuf = Buffer.from(type, 'ascii');
    const crcBuf = Buffer.alloc(4);
    const crcVal = crc32(Buffer.concat([typeBuf, data]));
    crcBuf.writeUInt32BE(crcVal, 0);
    return Buffer.concat([len, typeBuf, data, crcBuf]);
  };

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // color type RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (stride + 1)] = 0; // filter type 0 (None)
    rgbaData.copy(raw, y * (stride + 1) + 1, y * stride, (y + 1) * stride);
  }
  const compressed = zlib.deflateSync(raw, { level: 6 });

  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    makeChunk('IHDR', ihdr),
    makeChunk('IDAT', compressed),
    makeChunk('IEND', Buffer.alloc(0)),
  ]);
}

/**
 * Deterministic 2D hash in [0, 1) for sparse microscopic pinpoint pits.
 */
function hash2D(ix, iy, seed) {
  let n = Math.imul(ix, 374761393) + Math.imul(iy, 668265263) + Math.imul(seed, 1442695041);
  n = (n ^ (n >>> 13)) >>> 0;
  n = Math.imul(n, 1274126177) >>> 0;
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

/**
 * Sparse periodic pinpoint pits/dimples on a [0, 1)^2 UV tile.
 */
function computePinpointPits(u, v, grid = 28, density = 0.075, seed = 17) {
  const gx = u * grid;
  const gy = v * grid;
  const cx = Math.floor(gx);
  const cy = Math.floor(gy);
  let pit = 0;

  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      const wx = ((cx + dx) % grid + grid) % grid;
      const wy = ((cy + dy) % grid + grid) % grid;
      const h0 = hash2D(wx, wy, seed);
      if (h0 > density) continue;

      const px = cx + dx + 0.2 + 0.6 * hash2D(wx, wy, seed + 31);
      const py = cy + dy + 0.2 + 0.6 * hash2D(wx, wy, seed + 67);
      const dist = Math.hypot(gx - px, gy - py);
      const radius = 0.14 + 0.12 * hash2D(wx, wy, seed + 101);
      if (dist < radius) {
        const t = 1.0 - dist / radius;
        pit -= t * t * (3.0 - 2.0 * t);
      }
    }
  }
  return pit;
}

/**
 * Procedural silky nacre textures (512x512):
 * - normalPng: 3-layer tangent-space normal map (silk striations, broad undulations, pinpoint pits)
 * - metallicRoughnessPng: organic roughness variation around 1/1.2 (scaled by roughnessFactor)
 * - baseColorPng: subtle tonal depth variation (deeper equator/core bands)
 * - iridescenceThicknessPng: organic thin-film thickness variation
 */
function createNacreTextures(size = 512, { pitStrength = 0.55, pitDensity = 0.075 } = {}) {
  const heightField = new Float32Array(size * size);
  const baseColorBuf = Buffer.alloc(size * size * 4);
  const mrBuf = Buffer.alloc(size * size * 4);
  const iridBuf = Buffer.alloc(size * size * 4);

  for (let y = 0; y < size; y++) {
    const v = y / size;
    const ny = v * Math.PI * 2;
    // Slightly deeper equator/core band (v ~ 0.5)
    const equatorWeight = Math.sin(v * Math.PI);

    for (let x = 0; x < size; x++) {
      const u = x / size;
      const nx = u * Math.PI * 2;

      // Layer 1: Fine swirling silk-like nacre growth striations
      const swirl =
        Math.sin(nx * 3.0 + Math.cos(ny * 2.0) * 1.4) * 0.5 +
        Math.cos(ny * 4.0 - Math.sin(nx * 3.0) * 1.2) * 0.35;
      const striations =
        Math.sin(ny * 28.0 + swirl * 3.2 + Math.sin(nx * 2.0) * 1.5) * 0.55 +
        Math.cos(nx * 19.0 - ny * 23.0 + swirl * 2.0) * 0.45;

      // Layer 2: Gentle broad organic surface undulations
      const broadUndulations =
        Math.sin(nx * 2.0 + ny * 1.0) * 0.55 +
        Math.cos(ny * 3.0 - nx * 2.0) * 0.45;

      // Layer 3: Sparse microscopic pinpoint pits/dimples
      const pits = computePinpointPits(u, v, 30, pitDensity, 17);

      const h = striations * 0.36 + broadUndulations * 0.42 + pits * pitStrength;
      heightField[y * size + x] = h;

      // Subtle roughness variation centered around ~0.833 (= 1 / 1.2)
      const normRough = Math.max(-1, Math.min(1, broadUndulations * 0.55 + striations * 0.35 - pits * 0.25));
      const roughScale = 0.833 + normRough * 0.11; // ~0.72 to ~0.94
      const gByte = Math.round(Math.max(0, Math.min(1, roughScale)) * 255);

      const idx = (y * size + x) * 4;
      mrBuf[idx] = 255;
      mrBuf[idx + 1] = gByte;
      mrBuf[idx + 2] = 255; // multiplied by metallicFactor
      mrBuf[idx + 3] = 255;

      // Base color tonal depth map: slightly deeper equator/core bands + soft nacre banding
      const tonalDepth =
        0.955 -
        equatorWeight * 0.065 +
        broadUndulations * 0.022 +
        striations * 0.010;
      const rByte = Math.round(Math.max(0.80, Math.min(1.0, tonalDepth)) * 255);
      const gColByte = Math.round(Math.max(0.80, Math.min(1.0, tonalDepth * 0.996)) * 255);
      const bByte = Math.round(Math.max(0.80, Math.min(1.0, tonalDepth * 1.004)) * 255);
      baseColorBuf[idx] = rByte;
      baseColorBuf[idx + 1] = gColByte;
      baseColorBuf[idx + 2] = bByte;
      baseColorBuf[idx + 3] = 255;

      // Iridescence thickness variation (organic orient swirl)
      const iridVal = Math.max(0, Math.min(1, 0.5 + swirl * 0.30 + broadUndulations * 0.18));
      const iridByte = Math.round(iridVal * 255);
      iridBuf[idx] = iridByte;
      iridBuf[idx + 1] = iridByte;
      iridBuf[idx + 2] = iridByte;
      iridBuf[idx + 3] = 255;
    }
  }

  // Convert heightField to tangent-space normal map (scaled by normalTexture.scale 0.08-0.12)
  const normalBuf = Buffer.alloc(size * size * 4);
  const gradStrength = 0.95;
  for (let y = 0; y < size; y++) {
    const ym = (y - 1 + size) % size;
    const yp = (y + 1) % size;
    for (let x = 0; x < size; x++) {
      const xm = (x - 1 + size) % size;
      const xp = (x + 1) % size;

      const dx = (heightField[y * size + xp] - heightField[y * size + xm]) * gradStrength;
      const dy = (heightField[yp * size + x] - heightField[ym * size + x]) * gradStrength;

      let nx = -dx;
      let ny = -dy;
      let nz = 1.0;
      const len = Math.hypot(nx, ny, nz);
      nx /= len; ny /= len; nz /= len;

      const idx = (y * size + x) * 4;
      normalBuf[idx] = Math.round((nx * 0.5 + 0.5) * 255);
      normalBuf[idx + 1] = Math.round((ny * 0.5 + 0.5) * 255);
      normalBuf[idx + 2] = Math.round((nz * 0.5 + 0.5) * 255);
      normalBuf[idx + 3] = 255;
    }
  }

  return {
    normalPng: encodePngRgba(size, size, normalBuf),
    metallicRoughnessPng: encodePngRgba(size, size, mrBuf),
    baseColorPng: encodePngRgba(size, size, baseColorBuf),
    iridescenceThicknessPng: encodePngRgba(size, size, iridBuf),
  };
}

/**
 * Assemble a valid glTF 2.0 binary (.glb) buffer for a single pearl.
 */
function buildPearlGlb(profile, geometry, textures) {
  const chunks = [];
  const bufferViews = [];
  let byteOffset = 0;

  const appendBuffer = (buf, target) => {
    const pad = (4 - (byteOffset % 4)) % 4;
    if (pad > 0) {
      chunks.push(Buffer.alloc(pad));
      byteOffset += pad;
    }
    const viewIndex = bufferViews.length;
    const view = {
      buffer: 0,
      byteOffset,
      byteLength: buf.length,
    };
    if (target !== undefined) view.target = target;
    bufferViews.push(view);
    chunks.push(buf);
    byteOffset += buf.length;
    return viewIndex;
  };

  const posView = appendBuffer(Buffer.from(geometry.positions.buffer), 34962); // ARRAY_BUFFER
  const normView = appendBuffer(Buffer.from(geometry.normals.buffer), 34962);
  const tanView = appendBuffer(Buffer.from(geometry.tangents.buffer), 34962);
  const uvView = appendBuffer(Buffer.from(geometry.uvs.buffer), 34962);
  const idxView = appendBuffer(Buffer.from(geometry.indices.buffer), 34963); // ELEMENT_ARRAY_BUFFER

  const normalImgView = appendBuffer(textures.normalPng);
  const mrImgView = appendBuffer(textures.metallicRoughnessPng);
  const iridImgView = appendBuffer(textures.iridescenceThicknessPng);
  const baseColImgView = appendBuffer(textures.baseColorPng);

  const binPad = (4 - (byteOffset % 4)) % 4;
  if (binPad > 0) {
    chunks.push(Buffer.alloc(binPad));
    byteOffset += binPad;
  }
  const binBuffer = Buffer.concat(chunks);

  const gltf = {
    asset: {
      version: '2.0',
      generator: 'PROJECT-SENSE Pearl Generator',
    },
    extensionsUsed: ['KHR_materials_clearcoat', 'KHR_materials_iridescence'],
    scene: 0,
    scenes: [{ nodes: [0] }],
    nodes: [{ mesh: 0, name: profile.id }],
    meshes: [
      {
        name: `${profile.id}_mesh`,
        primitives: [
          {
            attributes: {
              POSITION: 0,
              NORMAL: 1,
              TANGENT: 2,
              TEXCOORD_0: 3,
            },
            indices: 4,
            material: 0,
          },
        ],
      },
    ],
    materials: [
      {
        name: `${profile.id}_nacre`,
        pbrMetallicRoughness: {
          baseColorFactor: hexToLinearRgba(profile.hex),
          baseColorTexture: { index: 3 },
          metallicFactor: profile.metalness,
          roughnessFactor: Math.min(1.0, profile.roughness * 1.2),
          metallicRoughnessTexture: { index: 1 },
        },
        normalTexture: {
          index: 0,
          scale: profile.normalScale ?? 0.10,
        },
        extensions: {
          KHR_materials_clearcoat: {
            clearcoatFactor: profile.clearcoat,
            clearcoatRoughnessFactor: profile.clearcoatRoughness,
          },
          KHR_materials_iridescence: {
            iridescenceFactor: profile.iridescence,
            iridescenceIor: profile.iridescenceIor,
            iridescenceThicknessMinimum: profile.thicknessMin,
            iridescenceThicknessMaximum: profile.thicknessMax,
            iridescenceThicknessTexture: { index: 2 },
          },
        },
      },
    ],
    samplers: [
      {
        magFilter: 9729, // LINEAR
        minFilter: 9987, // LINEAR_MIPMAP_LINEAR
        wrapS: 10497,    // REPEAT
        wrapT: 10497,    // REPEAT
      },
    ],
    images: [
      { bufferView: normalImgView, mimeType: 'image/png', name: 'nacre_normal' },
      { bufferView: mrImgView, mimeType: 'image/png', name: 'nacre_metallic_roughness' },
      { bufferView: iridImgView, mimeType: 'image/png', name: 'nacre_iridescence_thickness' },
      { bufferView: baseColImgView, mimeType: 'image/png', name: 'nacre_base_color' },
    ],
    textures: [
      { sampler: 0, source: 0 },
      { sampler: 0, source: 1 },
      { sampler: 0, source: 2 },
      { sampler: 0, source: 3 },
    ],
    accessors: [
      {
        bufferView: posView,
        componentType: 5126, // FLOAT
        count: geometry.vertexCount,
        type: 'VEC3',
        min: geometry.min,
        max: geometry.max,
      },
      {
        bufferView: normView,
        componentType: 5126,
        count: geometry.vertexCount,
        type: 'VEC3',
      },
      {
        bufferView: tanView,
        componentType: 5126,
        count: geometry.vertexCount,
        type: 'VEC4',
      },
      {
        bufferView: uvView,
        componentType: 5126,
        count: geometry.vertexCount,
        type: 'VEC2',
      },
      {
        bufferView: idxView,
        componentType: 5123, // UNSIGNED_SHORT
        count: geometry.indexCount,
        type: 'SCALAR',
      },
    ],
    bufferViews,
    buffers: [{ byteLength: binBuffer.length }],
  };

  const jsonRaw = Buffer.from(JSON.stringify(gltf), 'utf8');
  const jsonPad = (4 - (jsonRaw.length % 4)) % 4;
  const jsonChunk = Buffer.concat([jsonRaw, Buffer.alloc(jsonPad, 0x20)]);

  const totalLength = 12 + 8 + jsonChunk.length + 8 + binBuffer.length;
  const header = Buffer.alloc(12);
  header.writeUInt32LE(0x46546c67, 0); // 'glTF'
  header.writeUInt32LE(2, 4);          // version 2
  header.writeUInt32LE(totalLength, 8);

  const jsonHeader = Buffer.alloc(8);
  jsonHeader.writeUInt32LE(jsonChunk.length, 0);
  jsonHeader.writeUInt32LE(0x4e4f534a, 4); // 'JSON'

  const binHeader = Buffer.alloc(8);
  binHeader.writeUInt32LE(binBuffer.length, 0);
  binHeader.writeUInt32LE(0x004e4942, 4); // 'BIN\0'

  return Buffer.concat([header, jsonHeader, jsonChunk, binHeader, binBuffer]);
}

const PEARL_PROFILES = [
  {
    id: 'pearl-01',
    hex: '#3B1E4A', // Peacock Violet
    metalness: 0.35,
    roughness: 0.18,
    clearcoat: 0.85,
    clearcoatRoughness: 0.08,
    iridescence: 0.90,
    iridescenceIor: 1.45,
    thicknessMin: 260,
    thicknessMax: 540,
    normalScale: 0.09,
  },
  {
    id: 'pearl-02',
    hex: '#1E2E26', // Tahitian Peacock
    metalness: 0.40,
    roughness: 0.16,
    clearcoat: 0.90,
    clearcoatRoughness: 0.06,
    iridescence: 0.95,
    iridescenceIor: 1.50,
    thicknessMin: 300,
    thicknessMax: 580,
    normalScale: 0.12,
    morePits: true,
  },
  {
    id: 'pearl-03',
    hex: '#C8AECA', // Pastel Lavender
    metalness: 0.10,
    roughness: 0.22,
    clearcoat: 0.75,
    clearcoatRoughness: 0.12,
    iridescence: 0.55,
    iridescenceIor: 1.33,
    thicknessMin: 210,
    thicknessMax: 420,
    normalScale: 0.09,
  },
  {
    id: 'pearl-04',
    hex: '#A8767E', // Dusty Rose
    metalness: 0.20,
    roughness: 0.22,
    clearcoat: 0.75,
    clearcoatRoughness: 0.10,
    iridescence: 0.50,
    iridescenceIor: 1.38,
    thicknessMin: 190,
    thicknessMax: 370,
    normalScale: 0.10,
  },
  {
    id: 'pearl-05',
    hex: '#D89C82', // Apricot Peach
    metalness: 0.08,
    roughness: 0.24,
    clearcoat: 0.70,
    clearcoatRoughness: 0.12,
    iridescence: 0.40,
    iridescenceIor: 1.32,
    thicknessMin: 170,
    thicknessMax: 330,
    normalScale: 0.09,
  },
  {
    id: 'pearl-06',
    hex: '#9BA0A8', // Silver-Grey
    metalness: 0.30,
    roughness: 0.20,
    clearcoat: 0.80,
    clearcoatRoughness: 0.09,
    iridescence: 0.60,
    iridescenceIor: 1.42,
    thicknessMin: 270,
    thicknessMax: 510,
    normalScale: 0.10,
  },
  {
    id: 'pearl-07',
    hex: '#5A6144', // Pistachio Olive
    metalness: 0.22,
    roughness: 0.26,
    clearcoat: 0.70,
    clearcoatRoughness: 0.14,
    iridescence: 0.75,
    iridescenceIor: 1.48,
    thicknessMin: 330,
    thicknessMax: 570,
    normalScale: 0.11,
  },
  {
    id: 'pearl-08',
    hex: '#C4831D', // Deep Honey Gold
    metalness: 0.35,
    roughness: 0.20,
    clearcoat: 0.80,
    clearcoatRoughness: 0.09,
    iridescence: 0.25,
    iridescenceIor: 1.35,
    thicknessMin: 160,
    thicknessMax: 300,
    normalScale: 0.09,
  },
  {
    id: 'pearl-09',
    hex: '#C9A472', // Champagne Gold
    metalness: 0.18,
    roughness: 0.22,
    clearcoat: 0.75,
    clearcoatRoughness: 0.10,
    iridescence: 0.45,
    iridescenceIor: 1.36,
    thicknessMin: 240,
    thicknessMax: 450,
    normalScale: 0.09,
  },
  {
    id: 'pearl-10',
    hex: '#E6E4E2', // Classic White
    metalness: 0.08,
    roughness: 0.18,
    clearcoat: 0.85,
    clearcoatRoughness: 0.08,
    iridescence: 0.65,
    iridescenceIor: 1.34,
    thicknessMin: 220,
    thicknessMax: 430,
    normalScale: 0.08,
  },
];

function main() {
  fs.mkdirSync(OUTPUT_DIR, { recursive: true });
  const baseTextures = createNacreTextures(512);
  const tahitianTextures = createNacreTextures(512, { pitStrength: 0.95, pitDensity: 0.135 });

  for (let i = 0; i < PEARL_PROFILES.length; i++) {
    const profile = PEARL_PROFILES[i];
    const geometry = createPearlGeometry(i + 1, 96, 96);
    const textures = profile.morePits ? tahitianTextures : baseTextures;
    const glb = buildPearlGlb(profile, geometry, textures);
    const outPath = path.join(OUTPUT_DIR, `${profile.id}.glb`);
    fs.writeFileSync(outPath, glb);
    console.log(`Generated ${profile.id}.glb (${(glb.length / 1024).toFixed(1)} KB)`);
  }
}

main();
