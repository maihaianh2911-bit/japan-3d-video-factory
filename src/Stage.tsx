// The 3D layer: one WebGL canvas for the whole video, the scene of the current beat, the camera.
import React, {useCallback, useLayoutEffect, useRef} from 'react';
import {continueRender, delayRender, useCurrentFrame, useVideoConfig} from 'remotion';
import {ThreeCanvas} from '@remotion/three';
import {useFrame, useThree} from '@react-three/fiber';
import type * as THREE from 'three';
import {CATALOGUE, initialOf, type Shot, type Vec3} from './kit/catalogue';
import {SCENES} from './kit';
import {wobble} from './kit/parts';
import type {Look} from './look';
import {clamp, dialAt, lerp, sceneAt, segmentsAt, shakeAt, type Plan} from './plan';

type Pose = {pos: Vec3; look: Vec3; fov: number};
const poseOf = (shot: Shot): Pose => ({pos: shot.pos, look: shot.look, fov: shot.fov});
const mix3 = (a: Vec3, b: Vec3, k: number): Vec3 => [lerp(a[0], b[0], k), lerp(a[1], b[1], k), lerp(a[2], b[2], k)];
const mixPose = (a: Pose, b: Pose, k: number): Pose => ({pos: mix3(a.pos, b.pos, k), look: mix3(a.look, b.look, k), fov: lerp(a.fov, b.fov, k)});

/** The camera of `scene` at time t, before drift and shake, and the time of its last cut. */
export function cameraAt(plan: Plan, scene: string, t: number): {pose: Pose; since: number} {
  const info = CATALOGUE[scene];
  const shot = (name: string) => poseOf(info.shots[name] ?? info.shots[info.shot]);
  const segs = plan.camera[scene] ?? [];
  const pose = segmentsAt(segs, shot(info.shot), t, (seg) => shot(seg.to), mixPose);
  let since = 0;
  for (const seg of segs) if (seg.e <= seg.s && seg.s <= t) since = seg.s;
  return {pose, since};
}

/**
 * Remotion takes the picture of a frame only when every delayRender() is released. The canvas draws on demand:
 * on every new frame this asks for one draw and releases the frame right after the draw, so the picture always
 * shows the scene of its own frame (never the one before).
 */
const Sync: React.FC<{frame: number}> = ({frame}) => {
  const invalidate = useThree((state) => state.invalidate);
  const handle = useRef<number | null>(null);
  useLayoutEffect(() => {
    handle.current = delayRender(`3D frame ${frame}`);
    invalidate();
    return () => {
      if (handle.current !== null) continueRender(handle.current);
      handle.current = null;
    };
  }, [frame, invalidate]);
  useFrame(({gl, scene, camera}) => {
    gl.render(scene, camera);
    if (handle.current !== null) {
      const done = handle.current;
      handle.current = null;
      continueRender(done);
    }
  }, 1);
  return null;
};

const CameraRig: React.FC<{pose: Pose}> = ({pose}) => {
  const camera = useThree((state) => state.camera) as THREE.PerspectiveCamera;
  useLayoutEffect(() => {
    camera.position.set(pose.pos[0], pose.pos[1], pose.pos[2]);
    camera.near = 0.1;
    camera.far = 9000;
    camera.fov = pose.fov;
    camera.updateProjectionMatrix();
    camera.lookAt(pose.look[0], pose.look[1], pose.look[2]);
    camera.updateMatrixWorld();
  });
  return null;
};

export const Stage: React.FC<{plan: Plan; look: Look}> = ({plan, look}) => {
  const frame = useCurrentFrame();
  const {fps, width, height} = useVideoConfig();
  const t = frame / fps;
  const scene = sceneAt(plan, t);
  const Scene = SCENES[scene];
  const d = useCallback(
    (key: string, time?: number) => dialAt(plan.dials[scene]?.[key], initialOf(scene, key), time ?? t),
    [plan, scene, t],
  );
  const shake = shakeAt(plan, t);
  const {pose, since} = cameraAt(plan, scene, t);
  // drift: the camera creeps closer after each cut, so that no picture is ever frozen
  const creep = look.drift * clamp((t - since) / 12);
  const toward = mix3(pose.pos, pose.look, creep);
  const amp = shake * look.shake;
  const jolt: Vec3 = [wobble(t, 1) * amp, wobble(t, 2) * amp * 0.6, wobble(t, 3) * amp];
  const final: Pose = {
    pos: [toward[0] + jolt[0], toward[1] + jolt[1], toward[2] + jolt[2]],
    look: [pose.look[0] + jolt[0] * 1.6, pose.look[1] + jolt[1] * 1.6, pose.look[2] + jolt[2] * 1.6],
    fov: pose.fov,
  };
  if (!Scene) throw new Error(`unknown scene "${scene}" (see src/kit/catalogue.json)`);
  return (
    <ThreeCanvas
      width={width}
      height={height}
      frameloop="demand"
      flat
      dpr={look.canvas}
      gl={{antialias: true, preserveDrawingBuffer: true}}
      camera={{fov: 50, near: 0.1, far: 9000, position: [0, 10, 30]}}
      onCreated={({gl}) => {
        gl.localClippingEnabled = true; // the cut-away of the Earth
      }}
    >
      <Sync frame={frame} />
      <CameraRig pose={final} />
      <Scene key={scene} t={t} d={d} shake={shake} />
    </ThreeCanvas>
  );
};
