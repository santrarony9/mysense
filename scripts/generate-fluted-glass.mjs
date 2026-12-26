import fs from 'node:fs';
import path from 'node:path';

const OUTPUT_PATH = path.resolve(process.cwd(), 'assets/fluted-glass.glb');

const PANE_WIDTH = 12.0;
const PANE_HEIGHT = 8.0;
const FLUTE_COUNT = 52;
const SEGMENTS_PER_FLUTE = 18;
const BEVEL_SEGMENTS = 8;
const BASE_SLAB_THICKNESS = 0.08;
const FLUTE_DEPTH = 0.08;
const BEVEL_RADIUS = 0.04;
const CAP_Z_SCALE = 0.32;

/**
 * Build a watertight, closed 3D architectural fluted glass pane centered at [0, 0, 0].
 * - Front (+Z): 52 repeating half-cylinder flutes with split valley normals for crisp seam lines.
 * - Back (-Z): Flat plane at z = -BASE_SLAB_THICKNESS.
 * - Perimeter (Left, Right, Top, Bottom): Smooth 8-segment quarter-round beveled rim.
 */
function buildFlutedGlassGeometry() {
  const halfW = PANE_WIDTH * 0.5;
  const halfH = PANE_HEIGHT * 0.5;
  const innerHalfW = halfW - BEVEL_RADIUS;
  const innerHalfH = halfH - BEVEL_RADIUS;
  const zBack = -BASE_SLAB_THICKNESS;
  const zValley = 0.0;
  const zMid = zBack * 0.5;
  const halfZ = BASE_SLAB_THICKNESS * 0.5;
  const ribWidth = (innerHalfW * 2) / FLUTE_COUNT;
  const ribRadiusX = ribWidth * 0.5;

  // Cross-section profile points along X/Z before Y-beveling:
  // 1) Front flutes: FLUTE_COUNT * (SEGMENTS_PER_FLUTE + 1) vertices (split valley normals per flute)
  // 2) Right bevel: BEVEL_SEGMENTS + 1 vertices from (+innerHalfW, 0) around (+halfW, zMid) to (+innerHalfW, zBack)
  // 3) Back face: FLUTE_COUNT + 1 vertices from +innerHalfW to -innerHalfW at zBack
  // 4) Left bevel: BEVEL_SEGMENTS + 1 vertices from (-innerHalfW, zBack) around (-halfW, zMid) to (-innerHalfW, 0)
  const ringProfile = [];
  const addProfilePt = (x, z, groupId) => {
    const idx = ringProfile.length;
    ringProfile.push({ x, z, groupId });
    return idx;
  };

  const fluteStartIdx = [];
  for (let k = 0; k < FLUTE_COUNT; k++) {
    const x0 = -innerHalfW + k * ribWidth;
    const cx = x0 + ribRadiusX;
    const start = ringProfile.length;
    fluteStartIdx.push(start);
    const groupId = `flute_${k}`;
    for (let s = 0; s <= SEGMENTS_PER_FLUTE; s++) {
      const theta = Math.PI * (1 - s / SEGMENTS_PER_FLUTE);
      const x = cx + ribRadiusX * Math.cos(theta);
      const z = zValley + FLUTE_DEPTH * Math.sin(theta);
      addProfilePt(x, z, groupId);
    }
  }

  const rightBevelIdx = [];
  for (let b = 0; b <= BEVEL_SEGMENTS; b++) {
    const phi = Math.PI * 0.5 - (b / BEVEL_SEGMENTS) * Math.PI;
    const x = innerHalfW + BEVEL_RADIUS * Math.cos(phi);
    const z = zMid + halfZ * Math.sin(phi);
    rightBevelIdx.push(addProfilePt(x, z, 'edge_right'));
  }

  const backIdx = [];
  for (let k = FLUTE_COUNT; k >= 0; k--) {
    const x = -innerHalfW + k * ribWidth;
    backIdx.push(addProfilePt(x, zBack, 'back_face'));
  }
  // backIdx[0] = +innerHalfW (x_52), backIdx[FLUTE_COUNT] = -innerHalfW (x_0)
  // Reverse reference array so backLeftToRight[k] corresponds to x_k (-innerHalfW .. +innerHalfW)
  const backLeftToRight = [...backIdx].reverse();

  const leftBevelIdx = [];
  for (let b = 0; b <= BEVEL_SEGMENTS; b++) {
    const phi = -Math.PI * 0.5 - (b / BEVEL_SEGMENTS) * Math.PI;
    const x = -innerHalfW + BEVEL_RADIUS * Math.cos(phi);
    const z = zMid + halfZ * Math.sin(phi);
    leftBevelIdx.push(addProfilePt(x, z, 'edge_left'));
  }

  // Generate Y-rings from bottom cap (-halfH) through body to top cap (+halfH)
  const yRings = [];
  const evalBevelRing = (yBase, yDir, alpha) => {
    const sinA = Math.sin(alpha);
    const cosA = Math.cos(alpha);
    const y = yBase + yDir * BEVEL_RADIUS * sinA;
    const zScale = CAP_Z_SCALE + (1 - CAP_Z_SCALE) * cosA;
    const pts = ringProfile.map((p) => {
      const absX = Math.abs(p.x);
      const x = absX > innerHalfW
        ? Math.sign(p.x) * (innerHalfW + (absX - innerHalfW) * cosA)
        : p.x;
      const z = zMid + (p.z - zMid) * zScale;
      return { x, y, z, groupId: p.groupId };
    });
    return pts;
  };

  // Bottom bevel rings: alpha from PI/2 down to 0
  for (let b = BEVEL_SEGMENTS; b >= 0; b--) {
    const alpha = (b / BEVEL_SEGMENTS) * Math.PI * 0.5;
    yRings.push(evalBevelRing(-innerHalfH, -1, alpha));
  }
  // Top bevel rings: alpha from 0 up to PI/2
  for (let b = 0; b <= BEVEL_SEGMENTS; b++) {
    const alpha = (b / BEVEL_SEGMENTS) * Math.PI * 0.5;
    yRings.push(evalBevelRing(innerHalfH, 1, alpha));
  }

  const vertices = [];
  const indices = [];
  const pushVertex = (x, y, z, groupId) => {
    const id = vertices.length;
    vertices.push({
      x,
      y,
      z,
      nx: 0,
      ny: 0,
      nz: 0,
      u: Math.min(1, Math.max(0, (x + halfW) / PANE_WIDTH)),
      v: Math.min(1, Math.max(0, (y + halfH) / PANE_HEIGHT)),
      groupId,
    });
    return id;
  };

  const ringVertexIds = yRings.map((ring) =>
    ring.map((p) => pushVertex(p.x, p.y, p.z, p.groupId))
  );

  // Connect adjacent Y-rings into continuous quads (CCW outward)
  const addQuad = (a, b, c, d) => {
    indices.push(a, b, c, a, c, d);
  };

  for (let r = 0; r < ringVertexIds.length - 1; r++) {
    const bot = ringVertexIds[r];
    const top = ringVertexIds[r + 1];

    // 1) 52 Front flutes (each flute has its own split valley vertices)
    for (let k = 0; k < FLUTE_COUNT; k++) {
      const s0 = fluteStartIdx[k];
      for (let s = 0; s < SEGMENTS_PER_FLUTE; s++) {
        const i0 = s0 + s;
        const i1 = i0 + 1;
        addQuad(bot[i0], bot[i1], top[i1], top[i0]);
      }
    }

    // 2) Right bevel rim
    for (let b = 0; b < BEVEL_SEGMENTS; b++) {
      const i0 = rightBevelIdx[b];
      const i1 = rightBevelIdx[b + 1];
      addQuad(bot[i0], bot[i1], top[i1], top[i0]);
    }

    // 3) Flat back face
    for (let k = 0; k < FLUTE_COUNT; k++) {
      const i0 = backIdx[k];
      const i1 = backIdx[k + 1];
      addQuad(bot[i0], bot[i1], top[i1], top[i0]);
    }

    // 4) Left bevel rim
    for (let b = 0; b < BEVEL_SEGMENTS; b++) {
      const i0 = leftBevelIdx[b];
      const i1 = leftBevelIdx[b + 1];
      addQuad(bot[i0], bot[i1], top[i1], top[i0]);
    }
  }

  // Build watertight flat top & bottom rim caps using separate cap vertex groups
  // so cap normals stay crisp (+/-Y) without bleeding into front flutes or side bevels.
  const buildEndCap = (ringData, isTop) => {
    const capGroup = isTop ? 'cap_top' : 'cap_bottom';
    const capIds = ringData.map((p) => pushVertex(p.x, p.y, p.z, capGroup));
    const tri = (a, b, c) => {
      if (isTop) indices.push(a, b, c);
      else indices.push(a, c, b);
    };

    const backPivotLeft = capIds[backLeftToRight[1]];
    // Left bevel fan to backLeftToRight[1] (closes left_bevel + bottom-left corner)
    for (let b = 0; b < BEVEL_SEGMENTS; b++) {
      tri(capIds[leftBevelIdx[b]], capIds[leftBevelIdx[b + 1]], backPivotLeft);
    }

    // Flute 0 front arc -> backLeftToRight[1]
    {
      const s0 = fluteStartIdx[0];
      for (let s = 0; s < SEGMENTS_PER_FLUTE; s++) {
        tri(capIds[s0 + s], capIds[s0 + s + 1], backPivotLeft);
      }
    }

    // Interior flutes 1..50
    for (let k = 1; k < FLUTE_COUNT - 1; k++) {
      const s0 = fluteStartIdx[k];
      const bLeft = capIds[backLeftToRight[k]];
      const bRight = capIds[backLeftToRight[k + 1]];
      for (let s = 0; s < SEGMENTS_PER_FLUTE; s++) {
        tri(capIds[s0 + s], capIds[s0 + s + 1], bLeft);
      }
      tri(capIds[s0 + SEGMENTS_PER_FLUTE], bRight, bLeft);
    }

    // Last flute 51 -> backLeftToRight[51] + right bevel fan
    const backPivotRight = capIds[backLeftToRight[FLUTE_COUNT - 1]];
    {
      const s0 = fluteStartIdx[FLUTE_COUNT - 1];
      for (let s = 0; s < SEGMENTS_PER_FLUTE; s++) {
        tri(capIds[s0 + s], capIds[s0 + s + 1], backPivotRight);
      }
    }
    for (let b = 0; b < BEVEL_SEGMENTS; b++) {
      tri(capIds[rightBevelIdx[b]], capIds[rightBevelIdx[b + 1]], backPivotRight);
    }
  };

  buildEndCap(yRings[0], false);
  buildEndCap(yRings[yRings.length - 1], true);

  // Accumulate area-weighted normals per vertex (already isolated by split group vertices)
  for (let i = 0; i < indices.length; i += 3) {
    const va = vertices[indices[i]];
    const vb = vertices[indices[i + 1]];
    const vc = vertices[indices[i + 2]];

    const abx = vb.x - va.x, aby = vb.y - va.y, abz = vb.z - va.z;
    const acx = vc.x - va.x, acy = vc.y - va.y, acz = vc.z - va.z;

    const fnx = aby * acz - abz * acy;
    const fny = abz * acx - abx * acz;
    const fnz = abx * acy - aby * acx;

    va.nx += fnx; va.ny += fny; va.nz += fnz;
    vb.nx += fnx; vb.ny += fny; vb.nz += fnz;
    vc.nx += fnx; vc.ny += fny; vc.nz += fnz;
  }

  // Average normals across coincident seam vertices that belong to the SAME smooth group
  const seamBuckets = new Map();
  for (let i = 0; i < vertices.length; i++) {
    const v = vertices[i];
    const key = `${v.groupId}|${v.x.toFixed(5)}|${v.y.toFixed(5)}|${v.z.toFixed(5)}`;
    let bucket = seamBuckets.get(key);
    if (!bucket) {
      bucket = [];
      seamBuckets.set(key, bucket);
    }
    bucket.push(v);
  }
  for (const bucket of seamBuckets.values()) {
    if (bucket.length < 2) continue;
    let sx = 0, sy = 0, sz = 0;
    for (const v of bucket) {
      sx += v.nx; sy += v.ny; sz += v.nz;
    }
    for (const v of bucket) {
      v.nx = sx; v.ny = sy; v.nz = sz;
    }
  }

  const vertexCount = vertices.length;
  const positions = new Float32Array(vertexCount * 3);
  const normals = new Float32Array(vertexCount * 3);
  const uvs = new Float32Array(vertexCount * 2);

  let minX = Infinity, minY = Infinity, minZ = Infinity;
  let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;

  for (let i = 0; i < vertexCount; i++) {
    const v = vertices[i];
    positions[i * 3] = v.x;
    positions[i * 3 + 1] = v.y;
    positions[i * 3 + 2] = v.z;

    if (v.x < minX) minX = v.x; if (v.x > maxX) maxX = v.x;
    if (v.y < minY) minY = v.y; if (v.y > maxY) maxY = v.y;
    if (v.z < minZ) minZ = v.z; if (v.z > maxZ) maxZ = v.z;

    const nLen = Math.hypot(v.nx, v.ny, v.nz) || 1;
    normals[i * 3] = v.nx / nLen;
    normals[i * 3 + 1] = v.ny / nLen;
    normals[i * 3 + 2] = v.nz / nLen;

    uvs[i * 2] = v.u;
    uvs[i * 2 + 1] = v.v;
  }

  const useUint32 = vertexCount > 65535;
  const typedIndices = useUint32 ? new Uint32Array(indices) : new Uint16Array(indices);

  return {
    positions,
    normals,
    uvs,
    indices: typedIndices,
    indexComponentType: useUint32 ? 5125 : 5123, // UNSIGNED_INT vs UNSIGNED_SHORT
    vertexCount,
    indexCount: indices.length,
    triangleCount: indices.length / 3,
    min: [minX, minY, minZ],
    max: [maxX, maxY, maxZ],
  };
}

/**
 * Verify mesh watertightness (every undirected position-edge shared by 2 opposite half-edges)
 * and positive signed volume (outward winding).
 */
function verifyTopology(geometry) {
  const { positions, indices } = geometry;
  const quantKey = (vIdx) =>
    `${positions[vIdx * 3].toFixed(5)}|${positions[vIdx * 3 + 1].toFixed(5)}|${positions[vIdx * 3 + 2].toFixed(5)}`;

  const directedEdges = new Map();
  let signedVolume6 = 0;

  for (let i = 0; i < indices.length; i += 3) {
    const ia = indices[i], ib = indices[i + 1], ic = indices[i + 2];
    const ax = positions[ia * 3], ay = positions[ia * 3 + 1], az = positions[ia * 3 + 2];
    const bx = positions[ib * 3], by = positions[ib * 3 + 1], bz = positions[ib * 3 + 2];
    const cx = positions[ic * 3], cy = positions[ic * 3 + 1], cz = positions[ic * 3 + 2];

    signedVolume6 +=
      ax * (by * cz - bz * cy) -
      ay * (bx * cz - bz * cx) +
      az * (bx * cy - by * cx);

    const ka = quantKey(ia);
    const kb = quantKey(ib);
    const kc = quantKey(ic);
    for (const [u, v] of [[ka, kb], [kb, kc], [kc, ka]]) {
      const edgeKey = `${u}->${v}`;
      directedEdges.set(edgeKey, (directedEdges.get(edgeKey) || 0) + 1);
    }
  }

  let openOrNonManifold = 0;
  for (const [edgeKey, count] of directedEdges.entries()) {
    const [u, v] = edgeKey.split('->');
    const revCount = directedEdges.get(`${v}->${u}`) || 0;
    if (count !== 1 || revCount !== 1) openOrNonManifold++;
  }

  const volume = signedVolume6 / 6;
  if (openOrNonManifold > 0) {
    throw new Error(`Mesh is not watertight/manifold: ${openOrNonManifold} unmatched half-edges`);
  }
  if (volume <= 0) {
    throw new Error(`Mesh winding is inverted: signed volume = ${volume}`);
  }
  return { volume, openOrNonManifold };
}

/**
 * Assemble a valid glTF 2.0 binary (.glb) buffer for the fluted glass pane.
 */
function buildFlutedGlassGlb(geometry) {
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
  const uvView = appendBuffer(Buffer.from(geometry.uvs.buffer), 34962);
  const idxView = appendBuffer(Buffer.from(geometry.indices.buffer), 34963); // ELEMENT_ARRAY_BUFFER

  const binPad = (4 - (byteOffset % 4)) % 4;
  if (binPad > 0) {
    chunks.push(Buffer.alloc(binPad));
    byteOffset += binPad;
  }
  const binBuffer = Buffer.concat(chunks);

  const gltf = {
    asset: {
      version: '2.0',
      generator: 'PROJECT-SENSE Fluted Glass Generator',
    },
    extensionsUsed: [
      'KHR_materials_transmission',
      'KHR_materials_ior',
      'KHR_materials_volume',
    ],
    scene: 0,
    scenes: [{ nodes: [0] }],
    nodes: [{ mesh: 0, name: 'FlutedGlassPane' }],
    meshes: [
      {
        name: 'FlutedGlassPane_mesh',
        primitives: [
          {
            attributes: {
              POSITION: 0,
              NORMAL: 1,
              TEXCOORD_0: 2,
            },
            indices: 3,
            material: 0,
          },
        ],
      },
    ],
    materials: [
      {
        name: 'FlutedGlassMaterial',
        pbrMetallicRoughness: {
          baseColorFactor: [1.0, 1.0, 1.0, 1.0],
          metallicFactor: 0.0,
          roughnessFactor: 0.04,
        },
        extensions: {
          KHR_materials_transmission: {
            transmissionFactor: 1.0,
          },
          KHR_materials_ior: {
            ior: 1.50,
          },
          KHR_materials_volume: {
            thicknessFactor: 0.5,
          },
        },
      },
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
        bufferView: uvView,
        componentType: 5126,
        count: geometry.vertexCount,
        type: 'VEC2',
      },
      {
        bufferView: idxView,
        componentType: geometry.indexComponentType,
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

function validateWrittenGlb(filePath) {
  const buf = fs.readFileSync(filePath);
  const magic = buf.toString('ascii', 0, 4);
  const version = buf.readUInt32LE(4);
  const totalLength = buf.readUInt32LE(8);
  const jsonLen = buf.readUInt32LE(12);
  const jsonType = buf.toString('ascii', 16, 20);
  const binHeaderOffset = 20 + jsonLen;
  const binLen = buf.readUInt32LE(binHeaderOffset);
  const binType = buf.toString('ascii', binHeaderOffset + 4, binHeaderOffset + 8);
  const parsedJson = JSON.parse(buf.toString('utf8', 20, 20 + jsonLen));

  if (magic !== 'glTF' || version !== 2 || totalLength !== buf.length) {
    throw new Error(`Invalid GLB header: magic=${magic}, version=${version}, len=${totalLength}/${buf.length}`);
  }
  if (jsonType !== 'JSON' || binType !== 'BIN\0') {
    throw new Error(`Invalid GLB chunks: json=${jsonType}, bin=${binType}, binLen=${binLen}`);
  }

  return {
    bytes: buf.length,
    magic,
    version,
    materialName: parsedJson.materials?.[0]?.name,
    extensionsUsed: parsedJson.extensionsUsed,
  };
}

function main() {
  const geometry = buildFlutedGlassGeometry();
  const topo = verifyTopology(geometry);
  const glb = buildFlutedGlassGlb(geometry);

  fs.mkdirSync(path.dirname(OUTPUT_PATH), { recursive: true });
  fs.writeFileSync(OUTPUT_PATH, glb);

  const check = validateWrittenGlb(OUTPUT_PATH);
  const fmt = (arr) => `[${arr.map((n) => n.toFixed(4)).join(', ')}]`;
  console.log(`Generated: ${path.relative(process.cwd(), OUTPUT_PATH)}`);
  console.log(`Header: magic="${check.magic}", version=${check.version}, material=${check.materialName}`);
  console.log(`Extensions: ${check.extensionsUsed.join(', ')}`);
  console.log(`Vertices: ${geometry.vertexCount}`);
  console.log(`Triangles: ${geometry.triangleCount}`);
  console.log(`Bounding Box Min: ${fmt(geometry.min)}`);
  console.log(`Bounding Box Max: ${fmt(geometry.max)}`);
  console.log(`Topology: watertight (unmatched=${topo.openOrNonManifold}), signedVolume=${topo.volume.toFixed(4)}`);
  console.log(`File Size: ${check.bytes} bytes (${(check.bytes / 1024).toFixed(2)} KB)`);
}

main();
