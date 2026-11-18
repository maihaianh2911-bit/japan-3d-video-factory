// The ThreeD composition: the 3D scene of each beat, and the 2D overlays timed to the voice. The voice itself is
// not here: threed/encode.py lays the narration under the rendered pictures (with its loudness and size checks).
import React from 'react';
import {AbsoluteFill, useCurrentFrame, useVideoConfig} from 'remotion';
import {mergeLook} from './look';
import {Overlays} from './overlays';
import type {Plan} from './plan';
import {Stage} from './Stage';

export const Video: React.FC<Plan> = (plan) => {
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();
  const look = mergeLook(plan.look);
  return (
    <AbsoluteFill style={{backgroundColor: '#0d1117'}}>
      <Stage plan={plan} look={look} />
      <Overlays plan={plan} look={look} t={frame / fps} />
    </AbsoluteFill>
  );
};
