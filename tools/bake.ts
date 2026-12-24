// Расчёт вечернего света офиса: светильники, экраны и отражения. npx tsx tools/bake.ts [качество 0.1…1]
// Два слоя: общий свет зала (a) и свет рабочих мест (b). Второй сцена включает по местам: работает ИИ — горит его кабинет.
// Результат: floor-a/b.webp (карта света пола) и verts-a/b.webp (свет в вершинах стен и мебели).
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { isMainThread, parentPort, Worker, workerData } from "node:worker_threads";
import { NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
import { dequantize } from "@gltf-transform/functions";
import { MeshoptDecoder } from "meshoptimizer";
import sharp from "sharp";
import * as THREE from "three";
import { MeshBVH } from "three-mesh-bvh";
import { EDGE, GROUND, HALF, makeItems, makeLamps, R, RISE, SLAB } from "../src/features/office/plan";
import { ALBEDO, buildShell } from "../src/features/office/shell";

// ── Общие параметры света ──
// вечернее небо: слабое холодное заполнение, чтобы тени не проваливались
const sky = (y: number): [number, number, number] => (y < 0 ? [0.01, 0.012, 0.016] : [0.03 + 0.012 * y, 0.04 + 0.018 * y, 0.062 + 0.03 * y]);
const SCALE = 2.2; // 255 в файле = освещённость 2.2
const LAMPS = makeLamps().map((l) => { const len = (v: number[]) => Math.hypot(v[0], v[1], v[2]); return { ...l, area: 4 * len(l.u) * len(l.v), bright: (l.color[0] + l.color[1] + l.color[2]) / 3 }; });

interface Job { kind: "points"; from: number; to: number }
interface Shared { index: SharedArrayBuffer; pos: SharedArrayBuffer; col: SharedArrayBuffer; roots: SharedArrayBuffer[]; pts: SharedArrayBuffer; nrm: SharedArrayBuffer; out: SharedArrayBuffer; spp: SharedArrayBuffer; version: number }

function tracer(s: Shared) {
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(s.pos), 3));
  g.setIndex(new THREE.BufferAttribute(new Uint32Array(s.index), 1));
  const bvh = MeshBVH.deserialize({ version: s.version, roots: s.roots, index: new Uint32Array(s.index), indirectBuffer: null } as never, g, { setIndex: true });
  const col = new Float32Array(s.col), idx = g.index!.array, pos = g.attributes.position.array;
  const ray = new THREE.Ray(), d = new THREE.Vector3(), t = new THREE.Vector3(), b = new THREE.Vector3(), n = new THREE.Vector3();
  const e1 = new THREE.Vector3(), e2 = new THREE.Vector3(), A = new THREE.Vector3();
  let seed = 1;
  const rnd = () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let x = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x;
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
  };
  const cosine = (nx: number, ny: number, nz: number, u: number, v: number, out: THREE.Vector3) => {
    n.set(nx, ny, nz);
    t.set(Math.abs(nx) > 0.9 ? 0 : 1, Math.abs(nx) > 0.9 ? 1 : 0, 0).cross(n).normalize();
    b.copy(n).cross(t);
    const r = Math.sqrt(u), p = 2 * Math.PI * v;
    return out.copy(t).multiplyScalar(r * Math.cos(p)).addScaledVector(b, r * Math.sin(p)).addScaledVector(n, Math.sqrt(1 - u)).normalize();
  };
  // Прямой свет: из всех ламп слоя выбираем одну пропорционально вкладу, поэтому хватает одного луча тени
  const pickX = new Float32Array(LAMPS.length * 3), weight = new Float32Array(LAMPS.length), light = [0, 0, 0];
  const lampAt = (own: boolean, x: number, y: number, z: number, nx: number, ny: number, nz: number) => {
    light[0] = light[1] = light[2] = 0;
    let sum = 0;
    for (let i = 0; i < LAMPS.length; i++) {
      weight[i] = 0;
      const l = LAMPS[i];
      if (l.bay >= 0 !== own) continue;
      const a = rnd() * 2 - 1, c = rnd() * 2 - 1;
      const px = l.c[0] + l.u[0] * a + l.v[0] * c, py = l.c[1] + l.u[1] * a + l.v[1] * c, pz = l.c[2] + l.u[2] * a + l.v[2] * c;
      const dx = px - x, dy = py - y, dz = pz - z, q = dx * dx + dy * dy + dz * dz + 1e-4, k = 1 / Math.sqrt(q);
      const cs = (dx * nx + dy * ny + dz * nz) * k, cl = -(dx * l.n[0] + dy * l.n[1] + dz * l.n[2]) * k;
      if (cs <= 0 || cl <= 0) continue;
      const w = (l.bright * l.area * cs * cl) / (Math.PI * Math.max(q, 0.01));
      weight[i] = w;
      sum += w;
      pickX[i * 3] = px; pickX[i * 3 + 1] = py; pickX[i * 3 + 2] = pz;
    }
    if (sum < 1e-5) return;
    let u = rnd() * sum, i = 0;
    for (; i < LAMPS.length - 1; i++) { u -= weight[i]; if (u <= 0 && weight[i] > 0) break; }
    if (!weight[i]) return;
    ray.origin.set(x + nx * 0.004, y + ny * 0.004, z + nz * 0.004);
    d.set(pickX[i * 3], pickX[i * 3 + 1], pickX[i * 3 + 2]).sub(ray.origin);
    const dist = d.length();
    ray.direction.copy(d.divideScalar(dist));
    const hit = bvh.raycastFirst(ray, THREE.DoubleSide, 0, dist - 0.02);
    if (hit) return;
    const l = LAMPS[i], m = sum / l.bright;
    light[0] = l.color[0] * m; light[1] = l.color[1] * m; light[2] = l.color[2] * m;
  };
  const dir = new THREE.Vector3();
  return (px: number, py: number, pz: number, nx: number, ny: number, nz: number, spp: number, out: Float32Array, o: number, s0: number) => {
    seed = s0 * 7919 + 13;
    let R = 0, G = 0, B = 0, R2 = 0, G2 = 0, B2 = 0;
    const m = Math.max(1, Math.round(Math.sqrt(spp)));
    for (let i = 0; i < m * m; i++) {
      lampAt(false, px, py, pz, nx, ny, nz);
      R += light[0]; G += light[1]; B += light[2];
      lampAt(true, px, py, pz, nx, ny, nz);
      R2 += light[0]; G2 += light[1]; B2 += light[2];
      let x = px, y = py, z = pz, ax = nx, ay = ny, az = nz, tr = 1, tg = 1, tb = 1;
      let u = ((i % m) + rnd()) / m, v = (Math.floor(i / m) + rnd()) / m;
      for (let bounce = 0; bounce < 3; bounce++) {
        cosine(ax, ay, az, u, v, dir);
        ray.origin.set(x + ax * 0.004, y + ay * 0.004, z + az * 0.004);
        ray.direction.copy(dir);
        const hit = bvh.raycastFirst(ray, THREE.DoubleSide);
        if (!hit) {
          const c = sky(dir.y);
          R += tr * c[0]; G += tg * c[1]; B += tb * c[2];
          break;
        }
        const f = hit.faceIndex!, k = f * 3;
        const i0 = idx[k] * 3, i1 = idx[k + 1] * 3, i2 = idx[k + 2] * 3;
        A.set(pos[i0], pos[i0 + 1], pos[i0 + 2]);
        e1.set(pos[i1], pos[i1 + 1], pos[i1 + 2]).sub(A);
        e2.set(pos[i2], pos[i2 + 1], pos[i2 + 2]).sub(A);
        e1.cross(e2).normalize();
        if (e1.dot(dir) > 0) e1.negate();
        x = hit.point.x; y = hit.point.y; z = hit.point.z;
        ax = e1.x; ay = e1.y; az = e1.z;
        tr *= col[idx[k] * 3]; tg *= col[idx[k] * 3 + 1]; tb *= col[idx[k] * 3 + 2];
        // яркие точки рядом с лампой дают шум: ограничиваем отражённый вклад
        const add = (own: boolean) => { lampAt(own, x, y, z, ax, ay, az); const k = Math.min(1, 6 / Math.max(light[0], 1e-6)); light[0] *= k; light[1] *= k; light[2] *= k; };
        add(false);
        R += tr * light[0]; G += tg * light[1]; B += tb * light[2];
        add(true);
        R2 += tr * light[0]; G2 += tg * light[1]; B2 += tb * light[2];
        u = rnd(); v = rnd();
        if (tr + tg + tb < 0.06) break;
      }
    }
    const q = 1 / (m * m);
    out[o] = R * q; out[o + 1] = G * q; out[o + 2] = B * q;
    out[o + 3] = R2 * q; out[o + 4] = G2 * q; out[o + 5] = B2 * q;
  };
}

if (!isMainThread) {
  const s = workerData as Shared;
  const shade = tracer(s), P = new Float32Array(s.pts), N = new Float32Array(s.nrm), O = new Float32Array(s.out), S = new Uint16Array(s.spp);
  parentPort!.on("message", (j: Job) => {
    for (let i = j.from; i < j.to; i++) shade(P[i * 3], P[i * 3 + 1], P[i * 3 + 2], N[i * 3], N[i * 3 + 1], N[i * 3 + 2], S[i], O, i * 6, i);
    parentPort!.postMessage(0);
  });
} else void main();

const share = (a: Float32Array | Uint32Array | Uint16Array) => {
  const b = new SharedArrayBuffer(a.byteLength);
  new Uint8Array(b).set(new Uint8Array(a.buffer, a.byteOffset, a.byteLength));
  return b;
};

async function main() {
  const q = Number(process.argv[2] ?? 1);
  const OUT = "public/office/light";
  fs.mkdirSync(OUT, { recursive: true });
  const t0 = Date.now();

  // ── Геометрия сцены ──
  const pos: number[][] = [], idx: number[][] = [], cols: number[][] = [];
  let vertexBase = 0;
  const addScene = (p: ArrayLike<number>, ix: ArrayLike<number>, c: number[]) => {
    pos.push(Array.from(p));
    idx.push(Array.from(ix, (v) => v + vertexBase));
    const n = p.length / 3, arr = new Array<number>(n * 3);
    for (let i = 0; i < n; i++) { arr[i * 3] = c[0]; arr[i * 3 + 1] = c[1]; arr[i * 3 + 2] = c[2]; }
    cols.push(arr);
    vertexBase += n;
  };
  const pts: number[][] = [], nrm: number[][] = [];
  // где в текстуре лежит свет каждой сетки
  const shellMap: Record<string, [number, number]> = {}, modelMap: Record<string, [number, number]> = {};
  let bakeAt = 0;
  for (const [surface, g] of buildShell()) {
    addScene(g.attributes.position.array, g.index!.array, ALBEDO[surface]);
    shellMap[surface] = [bakeAt, g.attributes.position.count];
    bakeAt += g.attributes.position.count;
    pts.push(Array.from(g.attributes.position.array));
    nrm.push(Array.from(g.attributes.normal.array));
  }
  await MeshoptDecoder.ready;
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ "meshopt.decoder": MeshoptDecoder });
  const items = makeItems(), models = [...new Set(items.map((i) => i.model))].sort();
  for (const model of models) {
    const doc = await io.read(`public/office/furniture/${model}.glb`);
    await doc.transform(dequantize());
    const list = items.filter((i) => i.model === model);
    const colorOf = new Map<unknown, number[]>();
    for (const m of doc.getRoot().listMaterials()) {
      const img = m.getBaseColorTexture()?.getImage();
      const f = m.getBaseColorFactor();
      let c = [f[0], f[1], f[2]];
      if (img) {
        const st = await sharp(img).removeAlpha().stats();
        c = st.channels.slice(0, 3).map((x, i) => ((x.mean / 255) ** 2.2) * f[i]);
      }
      colorOf.set(m, c);
    }
    for (const [ni, node] of doc.getRoot().listNodes().entries()) {
      const mesh = node.getMesh();
      if (!mesh) continue;
      const local = new THREE.Matrix4().fromArray(node.getWorldMatrix());
      for (const [pi, prim] of mesh.listPrimitives().entries()) {
        const p = prim.getAttribute("POSITION")!.getArray()!, nn = prim.getAttribute("NORMAL")!.getArray()!, ix = prim.getIndices()!.getArray()!;
        modelMap[`${model}/${ni}/${pi}`] = [bakeAt, p.length / 3];
        bakeAt += (p.length / 3) * list.length;
        for (const it of list) {
          const M = new THREE.Matrix4().compose(new THREE.Vector3(...it.p), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), it.r), new THREE.Vector3(it.s, it.s, it.s)).multiply(local);
          const NM = new THREE.Matrix3().getNormalMatrix(M), v = new THREE.Vector3();
          const wp = new Array<number>(p.length), wn = new Array<number>(p.length);
          for (let i = 0; i < p.length; i += 3) {
            v.set(p[i], p[i + 1], p[i + 2]).applyMatrix4(M).toArray(wp, i);
            v.set(nn[i], nn[i + 1], nn[i + 2]).applyMatrix3(NM).normalize().toArray(wn, i);
          }
          addScene(wp, ix, colorOf.get(prim.getMaterial()) ?? [0.5, 0.5, 0.5]);
          pts.push(wp);
          nrm.push(wn);
        }
      }
    }
  }
  const verts = pts.reduce((s, a) => s + a.length / 3, 0);
  // пол: внизу камень, на подиуме дерево; для отражений хватает среднего цвета
  const disc = (r: number, y: number, c: number[], from = 0, to = Math.PI * 2, inner = 0) => {
    const p: number[] = [], ix: number[] = [], n = 96;
    for (let i = 0; i <= n; i++) { const a = from + ((to - from) * i) / n; for (const q2 of [inner, r]) p.push(q2 * Math.sin(a), y, -q2 * Math.cos(a)); }
    for (let i = 0; i < n; i++) ix.push(i * 2, i * 2 + 2, i * 2 + 1, i * 2 + 1, i * 2 + 2, i * 2 + 3);
    addScene(p, ix, c);
  };
  disc(SLAB, 0, [0.13, 0.13, 0.13]);
  disc(R, RISE, [0.26, 0.17, 0.1], -HALF, HALF, EDGE);
  disc(28, -0.41, [0.03, 0.03, 0.035]);

  const floorW = Math.round(1800 * Math.sqrt(q)), floorH = Math.round((floorW * GROUND.d) / GROUND.w), floorN = floorW * floorH;
  const total = verts + floorN;
  const P = new Float32Array(total * 3), N = new Float32Array(total * 3), S = new Uint16Array(total);
  let o = 0;
  for (let k = 0; k < pts.length; k++) { P.set(pts[k], o * 3); N.set(nrm[k], o * 3); o += pts[k].length / 3; }
  S.fill(Math.max(9, Math.round(100 * q)), 0, verts);
  for (let y = 0; y < floorH; y++) for (let x = 0; x < floorW; x++) {
    const i = verts + y * floorW + x;
    P[i * 3] = ((x + 0.5) / floorW - 0.5) * GROUND.w; P[i * 3 + 2] = ((y + 0.5) / floorH - 0.5) * GROUND.d;
    const rad = Math.hypot(P[i * 3], P[i * 3 + 2]), ang = Math.abs(Math.atan2(P[i * 3], -P[i * 3 + 2]));
    P[i * 3 + 1] = 0.001 + (rad > SLAB ? -0.41 : rad > EDGE && rad < R && ang < HALF ? RISE : 0);
    N[i * 3 + 1] = 1;
    S[i] = rad > SLAB + 0.4 ? 9 : Math.max(9, Math.round(100 * q));
  }
  const flat = (a: number[][]) => { const n = a.reduce((s, x) => s + x.length, 0); const f = new Float32Array(n); let k = 0; for (const x of a) { f.set(x, k); k += x.length; } return f; };
  const pos32 = flat(pos), index = new Uint32Array(idx.reduce((s, x) => s + x.length, 0));
  { let k = 0; for (const x of idx) { index.set(x, k); k += x.length; } }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(pos32, 3));
  geo.setIndex(new THREE.BufferAttribute(index, 1));
  const bvh = new MeshBVH(geo);
  const ser = MeshBVH.serialize(bvh, { cloneBuffers: true }) as unknown as { version: number; roots: ArrayBuffer[]; index: Uint32Array };
  console.log(`треугольников ${index.length / 3}, вершин ${verts}, пол ${floorW}×${floorH}, подготовка ${((Date.now() - t0) / 1000).toFixed(1)} с`);
  const shared: Shared = {
    index: share(ser.index), pos: share(pos32), col: share(flat(cols)), roots: ser.roots.map((r) => share(new Uint32Array(r))),
    pts: share(P), nrm: share(N), out: new SharedArrayBuffer(total * 24), spp: share(S), version: ser.version,
  };
  {
    const size = new Map<string, number>();
    for (const [s2, g] of buildShell()) size.set(s2, g.attributes.position.count);
    console.log([...size].map(([a, b]) => `${a} ${b}`).join(", "));
  }
  const CH = 4000;
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.max(1, Math.floor(os.cpus().length / 2)) }, () => new Promise<void>((res, rej) => {
      const w = new Worker(fileURLToPath(import.meta.url), { workerData: shared, execArgv: ["--import", "tsx"] });
      const give = () => {
        if (next >= total) return void w.terminate().then(() => res());
        const from = next;
        next = Math.min(total, next + CH);
        if (Math.floor(from / total * 10) !== Math.floor(next / total * 10)) console.log(`${Math.round((next / total) * 100)}%  ${((Date.now() - t0) / 1000).toFixed(0)} с`);
        w.postMessage({ kind: "points", from, to: next } satisfies Job);
      };
      w.on("message", give);
      w.on("error", rej);
      give();
    })),
  );
  const out = new Float32Array(shared.out);
  const enc = (v: number) => Math.round(255 * Math.min(1, Math.max(0, v / SCALE)) ** (1 / 2.2));

  const tw = 2048, th = Math.ceil(verts / tw);
  for (const [layer, shift] of [["a", 0], ["b", 3]] as const) {
    // Вершины
    const vb = Buffer.alloc(tw * th * 3);
    for (let i = 0; i < verts; i++) for (let c = 0; c < 3; c++) vb[i * 3 + c] = enc(out[i * 6 + shift + c]);
    await sharp(vb, { raw: { width: tw, height: th, channels: 3 } }).webp({ lossless: true, nearLossless: true, quality: 60, effort: 5 }).toFile(path.join(OUT, `verts-${layer}.webp`));

    // Пол: сглаживание шума с сохранением кромок теней
    const src = new Float32Array(floorN * 3), den = new Float32Array(floorN * 3), K = 2;
    for (let i = 0; i < floorN; i++) for (let c = 0; c < 3; c++) src[i * 3 + c] = Math.min(SCALE, out[(verts + i) * 6 + shift + c]);
    for (let y = 0; y < floorH; y++) for (let x = 0; x < floorW; x++) {
      const i = (y * floorW + x) * 3, L = src[i] + src[i + 1] + src[i + 2];
      let w = 0, r = 0, gg = 0, bb = 0;
      for (let dy = -K; dy <= K; dy++) for (let dx = -K; dx <= K; dx++) {
        const xx = x + dx, yy = y + dy;
        if (xx < 0 || yy < 0 || xx >= floorW || yy >= floorH) continue;
        const j = (yy * floorW + xx) * 3, dl = src[j] + src[j + 1] + src[j + 2] - L;
        const k = Math.exp(-(dx * dx + dy * dy) / 4 - (dl * dl) / (0.02 + 0.1 * L * L));
        w += k; r += src[j] * k; gg += src[j + 1] * k; bb += src[j + 2] * k;
      }
      den[i] = r / w; den[i + 1] = gg / w; den[i + 2] = bb / w;
    }
    const fb = Buffer.alloc(floorN * 3);
    for (let i = 0; i < floorN * 3; i++) fb[i] = enc(den[i]);
    await sharp(fb, { raw: { width: floorW, height: floorH, channels: 3 } }).webp({ quality: 90, effort: 5 }).toFile(path.join(OUT, `floor-${layer}.webp`));
  }
  fs.writeFileSync(path.join(OUT, "light.json"), JSON.stringify({ verts, width: tw, scale: SCALE, version: Date.now(), shell: shellMap, models: modelMap }));
  console.log(`готово за ${((Date.now() - t0) / 1000).toFixed(0)} с`, fs.readdirSync(OUT).map((f) => `${f} ${Math.round(fs.statSync(path.join(OUT, f)).size / 1024)} КБ`).join(", "));
  process.exit(0);
}
