import fs from 'node:fs';
import path from 'node:path';

const OUTPUT_PATH = path.resolve(process.cwd(), 'assets/donation-helix.glb');

const ROD_COUNT = 26;
const RADIAL_SEGMENTS = 48;
const CAP_SEGMENTS = 20;
const BODY_SEGMENTS = 4;
const SPAN_X = 13.8;
const TWIST_STEP = 0.255;

// Left-to-right optical spectral palette
const PALETTE_HEX = [
  '#f48a6b', // Warm coral-amber
  '#f59e4b', // Luminous tangerine
  '#e264a8', // Rose-magenta
  '#9b6df2', // Electric orchid-violet
  '#3e5fe0', // Deep indigo-cobalt
  '#4ac0eb', // Crisp sky-cyan
  '#7ce3c4', // Soft mint
];

function hexToLinearRgb(hex) {
  const clean = hex.replace('#', '');
  const srgb = [
    parseInt(clean.slice(0, 2), 16) / 255,
    parseInt(clean.slice(2, 4), 16) / 255,
    parseInt(clean.slice(4, 6), 16) / 255,
  ];
  return srgb.map((c) => (c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4)));
}

const PALETTE_LINEAR = PALETTE_HEX.map(hexToLinearRgb);

function sampleLinearPalette(t) {
  const clamped = Math.max(0, Math.min(1, t));
  const scaled = clamped * (PALETTE_LINEAR.length - 1);
  const idx = Math.min(PALETTE_LINEAR.length - 2, Math.floor(scaled));
  const frac = scaled - idx;
  const s = frac * frac * (3 - 2 * frac);
  const a = PALETTE_LINEAR[idx];
  const b = PALETTE_LINEAR[idx + 1];
  return [
    a[0] + (b[0] - a[0]) * s,
    a[1] + (b[1] - a[1]) * s,
    a[2] + (b[2] - a[2]) * s,
  ];
}

/**
 * Generate a smooth high-segment capsule centered at [0, 0, 0] along the Y-axis
 * with baked COLOR_0 linear vertex colors.
 */
function buildCapsuleRodGeometry(radius, halfLen, baseLinearColor) {
  // Build profile rings (y, rho, ny, nRho) from south pole to north pole
  const profile = [];

  // Bottom hemisphere: theta from 0 (south pole) -> PI/2 (equator at -halfLen)
  for (let i = 0; i <= CAP_SEGMENTS; i++) {
    const theta = (i / CAP_SEGMENTS) * (Math.PI * 0.5);
    const sinT = Math.sin(theta);
    const cosT = Math.cos(theta);
    profile.push({
      y: -halfLen - radius * cosT,
      rho: radius * sinT,
      ny: -cosT,
      nRho: sinT,
    });
  }

  // Cylinder body: strictly between -halfLen and +halfLen
  for (let i = 1; i < BODY_SEGMENTS; i++) {
    const t = i / BODY_SEGMENTS;
    profile.push({
      y: -halfLen + t * (halfLen * 2),
      rho: radius,
      ny: 0,
      nRho: 1,
    });
  }

  // Top hemisphere: theta from 0 (equator at +halfLen) -> PI/2 (north pole)
  for (let i = 0; i <= CAP_SEGMENTS; i++) {
    const theta = (i / CAP_SEGMENTS) * (Math.PI * 0.5);
    const sinT = Math.sin(theta);
    const cosT = Math.cos(theta);
    profile.push({
      y: halfLen + radius * sinT,
      rho: radius * cosT,
      ny: sinT,
      nRho: cosT,
    });
  }

  const rings = profile.length;
  const cols = RADIAL_SEGMENTS + 1;
  const vertexCount = rings * cols;

  const positions = new Float32Array(vertexCount * 3);
  const normals = new Float32Array(vertexCount * 3);
  const colors = new Float32Array(vertexCount * 4);
  const uvs = new Float32Array(vertexCount * 2);

  const min = [Infinity, Infinity, Infinity];
  const max = [-Infinity, -Infinity, -Infinity];
  const totalHalfHeight = halfLen + radius;

  for (let r = 0; r < rings; r++) {
    const p = profile[r];
    const vCoord = r / (rings - 1);
    // Subtle luminance gradient along rod axis so tips catch slightly brighter color
    const tipBoost = 0.92 + 0.14 * Math.abs(p.y / Math.max(0.001, totalHalfHeight));

    for (let c = 0; c < cols; c++) {
      const uCoord = c / RADIAL_SEGMENTS;
      const phi = uCoord * Math.PI * 2;
      const cosP = Math.cos(phi);
      const sinP = Math.sin(phi);

      const x = p.rho * cosP;
      const y = p.y;
      const z = p.rho * sinP;

      let nx = p.nRho * cosP;
      let ny = p.ny;
      let nz = p.nRho * sinP;
      const nLen = Math.hypot(nx, ny, nz) || 1;
      nx /= nLen;
      ny /= nLen;
      nz /= nLen;

      const idx = r * cols + c;
      positions[idx * 3] = x;
      positions[idx * 3 + 1] = y;
      positions[idx * 3 + 2] = z;

      normals[idx * 3] = nx;
      normals[idx * 3 + 1] = ny;
      normals[idx * 3 + 2] = nz;

      uvs[idx * 2] = uCoord;
      uvs[idx * 2 + 1] = vCoord;

      colors[idx * 4] = Math.min(1, baseLinearColor[0] * tipBoost);
      colors[idx * 4 + 1] = Math.min(1, baseLinearColor[1] * tipBoost);
      colors[idx * 4 + 2] = Math.min(1, baseLinearColor[2] * tipBoost);
      colors[idx * 4 + 3] = 1.0;

      if (x < min[0]) min[0] = x;
      if (y < min[1]) min[1] = y;
      if (z < min[2]) min[2] = z;
      if (x > max[0]) max[0] = x;
      if (y > max[1]) max[1] = y;
      if (z > max[2]) max[2] = z;
    }
  }

  const triIndices = [];
  for (let r = 0; r < rings - 1; r++) {
    for (let c = 0; c < RADIAL_SEGMENTS; c++) {
      const a = r * cols + c;
      const b = a + 1;
      const d = (r + 1) * cols + c;
      const e = d + 1;
      // CCW outward winding
      triIndices.push(a, d, b);
      triIndices.push(b, d, e);
    }
  }

  const indices = new Uint16Array(triIndices);
  return {
    positions,
    normals,
    colors,
    uvs,
    indices,
    vertexCount,
    indexCount: indices.length,
    min,
    max,
  };
}

function eulerXyzToQuat(rx, ry, rz) {
  const cx = Math.cos(rx * 0.5);
  const sx = Math.sin(rx * 0.5);
  const cy = Math.cos(ry * 0.5);
  const sy = Math.sin(ry * 0.5);
  const cz = Math.cos(rz * 0.5);
  const sz = Math.sin(rz * 0.5);
  return [
    sx * cy * cz + cx * sy * sz,
    cx * sy * cz - sx * cy * sz,
    cx * cy * sz + sx * sy * cz,
    cx * cy * cz - sx * sy * sz,
  ];
}

function buildGlb() {
  const binChunks = [];
  const bufferViews = [];
  const accessors = [];
  const meshes = [];
  const nodes = [];
  const childIndices = [];

  let byteOffset = 0;
  const appendBufferView = (typedArray, target) => {
    const raw = Buffer.from(typedArray.buffer, typedArray.byteOffset, typedArray.byteLength);
    const pad = (4 - (raw.length % 4)) % 4;
    const chunk = pad ? Buffer.concat([raw, Buffer.alloc(pad)]) : raw;
    const viewIdx = bufferViews.length;
    bufferViews.push({
      buffer: 0,
      byteOffset,
      byteLength: raw.length,
      ...(target ? { target } : {}),
    });
    binChunks.push(chunk);
    byteOffset += chunk.length;
    return viewIdx;
  };

  for (let i = 0; i < ROD_COUNT; i++) {
    const u = i / (ROD_COUNT - 1);
    const x = (u - 0.5) * SPAN_X;
    const twistAngle = i * TWIST_STEP;
    const radialOffset = 0.32 + 0.04 * Math.sin(i * 0.45);
    const y = Math.sin(twistAngle) * radialOffset;
    const z = Math.cos(twistAngle) * radialOffset;

    const radius = 0.215 + 0.025 * Math.cos(i * 0.52);
    const halfLen = 1.72 + 0.24 * Math.sin(i * 0.65 + 0.35);
    const linearColor = sampleLinearPalette(u);

    const geom = buildCapsuleRodGeometry(radius, halfLen, linearColor);
    const posView = appendBufferView(geom.positions, 34962);
    const normView = appendBufferView(geom.normals, 34962);
    const colView = appendBufferView(geom.colors, 34962);
    const uvView = appendBufferView(geom.uvs, 34962);
    const idxView = appendBufferView(geom.indices, 34963);

    const posAcc = accessors.length;
    accessors.push({
      bufferView: posView,
      componentType: 5126,
      count: geom.vertexCount,
      type: 'VEC3',
      min: geom.min,
      max: geom.max,
    });
    const normAcc = accessors.length;
    accessors.push({
      bufferView: normView,
      componentType: 5126,
      count: geom.vertexCount,
      type: 'VEC3',
    });
    const colAcc = accessors.length;
    accessors.push({
      bufferView: colView,
      componentType: 5126,
      count: geom.vertexCount,
      type: 'VEC4',
    });
    const uvAcc = accessors.length;
    accessors.push({
      bufferView: uvView,
      componentType: 5126,
      count: geom.vertexCount,
      type: 'VEC2',
    });
    const idxAcc = accessors.length;
    accessors.push({
      bufferView: idxView,
      componentType: 5123, // UNSIGNED_SHORT
      count: geom.indexCount,
      type: 'SCALAR',
    });

    const rodName = `rod_${String(i).padStart(2, '0')}`;
    const meshIdx = meshes.length;
    meshes.push({
      name: rodName,
      primitives: [
        {
          attributes: {
            POSITION: posAcc,
            NORMAL: normAcc,
            COLOR_0: colAcc,
            TEXCOORD_0: uvAcc,
          },
          indices: idxAcc,
          material: 0,
        },
      ],
    });

    const nodeIdx = nodes.length;
    nodes.push({
      name: rodName,
      mesh: meshIdx,
      translation: [x, y, z],
      rotation: eulerXyzToQuat(twistAngle, 0, Math.sin(i * 0.42) * 0.04),
      extras: {
        rodIndex: i,
        spectralT: Number(u.toFixed(4)),
      },
    });
    childIndices.push(nodeIdx);
  }

  const rootNodeIdx = nodes.length;
  nodes.push({
    name: 'DonationHelix',
    children: childIndices,
  });

  const gltf = {
    asset: {
      version: '2.0',
      generator: 'SENSE Donation Helix GLB Generator',
    },
    scene: 0,
    scenes: [{ name: 'DonationHelixScene', nodes: [rootNodeIdx] }],
    nodes,
    meshes,
    materials: [
      {
        name: 'PrismaticOpticalGlass',
        pbrMetallicRoughness: {
          baseColorFactor: [1, 1, 1, 1],
          metallicFactor: 0.0,
          roughnessFactor: 0.06,
        },
      },
    ],
    accessors,
    bufferViews,
    buffers: [{ byteLength: byteOffset }],
  };

  const jsonRaw = Buffer.from(JSON.stringify(gltf), 'utf8');
  const jsonPad = (4 - (jsonRaw.length % 4)) % 4;
  const jsonChunk = jsonPad ? Buffer.concat([jsonRaw, Buffer.alloc(jsonPad, 0x20)]) : jsonRaw;
  const binBuffer = Buffer.concat(binChunks);

  const totalLength = 12 + 8 + jsonChunk.length + 8 + binBuffer.length;
  const header = Buffer.alloc(12);
  header.writeUInt32LE(0x46546c67, 0); // 'glTF'
  header.writeUInt32LE(2, 4);
  header.writeUInt32LE(totalLength, 8);

  const jsonHeader = Buffer.alloc(8);
  jsonHeader.writeUInt32LE(jsonChunk.length, 0);
  jsonHeader.writeUInt32LE(0x4e4f534a, 4); // 'JSON'

  const binHeader = Buffer.alloc(8);
  binHeader.writeUInt32LE(binBuffer.length, 0);
  binHeader.writeUInt32LE(0x004e4942, 4); // 'BIN\0'

  return Buffer.concat([header, jsonHeader, jsonChunk, binHeader, binBuffer]);
}

function main() {
  const glb = buildGlb();
  fs.mkdirSync(path.dirname(OUTPUT_PATH), { recursive: true });
  fs.writeFileSync(OUTPUT_PATH, glb);

  const buf = fs.readFileSync(OUTPUT_PATH);
  const magic = buf.toString('ascii', 0, 4);
  const version = buf.readUInt32LE(4);
  const totalLength = buf.readUInt32LE(8);
  if (magic !== 'glTF' || version !== 2 || totalLength !== buf.length) {
    throw new Error('Generated GLB failed binary header validation');
  }
  console.log(`Generated ${path.relative(process.cwd(), OUTPUT_PATH)} (${(buf.length / 1024).toFixed(1)} KB, ${ROD_COUNT} rods)`);
}

main();
