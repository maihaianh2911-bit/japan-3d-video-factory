// What every scene component of the kit receives.
export type SceneProps = {
  /** seconds from the start of the video */
  t: number;
  /**
   * The value of a dial key of this scene at time t (or at `time`): a dial of catalogue.json ("water"), whether a
   * thing is shown ("show:bear", 0..1, also partly while it appears or vanishes) or how far a mover has gone along
   * its path ("go:people", 0..1). Values come from the events of the script (threed/plan.py).
   */
  d: (key: string, time?: number) => number;
  /** how strongly the ground shakes now (0 = still, about 1 = a very strong quake) */
  shake: number;
};
