// The look of the overlays (title, timer, big caption, sub line, subtitles, end card, credit).
//
// PROVISIONAL: the owner has not chosen the look ("cách edit") of channels 13 and 14 yet. This is a neutral, clean
// default (white text with a dark outline, one accent colour) to be replaced after the owner approves a 20-second
// trial. Every value can be changed without touching the code that draws: per channel in channels/<id>.json
// ("look") and per script ("look"); threed/plan.py merges channel, then script, into plan.json, and mergeLook()
// lays that over these defaults (src/look.json, also read by threed/check.py to refuse unknown keys). Sizes are
// pixels of the 1080x1920 frame.
import defaults from './look.json';

export type Look = {
  font: string; // CSS font-family (Noto Sans CJK JP is installed by the workflow: fonts-noto-cjk)
  weight: number;
  text: string; // colour of the text
  outline: string; // colour of the outline around the text
  accent: string; // colour of the highlighted words, written {like this} in the script
  title: {top: number; size: number; outline: number}; // the hook title, small, fixed at the top
  hook: {top: number; size: number; outline: number; sub: number}; // the hook title large, during a hook beat
  timer: {side: 'left' | 'right'; x: number; top: number; size: number; label: number; note: number; outline: number};
  caption: {center: number; size: number; outline: number; width: number}; // the big line of a beat
  sub: {gap: number; size: number; outline: number}; // the small line under it
  subtitles: {show: boolean; top: number; size: number; box: string}; // the narration, off by default
  end: {dim: string; fact: number; headline: number; ask: number; source: number};
  credit: {size: number; bottom: number; right: number; color: string};
  pop: number; // seconds for a caption to come in
  fade: number; // seconds of a "fade" cut between beats
  drift: number; // the camera creeps this share closer to what it looks at, over 12 s after a cut (0 = still)
  shake: number; // metres the camera moves at shake strength 1
  canvas: number; // resolution of the 3D picture: 1 = full 1080x1920; 0.75 renders about 1.7x faster, a little softer (text stays sharp)
};

export const DEFAULT_LOOK = defaults as Look;

const isObject = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x);

function merge<T>(base: T, over: unknown): T {
  if (!isObject(over) || !isObject(base)) return base;
  const out: Record<string, unknown> = {...base};
  for (const [key, value] of Object.entries(over)) {
    if (!(key in out)) continue; // unknown keys are refused by threed.check; ignored here
    out[key] = isObject(out[key]) ? merge(out[key], value) : value;
  }
  return out as T;
}

export const mergeLook = (over: unknown): Look => merge(DEFAULT_LOOK, over);
