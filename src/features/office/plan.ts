// План этажа: чистые данные. Их читают сцена в браузере и расчёт света (tools/bake.ts).
// Зал круглый: рабочие места стоят дугой на подиуме, все лицом к центру и к зрителю.

export type V3 = [number, number, number];
export interface Item { model: string; p: V3; r: number; s: number }
/** Прямоугольный светильник: центр, половины сторон, нормаль. bay — номер места слева направо, −1 — общий свет. */
export interface Lamp { c: V3; u: V3; v: V3; n: V3; color: V3; bay: number }

export const BAYS = 9, STEP = (24 * Math.PI) / 180, HALF = (BAYS * STEP) / 2;
export const R = 9.1, EDGE = 5.75, RISE = 0.32, H = 2.9, DESK_H = 0.735, SLAB = 10.1;
export const GROUND = { w: 26, d: 26 };
export const TABLE = { r: 1.55, y: 0.82 };
/** Радиусы: где стул, стол и экран внутри места. */
export const AT = { chair: 7.62, desk: 6.88, wall: 8.93 };
export const WALL_SCREEN = { arc: 2.86, h: 1.5, y: RISE + 1.76 };
/** Высота подвеса над столом и кольца над общим столом. */
export const PENDANT = 2.82, RING = 2.2;
export const MONITOR = { x: 0.5, back: 0.1, y: RISE + DESK_H + 0.3, turn: Math.PI - 0.42, w: 0.6, h: 0.335 };

export const rot = (x: number, z: number, r: number): [number, number] => [x * Math.cos(r) + z * Math.sin(r), -x * Math.sin(r) + z * Math.cos(r)];
/** Точка по углу: 0 — дальняя от зрителя, по часовой стрелке. Смотрящий в центр повёрнут на −угол. */
export const polar = (r: number, a: number): [number, number] => [r * Math.sin(a), -r * Math.cos(a)];
/** Местные координаты места: x вправо от зрителя, z к центру зала; d — расстояние от центра. */
export const local = (a: number, d: number, x: number): [number, number] => {
  const [px, pz] = polar(d, a), [dx, dz] = rot(x, 0, -a);
  return [px + dx, pz + dz];
};

export interface Seat { seat: number; bay: number; a: number; r: number }
// сначала заселяется середина: руководитель оказывается в центре кадра
const ORDER = [4, 3, 5, 2, 6, 1, 7, 0, 8];
export const SEATS: Seat[] = ORDER.map((bay, seat) => ({ seat, bay, a: (bay - (BAYS - 1) / 2) * STEP, r: -(bay - (BAYS - 1) / 2) * STEP }));
export const SEATS_PER_FLOOR = SEATS.length;

/** Где стоят те, у кого сейчас нет задачи: вокруг общего стола. */
export const SPOTS: { x: number; z: number; r: number; clip: "drink" | "talk" | "stand" }[] = [-0.95, 1.0, -1.75, 1.85].map((a, i) => {
  const [x, z] = polar(2.45 + (i % 2) * 0.12, a);
  return { x, z, r: -a + (i % 2 ? 0.25 : -0.25), clip: (["drink", "talk", "stand", "drink"] as const)[i] };
});

const BAR = { r: 6.2, from: 2.18, to: 2.66 };
export const SOFA = { r: 4.35, from: Math.PI - 0.62, to: Math.PI + 0.62 };
export { BAR };

export function makeItems(): Item[] {
  const out: Item[] = [];
  const put = (model: string, a: number, d: number, x: number, r = 0, y = 0, s = 1) => {
    const [px, pz] = local(a, d, x);
    out.push({ model, p: [px, y, pz], r: -a + r, s });
  };
  for (const o of SEATS) {
    const k = o.bay, side = k % 2 ? 1 : -1;
    put("desk_lamp_arm_01", o.a, AT.desk - 0.14, -0.72, Math.PI + 0.5, RISE + DESK_H, 0.6);
    if (k % 3 !== 1) put("potted_plant_04", o.a, AT.desk + 0.1, 0.84, k, RISE + DESK_H, 0.95);
    if (k % 2 === 0) put("binder_notebook", o.a, AT.desk + 0.1, -0.42, Math.PI + 0.12, RISE + DESK_H, 0.7);
    // у стены, на стыке мест: зелень и низкие тумбы через одно
    const joint = o.a + STEP / 2;
    if (k < BAYS - 1) {
      if (k % 2) put("potted_plant_01", joint, 7.15, 0, k * 1.4, RISE, 0.95);
      else put("pachira_aquatica_01", joint, 7.1, 0, k * 2.1, RISE + 0.38, 0.72);
    }
    if (k % 4 === 1) put("side_table_01", o.a, 8.35, side * 1.25, 0, RISE, 0.9);
  }
  // нижний уровень: кресла, столик, крупная зелень по краям
  const flat = (model: string, a: number, d: number, r = 0, y = 0, s = 1) => put(model, a, d, 0, r, y, s);
  flat("mid_century_lounge_chair", -2.0, 4.5, 0.1);
  flat("mid_century_lounge_chair", 2.0, 4.5, -0.1);
  flat("coffee_table_round_01", Math.PI, 3.15, 0, 0, 0.72);
  for (const s of [-1, 1]) {
    flat("pachira_aquatica_01", s * 2.02, 8.6, s, 0.42, 1.12);
    flat("pachira_aquatica_01", s * 1.42, 5.0, s * 2, 0.36, 0.78);
  }
  flat("potted_plant_02", BAR.to - 0.05, BAR.r, 0.4, 1.1, 0.7);
  return out;
}

const WARM: V3 = [1.0, 0.72, 0.42], NEUTRAL: V3 = [1.0, 0.87, 0.7], SCREEN: V3 = [0.58, 0.77, 1.0];
const mul = (c: V3, k: number): V3 => [c[0] * k, c[1] * k, c[2] * k];
export function makeLamps(): Lamp[] {
  const out: Lamp[] = [];
  const lamp = (a: number, d: number, y: number, hw: number, hd: number, n: V3, color: V3, bay: number) => {
    const [x, z] = polar(d, a), [ux, uz] = rot(hw, 0, -a), [vx, vz] = rot(0, hd, -a);
    out.push({ c: [x, y, z], u: [ux, 0, uz], v: [vx, 0, vz], n, color, bay });
  };
  for (const o of SEATS) {
    // подвес над столом, лента вдоль верха стены, экран
    lamp(o.a, AT.desk, RISE + PENDANT, 0.62, 0.03, [0, -1, 0], mul(NEUTRAL, 125), o.bay);
    for (const da of [-STEP / 4, STEP / 4]) lamp(o.a + da, R - 0.22, RISE + H - 0.16, 0.88, 0.03, [0, -1, 0], mul(WARM, 34), o.bay);
    const [x, z] = polar(AT.wall - 0.06, o.a), [ux, uz] = rot(WALL_SCREEN.arc / 2, 0, -o.a), [nx, nz] = rot(0, 1, -o.a);
    out.push({ c: [x, WALL_SCREEN.y, z], u: [ux, 0, uz], v: [0, WALL_SCREEN.h / 2, 0], n: [nx, 0, nz], color: mul(SCREEN, 0.8), bay: o.bay });
    // свет под ступенью подиума
    for (const da of [-STEP / 4, STEP / 4]) lamp(o.a + da, EDGE - 0.04, RISE - 0.07, EDGE * STEP * 0.24, 0.012, [0, -1, 0], mul(WARM, 26), o.bay);
  }
  // общий свет: кольцо над столом, сам стол, бар
  for (let i = 0; i < 12; i++) lamp((i / 12) * Math.PI * 2, 1.5, RING - 0.05, 0.37, 0.03, [0, -1, 0], mul(NEUTRAL, 26), -1);
  out.push({ c: [0, TABLE.y + 0.03, 0], u: [1.25, 0, 0], v: [0, 0, 1.25], n: [0, 1, 0], color: mul(SCREEN, 0.5), bay: -1 });
  for (const f of [0.2, 0.5, 0.8]) lamp(BAR.from + (BAR.to - BAR.from) * f, BAR.r, 1.86, 0.07, 0.07, [0, -1, 0], mul(WARM, 75), -1);
  lamp(Math.PI - 0.32, 4.1, 2.3, 0.1, 0.1, [0, -1, 0], mul(WARM, 95), -1);
  lamp(Math.PI + 0.32, 4.1, 2.3, 0.1, 0.1, [0, -1, 0], mul(WARM, 95), -1);
  return out;
}
