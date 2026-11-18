// mountain-trail (bear): hills covered with conifers, a dirt trail along z (-z ahead), a クマ出没注意 sign, the
// viewer as a hiker with a backpack and a bear bell, an Asian black bear and a cub that come out of the trees.
import React, {useMemo} from 'react';
import * as THREE from 'three';
import type {Vec3} from './catalogue';
import {along, Batch, Bear, coniferPieces, Daylight, fbm3, GEO, lambert, movingOf, Person, type Piece, Presence, rng, SkyDome, WarningSign, YOU} from './parts';
import type {SceneProps} from './types';

const trailX = (z: number) => 4 * Math.sin(z / 28);
const trailY = (z: number) => -z * 0.04;
/** Height of the ground: rolling hills that rise away from the trail; the trail itself is smooth. */
function groundY(x: number, z: number) {
  const hills = (fbm3(x / 55, 0.5, z / 55) - 0.5) * 16 + Math.abs(x - trailX(z)) * 0.12;
  const k = Math.min(1, Math.max(0, Math.abs(x - trailX(z)) - 3) / 12); // flat for 3 m on each side of the trail
  return trailY(z) + hills * k * k * (3 - 2 * k);
}

export const MountainTrail: React.FC<SceneProps> = ({t, d}) => {
  const terrain = useMemo(() => {
    const g = new THREE.PlaneGeometry(520, 520, 130, 130);
    g.rotateX(-Math.PI / 2);
    g.translate(0, 0, -120);
    const pos = g.attributes.position;
    for (let i = 0; i < pos.count; i++) pos.setY(i, groundY(pos.getX(i), pos.getZ(i)));
    pos.needsUpdate = true;
    return g;
  }, []);
  const trail = useMemo(() => {
    const g = new THREE.PlaneGeometry(2.6, 300, 1, 150);
    g.rotateX(-Math.PI / 2);
    g.translate(0, 0, -110);
    const pos = g.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const z = pos.getZ(i);
      pos.setX(i, pos.getX(i) + trailX(z));
      pos.setY(i, trailY(z) + 0.08);
    }
    pos.needsUpdate = true;
    return g;
  }, []);
  const trees = useMemo(() => {
    // 300 conifers merged into a few meshes (drawing them one by one would be very slow without a GPU)
    const r = rng(41);
    const out: Piece[] = [];
    let count = 0;
    while (count < 300) {
      const x = (r() - 0.5) * 240;
      const z = 40 - r() * 330;
      if (Math.abs(x - trailX(z)) < 5.5) continue;
      if (Math.abs(x) < 9 && z > 2 && z < 30) continue; // keep the view behind the hiker open
      out.push(...coniferPieces([x, groundY(x, z) - 0.2, z], 1.6 + r() * 1.6, ['#2f6b3e', '#2a5f37', '#3a7a46'][Math.floor(r() * 3)]));
      count++;
    }
    return out;
  }, []);

  const dusk = d('dusk');
  const fog = d('fog');
  const youPath: Vec3[] = [[trailX(10), trailY(10), 10], [trailX(22), trailY(22), 22]];
  const you = along(youPath, d('go:you'));
  const bearPath: Vec3[] = [[-24, groundY(-24, -36), -36], [-15, groundY(-15, -25), -25], [trailX(-12) - 0.5, trailY(-12), -12]];
  const bear = along(bearPath, d('go:bear'));
  const cubPath: Vec3[] = [[-30, groundY(-30, -44), -44], [-21, groundY(-21, -33), -33]];
  const cub = along(cubPath, d('go:cub'));
  const top = new THREE.Color('#6aa6e6').lerp(new THREE.Color('#3d3a5c'), dusk);
  const horizon = new THREE.Color('#dcebf5').lerp(new THREE.Color('#f0a35e'), dusk);
  const fogColor = horizon.clone().lerp(new THREE.Color('#cfd6d8'), fog);

  return (
    <>
      <SkyDome top={`#${top.getHexString()}`} horizon={`#${horizon.getHexString()}`} />
      <fog attach="fog" args={[fogColor, 30 - fog * 22, 520 - fog * 430]} />
      <Daylight dim={dusk * 0.7} sun={dusk > 0.5 ? '#ffb070' : '#fff4e0'} dir={[-50, 60 - dusk * 45, 30]} ground="#4a5a3a" />
      <mesh geometry={terrain} material={lambert('#5f8a45')} />
      <mesh geometry={trail} material={lambert('#9a7b56')} />
      <Batch pieces={trees} />
      <WarningSign p={[trailX(7) - 1.9, trailY(7), 7]} icon="bear" text="クマ出没注意" size={1.15} />
      <Presence k={d('show:you')}>
        <Person
          p={[you.x, you.y, you.z]}
          heading={Math.PI}
          stride={-you.length}
          moving={movingOf(d, 'go:you', t, 12) * 0.5}
          lie={d('guard')}
          clothes={YOU}
          bag
        />
        {d('show:bell') > 0.5 && d('guard') < 0.2 && (
          <mesh geometry={GEO.ball} material={lambert('#e8c547')} position={[you.x + 0.12, you.y + 1.0, you.z + 0.32]} scale={0.06} />
        )}
      </Presence>
      <Presence k={d('show:bear')}>
        <Bear p={[bear.x, bear.y, bear.z]} heading={bear.heading} stride={bear.length} moving={movingOf(d, 'go:bear', t, 26)} />
      </Presence>
      <Presence k={d('show:cub')}>
        <Bear p={[cub.x, cub.y, cub.z]} heading={cub.heading} stride={cub.length * 2} moving={movingOf(d, 'go:cub', t, 14)} scale={0.5} />
      </Presence>
    </>
  );
};
