// ash-city (Mt Fuji eruption): a city with a road along z (-z ahead), an elevated railway with a train across it,
// a station building, people and cars, Mt Fuji far away on the horizon with an eruption plume. Dials: plume,
// ash (falling ash, grey layers on the ground and the roofs), dark (the sky darkens under the ash cloud).
import React, {useLayoutEffect, useMemo, useRef} from 'react';
import * as THREE from 'three';
import type {Vec3} from './catalogue';
import {
  along,
  Batch,
  Building,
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
  Presence,
  rng,
  SkyDome,
  TextSign,
  usePresence,
  Volcano,
  YOU,
} from './parts';
import type {SceneProps} from './types';

const FUJI: Vec3 = [-320, 0, -1300];
const FUJI_HEIGHT = 420;
const STATION: Vec3 = [-17, 0, -12];

const Plume: React.FC<{k: number; t: number}> = ({k, t}) => {
  const puffs = useMemo(() => {
    const r = rng(5);
    return Array.from({length: 30}, (_, i) => ({h: i / 30, x: (r() - 0.5) * 2, z: (r() - 0.5) * 2, s: 0.7 + r() * 0.6, phase: r() * 6}));
  }, []);
  if (k <= 0.001) return null;
  const top = 900 * k;
  return (
    <group position={[FUJI[0], FUJI_HEIGHT - 10, FUJI[2]]}>
      {puffs.map((puff, i) => {
        const y = puff.h * top;
        const spread = 30 + puff.h * 160 * k;
        const size = (24 + puff.h * 110) * puff.s * Math.min(1, k * 2);
        return (
          <mesh
            key={i}
            geometry={GEO.ball}
            material={lambert(i % 3 === 0 ? '#6b6560' : '#57514c')}
            position={[puff.x * spread + Math.sin(t * 0.4 + puff.phase) * 8, y, puff.z * spread]}
            scale={[size, size * 0.8, size]}
          />
        );
      })}
    </group>
  );
};

/** The grey layer of ash on every roof: one instanced mesh, as thick as the ash dial says. */
const RoofAsh: React.FC<{roofs: {p: Vec3; w: number; h: number; d: number}[]; ash: number}> = ({roofs, ash}) => {
  const ref = useRef<THREE.InstancedMesh>(null);
  useLayoutEffect(() => {
    const mesh = ref.current;
    if (!mesh) return;
    const m = new THREE.Matrix4();
    roofs.forEach((b, i) => {
      m.makeScale(b.w, Math.max(0.001, ash * 0.4), b.d);
      m.setPosition(b.p[0], b.h + ash * 0.2, b.p[2]);
      mesh.setMatrixAt(i, m);
    });
    mesh.instanceMatrix.needsUpdate = true;
  }, [roofs, ash]);
  if (ash <= 0.05) return null;
  return <instancedMesh ref={ref} args={[GEO.box, lambert('#a7a29b'), roofs.length]} frustumCulled={false} />;
};

/** A train of `cars` cars running along x on the viaduct (z = -20, deck at 8 m). */
const Train: React.FC<{x: number; ash: number}> = ({x, ash}) => {
  const k = usePresence();
  return (
    <group position={[x, 8.6, -20]} scale={k}>
      {Array.from({length: 6}, (_, i) => (
        <group key={i} position={[-i * 20.5, 0, 0]}>
          <mesh geometry={GEO.box} material={lambert('#e8ecef')} position={[0, 1.8, 0]} scale={[20, 3.3, 2.9]} />
          <mesh geometry={GEO.box} material={lambert('#2e7d32')} position={[0, 1.2, 0]} scale={[20.05, 0.5, 2.95]} />
          <mesh geometry={GEO.box} material={lambert('#33414f')} position={[0, 2.5, 0]} scale={[19, 0.9, 2.95]} />
          {ash > 0.05 && <mesh geometry={GEO.box} material={lambert('#9c968f')} position={[0, 3.5 + ash * 0.15, 0]} scale={[20, ash * 0.3, 2.9]} />}
        </group>
      ))}
    </group>
  );
};

export const AshCity: React.FC<SceneProps> = ({t, d}) => {
  const layout = useMemo(() => {
    const r = rng(61);
    const walls = ['#c9ced6', '#d6d0c3', '#b5bcc6', '#e1dcd2', '#a9b3bf'];
    const buildings: {p: Vec3; w: number; h: number; d: number; wall: string}[] = [];
    for (let x = -260; x <= 260; x += 26) {
      for (let z = 50; z >= -700; z -= 26) {
        if (Math.abs(x) < 16) continue; // the road
        if (z < -8 && z > -34) continue; // the railway
        if (Math.abs(x - STATION[0]) < 14 && Math.abs(z - STATION[2]) < 14) continue;
        if (r() < 0.18) continue;
        const far = Math.min(1, Math.max(0, (60 - z) / 500));
        buildings.push({
          p: [x + (r() - 0.5) * 6, 0, z + (r() - 0.5) * 6],
          w: 14 + r() * 8,
          h: 10 + r() * (16 + 60 * far),
          d: 14 + r() * 8,
          wall: walls[Math.floor(r() * walls.length)],
        });
      }
    }
    const people = Array.from({length: 12}, (_, i) => {
      const x = (i % 2 ? 1 : -1) * (8 + r() * 4);
      const z = 26 - r() * 30;
      return {path: [[x, 0, z], [-8, 0, -8 + r() * 4], [STATION[0] + 6.5, 0, STATION[2] + 1]] as Vec3[], delay: r() * 0.2, clothes: CROWD[i % CROWD.length], heading: r() * 6};
    });
    const cars = Array.from({length: 6}, (_, i) => ({lane: i % 2 ? 3 : -3, z: 30 - i * 30, color: CAR_COLORS[(i + 2) % CAR_COLORS.length]}));
    // the city, the road and the viaduct never move: one batch (a few meshes) instead of hundreds
    const scenery: Piece[] = [
      {g: GEO.plane, m: '#50545a', r: [-Math.PI / 2, 0, 0], p: [0, 0.02, -300], s: [12, 800, 1]},
      ...buildings.map((b) => buildingPiece(b)),
      {g: GEO.box, m: '#b9bdc2', p: [0, 7.8, -20], s: [1400, 1.2, 9]},
      ...Array.from({length: 30}, (_, i): Piece => ({g: GEO.box, m: '#a3a8ae', p: [-560 + i * 40, 3.6, -20], s: [1.6, 7.2, 1.6]})),
    ];
    return {buildings, scenery, people, cars};
  }, []);

  const ash = d('ash');
  const dark = d('dark');
  const top = new THREE.Color('#5d97da').lerp(new THREE.Color('#38332e'), dark);
  const horizon = new THREE.Color('#d9e6f2').lerp(new THREE.Color('#7a6f63'), Math.max(dark, ash * 0.6));
  const ground = new THREE.Color('#7f8a72').lerp(new THREE.Color('#a29d96'), ash);
  const groundMat = useMemo(() => new THREE.MeshLambertMaterial({flatShading: true}), []);
  groundMat.color.copy(ground);
  const youPath: Vec3[] = [[5, 0, 20], [-8, 0, -6], [STATION[0] + 6.5, 0, STATION[2] + 1]];
  const you = along(youPath, d('go:you'));

  return (
    <>
      <SkyDome top={`#${top.getHexString()}`} horizon={`#${horizon.getHexString()}`} />
      <fog attach="fog" args={[horizon, 120 - ash * 90, 2600 - ash * 2000]} />
      <Daylight dim={dark * 0.75 + ash * 0.15} />
      <mesh geometry={GEO.plane} material={groundMat} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0, -700]} scale={[4000, 3000, 1]} />
      <Batch pieces={layout.scenery} />
      <RoofAsh roofs={layout.buildings} ash={ash} />
      {ash > 0.05 && (
        <mesh geometry={GEO.plane} material={lambert('#a39e97')} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.04 + ash * 0.05, -300]} scale={[12 * ash, 800, 1]} />
      )}
      <Presence k={d('show:fuji')}>
        <Volcano p={FUJI} height={FUJI_HEIGHT} radius={640} />
      </Presence>
      <Plume k={d('plume')} t={t} />
      {/* the station and the train */}
      <Building p={STATION} w={20} h={7} d={12} wall="#dfe2e6" />
      <TextSign p={[STATION[0], 5.6, STATION[2] + 6.1]} w={6} h={1.3} lines={['駅']} bg="#ffffff" fg="#1d3557" />
      <Presence k={d('show:train')}>
        <Train x={-180 + 420 * d('go:train')} ash={ash} />
      </Presence>
      <Presence k={d('show:cars')}>
        {layout.cars.map((car, i) => {
          const dir = car.lane < 0 ? 1 : -1;
          return <Car key={i} p={[car.lane, 0, car.z + dir * 90 * d('go:cars')]} heading={dir > 0 ? 0 : Math.PI} color={car.color} />;
        })}
      </Presence>
      <Presence k={d('show:people')}>
        {layout.people.map((person, i) => {
          const go = Math.max(0, (d('go:people') - person.delay) / (1 - person.delay));
          if (go > 0.995) return null; // indoors
          const at = along(person.path, go);
          const moving = go > 0.001 ? movingOf(d, 'go:people', t, 40) : 0;
          return <Person key={i} p={[at.x, 0, at.z]} heading={go > 0.001 ? at.heading : person.heading} stride={at.length + i} moving={moving} clothes={person.clothes} />;
        })}
      </Presence>
      <Presence k={d('show:you') * (d('go:you') > 0.995 ? 0 : 1)}>
        <Person p={[you.x, 0, you.z]} heading={d('go:you') > 0.001 ? you.heading : Math.PI} stride={you.length} moving={movingOf(d, 'go:you', t, 40)} clothes={YOU} />
      </Presence>
      {ash > 0.02 && <Flakes count={ash * 2200} t={t} />}
    </>
  );
};
