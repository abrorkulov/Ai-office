import * as THREE from "three";
import { BAYS, GROUND, STEP } from "./plan";

// Рассчитанный заранее вечерний свет. Слой a — общий, слой b — рабочие места: его силу задаёт POWER по местам.

interface Info { verts: number; width: number; scale: number; version: number; shell: Record<string, [number, number]>; models: Record<string, [number, number]> }
export interface Baked { info: Info; verts: [THREE.Texture, THREE.Texture]; floor: [THREE.Texture, THREE.Texture] }

/** Насколько освещено каждое место: 0 — темно, 1 — человек работает. Один массив на все материалы. */
export const POWER = { value: new Float32Array(BAYS).fill(0.1) };

const load = (url: string, filter: THREE.MagnificationTextureFilter) =>
  new Promise<THREE.Texture>((res, rej) => {
    new THREE.ImageBitmapLoader().setOptions({ colorSpaceConversion: "none", premultiplyAlpha: "none" }).load(url, (img) => {
      const t = new THREE.Texture(img);
      t.flipY = false;
      t.colorSpace = THREE.NoColorSpace;
      t.generateMipmaps = false;
      t.minFilter = t.magFilter = filter;
      t.needsUpdate = true;
      res(t);
    }, undefined, rej);
  });

let once: Promise<Baked> | null = null;
export const baked = () =>
  (once ??= (async () => {
    const r = await fetch("/office/light/light.json", { cache: "no-cache" });
    if (!r.ok) throw new Error("Нет карты света");
    const info = (await r.json()) as Info;
    const at = (n: string) => `/office/light/${n}.webp?v=${info.version}`;
    const [va, vb, fa, fb] = await Promise.all([load(at("verts-a"), THREE.NearestFilter), load(at("verts-b"), THREE.NearestFilter), load(at("floor-a"), THREE.LinearFilter), load(at("floor-b"), THREE.LinearFilter)]);
    return { info, verts: [va, vb], floor: [fa, fb] } satisfies Baked;
  })().catch((e) => {
    once = null;
    throw e;
  }));

/** Сила света в точке зала: у стены граница между местами резкая, к центру свет соседей смешивается. */
const BAY = `
uniform float power[${BAYS}];
float bayPower( vec2 p ) {
  float f = clamp( atan( p.x, -p.y ) / ${STEP.toFixed(5)} + ${((BAYS - 1) / 2).toFixed(1)}, 0.0, ${(BAYS - 1).toFixed(1)} );
  float w = mix( 0.5, 0.14, smoothstep( 1.5, 7.0, length( p ) ) );
  int i = int( floor( f ) );
  return mix( power[ i ], power[ min( i + 1, ${BAYS - 1} ) ], smoothstep( 0.5 - w, 0.5 + w, fract( f ) ) );
}`;
const WORLD = `vec4 bw = vec4( transformed, 1.0 );
#ifdef USE_INSTANCING
  bw = instanceMatrix * bw;
#endif
bw = modelMatrix * bw;`;
const DIRECT_OFF = THREE.ShaderChunk.lights_fragment_begin.replace("( NUM_DIR_LIGHTS > 0 ) && defined( RE_Direct )", "0");
// рассчитанный свет заменяет рассеянный; отражения остаются и гаснут в темноте
const MAPS = `${THREE.ShaderChunk.lights_fragment_maps.replace("iblIrradiance += getIBLIrradiance( geometryNormal );", "")}
  irradiance += bakedLight * PI;
  radiance *= smoothstep( 0.0, 0.9, dot( bakedLight, vec3( 0.333 ) ) );
`;

/** Стены и мебель: свет берётся из текстуры по номеру вершины и экземпляра. */
export function bakeVertices<T extends THREE.Material>(mat: T, b: Baked, offset: number, stride: number): T {
  mat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, { power: POWER, bakeA: { value: b.verts[0] }, bakeB: { value: b.verts[1] }, bakeAt: { value: new THREE.Vector2(offset, stride) } });
    s.vertexShader = s.vertexShader
      .replace("#include <common>", `#include <common>\nuniform highp sampler2D bakeA;\nuniform highp sampler2D bakeB;\nuniform vec2 bakeAt;\nvarying vec3 vBake;${BAY}`)
      .replace("#include <begin_vertex>", `#include <begin_vertex>
        ${WORLD}
        int bi = int( bakeAt.x ) + gl_InstanceID * int( bakeAt.y ) + gl_VertexID;
        ivec2 bt = ivec2( bi % ${b.info.width}, bi / ${b.info.width} );
        vBake = ( pow( texelFetch( bakeA, bt, 0 ).rgb, vec3( 2.2 ) ) + pow( texelFetch( bakeB, bt, 0 ).rgb, vec3( 2.2 ) ) * bayPower( bw.xz ) ) * ${b.info.scale.toFixed(2)};`);
    s.fragmentShader = s.fragmentShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vBake;")
      .replace("#include <lights_fragment_begin>", DIRECT_OFF)
      .replace("#include <lights_fragment_maps>", `vec3 bakedLight = vBake;\n${MAPS}`);
  };
  mat.customProgramCacheKey = () => "office-v";
  return mat;
}

/** Пол: карта света по мировым координатам. */
export function bakeFloor<T extends THREE.Material>(mat: T, b: Baked): T {
  mat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, { power: POWER, bakeA: { value: b.floor[0] }, bakeB: { value: b.floor[1] } });
    s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nvarying vec2 vFloor;").replace("#include <begin_vertex>", `#include <begin_vertex>\n${WORLD}\nvFloor = bw.xz;`);
    s.fragmentShader = s.fragmentShader
      .replace("#include <common>", `#include <common>\nvarying vec2 vFloor;\nuniform sampler2D bakeA;\nuniform sampler2D bakeB;${BAY}`)
      .replace("#include <lights_fragment_begin>", DIRECT_OFF)
      .replace("#include <lights_fragment_maps>", `vec2 fu = vFloor / vec2( ${GROUND.w.toFixed(2)}, ${GROUND.d.toFixed(2)} ) + 0.5;
        vec3 bakedLight = ( pow( texture2D( bakeA, fu ).rgb, vec3( 2.2 ) ) + pow( texture2D( bakeB, fu ).rgb, vec3( 2.2 ) ) * bayPower( vFloor ) ) * ${b.info.scale.toFixed(2)};
        ${MAPS}`);
  };
  mat.customProgramCacheKey = () => "office-f";
  return mat;
}
