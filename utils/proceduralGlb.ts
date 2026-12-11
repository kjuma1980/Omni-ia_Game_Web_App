/**
 * ---------------------------------------------------------------------------
 *  Generador Procedural de Binarios GLB (glTF 2.0) sin dependencias externas
 * ---------------------------------------------------------------------------
 *  Convierte una lista de primitivas 3D (box, cylinder, cone, sphere) con
 *  posición, rotación, escala y material PBR en un archivo `.glb` válido
 *  listo para `<model-viewer>`, Unity, Godot, Unreal y Blender.
 * ---------------------------------------------------------------------------
 */

export interface ProceduralPrimitive {
  shape: 'box' | 'cylinder' | 'cone' | 'sphere';
  position?: [number, number, number];
  rotation?: [number, number, number];
  scale?: [number, number, number];
  color?: string;
  metallic?: number;
  roughness?: number;
}

interface MeshData {
  positions: number[];
  normals: number[];
  indices: number[];
}

function hexToRgba(hex?: string): [number, number, number, number] {
  const clean = (hex || '#94a3b8').replace('#', '').trim();
  if (clean.length === 6) {
    const r = parseInt(clean.slice(0, 2), 16) / 255;
    const g = parseInt(clean.slice(2, 4), 16) / 255;
    const b = parseInt(clean.slice(4, 6), 16) / 255;
    if (!Number.isNaN(r) && !Number.isNaN(g) && !Number.isNaN(b)) return [r, g, b, 1];
  }
  return [0.58, 0.64, 0.72, 1];
}

function createBoxMesh(): MeshData {
  const positions: number[] = [];
  const normals: number[] = [];
  const indices: number[] = [];
  const faces: Array<{ n: [number, number, number]; v: [number, number, number][] }> = [
    { n: [0, 0, 1], v: [[-0.5, -0.5, 0.5], [0.5, -0.5, 0.5], [0.5, 0.5, 0.5], [-0.5, 0.5, 0.5]] },
    { n: [0, 0, -1], v: [[0.5, -0.5, -0.5], [-0.5, -0.5, -0.5], [-0.5, 0.5, -0.5], [0.5, 0.5, -0.5]] },
    { n: [0, 1, 0], v: [[-0.5, 0.5, 0.5], [0.5, 0.5, 0.5], [0.5, 0.5, -0.5], [-0.5, 0.5, -0.5]] },
    { n: [0, -1, 0], v: [[-0.5, -0.5, -0.5], [0.5, -0.5, -0.5], [0.5, -0.5, 0.5], [-0.5, -0.5, 0.5]] },
    { n: [1, 0, 0], v: [[0.5, -0.5, 0.5], [0.5, -0.5, -0.5], [0.5, 0.5, -0.5], [0.5, 0.5, 0.5]] },
    { n: [-1, 0, 0], v: [[-0.5, -0.5, -0.5], [-0.5, -0.5, 0.5], [-0.5, 0.5, 0.5], [-0.5, 0.5, -0.5]] },
  ];
  for (const f of faces) {
    const base = positions.length / 3;
    for (const p of f.v) {
      positions.push(p[0], p[1], p[2]);
      normals.push(f.n[0], f.n[1], f.n[2]);
    }
    indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }
  return { positions, normals, indices };
}

function createCylinderMesh(isCone = false, segs = 16): MeshData {
  const positions: number[] = [];
  const normals: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i < segs; i++) {
    const a0 = (i / segs) * Math.PI * 2;
    const a1 = ((i + 1) / segs) * Math.PI * 2;
    const x0 = Math.cos(a0) * 0.5;
    const z0 = Math.sin(a0) * 0.5;
    const x1 = Math.cos(a1) * 0.5;
    const z1 = Math.sin(a1) * 0.5;
    const nx = Math.cos((a0 + a1) / 2);
    const nz = Math.sin((a0 + a1) / 2);

    const base = positions.length / 3;
    if (isCone) {
      positions.push(x0, -0.5, z0, x1, -0.5, z1, 0, 0.5, 0);
      normals.push(nx, 0.4, nz, nx, 0.4, nz, nx, 0.4, nz);
      indices.push(base, base + 2, base + 1);
    } else {
      positions.push(x0, -0.5, z0, x1, -0.5, z1, x1, 0.5, z1, x0, 0.5, z0);
      normals.push(nx, 0, nz, nx, 0, nz, nx, 0, nz, nx, 0, nz);
      indices.push(base, base + 3, base + 2, base, base + 2, base + 1);
    }

    // Bottom cap
    const bCap = positions.length / 3;
    positions.push(0, -0.5, 0, x0, -0.5, z0, x1, -0.5, z1);
    normals.push(0, -1, 0, 0, -1, 0, 0, -1, 0);
    indices.push(bCap, bCap + 1, bCap + 2);

    if (!isCone) {
      const tCap = positions.length / 3;
      positions.push(0, 0.5, 0, x1, 0.5, z1, x0, 0.5, z0);
      normals.push(0, 1, 0, 0, 1, 0, 0, 1, 0);
      indices.push(tCap, tCap + 1, tCap + 2);
    }
  }
  return { positions, normals, indices };
}

function createSphereMesh(lat = 10, lon = 14): MeshData {
  const positions: number[] = [];
  const normals: number[] = [];
  const indices: number[] = [];
  for (let i = 0; i <= lat; i++) {
    const theta = (i * Math.PI) / lat;
    const sinT = Math.sin(theta);
    const cosT = Math.cos(theta);
    for (let j = 0; j <= lon; j++) {
      const phi = (j * 2 * Math.PI) / lon;
      const nx = Math.cos(phi) * sinT;
      const ny = cosT;
      const nz = Math.sin(phi) * sinT;
      positions.push(nx * 0.5, ny * 0.5, nz * 0.5);
      normals.push(nx, ny, nz);
    }
  }
  for (let i = 0; i < lat; i++) {
    for (let j = 0; j < lon; j++) {
      const first = i * (lon + 1) + j;
      const second = first + lon + 1;
      indices.push(first, second, first + 1, second, second + 1, first + 1);
    }
  }
  return { positions, normals, indices };
}

function eulerDegToQuat(deg?: [number, number, number]): [number, number, number, number] {
  const [rx, ry, rz] = (deg || [0, 0, 0]).map((d) => ((Number(d) || 0) * Math.PI) / 180);
  const cx = Math.cos(rx / 2), sx = Math.sin(rx / 2);
  const cy = Math.cos(ry / 2), sy = Math.sin(ry / 2);
  const cz = Math.cos(rz / 2), sz = Math.sin(rz / 2);
  return [
    sx * cy * cz - cx * sy * sz,
    cx * sy * cz + sx * cy * sz,
    cx * cy * sz - sx * sy * cz,
    cx * cy * cz + sx * sy * sz,
  ];
}

export function buildProceduralGlbDataUrl(primitives: ProceduralPrimitive[]): string {
  const safeList = primitives.length > 0 ? primitives : [{ shape: 'box' as const, color: '#60a5fa' }];

  const baseMeshes: Record<ProceduralPrimitive['shape'], MeshData> = {
    box: createBoxMesh(),
    cylinder: createCylinderMesh(false),
    cone: createCylinderMesh(true),
    sphere: createSphereMesh(),
  };

  // Pack all 4 base meshes into a single binary buffer
  const bufferViews: any[] = [];
  const accessors: any[] = [];
  const meshes: any[] = [];
  const materials: any[] = [];
  const nodes: any[] = [];
  const binaryChunks: Uint8Array[] = [];
  let byteOffset = 0;

  const pushChunk = (arr: Float32Array | Uint16Array): number => {
    const raw = new Uint8Array(arr.buffer, arr.byteOffset, arr.byteLength);
    const pad = (4 - (raw.byteLength % 4)) % 4;
    const chunk = new Uint8Array(raw.byteLength + pad);
    chunk.set(raw);
    binaryChunks.push(chunk);
    const viewIndex = bufferViews.length;
    bufferViews.push({ buffer: 0, byteOffset, byteLength: raw.byteLength });
    byteOffset += chunk.byteLength;
    return viewIndex;
  };

  const shapeAccessors: Record<string, { posAcc: number; normAcc: number; idxAcc: number }> = {};
  for (const [shape, data] of Object.entries(baseMeshes)) {
    const posArr = new Float32Array(data.positions);
    const normArr = new Float32Array(data.normals);
    const idxArr = new Uint16Array(data.indices);

    let minX = Infinity, minY = Infinity, minZ = Infinity;
    let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
    for (let i = 0; i < posArr.length; i += 3) {
      minX = Math.min(minX, posArr[i]); maxX = Math.max(maxX, posArr[i]);
      minY = Math.min(minY, posArr[i + 1]); maxY = Math.max(maxY, posArr[i + 1]);
      minZ = Math.min(minZ, posArr[i + 2]); maxZ = Math.max(maxZ, posArr[i + 2]);
    }

    const posView = pushChunk(posArr);
    const normView = pushChunk(normArr);
    const idxView = pushChunk(idxArr);

    const posAcc = accessors.length;
    accessors.push({ bufferView: posView, componentType: 5126, count: posArr.length / 3, type: 'VEC3', min: [minX, minY, minZ], max: [maxX, maxY, maxZ] });
    const normAcc = accessors.length;
    accessors.push({ bufferView: normView, componentType: 5126, count: normArr.length / 3, type: 'VEC3' });
    const idxAcc = accessors.length;
    accessors.push({ bufferView: idxView, componentType: 5123, count: idxArr.length, type: 'SCALAR' });

    shapeAccessors[shape] = { posAcc, normAcc, idxAcc };
  }

  safeList.forEach((prim, idx) => {
    const shape = shapeAccessors[prim.shape] ? prim.shape : 'box';
    const acc = shapeAccessors[shape];
    const matIdx = materials.length;
    materials.push({
      pbrMetallicRoughness: {
        baseColorFactor: hexToRgba(prim.color),
        metallicFactor: Math.min(1, Math.max(0, prim.metallic ?? 0.2)),
        roughnessFactor: Math.min(1, Math.max(0, prim.roughness ?? 0.6)),
      },
    });
    const meshIdx = meshes.length;
    meshes.push({
      primitives: [
        {
          attributes: { POSITION: acc.posAcc, NORMAL: acc.normAcc },
          indices: acc.idxAcc,
          material: matIdx,
        },
      ],
    });
    nodes.push({
      name: `Part_${idx}`,
      mesh: meshIdx,
      translation: prim.position || [0, 0, 0],
      rotation: eulerDegToQuat(prim.rotation),
      scale: prim.scale || [1, 1, 1],
    });
  });

  const gltf = {
    asset: { version: '2.0', generator: 'Omni-IA Game Procedural GLB' },
    scene: 0,
    scenes: [{ nodes: nodes.map((_, i) => i) }],
    nodes,
    meshes,
    materials,
    accessors,
    bufferViews,
    buffers: [{ byteLength: byteOffset }],
  };

  const jsonBytes = new TextEncoder().encode(JSON.stringify(gltf));
  const jsonPad = (4 - (jsonBytes.byteLength % 4)) % 4;
  const jsonChunkLen = jsonBytes.byteLength + jsonPad;
  const totalLen = 12 + 8 + jsonChunkLen + 8 + byteOffset;

  const glb = new Uint8Array(totalLen);
  const view = new DataView(glb.buffer);
  view.setUint32(0, 0x46546c67, true); // 'glTF'
  view.setUint32(4, 2, true);
  view.setUint32(8, totalLen, true);

  view.setUint32(12, jsonChunkLen, true);
  view.setUint32(16, 0x4e4f534a, true); // 'JSON'
  glb.set(jsonBytes, 20);
  for (let i = 0; i < jsonPad; i++) glb[20 + jsonBytes.byteLength + i] = 0x20;

  const binHeaderOffset = 20 + jsonChunkLen;
  view.setUint32(binHeaderOffset, byteOffset, true);
  view.setUint32(binHeaderOffset + 4, 0x004e4942, true); // 'BIN\0'

  let cursor = binHeaderOffset + 8;
  for (const chunk of binaryChunks) {
    glb.set(chunk, cursor);
    cursor += chunk.byteLength;
  }

  let binaryStr = '';
  for (let i = 0; i < glb.byteLength; i++) {
    binaryStr += String.fromCharCode(glb[i]);
  }
  return `data:model/gltf-binary;base64,${btoa(binaryStr)}`;
}
