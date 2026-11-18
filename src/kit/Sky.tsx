// sky (k14): high in the sky with a passenger plane, clouds and birds, the ground far below. The plane stays in
// the middle and the world moves past it ("go:plane"), so every camera shot keeps the plane in view.
import React, {useMemo} from 'react';
import * as THREE from 'three';
import {Airliner, Batch, Daylight, GEO, lambert, type Piece, Presence, rng, SkyDome, usePresence} from './parts';
import type {SceneProps} from './types';

/** The integral of a dial over time (how far something has gone at a speed that changes): steps of 0.1 s. */
export const integral = (d: SceneProps['d'], key: string, t: number) => {
  let sum = 0;
  for (let time = 0; time < t; time += 0.1) sum += d(key, time) * Math.min(0.1, t - time);
  return sum;
};

export const Sky: React.FC<SceneProps> = ({t, d}) => {
  const layout = useMemo(() => {
    const r = rng(83);
    // the clouds (46 of 6 puffs) and the fields below: two batches, each moved as a whole
    const clouds: Piece[] = [];
    for (let i = 0; i < 46; i++) {
      const x = (r() - 0.5) * 1600;
      const y = 380 + r() * 220;
      const z = -700 + r() * 1100;
      const size = 8 + r() * 14;
      for (let k = 0; k < 6; k++) {
        const s = (1.2 + r() * 1.1) * size;
        clouds.push({g: GEO.ball, m: '#ffffff', p: [x + ((k - 2.5) * 1.4 + (r() - 0.5)) * size, y + r() * 0.9 * size, z + (r() - 0.5) * 2 * size], s: [s, s * 0.75, s]});
      }
    }
    const fields: Piece[] = [{g: GEO.plane, m: '#86ad66', r: [-Math.PI / 2, 0, 0], p: [0, 0, 0], s: [9000, 9000, 1]}];
    for (let i = 0; i < 90; i++) {
      const x = (r() - 0.5) * 3000;
      const z = (r() - 0.5) * 3000;
      const w = 60 + r() * 220;
      const d = 60 + r() * 220;
      const color = ['#7fae5c', '#94b86a', '#a8a06a', '#6c9a52', '#b8b38a'][Math.floor(r() * 5)];
      for (const offset of [-3000, 0, 3000]) fields.push({g: GEO.plane, m: color, r: [-Math.PI / 2, 0, 0], p: [x + offset, 0.5, z], s: [w, d, 1]});
    }
    fields.push({g: GEO.plane, m: '#4f86b8', r: [-Math.PI / 2, 0, 0.3], p: [0, 0.8, -400], s: [9000, 60, 1]});
    const birds = Array.from({length: 7}, (_, i) => ({x: -40 + i * 9 + r() * 4, y: 470 + r() * 12, z: -60 - r() * 30, phase: r() * 6}));
    return {clouds, fields, birds};
  }, []);
  const dark = d('dark');
  const travel = d('go:plane') * 900; // the world slides back as the plane flies on
  const wind = integral(d, 'wind', t) * 260; // how far the clouds have been blown
  const top = new THREE.Color('#3b82d6').lerp(new THREE.Color('#1d2533'), dark);
  const horizon = new THREE.Color('#cfe5fa').lerp(new THREE.Color('#556070'), dark);
  const wrap = (x: number) => ((((x + 800) % 1600) + 1600) % 1600) - 800;
  return (
    <>
      <SkyDome top={`#${top.getHexString()}`} horizon={`#${horizon.getHexString()}`} bottom="#7aa36a" center={[0, 400, 0]} radius={5000} />
      <fog attach="fog" args={[horizon, 900, 5200]} />
      <Daylight dim={dark * 0.6} dir={[80, 120, 60]} />
      <group position={[-travel % 3000, 0, 0]}>
        <Batch pieces={layout.fields} />
      </group>
      {d('show:clouds') > 0.5 &&
        [0, 1600].map((copy) => (
          // the cloud layer slides back with the flight and the wind; two copies side by side cover the view
          <group key={copy} position={[wrap(-travel - wind) - 800 + copy, 0, 0]}>
            <Batch pieces={layout.clouds} />
          </group>
        ))}
      <Presence k={d('show:birds')}>
        {layout.birds.map((b, i) => (
          <Bird key={i} p={[wrap(b.x - travel * 0.2 - wind * 0.5 + t * 6), b.y, b.z]} flap={Math.sin(t * 9 + b.phase) * 0.6} />
        ))}
      </Presence>
      <Presence k={d('show:plane')}>
        <Airliner p={[0, 500 + Math.sin(t * 0.7) * 0.6, 0]} apart={d('apart')} />
      </Presence>
    </>
  );
};

const Bird: React.FC<{p: [number, number, number]; flap: number}> = ({p, flap}) => (
  <group position={p} scale={usePresence()}>
    {[-1, 1].map((side) => (
      <mesh key={side} geometry={GEO.box} material={lambert('#2b2d33')} position={[0, 0, side * 0.6]} rotation={[side * flap, 0, 0]} scale={[0.5, 0.08, 1.2]} />
    ))}
  </group>
);
