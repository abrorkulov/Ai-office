"use client";

import { Suspense, use, useEffect, useMemo, useRef, useState } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { CameraControls, Environment, PerformanceMonitor } from "@react-three/drei";
import { Bloom, EffectComposer, ToneMapping, Vignette } from "@react-three/postprocessing";
import { ToneMappingMode } from "postprocessing";
import * as THREE from "three";
import type { Overview, Person } from "../app/data";
import { lookOf } from "./crew";
import { BG, Flow, Hall } from "./hall";
import { baked, POWER } from "./light";
import { Actor, placesOf } from "./people";
import { AT, local, RISE, SEATS, WALL_SCREEN } from "./plan";
import { deskOf, GLOW, plate, Screens, TableTop, tintOf, type Desk } from "./screens";

/** hall — весь зал, desk — сотрудник за столом, screen — его экран крупно. */
export type View = { mode: "hall" } | { mode: "desk" | "screen"; seat: number };
export interface SceneProps {
  people: Person[];
  data: Pick<Overview, "tasks" | "approvals" | "readyToday">;
  company: string;
  view: View;
  onPick?: (seat: number) => void;
  /** Сцена собрана и нарисована. */
  onReady?: (ready: true) => void;
  /** Подпись под местом: рисует страница, сцена только ставит её на место. */
  label?: (desk: Desk, seat: number) => React.ReactNode;
  /** Ширина панели справа в пикселях: на широком экране кадр сдвигается влево. */
  panel?: number;
  /** Доля пути камеры для лендинга: 0 — издалека, 1 — у экрана. */
  path?: React.RefObject<number>;
}

const calm = () => typeof matchMedia !== "undefined" && matchMedia("(prefers-reduced-motion: reduce)").matches;

export default function OfficeScene(p: SceneProps) {
  const [dpr, setDpr] = useState(1.5), [rich, setRich] = useState(true);
  const desks = useMemo(() => SEATS.map((o) => deskOf(p.people[o.seat], p.data)), [p.people, p.data]);
  const nodes = useRef<(HTMLDivElement | null)[]>([]);
  return (
    <div className="absolute inset-0 overflow-hidden" style={{ background: BG }}>
      <Canvas dpr={dpr} gl={{ antialias: false, powerPreference: "high-performance" }} camera={{ fov: 30, near: 0.1, far: 120, position: [0, 10, 26] }} onCreated={({ gl, scene }) => { scene.background = new THREE.Color(BG); gl.toneMappingExposure = 2; }}>
        <PerformanceMonitor onDecline={() => { if (dpr > 1) setDpr(1); else setRich(false); }} onIncline={() => setDpr(Math.min(2, window.devicePixelRatio || 1))} flipflops={2} onFallback={() => { setDpr(1); setRich(false); }} />
        <Suspense fallback={null}>
          <World {...p} desks={desks} nodes={nodes} />
          <EffectComposer multisampling={rich ? 4 : 0}>
            {rich ? <Bloom mipmapBlur intensity={0.55} luminanceThreshold={0.95} luminanceSmoothing={0.25} radius={0.72} /> : <></>}
            <Vignette offset={0.32} darkness={0.5} />
            <ToneMapping mode={ToneMappingMode.AGX} />
          </EffectComposer>
        </Suspense>
      </Canvas>
      {p.label && (
        <div className="pointer-events-none absolute inset-0">
          {desks.map((d, i) => <div key={i} ref={(el) => { nodes.current[i] = el; }} className="absolute left-0 top-0 will-change-transform" style={{ visibility: "hidden" }}>{p.label!(d, i)}</div>)}
        </div>
      )}
    </div>
  );
}

function World({ desks, data, company, view, onPick, onReady, label, panel = 0, path, nodes }: SceneProps & { desks: Desk[]; nodes: React.RefObject<(HTMLDivElement | null)[]> }) {
  const light = use(baked()), still = useMemo(() => calm(), []);
  const font = useMemo(() => getComputedStyle(document.body).fontFamily, []);
  const places = useMemo(() => placesOf(desks), [desks]);
  const flow = useMemo(() => desks.map((d) => ({ color: d.mode === "off" || d.mode === "empty" || d.mode === "idle" || d.mode === "setup" ? "#3b4350" : tintOf(d), speed: d.mode === "work" ? 0.42 : d.mode === "ask" ? -0.3 : 0 })), [desks]);
  useEffect(() => { onReady?.(true); }, [onReady]);
  useFrame((_, dt) => {
    // свет места плавно разгорается и гаснет
    desks.forEach((d, i) => {
      const b = SEATS[i].bay, near = view.mode !== "hall" && view.seat === i ? Math.max(0.55, GLOW[d.mode]) : GLOW[d.mode];
      POWER.value[b] += (near - POWER.value[b]) * (1 - Math.exp(-Math.min(dt, 0.1) * 2.6));
    });
  });
  return (
    <>
      <Environment files="/office/tex/env.hdr" environmentIntensity={0.32} />
      {/* свет только для людей: стены и мебель освещены заранее */}
      <directionalLight position={[2, 9, 7]} intensity={1.7} color="#ffe2bf" />
      <directionalLight position={[-6, 4, -4]} intensity={0.5} color="#a8c8ff" />
      <Hall light={light} />
      <Flow colors={flow} still={still} />
      <Screens desks={desks} font={font} />
      <TableTop desks={desks} company={company} ready={data.readyToday} font={font} />
      {desks.map((d, i) => {
        const look = lookOf(d.person?.avatar), place = places[i];
        return look && place ? <Suspense key={d.person!.id} fallback={null}><Actor look={look} place={place} phase={i} hidden={view.mode === "screen" && view.seat === i} onPick={() => onPick?.(i)} /></Suspense> : null;
      })}
      {onPick && SEATS.map((o) => {
        const [x, z] = local(o.a, 7.5, 0);
        return <mesh key={o.seat} position={[x, RISE + 1.4, z]} rotation-y={o.r} visible={false} onClick={(e) => { if (e.delta > 4) return; e.stopPropagation(); onPick(o.seat); }}><boxGeometry args={[2.9, 2.8, 3]} /></mesh>;
      })}
      <Rig view={view} panel={panel} still={still} path={path} />
      {label && <Labels nodes={nodes} view={view} />}
    </>
  );
}

const V = new THREE.Vector3();
function Rig({ view, panel, still, path }: { view: View; panel: number; still: boolean; path?: React.RefObject<number> }) {
  const ref = useRef<CameraControls>(null), first = useRef(true), touched = useRef(-10);
  const size = useThree((s) => s.size), aspect = size.width / Math.max(1, size.height), inset = size.width > 860 ? panel / size.width : 0;
  const mode = view.mode, seat = view.mode === "hall" ? -1 : view.seat;
  useEffect(() => {
    const c = ref.current;
    if (!c || path) return;
    const smooth = !first.current && !still;
    const cam = c.camera as THREE.PerspectiveCamera, tall = aspect < 0.85;
    // панель справа закрывает часть кадра: центр сцены сдвигаем в свободную часть
    if (inset) cam.setViewOffset(size.width, size.height, (size.width * inset) / 2, 0, size.width, size.height);
    else cam.clearViewOffset();
    const free = aspect * (1 - inset);
    c.smoothTime = 0.7;
    c.draggingSmoothTime = 0.12;
    if (mode === "hall") {
      // чем уже кадр, тем выше камера: зал занимает высоту, а не полоску посередине
      const k = tall ? 1.05 : Math.max(1, 1.62 / free), up = tall ? 1 : 1 + Math.min(0.45, Math.max(0, k - 1) * 1.1);
      c.minDistance = 9; c.maxDistance = 34 * k;
      c.minPolarAngle = 0.75; c.maxPolarAngle = 1.42;
      c.minAzimuthAngle = tall ? -1.5 : -0.75; c.maxAzimuthAngle = tall ? 1.5 : 0.75;
      if (first.current && !still) void c.setLookAt(3, 15 * k, 29 * k, 0, 0.6, -1.5, false);
      void c.setLookAt(0, 6.6 * k * up, 17.2 * k * (1.06 - up * 0.06), 0, tall ? 0.6 : 0.9, tall ? -3 : -1.6, smooth || (first.current && !still));
      first.current = false;
      return;
    }
    first.current = false;
    const o = SEATS[seat];
    if (!o) return;
    c.minAzimuthAngle = -Infinity; c.maxAzimuthAngle = Infinity;
    c.minPolarAngle = 0.9; c.maxPolarAngle = 1.6;
    c.minDistance = 1.2; c.maxDistance = 9;
    const wide = Math.max(1, 1.25 / free);
    if (mode === "desk") {
      const [x, z] = local(o.a, AT.desk - 3.5 * wide, 1.15), [tx, tz] = local(o.a, 8.1, 0);
      void c.setLookAt(x, RISE + 1.75, z, tx, RISE + 1.28, tz, smooth);
    } else {
      const [x, z] = local(o.a, AT.wall - 3.3 * wide, 0), [tx, tz] = local(o.a, AT.wall, 0);
      void c.setLookAt(x, WALL_SCREEN.y + 0.12, z, tx, WALL_SCREEN.y, tz, smooth);
    }
  }, [mode, seat, aspect, inset, still, path, size.width, size.height]);
  useFrame(({ clock, camera }) => {
    const c = ref.current;
    if (!c) return;
    if (path) return void ride(camera as THREE.PerspectiveCamera, path.current, aspect, clock.elapsedTime, still);
    // пока человек не трогает камеру, она едва заметно плывёт
    if (mode === "hall" && !still && performance.now() / 1000 - touched.current > 5) void c.rotateAzimuthTo(Math.sin(clock.elapsedTime * 0.09) * 0.16, true);
  });
  return <CameraControls ref={ref} makeDefault enabled={!path} dollySpeed={0.4} truckSpeed={0} onStart={() => { touched.current = Infinity; }} onEnd={() => { touched.current = performance.now() / 1000; }} />;
}

/** Путь камеры на лендинге: издалека, над столом, к рабочему месту, к экрану. */
const eye = new THREE.CatmullRomCurve3([[0, 7.6, 25], [2.6, 6.2, 12.5], [0.8, 4.4, 0.4], [0, 2.3, -4.2]].map((p) => new THREE.Vector3(...p)), false, "centripetal");
const aim = new THREE.CatmullRomCurve3([[0, 2.7, -1], [0, 1.2, -3], [0, 1.5, -8], [0, WALL_SCREEN.y - 0.5, -AT.wall]].map((p) => new THREE.Vector3(...p)), false, "centripetal");
function ride(cam: THREE.PerspectiveCamera, k: number, aspect: number, time: number, still: boolean) {
  const t = Math.min(1, Math.max(0, k)), wide = Math.max(1, 1.5 / aspect);
  eye.getPoint(t, cam.position);
  cam.position.z = -AT.wall + (cam.position.z + AT.wall) * (1 + (wide - 1) * 0.55);
  if (!still) cam.position.x += Math.sin(time * 0.12) * 1.4 * (1 - t);
  cam.lookAt(aim.getPoint(t, V));
}

function Labels({ nodes, view }: { nodes: React.RefObject<(HTMLDivElement | null)[]>; view: View }) {
  const spots = useMemo(() => SEATS.map((o) => new THREE.Vector3(...plate(o.seat))), []);
  useFrame(({ camera, size }) => {
    nodes.current.forEach((el, i) => {
      if (!el) return;
      V.copy(spots[i]).project(camera);
      const on = view.mode === "hall" && V.z < 1 && Math.abs(V.x) < 1.05 && Math.abs(V.y) < 1.05;
      el.style.visibility = on ? "visible" : "hidden";
      if (on) el.style.transform = `translate(${((V.x + 1) / 2) * size.width}px, ${((1 - V.y) / 2) * size.height}px) translate(-50%, -50%)`;
    });
  });
  return null;
}
