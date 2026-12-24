"use client";

import { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { useGLTF } from "@react-three/drei";
import * as THREE from "three";
import { clone } from "three/examples/jsm/utils/SkeletonUtils.js";
import { lookOf } from "./crew";
import { POWER } from "./light";
import { AT, polar, RISE, SEATS, SPOTS } from "./plan";
import type { Desk } from "./screens";

const url = (n: string) => `/office/people/${n}.glb`;
const MOTION = { f: url("motion-f"), m: url("motion-m") };

interface Place { x: number; y: number; z: number; r: number; clip: string; typing: boolean; bay: number }
/** Кто где: занятые за столом, свободные стоят у общего стола. */
export function placesOf(desks: Desk[]): (Place | null)[] {
  let spot = 0;
  return desks.map((d, i) => {
    if (!d.person || !lookOf(d.person.avatar) || d.person.status === "offline" || d.mode === "setup") return null;
    const o = SEATS[i];
    // руководитель остаётся на месте: он в центре кадра
    if ((d.mode === "idle" || d.person.status === "break") && i > 0 && spot < SPOTS.length) return { ...SPOTS[spot++], y: 0, typing: false, bay: -1 };
    const [x, z] = polar(AT.chair - 0.02, o.a);
    const busy = d.mode === "work", clip = busy ? (i % 4 === 3 ? "think" : "sit") : d.mode === "ask" ? "look" : d.mode === "off" ? "relax" : i % 2 ? "relax" : "sit";
    return { x, y: RISE - 0.01, z, r: o.r, clip, typing: busy && clip === "sit", bay: o.bay };
  });
}

const FINGERS = /_(L|R)_Finger[1-4]$/;
const DIM = new THREE.Color();

export function Actor({ look, place, phase, hidden, onPick }: { look: string; place: Place; phase: number; hidden?: boolean; onPick: () => void }) {
  const gltf = useGLTF(url(look));
  const motion = useGLTF(look.includes("Female") ? MOTION.f : MOTION.m);
  const root = useRef<THREE.Group>(null);
  const { body, mixer, fingers, heads, mats, fade } = useMemo(() => {
    const body = clone(gltf.scene) as THREE.Group, fingers: THREE.Bone[] = [], heads: { bone: THREE.Bone; rest: THREE.Quaternion }[] = [], mats: THREE.MeshStandardMaterial[] = [];
    // контур подсвечен экраном за спиной; fade растворяет фигуру при смене места
    const fade = { value: 0 };
    body.traverse((n) => {
      if (n instanceof THREE.SkinnedMesh) {
        const m = (n.material as THREE.MeshStandardMaterial).clone();
        if (m.alphaTest > 0) { m.alphaTest = 0.28; m.alphaToCoverage = true; }
        m.onBeforeCompile = (s) => {
          s.uniforms.fade = fade;
          s.uniforms.rim = m.userData.rim = { value: 0 };
          s.fragmentShader = s.fragmentShader
            .replace("#include <common>", "#include <common>\nuniform float fade;\nuniform float rim;")
            .replace("#include <clipping_planes_fragment>", "#include <clipping_planes_fragment>\nif ( fract( 52.98 * fract( dot( floor( gl_FragCoord.xy ), vec2( 0.0671, 0.00584 ) ) ) ) > fade ) discard;")
            .replace("#include <opaque_fragment>", "outgoingLight += diffuseColor.rgb * vec3( 0.55, 0.78, 1.0 ) * rim * pow( 1.0 - saturate( dot( normal, normalize( vViewPosition ) ) ), 2.5 );\n#include <opaque_fragment>");
        };
        m.customProgramCacheKey = () => "actor";
        n.material = m;
        n.frustumCulled = false;
        mats.push(m);
      }
      if (n instanceof THREE.Bone) {
        if (FINGERS.test(n.name)) fingers.push(n);
        if (n.name === "Bip01_Head" || n.name === "Bip01_Neck") heads.push({ bone: n, rest: n.quaternion.clone() });
      }
    });
    return { body, mixer: new THREE.AnimationMixer(body), fingers, heads, mats, fade };
  }, [gltf]);

  // показанное место отстаёт от нужного на время растворения
  const shown = useRef<Place | null>(null), action = useRef<THREE.AnimationAction | null>(null), saved = useRef<THREE.Quaternion[]>([]);
  useEffect(() => () => {
    // без сброса следующий кадр решит, что движение уже идёт, и человек застынет с разведёнными руками
    mixer.stopAllAction();
    action.current = null;
    saved.current = [];
  }, [mixer]);
  useFrame(({ clock }, dt) => {
    const step = Math.min(dt, 0.1), at = shown.current, same = at && at.x === place.x && at.z === place.z;
    if (!same) {
      fade.value = Math.max(0, fade.value - step * 3);
      if (!at || fade.value === 0) {
        shown.current = place;
        action.current?.stop();
        action.current = null;
        root.current?.position.set(place.x, place.y, place.z);
        if (root.current) root.current.rotation.y = place.r;
      }
    } else fade.value = Math.min(1, fade.value + step * 2.2);
    const now = shown.current;
    if (!now) return;
    const want = same ? place : now;
    if (action.current?.getClip().name !== want.clip) {
      const c = motion.animations.find((a) => a.name === want.clip) ?? motion.animations[0];
      action.current?.fadeOut(0.5);
      const a = mixer.clipAction(c).reset().fadeIn(action.current ? 0.5 : 0).play();
      // у каждого своя фаза: люди не двигаются синхронно
      a.time = (phase * 2.37) % c.duration;
      a.timeScale = 0.92 + (phase % 5) * 0.04;
      action.current = a;
      shown.current = want;
    }
    // микшер не переписывает неподвижные кости: свою добавку снимаем сами
    const bones = [...fingers, ...heads.map((l) => l.bone)];
    saved.current.forEach((q, i) => bones[i]?.quaternion.copy(q));
    mixer.update(step);
    saved.current = want.typing ? bones.map((b) => b.quaternion.clone()) : [];
    if (want.typing) {
      const t = clock.elapsedTime, burst = Math.min(1, Math.max(0, Math.sin(t * 0.7 + phase) + 0.55));
      fingers.forEach((f, i) => f.rotateZ(Math.max(0, Math.sin(t * (9 + (i % 4) * 1.7) + i * 2.1 + phase)) * 0.22 * burst));
      heads.forEach((l) => l.bone.quaternion.slerp(l.rest, 0.75));
    }
    const lit = want.bay < 0 ? 0.62 : 0.2 + 0.8 * POWER.value[want.bay];
    DIM.setScalar(lit);
    for (const m of mats) {
      m.color.copy(DIM);
      if (m.userData.rim) m.userData.rim.value = want.bay < 0 ? 0.35 : 1.0 * POWER.value[want.bay];
    }
  });
  return (
    <group ref={root} visible={!hidden} onClick={(e) => { if (e.delta > 4) return; e.stopPropagation(); onPick(); }}>
      <primitive object={body} />
      {/* невидимая капсула: попасть мышью проще, чем в тонкую модель */}
      <mesh position={[0, 0.8, 0]} visible={false}><capsuleGeometry args={[0.4, 0.9, 4, 8]} /></mesh>
    </group>
  );
}
