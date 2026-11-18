// The place where CC0 glTF models will replace primitives later (a person, a car, a bear, a tower).
//
// Today models.json is empty, so every <Model> draws its fallback (the primitive). To use a model:
//   1. put the .glb file in public/models/ (only CC0 or equally free models; write its source, author and licence
//      in public/models/CREDITS.md),
//   2. add it to models.json: {"bear": {"file": "models/bear.glb", "scale": 1.0, "y": 0, "ry": 0}},
//   3. render the kit sheet and a sample (AGENT_3D.md, "Checks") and look at it.
// A model is loaded once (Suspense: Remotion waits until it is ready) and cloned for every use. Animated models
// (skins, clips) are not handled yet: they would need to be posed from the time t, like the primitives.
import React, {Suspense, useMemo} from 'react';
import {useLoader} from '@react-three/fiber';
import {staticFile} from 'remotion';
import type {Object3D} from 'three';
import {GLTFLoader} from 'three/examples/jsm/loaders/GLTFLoader.js';
import table from './models.json';

type ModelEntry = {file: string; scale?: number; y?: number; ry?: number};
const MODELS = table as Record<string, ModelEntry>;

const Loaded: React.FC<{entry: ModelEntry}> = ({entry}) => {
  const gltf = useLoader(GLTFLoader, staticFile(entry.file));
  const copy = useMemo<Object3D>(() => gltf.scene.clone(true), [gltf]);
  return <primitive object={copy} scale={entry.scale ?? 1} position={[0, entry.y ?? 0, 0]} rotation={[0, entry.ry ?? 0, 0]} />;
};

/** The model `name` of models.json when there is one, else `children` (the primitive). */
export const Model: React.FC<{name: string; children: React.ReactNode}> = ({name, children}) => {
  const entry = MODELS[name];
  if (!entry) return <>{children}</>;
  return (
    <Suspense fallback={null}>
      <Loaded entry={entry} />
    </Suspense>
  );
};
