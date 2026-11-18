// The parts every scene is built from: low-poly primitives (boxes, spheres, cones), no downloaded assets.
// Geometries and materials are shared (created once), so a scene with many people, trees and houses stays cheap
// to draw in the software renderer (--gl=angle, no GPU). A part is a pure function of its props: frames can be
// drawn in any order.
//
// Models: where a CC0 glTF model can replace a primitive later, the part is wrapped in <Model name="…">
// (models.tsx): "car", "plane", "tower", "bear". Without a model file (today) the primitive is drawn. People are
// not wrapped: their legs and arms move with the time, which a still model cannot do.
import React, {createContext, useContext, useLayoutEffect, useMemo, useRef} from 'react';
import {useThree} from '@react-three/fiber';
import * as THREE from 'three';
import {mergeGeometries} from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type {Vec3} from './catalogue';
import {Model} from './models';

// ---------------------------------------------------------------------------------------------------------------
// Randomness and noise: always seeded, so the same scene looks the same in every frame and every render.

export function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const hash3 = (x: number, y: number, z: number) => {
  const s = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453;
  return s - Math.floor(s);
};

/** Smooth value noise in 0..1. */
export function noise3(x: number, y: number, z: number) {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const zi = Math.floor(z);
  const f = (v: number) => v * v * (3 - 2 * v);
  const u = f(x - xi);
  const v = f(y - yi);
  const w = f(z - zi);
  const l = (a: number, b: number, k: number) => a + (b - a) * k;
  const c = (dx: number, dy: number, dz: number) => hash3(xi + dx, yi + dy, zi + dz);
  return l(
    l(l(c(0, 0, 0), c(1, 0, 0), u), l(c(0, 1, 0), c(1, 1, 0), u), v),
    l(l(c(0, 0, 1), c(1, 0, 1), u), l(c(0, 1, 1), c(1, 1, 1), u), v),
    w,
  );
}

export const fbm3 = (x: number, y: number, z: number, octaves = 4) => {
  let sum = 0;
  let amp = 0.5;
  let freq = 1;
  for (let i = 0; i < octaves; i++) {
    sum += amp * noise3(x * freq, y * freq, z * freq);
    amp *= 0.5;
    freq *= 2.03;
  }
  return sum / (1 - Math.pow(0.5, octaves));
};

/** Gentle, never-repeating wobble in -1..1 (sums of sines): a quake, a wave, a flag. */
export const wobble = (t: number, seed = 0) =>
  (Math.sin(t * 13.1 + seed) * 0.5 + Math.sin(t * 7.3 + seed * 2.1) * 0.3 + Math.sin(t * 23.7 + seed * 0.7) * 0.2);

// ---------------------------------------------------------------------------------------------------------------
// Shared geometries and materials.

export const GEO = {
  box: new THREE.BoxGeometry(1, 1, 1),
  ball: new THREE.IcosahedronGeometry(1, 1),
  ballFine: new THREE.IcosahedronGeometry(1, 3),
  cyl: new THREE.CylinderGeometry(1, 1, 1, 8),
  cyl16: new THREE.CylinderGeometry(1, 1, 1, 16),
  cone: new THREE.ConeGeometry(1, 1, 7),
  roof: new THREE.ConeGeometry(1, 1, 4),
  plane: new THREE.PlaneGeometry(1, 1),
};

type MatExtra = {emissive?: string; side?: THREE.Side; transparent?: boolean; opacity?: number; fog?: boolean};
const materials = new Map<string, THREE.Material>();

/** A flat-shaded matte material of one colour (shared: never change it in place, except where noted). */
export function lambert(color: string, extra: MatExtra = {}): THREE.MeshLambertMaterial {
  const key = `l${color}${JSON.stringify(extra)}`;
  let found = materials.get(key);
  if (!found) {
    found = new THREE.MeshLambertMaterial({
      color,
      flatShading: true,
      side: extra.side ?? THREE.FrontSide,
      transparent: Boolean(extra.transparent),
      opacity: extra.opacity ?? 1,
      fog: extra.fog ?? true,
      ...(extra.emissive ? {emissive: new THREE.Color(extra.emissive)} : {}),
    });
    materials.set(key, found);
  }
  return found as THREE.MeshLambertMaterial;
}

/** An unlit material (sky, glow, lit windows at night). */
export function basic(color: string, extra: MatExtra = {}): THREE.MeshBasicMaterial {
  const key = `b${color}${JSON.stringify(extra)}`;
  let found = materials.get(key);
  if (!found) {
    found = new THREE.MeshBasicMaterial({
      color,
      side: extra.side ?? THREE.FrontSide,
      transparent: Boolean(extra.transparent),
      opacity: extra.opacity ?? 1,
      fog: extra.fog ?? true,
    });
    materials.set(key, found);
  }
  return found as THREE.MeshBasicMaterial;
}

const asMat = (m: string | THREE.Material) => (typeof m === 'string' ? lambert(m) : m);

// ---------------------------------------------------------------------------------------------------------------
// Batches: static scenery (buildings, houses, trees, road marks, fields) drawn as ONE mesh per material. The
// software renderer pays for every mesh it draws, not for pixels: a street of 300 separate pieces renders several
// times slower than the same street merged into a dozen meshes. Anything that moves stays a separate part.

/** One static piece of a batch: a shared geometry, its material, where it stands (centre), its turn and size. */
export type Piece = {g: THREE.BufferGeometry; m: string | THREE.Material; p?: Vec3; r?: Vec3; s?: Vec3 | number};

export function mergePieces(pieces: Piece[]): {geometry: THREE.BufferGeometry; material: THREE.Material}[] {
  const groups = new Map<THREE.Material, THREE.BufferGeometry[]>();
  const matrix = new THREE.Matrix4();
  const turn = new THREE.Quaternion();
  for (const piece of pieces) {
    const material = asMat(piece.m);
    const g = piece.g.index ? piece.g.toNonIndexed() : piece.g.clone();
    for (const name of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(name)) g.deleteAttribute(name);
    g.clearGroups();
    const size = typeof piece.s === 'number' ? [piece.s, piece.s, piece.s] : piece.s ?? [1, 1, 1];
    turn.setFromEuler(new THREE.Euler(...(piece.r ?? [0, 0, 0])));
    matrix.compose(new THREE.Vector3(...(piece.p ?? [0, 0, 0])), turn, new THREE.Vector3(size[0], size[1], size[2]));
    g.applyMatrix4(matrix);
    if (!groups.has(material)) groups.set(material, []);
    (groups.get(material) as THREE.BufferGeometry[]).push(g);
  }
  return [...groups].map(([material, list]) => ({geometry: mergeGeometries(list) as THREE.BufferGeometry, material}));
}

/** Static pieces, merged once (keep `pieces` the same array between frames: build it in a useMemo). */
export const Batch: React.FC<{pieces: Piece[]}> = ({pieces}) => {
  const meshes = useMemo(() => mergePieces(pieces), [pieces]);
  return (
    <>
      {meshes.map((mesh, i) => (
        <mesh key={i} geometry={mesh.geometry} material={mesh.material} />
      ))}
    </>
  );
};

/** The pieces of a broadleaf tree, a conifer, a small house (for batches). */
export function treePieces(p: Vec3, size = 1, leaf = '#4f9a45'): Piece[] {
  return [
    {g: GEO.cyl, m: '#7a5236', p: [p[0], p[1] + 0.8 * size, p[2]], s: [0.17 * size, 1.6 * size, 0.17 * size]},
    {g: GEO.ball, m: leaf, p: [p[0], p[1] + 2.35 * size, p[2]], s: [1.3 * size, 1.15 * size, 1.3 * size]},
  ];
}

export function coniferPieces(p: Vec3, size = 1, leaf = '#2f6b3e'): Piece[] {
  const at = (y: number): Vec3 => [p[0], p[1] + y * size, p[2]];
  return [
    {g: GEO.cyl, m: '#5e3d29', p: at(0.6), s: [0.16 * size, 1.2 * size, 0.16 * size]},
    {g: GEO.cone, m: leaf, p: at(2.0), s: [1.55 * size, 2.2 * size, 1.55 * size]},
    {g: GEO.cone, m: leaf, p: at(3.2), s: [1.2 * size, 2.0 * size, 1.2 * size]},
    {g: GEO.cone, m: leaf, p: at(4.3), s: [0.8 * size, 1.7 * size, 0.8 * size]},
  ];
}

export function housePieces(h: {p: Vec3; w: number; d: number; h: number; wall: string; roof: string}): Piece[] {
  const [x, y, z] = h.p;
  return [
    {g: GEO.box, m: h.wall, p: [x, y + h.h / 2, z], s: [h.w, h.h, h.d]},
    {g: GEO.roof, m: h.roof, p: [x, y + h.h + 0.85, z], r: [0, Math.PI / 4, 0], s: [h.w * 0.78, 1.7, h.d * 0.78]},
    {g: GEO.box, m: '#5b4636', p: [x, y + 1.0, z + h.d / 2 + 0.02], s: [0.9, 2.0, 0.05]},
    {g: GEO.box, m: '#6f8193', p: [x + h.w * 0.27, y + h.h * 0.62, z + h.d / 2 + 0.02], s: [h.w * 0.22, 0.9, 0.05]},
  ];
}

// Things that appear and vanish ("show:<thing>" 0..1): every part inside a <Presence k> grows or shrinks around its
// own foot by k (not around the centre of the scene), and nothing is drawn at k = 0.
const PresenceK = createContext(1);
export const usePresence = () => useContext(PresenceK);
export const Presence: React.FC<{k: number; children: React.ReactNode}> = ({k, children}) =>
  k <= 0.001 ? null : <PresenceK.Provider value={Math.min(1, k)}>{children}</PresenceK.Provider>;
/** A group of a scene that grows and shrinks around its own foot `p` inside a Presence. */
export const Grows: React.FC<{p: Vec3; children: React.ReactNode}> = ({p, children}) => {
  const k = usePresence();
  return (
    <group position={p} scale={k}>
      <PresenceK.Provider value={1}>{children}</PresenceK.Provider>
    </group>
  );
};

/** A box standing on y (p is the centre of its foot). */
export const Block: React.FC<{p: Vec3; s: Vec3; m: string | THREE.Material; ry?: number}> = ({p, s, m, ry = 0}) => {
  const k = usePresence();
  return <mesh geometry={GEO.box} material={asMat(m)} position={[p[0], p[1] + (s[1] / 2) * k, p[2]]} scale={[s[0] * k, s[1] * k, s[2] * k]} rotation={[0, ry, 0]} />;
};

/** A shape of the shared geometries, centred on p. */
export const Shape: React.FC<{
  g: keyof typeof GEO;
  p: Vec3;
  s: Vec3 | number;
  m: string | THREE.Material;
  r?: Vec3;
}> = ({g, p, s, m, r}) => (
  <mesh geometry={GEO[g]} material={asMat(m)} position={p} scale={s} rotation={r ?? [0, 0, 0]} />
);


// ---------------------------------------------------------------------------------------------------------------
// Sky, fog, light.

/** A sky dome with a vertical gradient (top colour to horizon colour), always around the camera position. */
export const SkyDome: React.FC<{top: string; horizon: string; bottom?: string; radius?: number; center?: Vec3}> = ({
  top,
  horizon,
  bottom,
  radius = 4000,
  center = [0, 0, 0],
}) => {
  const geometry = useMemo(() => {
    const g = new THREE.SphereGeometry(1, 24, 16);
    g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 3), 3));
    return g;
  }, []);
  const material = useMemo(
    () => new THREE.MeshBasicMaterial({vertexColors: true, side: THREE.BackSide, fog: false, depthWrite: false}),
    [],
  );
  useLayoutEffect(() => {
    const pos = geometry.attributes.position;
    const col = geometry.attributes.color as THREE.BufferAttribute;
    const a = new THREE.Color(top);
    const b = new THREE.Color(horizon);
    const c = new THREE.Color(bottom ?? horizon);
    const tmp = new THREE.Color();
    for (let i = 0; i < pos.count; i++) {
      const y = pos.getY(i);
      if (y >= 0) tmp.copy(b).lerp(a, Math.pow(y, 0.6));
      else tmp.copy(b).lerp(c, Math.min(1, -y * 4));
      col.setXYZ(i, tmp.r, tmp.g, tmp.b);
    }
    col.needsUpdate = true;
  }, [geometry, top, horizon, bottom]);
  return <mesh geometry={geometry} material={material} scale={radius} position={center} renderOrder={-1} />;
};

/** The usual daylight: sky light from above, a warm sun from the side. `dim` (0..1) darkens both. */
export const Daylight: React.FC<{dim?: number; sun?: string; sky?: string; ground?: string; dir?: Vec3}> = ({
  dim = 0,
  sun = '#fff4e0',
  sky = '#dbe9ff',
  ground = '#6b7a52',
  dir = [40, 80, 30],
}) => (
  <>
    <hemisphereLight args={[sky, ground, 1.25 * (1 - 0.75 * dim)]} />
    <directionalLight position={dir} intensity={2.1 * (1 - 0.8 * dim)} color={sun} />
  </>
);

// ---------------------------------------------------------------------------------------------------------------
// People.

export type Clothes = {shirt: string; pants: string; skin: string; hair: string};
export const CROWD: Clothes[] = [
  {shirt: '#3d6fb6', pants: '#2b2f3a', skin: '#f1c9a5', hair: '#2a1d16'},
  {shirt: '#e8e4da', pants: '#4a5568', skin: '#e9bf98', hair: '#1c1714'},
  {shirt: '#c0504d', pants: '#33363f', skin: '#f3d1b0', hair: '#3a2a20'},
  {shirt: '#5e9f6e', pants: '#2f3542', skin: '#e2b48f', hair: '#16120f'},
  {shirt: '#8d6cab', pants: '#3b3f4a', skin: '#f0caa8', hair: '#4a3426'},
  {shirt: '#d9a441', pants: '#2c3340', skin: '#e8bd96', hair: '#211915'},
  {shirt: '#4bb3c4', pants: '#424a5a', skin: '#f2cfae', hair: '#2d211a'},
  {shirt: '#f0f0f0', pants: '#1f2a44', skin: '#eac3a0', hair: '#0f0c0b'},
];
/** The viewer's person ("you", second person): a strong orange that stands out in every scene. */
export const YOU: Clothes = {shirt: '#ff7a1a', pants: '#283044', skin: '#f1c9a5', hair: '#1d1612'};

/**
 * A person facing +z before `heading` (radians around y). `stride` is the distance walked (drives the legs),
 * `moving` 0..1 how much they swing (0 = standing still), `duck` 0..1 crouching with the arms over the head,
 * `lie` 0..1 lying face down with the hands over the neck. Height about 1.7.
 */
export const Person: React.FC<{
  p: Vec3;
  heading?: number;
  stride?: number;
  moving?: number;
  duck?: number;
  lie?: number;
  clothes: Clothes;
  bag?: boolean;
  scale?: number;
}> = ({p, heading = 0, stride = 0, moving = 0, duck = 0, lie = 0, clothes, bag = false, scale = 1}) => {
  const k = usePresence();
  const swing = Math.sin(stride * 3.4) * 0.75 * moving;
  const hip = 0.88 - 0.4 * duck;
  const bob = Math.abs(Math.cos(stride * 3.4)) * 0.05 * moving;
  const armUp = -2.7 * Math.max(duck, lie);
  return (
    <group position={p} rotation={[0, heading, 0]} scale={scale * k}>
      <group rotation={[lie * Math.PI * 0.5, 0, 0]} position={[0, lie * 0.16, 0]}>
        <group position={[0, bob, 0]}>
          {[-1, 1].map((side) => (
            <group key={side} position={[side * 0.1, hip, 0]} rotation={[side * swing - duck * 1.1, 0, 0]}>
              <mesh geometry={GEO.box} material={lambert(clothes.pants)} position={[0, -0.43, 0]} scale={[0.15, 0.86, 0.18]} />
            </group>
          ))}
          <group position={[0, hip, 0]} rotation={[duck * 0.75, 0, 0]}>
            <mesh geometry={GEO.box} material={lambert(clothes.shirt)} position={[0, 0.32, 0]} scale={[0.44, 0.64, 0.26]} />
            {bag && <mesh geometry={GEO.box} material={lambert('#3f5d3a')} position={[0, 0.36, -0.22]} scale={[0.36, 0.5, 0.2]} />}
            <mesh geometry={GEO.ball} material={lambert(clothes.skin)} position={[0, 0.8, 0]} scale={0.14} />
            <mesh geometry={GEO.ball} material={lambert(clothes.hair)} position={[0, 0.85, -0.02]} scale={[0.148, 0.1, 0.148]} />
            {[-1, 1].map((side) => (
              <group key={side} position={[side * 0.29, 0.6, 0]} rotation={[-side * swing * 0.8 + armUp, 0, side * 0.08]}>
                <mesh geometry={GEO.box} material={lambert(clothes.shirt)} position={[0, -0.27, 0]} scale={[0.12, 0.58, 0.13]} />
              </group>
            ))}
          </group>
        </group>
      </group>
    </group>
  );
};

// ---------------------------------------------------------------------------------------------------------------
// Paths: movers follow a polyline on the ground; `k` 0..1 is how far along it they are.

export type PathPoint = {x: number; y: number; z: number; heading: number; length: number};

export function along(points: Vec3[], k: number): PathPoint {
  const lengths = [0];
  for (let i = 1; i < points.length; i++) {
    const [ax, ay, az] = points[i - 1];
    const [bx, by, bz] = points[i];
    lengths.push(lengths[i - 1] + Math.hypot(bx - ax, by - ay, bz - az));
  }
  const total = lengths[lengths.length - 1] || 1;
  const want = Math.min(1, Math.max(0, k)) * total;
  let i = 1;
  while (i < points.length - 1 && lengths[i] < want) i++;
  const [ax, ay, az] = points[i - 1];
  const [bx, by, bz] = points[i];
  const seg = lengths[i] - lengths[i - 1] || 1;
  const f = Math.min(1, Math.max(0, (want - lengths[i - 1]) / seg));
  return {
    x: ax + (bx - ax) * f,
    y: ay + (by - ay) * f,
    z: az + (bz - az) * f,
    heading: Math.atan2(bx - ax, bz - az),
    length: want,
  };
}

/** How much a mover is moving now (0..1), from how fast its progress changes: drives the swing of the legs. */
export const movingOf = (d: (key: string, time?: number) => number, key: string, t: number, pathLength: number) => {
  const speed = (Math.abs(d(key, t) - d(key, t - 0.1)) * pathLength) / 0.1; // metres per second
  return Math.min(1, speed / 1.6);
};

// ---------------------------------------------------------------------------------------------------------------
// Vehicles.

export const Car: React.FC<{p: Vec3; heading?: number; color: string; tilt?: number; roll?: number}> = ({
  p,
  heading = 0,
  color,
  tilt = 0,
  roll = 0,
}) => (
  <group position={p} rotation={[tilt, heading, roll]} scale={usePresence()}>
    <Model name="car">
      <mesh geometry={GEO.box} material={lambert(color)} position={[0, 0.62, 0]} scale={[1.8, 0.62, 4.2]} />
      <mesh geometry={GEO.box} material={lambert('#2c3644')} position={[0, 1.18, -0.15]} scale={[1.58, 0.54, 2.1]} />
      {[-1, 1].map((sx) =>
        [-1, 1].map((sz) => (
          <mesh
            key={`${sx}${sz}`}
            geometry={GEO.cyl}
            material={lambert('#1b1d22')}
            position={[sx * 0.86, 0.34, sz * 1.35]}
            rotation={[0, 0, Math.PI / 2]}
            scale={[0.34, 0.26, 0.34]}
          />
        )),
      )}
    </Model>
  </group>
);

export const CAR_COLORS = ['#e9ecef', '#3a4a6b', '#b8312f', '#2e2e33', '#c7c9cc', '#3d7b4a', '#e0b13a'];

/** A passenger plane flying along +x (about 38 long). `apart` 0..1 pulls its pieces away from each other. */
export const Airliner: React.FC<{p: Vec3; apart?: number}> = ({p, apart = 0}) => {
  const o = (x: number, y: number, z: number): Vec3 => [x * apart * 9, y * apart * 9, z * apart * 9];
  const primitive = (
    <>
      <mesh geometry={GEO.cyl16} material={lambert('#f4f6f8')} position={o(0, 0, 0)} rotation={[0, 0, Math.PI / 2]} scale={[2.1, 34, 2.1]} />
      <mesh geometry={GEO.cone} material={lambert('#f4f6f8')} position={[19 + apart * 6, 0, 0]} rotation={[0, 0, -Math.PI / 2]} scale={[2.1, 4, 2.1]} />
      <mesh geometry={GEO.box} material={lambert('#2f6fbf')} position={o(0, 0.1, 0)} scale={[33, 0.5, 4.35]} />
      <mesh geometry={GEO.box} material={lambert('#dfe4ea')} position={[1, -0.6 - apart * 4, 0]} rotation={[0, 0.25, apart * 0.6]} scale={[6, 0.4, 34]} />
      <mesh geometry={GEO.box} material={lambert('#dfe4ea')} position={[-15 - apart * 5, 3.2, 0]} scale={[4, 6, 0.4]} />
      <mesh geometry={GEO.box} material={lambert('#dfe4ea')} position={[-15 - apart * 5, 0.5, 0]} scale={[3.5, 0.3, 12]} />
      {[-1, 1].map((side) => (
        <mesh key={side} geometry={GEO.cyl} material={lambert('#9aa4b0')} position={[2, -1.8, side * 6 + side * apart * 8]} rotation={[0, 0, Math.PI / 2]} scale={[0.9, 3.4, 0.9]} />
      ))}
    </>
  );
  // a model replaces the plane in one piece; coming apart ("apart" > 0) is drawn with the primitives
  return (
    <group position={p} scale={usePresence()}>
      {apart > 0.001 ? primitive : <Model name="plane">{primitive}</Model>}
    </group>
  );
};

// ---------------------------------------------------------------------------------------------------------------
// Nature.

export const Tree: React.FC<{p: Vec3; size?: number; leaf?: string; sway?: number}> = ({p, size = 1, leaf = '#4f9a45', sway = 0}) => (
  <group position={p} scale={size * usePresence()} rotation={[0, 0, sway]}>
    <mesh geometry={GEO.cyl} material={lambert('#7a5236')} position={[0, 0.8, 0]} scale={[0.17, 1.6, 0.17]} />
    <mesh geometry={GEO.ball} material={lambert(leaf)} position={[0, 2.35, 0]} scale={[1.3, 1.15, 1.3]} />
  </group>
);

export const Conifer: React.FC<{p: Vec3; size?: number; leaf?: string}> = ({p, size = 1, leaf = '#2f6b3e'}) => (
  <group position={p} scale={size * usePresence()}>
    <mesh geometry={GEO.cyl} material={lambert('#5e3d29')} position={[0, 0.6, 0]} scale={[0.16, 1.2, 0.16]} />
    <mesh geometry={GEO.cone} material={lambert(leaf)} position={[0, 2.0, 0]} scale={[1.55, 2.2, 1.55]} />
    <mesh geometry={GEO.cone} material={lambert(leaf)} position={[0, 3.2, 0]} scale={[1.2, 2.0, 1.2]} />
    <mesh geometry={GEO.cone} material={lambert(leaf)} position={[0, 4.3, 0]} scale={[0.8, 1.7, 0.8]} />
  </group>
);

export const Cloud: React.FC<{p: Vec3; size?: number; seed?: number; color?: string}> = ({p, size = 1, seed = 1, color = '#ffffff'}) => {
  const puffs = useMemo(() => {
    const r = rng(seed);
    return Array.from({length: 6}, (_, i) => ({
      x: (i - 2.5) * 1.4 + (r() - 0.5),
      y: r() * 0.9,
      z: (r() - 0.5) * 2,
      s: 1.2 + r() * 1.1,
    }));
  }, [seed]);
  return (
    <group position={p} scale={size * usePresence()}>
      {puffs.map((puff, i) => (
        <mesh key={i} geometry={GEO.ball} material={lambert(color)} position={[puff.x, puff.y, puff.z]} scale={[puff.s, puff.s * 0.75, puff.s]} />
      ))}
    </group>
  );
};

/** A low-poly volcano (cone with a crater and a snow cap), base on y = p[1]. */
export const Volcano: React.FC<{p: Vec3; height: number; radius: number; snow?: string; rock?: string}> = ({
  p,
  height,
  radius,
  snow = '#f5f7fa',
  rock = '#566b8c',
}) => {
  const top = radius * 0.05;
  const capH = height * 0.3;
  const capR = top + (radius - top) * (capH / height) * 1.02;
  return (
    <group position={p} scale={usePresence()}>
      <mesh material={lambert(rock)} position={[0, height / 2, 0]}>
        <cylinderGeometry args={[top, radius, height, 22, 3]} />
      </mesh>
      <mesh material={lambert(snow)} position={[0, height - capH / 2 + 0.5, 0]}>
        <cylinderGeometry args={[top * 1.04, capR, capH, 22, 1]} />
      </mesh>
    </group>
  );
};

// ---------------------------------------------------------------------------------------------------------------
// Water: a sea surface with low-poly waves at height `level`.

export const Water: React.FC<{
  level: number;
  t: number;
  size: [number, number];
  center?: [number, number];
  color?: string;
  segments?: number;
  amp?: number;
  opacity?: number;
}> = ({level, t, size, center = [0, 0], color = '#2a78c2', segments = 48, amp = 0.35, opacity = 1}) => {
  const geometry = useMemo(() => {
    const g = new THREE.PlaneGeometry(size[0], size[1], segments, segments);
    g.rotateX(-Math.PI / 2);
    return g;
  }, [size, segments]);
  const material = useMemo(
    () => new THREE.MeshLambertMaterial({color, flatShading: true, transparent: opacity < 1, opacity}),
    [color, opacity],
  );
  useLayoutEffect(() => {
    const pos = geometry.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i) + center[0];
      const z = pos.getZ(i) + center[1];
      pos.setY(i, amp * (Math.sin(x * 0.09 + t * 1.3) + 0.6 * Math.sin(z * 0.13 - t * 1.7) + 0.4 * Math.sin((x + z) * 0.21 + t * 2.3)));
    }
    pos.needsUpdate = true;
  }, [geometry, t, amp, center]);
  return <mesh geometry={geometry} material={material} position={[center[0], level, center[1]]} />;
};

// ---------------------------------------------------------------------------------------------------------------
// Buildings.

const CELL_W = 3.2; // width of one window bay
const FLOOR_H = 3.6; // height of one floor
let windowTexture: THREE.CanvasTexture | null = null;

/** One window bay: wall around a pane of glass (tinted by the colour of the building). Cheap filtering on purpose:
 * the software renderer pays for every texture lookup of every pixel. */
function windowMap() {
  if (!windowTexture) {
    const canvas = document.createElement('canvas');
    canvas.width = 64;
    canvas.height = 64;
    const ctx = canvas.getContext('2d') as CanvasRenderingContext2D;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, 64, 64);
    ctx.fillStyle = '#7f97ad';
    ctx.fillRect(12, 14, 40, 34);
    windowTexture = new THREE.CanvasTexture(canvas);
    windowTexture.wrapS = THREE.RepeatWrapping;
    windowTexture.wrapT = THREE.RepeatWrapping;
    windowTexture.colorSpace = THREE.SRGBColorSpace;
    windowTexture.magFilter = THREE.LinearFilter;
    windowTexture.minFilter = THREE.LinearMipmapNearestFilter;
  }
  return windowTexture;
}

const buildingGeometries = new Map<string, THREE.BoxGeometry>();
/** A box with window bays of the same size whatever its size; its roof and floor show the plain wall colour. */
function buildingGeometry(w: number, h: number, d: number) {
  const key = `${w.toFixed(2)}x${h.toFixed(2)}x${d.toFixed(2)}`;
  let found = buildingGeometries.get(key);
  if (!found) {
    found = new THREE.BoxGeometry(w, h, d);
    const uv = found.attributes.uv as THREE.BufferAttribute;
    const faces = [[d, h], [d, h], [0, 0], [0, 0], [w, h], [w, h]]; // +x -x +y -y +z -z (roof and floor: no windows)
    for (let face = 0; face < 6; face++) {
      for (let v = 0; v < 4; v++) {
        const i = face * 4 + v;
        if (faces[face][0] === 0) uv.setXY(i, 0.06, 0.06);
        else uv.setXY(i, (uv.getX(i) * faces[face][0]) / CELL_W, (uv.getY(i) * faces[face][1]) / FLOOR_H);
      }
    }
    uv.needsUpdate = true;
    buildingGeometries.set(key, found);
  }
  return found;
}

const facades = new Map<string, THREE.MeshLambertMaterial>();
/** The material of buildings of colour `wall`: rows of windows (shared). */
export function facade(wall: string) {
  let found = facades.get(wall);
  if (!found) {
    found = new THREE.MeshLambertMaterial({color: wall, map: windowMap()});
    facades.set(wall, found);
  }
  return found;
}

export type BuildingSpec = {p: Vec3; w: number; h: number; d: number; wall: string; ry?: number};

/** The piece of a building standing on y = p[1] (for batches). */
export const buildingPiece = (b: BuildingSpec): Piece => ({
  g: buildingGeometry(b.w, b.h, b.d),
  m: facade(b.wall),
  p: [b.p[0], b.p[1] + b.h / 2, b.p[2]],
  r: [0, b.ry ?? 0, 0],
});

/** A building with rows of windows, standing on y = p[1] (one that can appear or vanish; else batch it). */
export const Building: React.FC<{p: Vec3; w: number; h: number; d: number; wall?: string; ry?: number}> = ({
  p,
  w,
  h,
  d,
  wall = '#c9ced6',
  ry = 0,
}) => {
  const k = usePresence();
  return <mesh geometry={buildingGeometry(w, h, d)} material={facade(wall)} position={[p[0], p[1] + (h / 2) * k, p[2]]} rotation={[0, ry, 0]} scale={k} />;
};

/** A small Japanese house with a hipped roof. */
export const House: React.FC<{p: Vec3; w: number; d: number; h: number; wall: string; roof: string; ry?: number}> = ({
  p,
  w,
  d,
  h,
  wall,
  roof,
  ry = 0,
}) => (
  <group position={p} rotation={[0, ry, 0]} scale={usePresence()}>
    <mesh geometry={GEO.box} material={lambert(wall)} position={[0, h / 2, 0]} scale={[w, h, d]} />
    <mesh geometry={GEO.roof} material={lambert(roof)} position={[0, h + 0.85, 0]} rotation={[0, Math.PI / 4, 0]} scale={[w * 0.78, 1.7, d * 0.78]} />
    <mesh geometry={GEO.box} material={lambert('#5b4636')} position={[0, 1.0, d / 2 + 0.02]} scale={[0.9, 2.0, 0.05]} />
    <mesh geometry={GEO.box} material={lambert('#6f8193')} position={[w * 0.27, h * 0.62, d / 2 + 0.02]} scale={[w * 0.22, 0.9, 0.05]} />
  </group>
);

/** A red-and-white lattice tower (Tokyo Tower-like), base on p; `height` about 330 in the city. */
export const Tower: React.FC<{p: Vec3; height: number}> = ({p, height}) => {
  const bands = 9;
  const radius = (k: number) => height * (0.17 * Math.pow(1 - k, 1.6) + 0.012);
  return (
    <group position={p} scale={usePresence()}>
      <Model name="tower">
      {Array.from({length: bands}, (_, i) => {
        const k0 = (i / bands) * 0.86;
        const k1 = ((i + 1) / bands) * 0.86;
        return (
          <mesh key={i} material={lambert(i % 2 === 0 ? '#e5482d' : '#f4f1ec')} position={[0, ((k0 + k1) / 2) * height, 0]} rotation={[0, Math.PI / 4, 0]}>
            <cylinderGeometry args={[radius(k1), radius(k0), (k1 - k0) * height, 4, 1, true]} />
          </mesh>
        );
      })}
      <mesh geometry={GEO.box} material={lambert('#f4f1ec')} position={[0, height * 0.45, 0]} scale={[height * 0.13, height * 0.035, height * 0.13]} />
      <mesh geometry={GEO.box} material={lambert('#f4f1ec')} position={[0, height * 0.75, 0]} scale={[height * 0.06, height * 0.02, height * 0.06]} />
      <mesh geometry={GEO.cyl} material={lambert('#e5482d')} position={[0, height * 0.93, 0]} scale={[height * 0.006, height * 0.14, height * 0.006]} />
      </Model>
    </group>
  );
};

/** A utility pole with a cross-arm, leaning by `lean` radians around its foot. */
export const Pole: React.FC<{p: Vec3; lean?: number; side?: number}> = ({p, lean = 0, side = 1}) => (
  <group position={p} rotation={[0, 0, lean * side]} scale={usePresence()}>
    <mesh geometry={GEO.cyl} material={lambert('#9da3a8')} position={[0, 5, 0]} scale={[0.14, 10, 0.14]} />
    <mesh geometry={GEO.box} material={lambert('#6b7177')} position={[0, 9.2, 0]} scale={[1.8, 0.14, 0.14]} />
    <mesh geometry={GEO.cyl} material={lambert('#7d848b')} position={[-0.45 * side, 8.2, 0]} scale={[0.32, 0.8, 0.32]} />
  </group>
);

/** A wire between two points (a thin dark box). */
export const Wire: React.FC<{a: Vec3; b: Vec3}> = ({a, b}) => {
  const mid: Vec3 = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2 - 0.25, (a[2] + b[2]) / 2];
  const length = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
  const heading = Math.atan2(b[0] - a[0], b[2] - a[2]);
  const pitch = -Math.atan2(b[1] - a[1], Math.hypot(b[0] - a[0], b[2] - a[2]));
  return <mesh geometry={GEO.box} material={lambert('#2a2d31')} position={mid} rotation={[pitch, heading, 0, 'YXZ']} scale={[0.04, 0.04, length]} />;
};

// ---------------------------------------------------------------------------------------------------------------
// Signs with Japanese text: what makes a scene recognisably Japanese at once: tsunami signs, a bear warning, shop
// signboards. The text is drawn on a canvas with the system's Japanese font.

export type SignIcon = 'none' | 'tsunami' | 'bear' | 'evacuate' | 'arrow';

function drawIcon(ctx: CanvasRenderingContext2D, icon: SignIcon, x: number, y: number, s: number, color: string) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(s / 100, s / 100);
  ctx.fillStyle = color;
  ctx.strokeStyle = color;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  if (icon === 'tsunami' || icon === 'evacuate') {
    // a wave rolling in from the left
    ctx.lineWidth = 9;
    ctx.beginPath();
    ctx.moveTo(-48, 30);
    ctx.bezierCurveTo(-46, -20, -8, -38, 6, -10);
    ctx.bezierCurveTo(-8, -18, -22, -8, -18, 8);
    ctx.lineTo(-10, 30);
    ctx.closePath();
    ctx.fill();
    if (icon === 'evacuate') {
      // a person running up a slope, away from the wave
      ctx.beginPath();
      ctx.moveTo(4, 44);
      ctx.lineTo(50, 4);
      ctx.lineTo(50, 44);
      ctx.closePath();
      ctx.fill();
      ctx.beginPath();
      ctx.arc(30, -30, 8, 0, Math.PI * 2);
      ctx.fill();
      ctx.lineWidth = 8;
      ctx.beginPath();
      ctx.moveTo(26, -18);
      ctx.lineTo(18, 4);
      ctx.lineTo(8, 14);
      ctx.moveTo(18, 4);
      ctx.lineTo(30, 10);
      ctx.moveTo(24, -12);
      ctx.lineTo(38, -4);
      ctx.moveTo(24, -12);
      ctx.lineTo(10, -8);
      ctx.stroke();
    }
  } else if (icon === 'bear') {
    ctx.beginPath();
    ctx.ellipse(-4, 6, 40, 24, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(36, -10, 17, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(30, -26, 6, 0, Math.PI * 2);
    ctx.arc(44, -24, 6, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillRect(-36, 20, 13, 26);
    ctx.fillRect(-16, 22, 13, 24);
    ctx.fillRect(8, 22, 13, 24);
    ctx.fillRect(24, 18, 13, 28);
  } else if (icon === 'arrow') {
    ctx.beginPath();
    ctx.moveTo(-40, -12);
    ctx.lineTo(10, -12);
    ctx.lineTo(10, -34);
    ctx.lineTo(46, 0);
    ctx.lineTo(10, 34);
    ctx.lineTo(10, 12);
    ctx.lineTo(-40, 12);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
}

const signTextures = new Map<string, THREE.CanvasTexture>();
function signTexture(w: number, h: number, lines: string[], bg: string, fg: string, icon: SignIcon, vertical: boolean) {
  const key = JSON.stringify([w, h, lines, bg, fg, icon, vertical]);
  let found = signTextures.get(key);
  if (!found) {
    const px = Math.min(1024, Math.round(Math.max(w, h) * 256)) / Math.max(w, h);
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(w * px);
    canvas.height = Math.round(h * px);
    const ctx = canvas.getContext('2d') as CanvasRenderingContext2D;
    const W = canvas.width;
    const H = canvas.height;
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);
    ctx.strokeStyle = fg;
    ctx.lineWidth = Math.max(4, Math.min(W, H) * 0.05);
    ctx.strokeRect(ctx.lineWidth, ctx.lineWidth, W - ctx.lineWidth * 2, H - ctx.lineWidth * 2);
    ctx.fillStyle = fg;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const font = (size: number) => `700 ${size}px "Noto Sans CJK JP", "Noto Sans JP", "IPAGothic", sans-serif`;
    if (vertical) {
      // a vertical shop signboard: one character under the other
      const chars = [...lines.join('')];
      const size = Math.min(W * 0.72, (H * 0.86) / Math.max(1, chars.length));
      ctx.font = font(size);
      chars.forEach((ch, i) => ctx.fillText(ch, W / 2, H * 0.07 + size * (i + 0.5)));
    } else {
      const iconSize = icon === 'none' ? 0 : Math.min(H * 0.62, W * 0.42);
      const textLeft = icon === 'none' ? 0 : iconSize * 1.1 + W * 0.04;
      if (icon !== 'none') drawIcon(ctx, icon, W * 0.04 + iconSize * 0.55, H / 2, iconSize, fg);
      const room = W - textLeft - W * 0.06;
      const longest = Math.max(1, ...lines.map((line) => [...line].length));
      const size = Math.min((H * 0.8) / lines.length / 1.15, room / longest);
      ctx.font = font(size);
      lines.forEach((line, i) => ctx.fillText(line, textLeft + (W - textLeft) / 2, H / 2 + (i - (lines.length - 1) / 2) * size * 1.15));
    }
    found = new THREE.CanvasTexture(canvas);
    found.colorSpace = THREE.SRGBColorSpace;
    signTextures.set(key, found);
  }
  return found;
}

/**
 * A sign board with Japanese text, centre at p, facing +z before `ry`; w x h metres. `post`: height of a post
 * under it (0 = no post, e.g. on a wall). `vertical`: characters one under the other (shop signboard).
 */
export const TextSign: React.FC<{
  p: Vec3;
  w: number;
  h: number;
  lines: string[];
  bg: string;
  fg: string;
  icon?: SignIcon;
  ry?: number;
  post?: number;
  vertical?: boolean;
}> = ({p, w, h, lines, bg, fg, icon = 'none', ry = 0, post = 0, vertical = false}) => {
  const text = lines.join('\n');
  const material = useMemo(
    () => new THREE.MeshBasicMaterial({map: signTexture(w, h, text.split('\n'), bg, fg, icon, vertical), toneMapped: false}),
    [w, h, text, bg, fg, icon, vertical],
  );
  return (
    <group position={p} rotation={[0, ry, 0]} scale={usePresence()}>
      <mesh geometry={GEO.plane} material={material} scale={[w, h, 1]} position={[0, 0, 0.03]} />
      <mesh geometry={GEO.box} material={lambert('#8d949b')} scale={[w + 0.06, h + 0.06, 0.05]} />
      {post > 0 && <mesh geometry={GEO.cyl} material={lambert('#9aa1a8')} position={[0, -h / 2 - post / 2, -0.04]} scale={[0.06, post, 0.06]} />}
    </group>
  );
};

/** The Japanese "danger" triangle (yellow, black border) with an icon, on a post, plus a text panel under it. */
export const WarningSign: React.FC<{p: Vec3; icon: SignIcon; text: string; ry?: number; size?: number}> = ({p, icon, text, ry = 0, size = 1}) => {
  const triangle = useMemo(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 230;
    const ctx = canvas.getContext('2d') as CanvasRenderingContext2D;
    ctx.fillStyle = '#ffd400';
    ctx.strokeStyle = '#111111';
    ctx.lineWidth = 16;
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(128, 14);
    ctx.lineTo(244, 218);
    ctx.lineTo(12, 218);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    drawIcon(ctx, icon, 128, 150, 96, '#111111');
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    return new THREE.MeshBasicMaterial({map: texture, transparent: true, alphaTest: 0.5, toneMapped: false});
  }, [icon]);
  return (
    <group position={p} rotation={[0, ry, 0]} scale={size * usePresence()}>
      <mesh geometry={GEO.cyl} material={lambert('#a7adb3')} position={[0, 1.3, -0.05]} scale={[0.05, 2.6, 0.05]} />
      <mesh geometry={GEO.plane} material={triangle} position={[0, 2.35, 0]} scale={[1.0, 0.9, 1]} />
      <PresenceK.Provider value={1}>
        <TextSign p={[0, 1.55, 0]} w={0.95} h={0.42} lines={[text]} bg="#ffffff" fg="#111111" />
      </PresenceK.Provider>
    </group>
  );
};

// ---------------------------------------------------------------------------------------------------------------
// Animals.

/** An Asian black bear on four legs, facing +z before `heading` (about 1.5 long; a cub: scale 0.5). */
export const Bear: React.FC<{p: Vec3; heading?: number; stride?: number; moving?: number; rear?: number; scale?: number}> = ({
  p,
  heading = 0,
  stride = 0,
  moving = 0,
  rear = 0,
  scale = 1,
}) => {
  const swing = Math.sin(stride * 2.6) * 0.5 * moving;
  const fur = lambert('#1c1a1a');
  return (
    <group position={p} rotation={[0, heading, 0]} scale={scale * usePresence()}>
      <Model name="bear">
      <group rotation={[-rear * 1.0, 0, 0]} position={[0, 0, -0.3 * rear]}>
        <mesh geometry={GEO.ball} material={fur} position={[0, 0.78, 0]} scale={[0.5, 0.42, 0.78]} />
        <mesh geometry={GEO.ball} material={fur} position={[0, 0.98, 0.72]} scale={0.3} />
        <mesh geometry={GEO.box} material={lambert('#5c4a3d')} position={[0, 0.92, 0.98]} scale={[0.16, 0.13, 0.2]} />
        {[-1, 1].map((side) => (
          <mesh key={side} geometry={GEO.ball} material={fur} position={[side * 0.2, 1.24, 0.66]} scale={0.09} />
        ))}
        <mesh geometry={GEO.box} material={lambert('#eceae4')} position={[0, 0.86, 0.58]} rotation={[0.3, 0, 0]} scale={[0.34, 0.06, 0.06]} />
        {[-1, 1].map((side) =>
          [-1, 1].map((end) => (
            <group key={`${side}${end}`} position={[side * 0.26, 0.58, end * 0.42]} rotation={[(side * end > 0 ? 1 : -1) * swing, 0, 0]}>
              <mesh geometry={GEO.box} material={fur} position={[0, -0.28, 0]} scale={[0.2, 0.56, 0.22]} />
            </group>
          )),
        )}
      </group>
      </Model>
    </group>
  );
};

// ---------------------------------------------------------------------------------------------------------------
// Particles: ash, dust. A pure function of time, in a box just ahead of the camera (whatever the shot), or around
// a fixed centre.

export const Flakes: React.FC<{
  count: number;
  t: number;
  center?: Vec3;
  size?: Vec3;
  color?: string;
  fall?: number;
  flake?: number;
}> = ({count, t, center, size = [40, 30, 40], color = '#8a8580', fall = 2.2, flake = 0.09}) => {
  const camera = useThree((state) => state.camera);
  const max = 2400;
  const seeds = useMemo(() => {
    const r = rng(77);
    return Array.from({length: max}, () => [r(), r(), r(), r()]);
  }, []);
  const ref = useRef<THREE.InstancedMesh>(null);
  const geometry = useMemo(() => new THREE.TetrahedronGeometry(1, 0), []);
  useLayoutEffect(() => {
    const mesh = ref.current;
    if (!mesh) return;
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const e = new THREE.Euler();
    const s = new THREE.Vector3(flake, flake, flake);
    const v = new THREE.Vector3();
    const n = Math.min(max, Math.max(0, Math.round(count)));
    // the box sits in front of the camera (set by the camera rig earlier in this same commit)
    const ahead = new THREE.Vector3();
    camera.getWorldDirection(ahead);
    const c = center ?? [camera.position.x + ahead.x * size[2] * 0.5, camera.position.y + ahead.y * size[2] * 0.5, camera.position.z + ahead.z * size[2] * 0.5];
    for (let i = 0; i < n; i++) {
      const [a, b, cz, d] = seeds[i];
      const y = (((b * size[1] - t * fall * (0.7 + 0.6 * d)) % size[1]) + size[1]) % size[1];
      v.set(c[0] + (a - 0.5) * size[0] + Math.sin(t * 0.8 + i) * 0.4, c[1] - size[1] / 2 + y, c[2] + (cz - 0.5) * size[2]);
      e.set(t * (1 + d) + i, t * 0.7 + i * 0.3, 0);
      q.setFromEuler(e);
      m.compose(v, q, s);
      mesh.setMatrixAt(i, m);
    }
    mesh.count = n;
    mesh.instanceMatrix.needsUpdate = true;
  });
  return <instancedMesh ref={ref} args={[geometry, lambert(color), max]} frustumCulled={false} />;
};
