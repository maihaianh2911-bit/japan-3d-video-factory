import React from 'react';
import {Composition, type CalculateMetadataFunction} from 'remotion';
import type {Plan} from './plan';
import {Video} from './Video';

export const FPS = 30;

// What the Studio shows without a plan: 6 seconds of the beach town. Real videos pass their plan.json as props.
const STUDIO_PLAN: Plan = {
  version: 1,
  name: 'studio',
  channel: 'k13',
  duration: 6,
  title: '津波まで、{あと3分}',
  credit: 'VOICEVOX:青山龍星',
  look: {},
  beats: [
    {
      n: 1, s: 0, e: 3, scene: 'beach-town', hook: true, caption: '', sub: 'あなたは今、海辺の町にいる', captionAt: 0, subAt: 0.4, cut: 'hard',
      timer: {label: '津波到達まで', mode: 'down', from: 180, to: 170, format: 'm:ss.cc', unit: '', note: ''},
    },
    {
      n: 2, s: 3, e: 6, scene: 'beach-town', hook: false, caption: '遠くより、{高く}', sub: '近くの津波避難ビル・高台へ', captionAt: 3, subAt: 3.4, cut: 'hard',
      timer: {label: '津波到達まで', mode: 'down', from: 170, to: 160, format: 'm:ss.cc', unit: '', note: ''},
    },
  ],
  end: null,
  dials: {'beach-town': {wave: [{s: 1, e: 6, to: 0.8}], 'go:you': [{s: 3, e: 6, to: 0.4}]}},
  camera: {'beach-town': [{s: 0, e: 0, to: 'beach'}, {s: 3, e: 3, to: 'wide'}]},
  shakes: [{s: 0.2, e: 2.2, strength: 0.6}],
  subtitles: [],
};

const metadata: CalculateMetadataFunction<Plan> = ({props}) => ({
  durationInFrames: Math.max(1, Math.round(props.duration * FPS)),
});

export const Root: React.FC = () => (
  <Composition
    id="ThreeD"
    component={Video}
    width={1080}
    height={1920}
    fps={FPS}
    durationInFrames={Math.round(STUDIO_PLAN.duration * FPS)}
    defaultProps={STUDIO_PLAN}
    calculateMetadata={metadata}
  />
);
