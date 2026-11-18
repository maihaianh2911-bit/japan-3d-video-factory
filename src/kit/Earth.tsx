// earth (k14): the globe from space (oceans, land, ice, a thin atmosphere), the Moon and the stars. Dials: spin
// (how fast it turns; 0 = stopped), cut (opens a quarter to show crust, mantle, outer and inner core), core (the
// core vanishes, a hollow stays). The cut is fixed in space (towards +x +z), so the "cut" shot always sees it.
import React, {useMemo} from 'react';
import * as THREE from 'three';
import {fbm3, lambert, Presence, rng, usePresence} from './parts';
import {integral} from './Sky';
import type {SceneProps} from './types';

const R = 10;

function globeGeometry() {
  const g = new THREE.IcosahedronGeometry(R, 10); // not indexed: every face has its own corners, so its own colour
  const pos = g.attributes.position;
  const colors = new Float32Array(pos.count * 3);
  const c = new THREE.Color();
  for (let i = 0; i < pos.count; i += 3) {
    const x = (pos.getX(i) + pos.getX(i + 1) + pos.getX(i + 2)) / 3 / R;
    const y = (pos.getY(i) + pos.getY(i + 1) + pos.getY(i + 2)) / 3 / R;
    const z = (pos.getZ(i) + pos.getZ(i + 1) + pos.getZ(i + 2)) / 3 / R;
    const land = fbm3(x * 1.8 + 3, y * 1.8, z * 1.8 - 1, 5);
    if (Math.abs(y) > 0.93) c.set('#f2f6fa');
    else if (land > 0.56) c.set(land > 0.66 ? '#9b8a5e' : fbm3(x * 6, y * 6, z * 6) > 0.5 ? '#5f9a4a' : '#79a856');
    else c.set(land > 0.52 ? '#3d8fd1' : '#1f5fa8');
    for (let k = 0; k < 3; k++) colors.set([c.r, c.g, c.b], (i + k) * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return g;
}

/** The layers inside the globe, cut by the same planes. */
const Layer: React.FC<{radius: number; color: string; planes: THREE.Plane[]; side?: THREE.Side}> = ({radius, color, planes, side = THREE.DoubleSide}) => {
  const material = useMemo(() => new THREE.MeshLambertMaterial({color, flatShading: true, side, clipIntersection: true}), [color, side]);
  material.clippingPlanes = planes;
  return (
    <mesh material={material} scale={radius}>
      <icosahedronGeometry args={[1, 3]} />
    </mesh>
  );
};

const Globe: React.FC<{angle: number; cut: number; core: number}> = ({angle, cut, core}) => {
  const k = usePresence();
  const geometry = useMemo(globeGeometry, []);
  const planes = useMemo(() => [new THREE.Plane(new THREE.Vector3(-1, 0, 0), 0), new THREE.Plane(new THREE.Vector3(0, 0, -1), 0)], []);
  // signed distance -x + c < 0 is cut away: c from beyond the globe (nothing cut) down to 0 (a quarter open)
  const c = (1 - cut) * (R + 1);
  planes[0].constant = c;
  planes[1].constant = c;
  const surface = useMemo(() => new THREE.MeshLambertMaterial({vertexColors: true, flatShading: true, clipIntersection: true}), []);
  surface.clippingPlanes = cut > 0.001 ? planes : [];
  const cutPlanes = cut > 0.001 ? planes : [];
  return (
    <group scale={k}>
      <group rotation={[0.41, angle, 0]}>
        <mesh geometry={geometry} material={surface} />
      </group>
      {cut > 0.001 && (
        <>
          <Layer radius={R * 0.985} color="#7a4a32" planes={cutPlanes} side={THREE.BackSide} />
          <Layer radius={R * 0.94} color="#d4552b" planes={cutPlanes} />
          <Layer radius={R * 0.55} color="#1b0d08" planes={cutPlanes} side={THREE.BackSide} />
          {core > 0.001 && (
            <group scale={core}>
              <Layer radius={R * 0.55} color="#f39a33" planes={cutPlanes} />
              <Layer radius={R * 0.19} color="#ffe27a" planes={cutPlanes} />
            </group>
          )}
        </>
      )}
      <mesh material={lambert('#7fb8ff', {transparent: true, opacity: 0.16, side: THREE.BackSide})} scale={R * 1.06}>
        <icosahedronGeometry args={[1, 3]} />
      </mesh>
    </group>
  );
};

export const Earth: React.FC<SceneProps> = ({t, d}) => {
  const stars = useMemo(() => {
    const r = rng(97);
    const positions = new Float32Array(1800 * 3);
    for (let i = 0; i < 1800; i++) {
      const u = r() * 2 - 1;
      const a = r() * Math.PI * 2;
      const s = Math.sqrt(1 - u * u);
      positions.set([1500 * s * Math.cos(a), 1500 * u, 1500 * s * Math.sin(a)], i * 3);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    return g;
  }, []);
  const angle = integral(d, 'spin', t) * 0.22;
  return (
    <>
      <color attach="background" args={['#03060d']} />
      <hemisphereLight args={['#4a5a78', '#000000', 0.35]} />
      <directionalLight position={[60, 25, 45]} intensity={2.6} color="#fff6e8" />
      <Presence k={d('show:stars')}>
        <points geometry={stars}>
          <pointsMaterial color="#ffffff" size={2} sizeAttenuation={false} fog={false} />
        </points>
      </Presence>
      <Presence k={d('show:earth')}>
        <Globe angle={angle} cut={d('cut')} core={d('core')} />
      </Presence>
      <Presence k={d('show:moon')}>
        <Moon />
      </Presence>
    </>
  );
};

const Moon: React.FC = () => (
  <mesh material={lambert('#b9b6b0')} position={[24, 4, -30]} scale={2.7 * usePresence()}>
    <icosahedronGeometry args={[1, 2]} />
  </mesh>
);
