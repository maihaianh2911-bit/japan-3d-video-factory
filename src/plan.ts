// The plan of one video: what threed/plan.py writes (plan.json) and the ThreeD composition draws.
// Every time is in seconds from the start of the video. Nothing here reads the clock of the computer: a frame is a
// pure function of its time, so frames can be rendered in any order and in parallel.

export type Seg = {s: number; e: number; to: number};
export type CamSeg = {s: number; e: number; to: string}; // to: a shot of the scene; s === e is a cut
export type Shake = {s: number; e: number; strength: number};

export type TimerSpan = {
  label: string;
  mode: 'up' | 'down';
  from: number; // story seconds at the start of the beat
  to: number; // story seconds at its end (the digits run linearly in between)
  format: string; // m:ss | m:ss.cc | m:ss.mmm | s | s.cc | s.mmm
  unit: string; // small text after the digits, e.g. 秒
  note: string; // small line under the digits, e.g. ×1/17 スロー
};

export type Beat = {
  n: number; // 1-based
  s: number;
  e: number;
  scene: string;
  hook: boolean; // the title is shown large during this beat
  caption: string; // the big line ({…} = highlighted, \n = new line)
  sub: string; // the small line under it
  captionAt: number;
  subAt: number;
  cut: 'hard' | 'fade' | 'flash'; // how this beat arrives
  timer: TimerSpan | null; // null: no timer during this beat
};

export type EndCard = {
  s: number;
  e: number;
  scene: string;
  fact: string; // e.g. the real number the video ends on (medium)
  headline: string; // large
  ask: string; // small, under the headline
  source: string; // smallest, near the bottom
};

export type Subtitle = {s: number; e: number; text: string};

export type Plan = {
  version: 1;
  name: string;
  channel: string;
  duration: number;
  title: string;
  credit: string; // VOICEVOX:<speaker>, always on screen
  look: Record<string, unknown>; // overrides of the default look (src/look.ts), channel first, then the script
  beats: Beat[];
  end: EndCard | null;
  dials: Record<string, Record<string, Seg[]>>; // scene -> dial -> changes, by start time
  camera: Record<string, CamSeg[]>; // scene -> camera moves and cuts, by start time
  shakes: Shake[];
  subtitles: Subtitle[];
  stamp?: boolean; // stills for a sheet: the time and the beat in a corner
};

export const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
// slow at both ends: every change of the kit (camera, water, a person walking) starts and stops softly
export const ease = (k: number) => {
  const x = clamp(k);
  return x * x * (3 - 2 * x);
};

/** The beat on screen at time t (the end card is not a beat: see endAt). */
export const beatAt = (plan: Plan, t: number): Beat => {
  let found = plan.beats[0];
  for (const beat of plan.beats) {
    if (beat.s <= t) found = beat;
  }
  return found;
};

export const endAt = (plan: Plan, t: number): EndCard | null => (plan.end && t >= plan.end.s ? plan.end : null);

/** The scene drawn at time t: the scene of the beat, or of the end card once it has started. */
export const sceneAt = (plan: Plan, t: number): string => endAt(plan, t)?.scene ?? beatAt(plan, t).scene;

/**
 * The value of something that changes by segments (a dial, the camera), at time t. Segments are taken in the order
 * they start; each one goes from the value the thing had when it started to its own target. A later segment that
 * starts while an earlier one still runs takes over from where the earlier one was.
 */
export function segmentsAt<V, S extends {s: number; e: number}>(
  segs: S[] | undefined,
  initial: V,
  t: number,
  target: (seg: S) => V,
  mix: (a: V, b: V, k: number) => V,
): V {
  if (!segs || segs.length === 0) return initial;
  let current: S | null = null;
  let from = initial;
  for (const seg of segs) {
    if (seg.s > t) break;
    if (current) from = valueOf(current, from, seg.s, target, mix);
    current = seg;
  }
  return current ? valueOf(current, from, t, target, mix) : initial;
}

function valueOf<V, S extends {s: number; e: number}>(
  seg: S,
  from: V,
  t: number,
  target: (seg: S) => V,
  mix: (a: V, b: V, k: number) => V,
): V {
  if (t >= seg.e || seg.e <= seg.s) return target(seg);
  return mix(from, target(seg), ease((t - seg.s) / (seg.e - seg.s)));
}

export const dialAt = (segs: Seg[] | undefined, initial: number, t: number) =>
  segmentsAt(segs, initial, t, (seg) => seg.to, lerp);

/** How much the ground shakes at time t (0 = still, about 1 = a very strong quake): ramps in and out softly. */
export const shakeAt = (plan: Plan, t: number) => {
  let total = 0;
  for (const shake of plan.shakes) {
    if (t < shake.s || t > shake.e + 0.6) continue;
    const rampIn = clamp((t - shake.s) / 0.25);
    const rampOut = t <= shake.e ? 1 : 1 - clamp((t - shake.e) / 0.6);
    total += shake.strength * rampIn * rampOut;
  }
  return total;
};

/** The digits of the timer at time t, or null when the beat has no timer. */
export const timerAt = (beat: Beat, t: number) => {
  const timer = beat.timer;
  if (!timer) return null;
  const k = beat.e > beat.s ? clamp((t - beat.s) / (beat.e - beat.s)) : 0;
  const value = Math.max(0, lerp(timer.from, timer.to, k));
  return {...timer, value, text: formatClock(value, timer.format)};
};

export function formatClock(seconds: number, format: string): string {
  // whole milliseconds first, so that 0.058 never shows as 0.057 through a rounding error
  const ms = Math.round(Math.max(0, seconds) * 1000);
  const pad = (x: number, n: number) => String(x).padStart(n, '0');
  const minutes = Math.floor(ms / 60000);
  const secs = Math.floor((ms % 60000) / 1000);
  const whole = Math.floor(ms / 1000);
  const milli = ms % 1000;
  switch (format) {
    case 'm:ss':
      return `${minutes}:${pad(secs, 2)}`;
    case 'm:ss.cc':
      return `${minutes}:${pad(secs, 2)}.${pad(Math.floor(milli / 10), 2)}`;
    case 'm:ss.mmm':
      return `${minutes}:${pad(secs, 2)}.${pad(milli, 3)}`;
    case 's':
      return `${whole}`;
    case 's.cc':
      return `${whole}.${pad(Math.floor(milli / 10), 2)}`;
    default: // s.mmm
      return `${whole}.${pad(milli, 3)}`;
  }
}
