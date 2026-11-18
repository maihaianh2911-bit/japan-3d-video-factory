// city-street (earthquake; also a Tokyo street for k14): a road with a crossing, sidewalks, buildings with
// Japanese signboards, utility poles and wires, a vending machine, a 止まれ sign, people and cars, a park down
// the street on the right, a red-and-white tower at the end of the street. The street runs along z (-z ahead).
import React, {useMemo} from 'react';
import * as THREE from 'three';
import type {Vec3} from './catalogue';
import {
  along,
  Batch,
  buildingPiece,
  Car,
  CAR_COLORS,
  CROWD,
  Daylight,
  Flakes,
  GEO,
  lambert,
  movingOf,
  Person,
  type Piece,
  Pole,
  Presence,
  rng,
  SkyDome,
  TextSign,
  Tower,
  treePieces,
  wobble,
  Wire,
  YOU,
  type BuildingSpec,
} from './parts';
import type {SceneProps} from './types';

const SIGNS: {text: string; bg: string; fg: string}[] = [
  {text: '薬局', bg: '#ffffff', fg: '#1b5fae'},
  {text: 'ラーメン', bg: '#c62828', fg: '#ffffff'},
  {text: '居酒屋', bg: '#1f2a44', fg: '#ffd54f'},
  {text: '歯科', bg: '#ffffff', fg: '#2e7d32'},
  {text: '不動産', bg: '#0d47a1', fg: '#ffffff'},
  {text: '書店', bg: '#fff3c4', fg: '#5d4037'},
  {text: '喫茶', bg: '#4e342e', fg: '#fff8e1'},
  {text: 'カラオケ', bg: '#6a1b9a', fg: '#ffffff'},
];
const POLE_Z = Array.from({length: 9}, (_, i) => 30 - i * 22);

const StopSign: React.FC<{p: Vec3}> = ({p}) => {
  const material = useMemo(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 230;
    const ctx = canvas.getContext('2d') as CanvasRenderingContext2D;
    ctx.fillStyle = '#d32f2f';
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 12;
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(14, 14);
    ctx.lineTo(242, 14);
    ctx.lineTo(128, 218);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.font = '700 46px "Noto Sans CJK JP", "Noto Sans JP", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('止まれ', 128, 78);
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    return new THREE.MeshBasicMaterial({map: texture, transparent: true, alphaTest: 0.5, toneMapped: false});
  }, []);
  return (
    <group position={p}>
      <mesh geometry={GEO.cyl} material={lambert('#a7adb3')} position={[0, 1.3, -0.05]} scale={[0.05, 2.6, 0.05]} />
      <mesh geometry={GEO.plane} material={material} position={[0, 2.3, 0]} scale={[0.9, 0.8, 1]} />
    </group>
  );
};

/** The still poles and wires as pieces (the same shapes as <Pole> and <Wire> standing straight). */
function polePieces(): Piece[] {
  const out: Piece[] = [];
  for (const side of [-1, 1]) {
    POLE_Z.forEach((z, i) => {
      const x = side * 8.6;
      out.push({g: GEO.cyl, m: '#9da3a8', p: [x, 5, z], s: [0.14, 10, 0.14]});
      out.push({g: GEO.box, m: '#6b7177', p: [x, 9.2, z], s: [1.8, 0.14, 0.14]});
      out.push({g: GEO.cyl, m: '#7d848b', p: [x + 0.45 * side, 8.2, z], s: [0.32, 0.8, 0.32]});
      if (i < POLE_Z.length - 1) {
        for (const drop of [0, 0.6]) out.push({g: GEO.box, m: '#2a2d31', p: [x, 9.2 - drop - 0.25, z - 11], s: [0.04, 0.04, 22]});
      }
    });
  }
  return out;
}

/** The poles and wires: one batch while they stand still (the usual case), else each one leaning and swaying. */
const Poles: React.FC<{lean: number; sway: (seed: number) => number; still: Piece[]}> = ({lean, sway, still}) => {
  if (lean < 0.001 && Math.abs(sway(0)) < 1e-6) return <Batch pieces={still} />;
  return (
    <>
      {[-1, 1].map((side) =>
        POLE_Z.map((z, i) => {
          const angle = (k: number) => lean * 0.32 * (k % 2 === 0 ? 1 : 0.5) + sway(k + side * 7);
          const top = (k: number, at: number): Vec3 => [side * 8.6 - Math.sin(angle(k) * side) * 9.2, 9.2 * Math.cos(angle(k)), at];
          const a = top(i, z);
          const b = top(i + 1, z - 22);
          return (
            <React.Fragment key={`${side}${i}`}>
              <Pole p={[side * 8.6, 0, z]} lean={angle(i)} side={-side} />
              {i < POLE_Z.length - 1 && <Wire a={a} b={b} />}
              {i < POLE_Z.length - 1 && <Wire a={[a[0], a[1] - 0.6, a[2]]} b={[b[0], b[1] - 0.6, b[2]]} />}
            </React.Fragment>
          );
        }),
      )}
    </>
  );
};

export const CityStreet: React.FC<SceneProps> = ({t, d, shake}) => {
  const layout = useMemo(() => {
    const r = rng(29);
    const walls = ['#c9ced6', '#d8d2c4', '#b7bec8', '#e2ddd3', '#aeb7c2', '#cfc6b8', '#9fa9b5'];
    const buildings: BuildingSpec[] = [];
    const signs: {p: Vec3; sign: (typeof SIGNS)[number]; h: number}[] = [];
    for (const side of [-1, 1]) {
      let z = 40;
      while (z > -320) {
        const depth = 10 + r() * 9;
        const park = side === 1 && z < -42 && z > -92;
        if (!park) {
          const h = 10 + r() * (z < -120 ? 40 : 26);
          buildings.push({p: [side * (10 + 8), 0, z - depth / 2], w: 16, h, d: depth - 0.6, wall: walls[Math.floor(r() * walls.length)]});
          if (z > -150 && r() < 0.7) {
            const sign = SIGNS[Math.floor(r() * SIGNS.length)];
            signs.push({p: [side * 9.1, 4.2 + r() * 3, z - depth / 2], sign, h: 2.4 + [...sign.text].length * 0.3});
          }
        }
        z -= depth;
      }
    }
    const flat = (m: string, p: Vec3, s: Vec3): Piece => ({g: GEO.plane, m, r: [-Math.PI / 2, 0, 0], p, s});
    const scenery: Piece[] = [
      flat('#8d9096', [0, -0.02, -300], [1600, 1400, 1]),
      flat('#4d5157', [0, 0, -150], [12, 420, 1]),
      flat('#86b26a', [48, 0.01, -67], [76, 50, 1]),
      ...Array.from({length: 40}, (_, i) => flat('#eceff1', [0, 0.02, 30 - i * 9], [0.18, 4.5, 1])),
      ...Array.from({length: 7}, (_, i) => flat('#f5f5f5', [-5.1 + i * 1.7, 0.03, 0], [0.9, 4.2, 1])),
      ...[-1, 1].map((side): Piece => ({g: GEO.box, m: '#b4b7bc', p: [side * 8, 0.08, -150], s: [3.8, 0.16, 420]})),
      ...buildings.map(buildingPiece),
      ...Array.from({length: 22}, (_, i) => treePieces([16 + r() * 50, 0, -48 - r() * 40], 1.3 + (i % 3) * 0.25)).flat(),
    ];
    const people = Array.from({length: 14}, (_, i) => {
      const side = i % 2 === 0 ? -1 : 1;
      const x = side * (7 + r() * 1.8);
      const z = 18 - r() * 60;
      const path: Vec3[] = [
        [x, 0, z],
        [side === 1 ? x : 4, 0, Math.min(z, -10) - r() * 8],
        [8.5, 0, -46],
        [20 + r() * 28, 0, -56 - r() * 26],
      ];
      return {path, delay: r() * 0.15, clothes: CROWD[i % CROWD.length], heading: r() * Math.PI * 2};
    });
    const cars = Array.from({length: 6}, (_, i) => ({lane: i % 2 === 0 ? -3 : 3, z: -4 - i * 26 - r() * 8, color: CAR_COLORS[i % CAR_COLORS.length]}));
    return {scenery, signs, people, cars, poles: polePieces()};
  }, []);

  const lean = d('lean');
  const dust = d('dust');
  const sway = (seed: number) => shake * 0.06 * wobble(t * 0.8, seed);
  const youPath: Vec3[] = [[6.8, 0, 9], [8.2, 0, -10], [8.5, 0, -46], [24, 0, -60]];
  const you = along(youPath, d('go:you'));
  const fogColor = new THREE.Color('#d7e3ef').lerp(new THREE.Color('#b9b2a6'), dust);

  return (
    <>
      <SkyDome top="#5f9be0" horizon="#d7e3ef" />
      <fog attach="fog" args={[fogColor, 80 - dust * 60, 2600 - dust * 2200]} />
      <Daylight dir={[-60, 90, 40]} />
      <Batch pieces={layout.scenery} />
      <Presence k={d('show:signs')}>
        {layout.signs.map((s, i) => (
          <group key={i} position={[s.p[0], s.p[1] - lean * (s.p[1] - 0.6) * (i % 3 === 0 ? 1 : 0), s.p[2]]} rotation={[sway(i), 0, lean * (i % 3 === 0 ? 1.2 : 0.15)]}>
            <TextSign p={[0, 0, 0]} w={0.95} h={s.h} lines={[s.sign.text]} bg={s.sign.bg} fg={s.sign.fg} vertical />
          </group>
        ))}
      </Presence>
      <Presence k={d('show:poles')}>
        <Poles lean={lean} sway={sway} still={layout.poles} />
      </Presence>
      <Presence k={d('show:vending')}>
        <group position={[8.7, 0, -16]} rotation={[0, -Math.PI / 2, lean * 0.4]}>
          <mesh geometry={GEO.box} material={lambert('#e53935')} position={[0, 0.95, 0]} scale={[1.0, 1.9, 0.8]} />
          <mesh geometry={GEO.box} material={lambert('#e3f2fd', {emissive: '#5c7ea8'})} position={[0, 1.25, 0.41]} scale={[0.8, 0.8, 0.02]} />
        </group>
      </Presence>
      <StopSign p={[7.4, 0, 4]} />
      <Presence k={d('show:tower')}>
        <Tower p={[0, 0, -760]} height={333} />
      </Presence>
      <Presence k={d('show:people')}>
        {layout.people.map((person, i) => {
          const go = Math.max(0, (d('go:people') - person.delay) / (1 - person.delay));
          const at = along(person.path, go);
          const length = along(person.path, 1).length;
          const moving = go > 0.001 && go < 0.999 ? movingOf(d, 'go:people', t, length) : 0;
          return <Person key={i} p={[at.x, 0, at.z]} heading={go > 0.001 ? at.heading : person.heading} stride={at.length + i} moving={moving} clothes={person.clothes} />;
        })}
      </Presence>
      <Presence k={d('show:cars')}>
        {layout.cars.map((car, i) => {
          const dir = car.lane < 0 ? 1 : -1;
          return <Car key={i} p={[car.lane, 0, car.z + dir * 140 * d('go:cars')]} heading={dir > 0 ? 0 : Math.PI} color={car.color} />;
        })}
      </Presence>
      <Presence k={d('show:you')}>
        <Person
          p={[you.x, 0, you.z]}
          heading={d('go:you') > 0.001 ? you.heading : -Math.PI / 2}
          stride={you.length}
          moving={movingOf(d, 'go:you', t, along(youPath, 1).length)}
          duck={d('duck')}
          clothes={YOU}
        />
      </Presence>
      {dust > 0.02 && <Flakes count={dust * 1400} t={t} color="#c8bfae" fall={0.6} flake={0.07} />}
    </>
  );
};
