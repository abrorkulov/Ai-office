"use client";

import { useMemo } from "react";
import { useFrame } from "@react-three/fiber";
import { useGLTF, useTexture } from "@react-three/drei";
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { bakeFloor, bakeVertices, POWER, type Baked } from "./light";
import { EDGE, HALF, makeItems, makeLamps, PENDANT, polar, R, RISE, SEATS, SLAB, TABLE } from "./plan";
import { buildShell, type Surface } from "./shell";

const T = "/office/tex/";
export const BG = "#120c0a";

function useSurfaces() {
  const list = useTexture([`${T}oak_veneer_01.webp`, `${T}poly_wool_herringbone.webp`, `${T}poly_wool_herringbone_n.webp`, `${T}white_plaster_02_n.webp`, `${T}brushed_concrete_04.webp`, `${T}herringbone_parquet.webp`]);
  return useMemo(() => {
    const [oak, wool, woolN, plasterN, concrete, parquet] = list.map((t, i) => {
      const c = t.clone();
      c.wrapS = c.wrapT = THREE.RepeatWrapping;
      c.anisotropy = 8;
      if (i !== 2 && i !== 3) c.colorSpace = THREE.SRGBColorSpace;
      return c;
    });
    for (const t of [wool, woolN]) t.repeat.set(3.5, 3.5);
    plasterN.repeat.set(0.6, 0.6);
    concrete.repeat.set(0.42, 0.42);
    parquet.repeat.set(1 / 2, 1 / 2);
    return { oak, wool, woolN, plasterN, concrete, parquet };
  }, [list]);
}
/** Кольцо или сектор пола с развёрткой по мировым координатам. */
function sector(r0: number, r1: number, a0: number, a1: number) {
  const g = new THREE.RingGeometry(r0, r1, 128, 1, Math.PI / 2 - a1, a1 - a0).rotateX(-Math.PI / 2);
  const p = g.attributes.position, uv = g.attributes.uv;
  for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i), p.getZ(i));
  return g;
}

/** Стены, мебель и пол: всё неподвижное, свет посчитан заранее. */
export function Hall({ light }: { light: Baked }) {
  const tex = useSurfaces();
  const parts = useMemo(() => {
    const std = (p: THREE.MeshStandardMaterialParameters) => new THREE.MeshStandardMaterial({ envMapIntensity: 0.7, ...p });
    const mats: Record<Surface, THREE.MeshStandardMaterial> = {
      plaster: std({ color: "#6f7274", roughness: 0.95, normalMap: tex.plasterN }),
      frame: std({ color: "#1b1c1f", roughness: 0.45, metalness: 0.5 }),
      oak: std({ map: tex.oak, color: "#e9d3b8", roughness: 0.5 }),
      walnut: std({ map: tex.oak, color: "#a5714d", roughness: 0.45 }),
      wool: std({ map: tex.wool, color: "#cfc7ba", roughness: 1, normalMap: tex.woolN }),
      woolDark: std({ map: tex.wool, color: "#a9886a", roughness: 1, normalMap: tex.woolN }),
      white: std({ color: "#f4f3f0", roughness: 0.5 }),
      metal: std({ color: "#b9bcc0", roughness: 0.28, metalness: 0.95 }),
      black: std({ color: "#17181b", roughness: 0.4 }),
      stone: std({ map: tex.concrete, color: "#77797c", roughness: 0.55 }),
      soil: std({ color: "#3a2c22", roughness: 1 }),
      brass: std({ color: "#c89b5a", roughness: 0.3, metalness: 0.9 }),
    };
    const out: THREE.Object3D[] = [...buildShell()].map(([s, g]) => {
      const [offset, count] = light.info.shell[s] ?? [0, 0];
      if (count !== g.attributes.position.count) console.warn("Карта света устарела:", s);
      const m = new THREE.Mesh(g, bakeVertices(mats[s], light, offset, 0));
      m.matrixAutoUpdate = false;
      return m;
    });
    const stone = bakeFloor(std({ map: tex.concrete, color: "#8a8c90", roughness: 0.32, envMapIntensity: 0.9 }), light);
    const wood = bakeFloor(std({ map: tex.parquet, color: "#d6b99a", roughness: 0.42, envMapIntensity: 0.6 }), light);
    const low = new THREE.Mesh(sector(0, SLAB - 0.05, -Math.PI, Math.PI), stone), high = new THREE.Mesh(sector(EDGE + 0.05, R, -HALF, HALF), wood);
    high.position.y = RISE;
    out.push(low, high);
    return out;
  }, [light, tex]);
  return (
    <>
      {parts.map((m) => <primitive key={m.uuid} object={m} />)}
      <Furniture light={light} />
      <Lamps />
      <Ground />
    </>
  );
}

const ITEMS = makeItems(), MODELS = [...new Set(ITEMS.map((i) => i.model))].sort();
function Furniture({ light }: { light: Baked }) {
  const gltfs = useGLTF(MODELS.map((m) => `/office/furniture/${m}.glb`));
  const meshes = useMemo(() => {
    const out: THREE.InstancedMesh[] = [];
    gltfs.forEach((gltf, gi) => {
      const model = MODELS[gi], list = ITEMS.filter((i) => i.model === model);
      gltf.scene.updateMatrixWorld(true);
      gltf.scene.traverse((n) => {
        if (!(n instanceof THREE.Mesh)) return;
        type Ref = { nodes?: number; primitives?: number } | undefined;
        const a = gltf.parser.associations.get(n) as Ref, owner = a?.nodes !== undefined ? a : (gltf.parser.associations.get(n.parent!) as Ref);
        const key = `${model}/${owner?.nodes ?? 0}/${a?.primitives ?? 0}`, at = light.info.models[key];
        if (!at || at[1] !== n.geometry.attributes.position.count) console.warn("Карта света устарела:", key);
        const src = n.material as THREE.MeshStandardMaterial, mat = bakeVertices(src.clone(), light, at?.[0] ?? 0, at?.[1] ?? 0);
        mat.envMapIntensity = 0.6;
        if (src.transparent || src.alphaTest > 0) { mat.transparent = false; mat.alphaTest = 0.45; mat.side = THREE.DoubleSide; }
        const m = new THREE.InstancedMesh(n.geometry, mat, list.length), M = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0);
        list.forEach((it, i) => m.setMatrixAt(i, M.compose(new THREE.Vector3(...it.p), q.setFromAxisAngle(up, it.r), new THREE.Vector3(it.s, it.s, it.s)).multiply(n.matrixWorld)));
        m.frustumCulled = false;
        out.push(m);
      });
    });
    return out;
  }, [gltfs, light]);
  return meshes.map((m) => <primitive key={m.uuid} object={m} />);
}

/** Сами светильники: тонкие яркие полосы, сила у каждого места своя. */
function Lamps() {
  const mesh = useMemo(() => {
    const parts = makeLamps().filter((l) => l.n[1] < 0 && !(l.bay < 0 && l.c[1] > 2.25) && l.c[1] !== RISE + PENDANT).map((l) => {
      const w = Math.hypot(l.u[0], l.u[2]) * 2, d = Math.hypot(l.v[0], l.v[2]) * 2;
      const g = new THREE.BoxGeometry(w, 0.016, d).rotateY(-Math.atan2(l.u[2], l.u[0])).translate(l.c[0], l.c[1], l.c[2]);
      const n = g.attributes.position.count, a = new Float32Array(n * 4), max = Math.max(...l.color), k = w * d < 0.02 ? 1.1 : 2.4;
      for (let i = 0; i < n; i++) a.set([(l.color[0] / max) * k, (l.color[1] / max) * k, (l.color[2] / max) * k, l.bay], i * 4);
      g.setAttribute("lamp", new THREE.BufferAttribute(a, 4));
      return g;
    });
    const mat = new THREE.ShaderMaterial({
      uniforms: { power: POWER },
      vertexShader: `attribute vec4 lamp; uniform float power[${SEATS.length}]; varying vec3 c; void main() { c = lamp.rgb * ( lamp.a < 0.0 ? 1.0 : 0.04 + power[ int( lamp.a + 0.5 ) ] ); gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 ); }`,
      fragmentShader: "varying vec3 c; void main() { gl_FragColor = vec4( c, 1.0 ); }",
    });
    return new THREE.Mesh(mergeGeometries(parts)!, mat);
  }, []);
  return <primitive object={mesh} />;
}

/** Тёмная поверхность вокруг макета: у плиты на неё падает немного света, дальше она уходит в фон. */
function Ground() {
  const mat = useMemo(() => new THREE.ShaderMaterial({
    uniforms: { bg: { value: new THREE.Color(BG) } },
    vertexShader: "varying vec2 p; void main() { p = position.xz; gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 ); }",
    fragmentShader: `uniform vec3 bg; varying vec2 p; void main() { float r = length( p ); float near = smoothstep( ${(SLAB + 7).toFixed(1)}, ${(SLAB - 1).toFixed(1)}, r ); gl_FragColor = vec4( bg * ( 1.0 + near * 1.3 * smoothstep( ${(SLAB - 0.3).toFixed(1)}, ${(SLAB + 1.4).toFixed(1)}, r ) ), 1.0 ); }`,
  }), []);
  const g = useMemo(() => new THREE.CircleGeometry(60, 96).rotateX(-Math.PI / 2), []);
  return <mesh geometry={g} material={mat} position-y={-0.41} />;
}

/** Линии от общего стола к местам. Пока сотрудник работает, по его линии идут импульсы: видно, куда ушли задачи. */
export function Flow({ colors, still }: { colors: { color: string; speed: number }[]; still: boolean }) {
  const { mesh, tint, speed } = useMemo(() => {
    const parts = SEATS.map((o, i) => {
      const from = TABLE.r + 0.32, to = EDGE - 0.4, n = 48, g = new THREE.PlaneGeometry(1, 1, n, 1), p = g.attributes.position, line = new Float32Array(p.count * 3);
      for (let k = 0; k < p.count; k++) {
        const u = p.getX(k) + 0.5, side = p.getY(k), d = from + (to - from) * u, [x, z] = polar(d, o.a), w = 0.13;
        p.setXYZ(k, x + Math.cos(o.a) * side * w, 0.007, z + Math.sin(o.a) * side * w);
        line.set([u * (to - from), side * 2, i], k * 3);
      }
      g.setAttribute("line", new THREE.BufferAttribute(line, 3));
      return g;
    });
    const tint = { value: SEATS.map(() => new THREE.Color("#222")) }, speed = { value: new Float32Array(SEATS.length) };
    const mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide,
      uniforms: { time: { value: 0 }, tint, speed },
      vertexShader: "attribute vec3 line; varying vec3 l; void main() { l = line; gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 ); }",
      fragmentShader: `uniform float time; uniform vec3 tint[${SEATS.length}]; uniform float speed[${SEATS.length}]; varying vec3 l;
        void main() {
          int i = int( l.z + 0.5 ); float s = speed[ i ], edge = 1.0 - smoothstep( 0.35, 1.0, abs( l.y ) ), core = 1.0 - smoothstep( 0.1, 0.3, abs( l.y ) );
          float k = fract( l.x / 1.9 - time * abs( s ) * sign( s ) + float( i ) * 0.37 ), head = s < 0.0 ? 1.0 - k : k;
          float pulse = s == 0.0 ? 0.0 : pow( head, 7.0 );
          gl_FragColor = vec4( tint[ i ] * ( 0.5 + pulse * 4.5 ), core * ( s == 0.0 ? 0.4 : 0.8 ) + edge * pulse * 0.8 );
        }`,
    });
    const mesh = new THREE.Mesh(mergeGeometries(parts)!, mat);
    mesh.renderOrder = 2;
    return { mesh, tint, speed };
  }, []);
  const want = useMemo(() => colors.map((c) => new THREE.Color(c.color)), [colors]);
  useFrame((_, dt) => {
    const k = 1 - Math.exp(-dt * 4);
    want.forEach((c, i) => { tint.value[i].lerp(c, k); speed.value[i] = still ? 0 : colors[i].speed; });
    (mesh.material as THREE.ShaderMaterial).uniforms.time.value += Math.min(dt, 0.1);
  });
  return <primitive object={mesh} />;
}
