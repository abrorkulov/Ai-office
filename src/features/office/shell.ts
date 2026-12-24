import * as THREE from "three";
import { mergeGeometries, mergeVertices } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { AT, BAR, DESK_H, EDGE, H, HALF, local, makeItems, MONITOR, polar, R, RING, RISE, rot, SEATS, SLAB, SOFA, STEP, TABLE, WALL_SCREEN } from "./plan";

// Стены и простая мебель строятся кодом. Без DOM: тот же модуль работает в расчёте света.
export const SURFACES = ["plaster", "frame", "oak", "walnut", "wool", "woolDark", "white", "metal", "black", "stone", "soil", "brass"] as const;
export type Surface = (typeof SURFACES)[number];
/** Средний цвет поверхности для отражённого света. */
export const ALBEDO: Record<Surface, [number, number, number]> = {
  plaster: [0.2, 0.2, 0.2], frame: [0.03, 0.03, 0.033], oak: [0.4, 0.27, 0.16], walnut: [0.22, 0.12, 0.065], wool: [0.42, 0.38, 0.33], woolDark: [0.2, 0.13, 0.08], white: [0.6, 0.59, 0.56], metal: [0.4, 0.4, 0.42], black: [0.02, 0.02, 0.023], stone: [0.14, 0.14, 0.14], soil: [0.05, 0.04, 0.03], brass: [0.5, 0.35, 0.16],
};
type Bucket = Record<Surface, THREE.BufferGeometry[]>;

/** RoundedBoxGeometry не делит вершины между гранями; склейка уменьшает её в несколько раз. */
function rounded(w: number, h: number, d: number, seg: number, rad: number) {
  const g: THREE.BufferGeometry = new RoundedBoxGeometry(w, h, d, seg, rad);
  g.deleteAttribute("uv");
  return mergeVertices(g, 1e-4);
}

/** Развёртка по мировым координатам: текстура одного масштаба на всех предметах. */
function boxUv(g: THREE.BufferGeometry, scale = 1) {
  const p = g.attributes.position, n = g.attributes.normal, uv = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i++) {
    const ax = Math.abs(n.getX(i)), ay = Math.abs(n.getY(i)), az = Math.abs(n.getZ(i));
    const [u, v] = ay >= ax && ay >= az ? [p.getX(i), p.getZ(i)] : ax >= az ? [p.getZ(i), p.getY(i)] : [p.getX(i), p.getY(i)];
    uv[i * 2] = u * scale;
    uv[i * 2 + 1] = v * scale;
  }
  g.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
  return g;
}

/** Дуга с прямоугольным сечением: подиум, диван, стойка, стена. Радиусы r0 < r1, высоты y0 < y1, углы по часовой стрелке. */
function arcBlock(r0: number, r1: number, y0: number, y1: number, a0: number, a1: number, step = 0.3, bevel = 0) {
  const n = Math.max(2, Math.ceil(((a1 - a0) * r1) / step));
  // контур сечения с фаской по верхним рёбрам
  const b = Math.min(bevel, (r1 - r0) / 3, (y1 - y0) / 2);
  const path: [number, number][] = b ? [[r0, y0], [r0, y1 - b], [r0 + b * 0.3, y1 - b * 0.3], [r0 + b, y1], [r1 - b, y1], [r1 - b * 0.3, y1 - b * 0.3], [r1, y1 - b], [r1, y0]] : [[r0, y0], [r0, y1], [r1, y1], [r1, y0]];
  const parts: THREE.BufferGeometry[] = [];
  for (let k = 0; k < path.length; k++) {
    const [ra, ya] = path[k], [rb, yb] = path[(k + 1) % path.length];
    const m = Math.max(1, Math.ceil(Math.hypot(rb - ra, yb - ya) / step));
    const g = new THREE.PlaneGeometry(1, 1, n, m), p = g.attributes.position;
    for (let j = 0; j <= m; j++) for (let i = 0; i <= n; i++) {
      const r = ra + ((rb - ra) * j) / m, y = ya + ((yb - ya) * j) / m, [x, z] = polar(r, a0 + ((a1 - a0) * i) / n);
      p.setXYZ(j * (n + 1) + i, x, y, z);
    }
    parts.push(g);
  }
  for (const [a, flip] of [[a0, 1], [a1, -1]] as const) {
    const shape = new THREE.ShapeGeometry(new THREE.Shape(path.map(([r, y]) => new THREE.Vector2(r, y)))), p = shape.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const [x, z] = polar(p.getX(i), a);
      p.setXYZ(i, x, p.getY(i), z);
    }
    if (flip < 0) shape.index!.array.reverse();
    parts.push(shape);
  }
  const g = mergeGeometries(parts.map((q) => { q.deleteAttribute("normal"); return q; }))!;
  g.computeVertexNormals();
  // обход мог получиться вывернутым: разворачиваем, если верх смотрит вниз
  const nn = g.attributes.normal, pp = g.attributes.position;
  let up = 0;
  for (let i = 0; i < nn.count; i++) if (pp.getY(i) > y1 - 1e-4) up += nn.getY(i);
  if (up < 0) { g.index!.array.reverse(); g.computeVertexNormals(); }
  return g;
}

export function buildShell(): Map<Surface, THREE.BufferGeometry> {
  const b = Object.fromEntries(SURFACES.map((s) => [s, []])) as unknown as Bucket;
  const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), UP = new THREE.Vector3(0, 1, 0);
  const put = (s: Surface, g: THREE.BufferGeometry, x: number, y: number, z: number, r = 0) => {
    boxUv(g);
    g.applyMatrix4(M.compose(new THREE.Vector3(x, y, z), Q.setFromAxisAngle(UP, r), new THREE.Vector3(1, 1, 1)));
    b[s].push(g);
  };
  // мелкая сетка: свет считается в вершинах
  const box = (s: Surface, w: number, h: number, d: number, x: number, y: number, z: number, r = 0, step = 0.5) =>
    put(s, new THREE.BoxGeometry(w, h, d, Math.max(1, Math.ceil(w / step)), Math.max(1, Math.ceil(h / step)), Math.max(1, Math.ceil(d / step))), x, y, z, r);
  const soft = (s: Surface, w: number, h: number, d: number, rad: number, x: number, y: number, z: number, r = 0, seg = 3) => put(s, rounded(w, h, d, seg, rad), x, y, z, r);
  const tube = (s: Surface, rad: number, h: number, x: number, y: number, z: number, seg = 14, rad2 = rad) => put(s, new THREE.CylinderGeometry(rad2, rad, h, seg), x, y, z);
  const arc = (s: Surface, ...a: Parameters<typeof arcBlock>) => { const g = arcBlock(...a); boxUv(g); b[s].push(g); };

  // ── Основание: плита, как у архитектурного макета, и подиум дугой ──
  put("black", new THREE.CylinderGeometry(SLAB, SLAB - 0.25, 0.4, 144, 1, false), 0, -0.205, 0);
  arc("brass", SLAB - 0.09, SLAB - 0.05, -0.01, 0.012, 0, Math.PI * 2, 0.4);
  // лицевая грань ступени и торцы; верх подиума рисует пол
  arc("walnut", EDGE - 0.02, EDGE + 0.05, 0.06, RISE + 0.004, -HALF, HALF, 0.12);
  for (const e of [-1, 1]) arc("walnut", EDGE, R, 0, RISE + 0.002, e > 0 ? HALF : -HALF - 0.012, e > 0 ? HALF + 0.012 : -HALF, 0.2);
  // вторая ступенька у каждого места
  for (const o of SEATS) arc("oak", EDGE - 0.36, EDGE - 0.02, 0, RISE / 2, o.a - 0.13, o.a + 0.13, 0.2, 0.012);

  // ── Стена: тёмная подложка и частые деревянные рейки ──
  arc("black", R, R + 0.14, 0, RISE + H, -HALF, HALF, 0.22);
  arc("frame", R - 0.3, R + 0.16, RISE + H - 0.1, RISE + H, -HALF, HALF, 0.3);
  const slats = Math.round((HALF * 2 * R) / 0.085);
  for (let i = 0; i <= slats; i++) {
    const a = -HALF + (i / slats) * HALF * 2, [x, z] = polar(R - 0.022, a);
    // за экранами реек не видно
    const near = SEATS.some((o) => Math.abs(o.a - a) * R < WALL_SCREEN.arc / 2 - 0.08);
    const bay = Math.floor((a + HALF) / STEP);
    const wood: Surface = bay % 2 ? "walnut" : "oak";
    if (near) {
      const low = WALL_SCREEN.y - WALL_SCREEN.h / 2 - RISE, top = RISE + H - 0.1 - (WALL_SCREEN.y + WALL_SCREEN.h / 2);
      box(wood, 0.045, low, 0.045, x, RISE + low / 2, z, -a, 0.2);
      box(wood, 0.045, top, 0.045, x, RISE + H - 0.1 - top / 2, z, -a, 0.2);
    } else box(wood, 0.045, H - 0.1, 0.045, x, RISE + (H - 0.1) / 2, z, -a, 0.24);
  }
  // пилоны между местами
  for (let i = 0; i <= SEATS.length; i++) {
    const a = -HALF + i * STEP;
    arc("walnut", 7.95, R - 0.04, RISE, RISE + 1.9, a - 0.006, a + 0.006, 0.14);
    arc("brass", 7.925, 7.95, RISE, RISE + 1.905, a - 0.006, a + 0.006, 0.3);
  }

  // ── Рабочие места ──
  for (const o of SEATS) {
    const wood: Surface = o.bay % 2 ? "oak" : "walnut";
    const at = (d: number, x: number, y: number): [number, number, number] => { const [px, pz] = local(o.a, d, x); return [px, RISE + y, pz]; };
    soft(wood, 2.0, 0.036, 0.86, 0.012, ...at(AT.desk, 0, DESK_H - 0.018), o.r, 2);
    box("black", 1.7, 0.36, 0.02, ...at(AT.desk - 0.36, 0, DESK_H - 0.24), o.r, 0.3);
    for (const sx of [-0.86, 0.86]) {
      box("frame", 0.06, 0.04, 0.74, ...at(AT.desk, sx, 0.02), o.r, 0.4);
      box("frame", 0.07, DESK_H - 0.06, 0.05, ...at(AT.desk, sx, DESK_H / 2), o.r, 0.25);
    }
    // монитор повёрнут к сидящему и не закрывает лицо
    const turn = o.r + MONITOR.turn, [bx, bz] = rot(0, -0.05, MONITOR.turn);
    soft("black", MONITOR.w + 0.03, MONITOR.h + 0.03, 0.02, 0.007, ...at(AT.desk - MONITOR.back, MONITOR.x, MONITOR.y - RISE), turn, 2);
    box("metal", 0.045, 0.28, 0.02, ...at(AT.desk - MONITOR.back - bz, MONITOR.x + bx, DESK_H + 0.14), turn, 0.15);
    soft("metal", 0.22, 0.012, 0.17, 0.005, ...at(AT.desk - MONITOR.back - bz, MONITOR.x + bx, DESK_H + 0.006), turn, 2);
    soft("black", 0.42, 0.014, 0.125, 0.005, ...at(AT.desk + 0.2, 0, DESK_H + 0.008), o.r, 2);
    soft("black", 0.055, 0.026, 0.1, 0.012, ...at(AT.desk + 0.2, -0.32, DESK_H + 0.013), o.r, 2);
    tube("white", 0.036, 0.09, ...at(AT.desk + 0.12, -0.56, DESK_H + 0.045), 18, 0.041);
    const [cx, cz] = polar(AT.chair, o.a);
    taskChair(cx, cz, o.r + (o.bay % 2 ? 0.06 : -0.05), RISE);
    // корпус изогнутого экрана
    const half = WALL_SCREEN.arc / 2 / AT.wall + 0.004;
    arc("black", AT.wall + 0.005, AT.wall + 0.06, WALL_SCREEN.y - WALL_SCREEN.h / 2 - 0.03, WALL_SCREEN.y + WALL_SCREEN.h / 2 + 0.03, o.a - half, o.a + half, 0.4);
    // подвес над столом
    // светильник убран под верх стены: на кронштейне он перечёркивал экран
    box("black", 1.34, 0.035, 0.07, ...at(R - 0.1, 0, H - 0.03), o.r, 0.3);
    box("black", 0.03, 0.03, 0.1, ...at(R - 0.1, 0, H - 0.05), o.r, 0.4);
  }

  // ── Общий стол: каменная чаша, экран сверху рисует сцена ──
  put("stone", new THREE.CylinderGeometry(TABLE.r, TABLE.r * 0.42, 0.34, 96, 3, true), 0, TABLE.y - 0.17, 0);
  put("stone", new THREE.CylinderGeometry(TABLE.r * 0.42, TABLE.r * 0.5, TABLE.y - 0.34, 72, 3, true), 0, (TABLE.y - 0.34) / 2, 0);
  put("brass", new THREE.TorusGeometry(TABLE.r - 0.01, 0.018, 8, 120).rotateX(Math.PI / 2), 0, TABLE.y, 0);
  put("black", new THREE.CircleGeometry(TABLE.r - 0.02, 72).rotateX(-Math.PI / 2), 0, TABLE.y - 0.004, 0);
  // кольцо-светильник над столом
  arc("black", 1.44, 1.56, RING, RING + 0.05, 0, Math.PI * 2, 0.2);

  // ── Диван дугой спиной к зрителю ──
  const sofa = (n: number) => {
    const { from, to, r } = SOFA, w = (to - from) / n;
    arc("woolDark", r - 0.45, r + 0.42, 0.12, 0.3, from, to, 0.2, 0.04);
    arc("woolDark", r + 0.22, r + 0.42, 0.3, 0.74, from, to, 0.16, 0.07);
    for (let i = 0; i < n; i++) {
      arc("woolDark", r - 0.46, r + 0.2, 0.31, 0.46, from + w * i + 0.004, from + w * (i + 1) - 0.004, 0.16, 0.05);
      arc("woolDark", r + 0.04, r + 0.21, 0.47, 0.78, from + w * i + 0.006, from + w * (i + 1) - 0.006, 0.16, 0.06);
    }
    for (let i = 0; i <= 4; i++) for (const d of [-0.36, 0.34]) { const [x, z] = polar(r + d, from + 0.04 + ((to - from - 0.08) * i) / 4); tube("brass", 0.016, 0.12, x, 0.06, z, 10); }
  };
  sofa(5);

  // ── Кофейная стойка ──
  arc("walnut", BAR.r - 0.3, BAR.r + 0.3, 0.05, 1.04, BAR.from, BAR.to, 0.18);
  arc("stone", BAR.r - 0.38, BAR.r + 0.36, 1.04, 1.09, BAR.from - 0.012, BAR.to + 0.012, 0.18, 0.012);
  {
    const a = BAR.from + 0.1, [x, z] = polar(BAR.r + 0.05, a);
    soft("metal", 0.44, 0.4, 0.36, 0.03, x, 1.29, z, -a, 3);
    soft("black", 0.38, 0.05, 0.3, 0.02, x, 1.12, z, -a, 2);
    for (let i = 0; i < 6; i++) { const [cx, cz] = polar(BAR.r + 0.12, a + 0.09 + i * 0.018); tube("white", 0.036, 0.09, cx, 1.135, cz, 16, 0.042); }
    // лампы на стойке: латунная ножка и чёрный плафон
    for (const f of [0.2, 0.5, 0.8]) {
      const [lx, lz] = polar(BAR.r, BAR.from + (BAR.to - BAR.from) * f), [px, pz] = polar(BAR.r + 0.2, BAR.from + (BAR.to - BAR.from) * f);
      tube("brass", 0.01, 0.9, px, 1.54, pz, 8);
      const [mx, mz] = [(lx + px) / 2, (lz + pz) / 2];
      box("brass", 0.016, 0.016, 0.21, mx, 1.99, mz, -(BAR.from + (BAR.to - BAR.from) * f), 0.3);
      put("black", new THREE.CylinderGeometry(0.03, 0.12, 0.14, 28, 1, true), lx, 1.92, lz);
      put("black", new THREE.CylinderGeometry(0.12, 0.03, 0.14, 28, 1, true).scale(0.97, -1, 0.97), lx, 1.92, lz);
      tube("brass", 0.08, 0.012, px, 1.096, pz, 24);
    }
    for (const f of [0.38, 0.62, 0.86]) {
      const [sx, sz] = polar(BAR.r - 0.8, BAR.from + (BAR.to - BAR.from) * f);
      tube("walnut", 0.18, 0.05, sx, 0.7, sz, 28);
      tube("frame", 0.018, 0.66, sx, 0.35, sz, 10);
      tube("frame", 0.19, 0.012, sx, 0.008, sz, 28);
      put("brass", new THREE.TorusGeometry(0.13, 0.008, 6, 28).rotateX(Math.PI / 2), sx, 0.24, sz);
    }
  }

  // ── Кадки ──
  for (const i of makeItems()) if (i.model === "pachira_aquatica_01") {
    const [x, y, z] = i.p, ground = y > 0.6 ? RISE : 0, h = y - ground + 0.03, rad = i.s > 1 ? 0.52 : i.s > 0.75 ? 0.36 : 0.3;
    put("stone", new THREE.CylinderGeometry(rad, rad * 0.86, h, 40, 3, true), x, ground + h / 2, z);
    put("stone", new THREE.TorusGeometry(rad - 0.012, 0.014, 8, 40).rotateX(Math.PI / 2), x, ground + h, z);
    put("soil", new THREE.CircleGeometry(rad - 0.01, 32).rotateX(-Math.PI / 2), x, ground + h - 0.03, z);
  }

  function taskChair(x: number, z: number, r: number, y0: number) {
    const at = (lx: number, lz: number): [number, number] => {
      const [a, c] = rot(lx, lz, r);
      return [x + a, z + c];
    };
    soft("woolDark", 0.5, 0.08, 0.48, 0.035, ...xz(at(0, 0.0), y0 + 0.455), r, 4);
    // спинка чуть изогнута
    const g = rounded(0.46, 0.56, 0.06, 3, 0.028);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) p.setZ(i, p.getZ(i) + p.getX(i) ** 2 * 0.55 - p.getY(i) * 0.16);
    g.computeVertexNormals();
    put("woolDark", g, ...xz(at(0, -0.25), y0 + 0.8), r);
    box("metal", 0.06, 0.3, 0.02, ...xz(at(0, -0.27), y0 + 0.52), r, 0.3);
    tube("metal", 0.03, 0.34, x, y0 + 0.26, z);
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2 + r;
      box("metal", 0.3, 0.028, 0.045, x + Math.cos(a) * 0.15, y0 + 0.085, z - Math.sin(a) * 0.15, a, 0.3);
      put("black", new THREE.SphereGeometry(0.03, 10, 8), x + Math.cos(a) * 0.29, y0 + 0.035, z - Math.sin(a) * 0.29);
    }
  }
  function xz([x, z]: [number, number], y: number): [number, number, number] {
    return [x, y, z];
  }

  const out = new Map<Surface, THREE.BufferGeometry>();
  for (const s of SURFACES) if (b[s].length) out.set(s, mergeGeometries(b[s].map((g) => (g.index ? g : withIndex(g))))!);
  return out;
}
const withIndex = (g: THREE.BufferGeometry) => {
  g.setIndex(Array.from({ length: g.attributes.position.count }, (_, i) => i));
  return g;
};

