// beach-town (tsunami): the sea in front (-z), a sloping beach, a coastal road, a town of houses, a tsunami
// evacuation tower and building, a green hill behind (+z). Dials: water (sea level), wave (the tsunami front).
import React, {useMemo} from 'react';
import * as THREE from 'three';
import type {Vec3} from './catalogue';
import {
  along,
  Batch,
  Block,
  Building,
  Car,
  CAR_COLORS,
  CROWD,
  Daylight,
  GEO,
  Grows,
  housePieces,
  lambert,
  movingOf,
  Person,
  type Piece,
  Presence,
  rng,
  SkyDome,
  TextSign,
  treePieces,
  WarningSign,
  Water,
  YOU,
} from './parts';
import type {SceneProps} from './types';

const LAND = 0.6; // height of the town ground
const beachY = (z: number) => (z >= 0 ? LAND : Math.max(-3.4, LAND + (z / 45) * 4));
// the hill: an ellipsoid behind the town, top at (0, 24, 88)
const hillY = (x: number, z: number) => {
  const k = 1 - (x / 110) ** 2 - ((z - 88) / 34) ** 2;
  return k > 0 ? Math.max(LAND, -20 + 44 * Math.sqrt(k)) : LAND;
};
const groundY = (x: number, z: number) => (z < 0 ? beachY(z) : hillY(x, z));

const TOWER: Vec3 = [-14, LAND, 16];
const BUILDING: Vec3 = [18, LAND, 33];

// the tsunami front, seen from the side: a wall that rises to a crest and curls forward (u: forward, v: up)
const PROFILE: [number, number][] = [
  [-1.0, 0], [-0.55, 0.25], [-0.25, 0.62], [-0.08, 0.92], [0.04, 1.0], [0.13, 0.95], [0.17, 0.82],
  [0.1, 0.73], [0.02, 0.7], [0.0, 0.45], [0.06, 0],
];

const Wave: React.FC<{k: number; base: number; t: number}> = ({k, base, t}) => {
  const geometry = useMemo(() => {
    const shape = new THREE.Shape(PROFILE.map(([u, v]) => new THREE.Vector2(u, v)));
    const g = new THREE.ExtrudeGeometry(shape, {depth: 1, bevelEnabled: false, steps: 1});
    g.rotateY(-Math.PI / 2); // profile u along +z, extruded along -x
    g.translate(0.5, 0, 0);
    return g;
  }, []);
  if (k <= 0.001) return null;
  const front = -420 + 400 * k; // reaches the shore (z = -20) at k = 1
  const height = 1.5 + 8 * k;
  const width = 900;
  return (
    <group position={[0, base - 0.4, front + Math.sin(t * 2.1) * 0.3]}>
      <mesh geometry={geometry} material={lambert('#2f7fc0')} scale={[width, height, 34]} />
      <mesh geometry={GEO.box} material={lambert('#eef7ff')} position={[0, height * 1.0, 34 * 0.06]} scale={[width, height * 0.08, 34 * 0.1]} />
    </group>
  );
};

export const BeachTown: React.FC<SceneProps> = ({t, d}) => {
  const layout = useMemo(() => {
    const r = rng(13);
    const houses: {p: Vec3; w: number; d: number; h: number; wall: string; roof: string}[] = [];
    const walls = ['#f1ece2', '#e6dccb', '#d9d4cc', '#efe6d6', '#cfd6db'];
    const roofs = ['#4b5563', '#5b6b7f', '#7b4b3a', '#3f4a5a', '#6a5a4a'];
    for (const [z0, z1] of [[11, 21], [29, 40], [45, 56]]) {
      for (let x = -56; x <= 56; x += 9) {
        if (Math.abs(x) < 6) continue; // the main street
        for (let z = z0 + 3; z <= z1 - 2; z += 8) {
          if (Math.abs(x - TOWER[0]) < 8 && Math.abs(z - TOWER[2]) < 8) continue;
          if (x > -14 && x < -6 && z > 17 && z < 28) continue; // the stairs of the tower
          if (Math.abs(x - BUILDING[0]) < 11 && Math.abs(z - BUILDING[2]) < 9) continue;
          if (r() < 0.12) continue;
          houses.push({
            p: [x + (r() - 0.5) * 1.5, LAND, z + (r() - 0.5) * 1.2],
            w: 6 + r() * 2,
            d: 5.5 + r() * 2,
            h: 4.6 + r() * 2.4,
            wall: walls[Math.floor(r() * walls.length)],
            roof: roofs[Math.floor(r() * roofs.length)],
          });
        }
      }
    }
    const flat = (m: string, p: Vec3, s: Vec3): Piece => ({g: GEO.plane, m, r: [-Math.PI / 2, 0, 0], p, s});
    // everything that never moves, merged into a few meshes (fast to draw): ground, roads, houses, hill trees
    const scenery: Piece[] = [
      flat('#b9a77a', [0, -3.45, -260], [1400, 440, 1]),
      flat('#8fb26a', [0, LAND, 70], [1400, 140, 1]),
      flat('#5a5f66', [0, LAND + 0.02, 5.5], [1400, 6, 1]),
      flat('#6b7078', [0, LAND + 0.02, 34], [6, 50, 1]),
      flat('#6b7078', [0, LAND + 0.02, 25], [130, 4.5, 1]),
      flat('#6b7078', [0, LAND + 0.02, 42.5], [130, 4.5, 1]),
      flat('#f4f4f4', [0, LAND + 0.03, 5.5], [1400, 0.18, 1]),
      ...houses.map(housePieces).flat(),
    ];
    for (let i = 0; i < 46; i++) {
      const x = (r() - 0.5) * 150;
      const z = 62 + r() * 40;
      if (Math.abs(x) < 6) continue; // the path up the hill
      scenery.push(...treePieces([x, hillY(x, z) - 0.2, z], 1.6 + (i % 3) * 0.3, i % 2 ? '#4f8f3f' : '#5d9e48'));
    }
    const people = Array.from({length: 10}, (_, i) => {
      const x = -22 + i * 4.6 + (r() - 0.5) * 2;
      const z = -9 + r() * 6;
      const lane = (r() - 0.5) * 3;
      const path: Vec3[] = [
        [x, beachY(z), z],
        [x * 0.5, LAND, 5],
        [lane, LAND, 12],
        [lane, LAND, 57],
        [lane * 1.3, hillY(lane, 70), 70],
        [lane * 2 + (r() - 0.5) * 6, hillY(lane * 2, 84), 84],
      ];
      return {path, delay: r() * 0.18, clothes: CROWD[i % CROWD.length], start: r() * Math.PI * 2};
    });
    const cars = Array.from({length: 8}, (_, i) => ({
      x: -70 + i * 18 + (r() - 0.5) * 6,
      lane: i % 2 === 0 ? 4 : 7,
      color: CAR_COLORS[i % CAR_COLORS.length],
    }));
    return {scenery, people, cars};
  }, []);

  const water = d('water');
  const wave = d('wave');
  const youPath: Vec3[] = [
    [5, beachY(-3), -3],
    [2, LAND, 5],
    [0, LAND, 12],
    [0, LAND, 25],
    [-11, LAND, 25],
    [-11, LAND + 10.2, 19.6],
    [-15.5, LAND + 10.2, 15.5],
  ];
  const you = along(youPath, d('go:you'));
  const youLength = along(youPath, 1).length;

  return (
    <>
      <SkyDome top="#5b98dd" horizon="#d4e8fb" />
      <fog attach="fog" args={['#d4e8fb', 160, 950]} />
      <Daylight />
      {/* the beach, the hill, and the batch: sea floor, town ground, roads, houses, trees */}
      <mesh material={lambert('#e8d6a2')} rotation={[-Math.PI / 2 - Math.atan(4 / 45), 0, 0]} position={[0, LAND - 2, -22.5]}>
        <planeGeometry args={[1400, Math.hypot(45, 4)]} />
      </mesh>
      <mesh material={lambert('#78a85a')} position={[0, -20, 88]} scale={[110, 44, 34]}>
        <icosahedronGeometry args={[1, 3]} />
      </mesh>
      <Batch pieces={layout.scenery} />
      <Presence k={d('show:evac-building')}>
        <Building p={BUILDING} w={14} h={20} d={12} wall="#e3e6ea" />
      </Presence>
      <Presence k={d('show:evac-tower')}>
        <Grows p={TOWER}>
          {[-3, 3].map((x) => [-3, 3].map((z) => <Block key={`${x}${z}`} p={[x, 0, z]} s={[0.45, 10.2, 0.45]} m="#9aa3ad" />))}
          <Block p={[0, 10, 0]} s={[7.4, 0.4, 7.4]} m="#c3c9cf" />
          {[-1, 1].map((side) => (
            <React.Fragment key={side}>
              <Block p={[side * 3.6, 10.4, 0]} s={[0.12, 1.1, 7.4]} m="#e6e9ec" />
              <Block p={[0, 10.4, side * 3.6]} s={[7.4, 1.1, 0.12]} m="#e6e9ec" />
            </React.Fragment>
          ))}
          <mesh geometry={GEO.box} material={lambert('#aab2ba')} position={[3, 5.3, 6.4]} rotation={[Math.atan2(10.2, 6.6), 0, 0]} scale={[1.3, 0.3, 12.2]} />
        </Grows>
      </Presence>
      {/* Japanese tsunami signs: the yellow warning on the beach, the green evacuation signs (they face the town) */}
      <Presence k={d('show:signs')}>
        <WarningSign p={[2.0, beachY(-4.6), -4.6]} icon="tsunami" text="津波注意" />
        <TextSign p={[TOWER[0], LAND + 3.2, TOWER[2] + 3.4]} w={3.4} h={1.3} lines={['津波避難', 'タワー']} bg="#00975a" fg="#ffffff" icon="evacuate" />
        <TextSign p={[BUILDING[0], LAND + 15.5, BUILDING[2] + 6.08]} w={6} h={2.2} lines={['津波避難ビル']} bg="#00975a" fg="#ffffff" icon="evacuate" />
        <TextSign p={[4.2, LAND + 2.6, 11]} w={2.6} h={1.1} lines={['避難場所', '高台 →']} bg="#00975a" fg="#ffffff" post={1.9} ry={-Math.PI / 2} />
      </Presence>
      {/* cars on the coastal road: they move, then stand in a jam */}
      <Presence k={d('show:cars')}>
        {layout.cars.map((car, i) => {
          const dir = car.lane === 4 ? 1 : -1;
          return <Car key={i} p={[car.x + dir * 22 * d('go:cars') * (1 - i * 0.06), LAND, car.lane]} heading={dir * Math.PI / 2} color={car.color} />;
        })}
      </Presence>
      {/* people on the beach walk up to the hill */}
      <Presence k={d('show:people')}>
        {layout.people.map((person, i) => {
          const go = Math.max(0, (d('go:people') - person.delay) / (1 - person.delay));
          const at = along(person.path, go);
          const length = along(person.path, 1).length;
          const moving = movingOf(d, 'go:people', t, length);
          return (
            <Person
              key={i}
              p={[at.x, groundY(at.x, at.z), at.z]}
              heading={go > 0.001 ? at.heading : person.start}
              stride={at.length + i}
              moving={go > 0.001 && go < 0.999 ? moving : 0}
              clothes={person.clothes}
            />
          );
        })}
      </Presence>
      <Presence k={d('show:you')}>
        <Person
          p={[you.x, Math.max(you.y, groundY(you.x, you.z)), you.z]}
          heading={d('go:you') > 0.001 ? you.heading : Math.PI}
          stride={you.length}
          moving={movingOf(d, 'go:you', t, youLength)}
          clothes={YOU}
        />
      </Presence>
      {/* the sea and the tsunami */}
      <Water level={water} t={t} size={[1400, 900]} center={[0, -150]} />
      <Wave k={wave} base={Math.max(water, -1)} t={t} />
    </>
  );
};
