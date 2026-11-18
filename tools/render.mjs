// Render a plan (threed/plan.py -> plan.json) with Remotion, in Chrome's software WebGL (--gl=angle: no GPU).
//
//   node tools/render.mjs video  <plan.json> <out.mp4>  [--frames=<a>-<b>] [--concurrency=<n>] [--scale=<s>]
//   node tools/render.mjs stills <plan.json> <out dir>  [--at=<s>,<s>,...] [--scale=<s>]
//
// video: the pictures only, without sound (threed/encode.py adds the voice and checks loudness and size).
//        --frames renders part of it (frame numbers, 30 per second), e.g. --frames=0-179 for the first 6 seconds.
// stills: JPEG pictures at the given seconds (default: two per beat and one of the end card), each stamped with
//        its time and beat in a corner, for the stills sheet (python -m threed.sheet). Default scale 0.5.
// Prints how long the render took and how many frames per second it made.
import {bundle} from '@remotion/bundler';
import {openBrowser, renderMedia, renderStill, selectComposition} from '@remotion/renderer';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const [mode, planFile, out, ...rest] = process.argv.slice(2);
if (!['video', 'stills'].includes(mode) || !planFile || !out) {
  console.error('usage: node tools/render.mjs video|stills <plan.json> <out> [--frames=a-b] [--concurrency=n] [--scale=s] [--at=s,s]');
  process.exit(2);
}
const opts = Object.fromEntries(rest.map((arg) => arg.replace(/^--/, '').split('=')));
const plan = JSON.parse(fs.readFileSync(planFile, 'utf8'));
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const chromiumOptions = {gl: 'angle'};
const started = Date.now();
const seconds = () => ((Date.now() - started) / 1000).toFixed(1);

const serveUrl = await bundle({entryPoint: path.join(root, 'src/index.ts'), publicDir: path.join(root, 'public')});
console.log(`bundled in ${seconds()} s`);

if (mode === 'video') {
  const inputProps = plan;
  const composition = await selectComposition({serveUrl, id: 'ThreeD', inputProps, chromiumOptions});
  let frameRange = null;
  if (opts.frames) {
    const [a, b] = opts.frames.split('-').map(Number);
    frameRange = [a, Math.min(b, composition.durationInFrames - 1)];
  }
  const frames = frameRange ? frameRange[1] - frameRange[0] + 1 : composition.durationInFrames;
  const concurrency = Number(opts.concurrency || os.cpus().length);
  const begin = Date.now();
  let shown = -1;
  await renderMedia({
    serveUrl,
    composition,
    inputProps,
    codec: 'h264',
    outputLocation: out,
    chromiumOptions,
    concurrency,
    muted: true,
    imageFormat: 'jpeg',
    jpegQuality: 92,
    crf: 16,
    x264Preset: 'veryfast',
    frameRange,
    scale: Number(opts.scale || 1),
    timeoutInMilliseconds: 120000,
    onProgress: ({progress}) => {
      const step = Math.floor(progress * 10);
      if (step > shown) {
        shown = step;
        console.log(`render ${Math.round(progress * 100)} % (${seconds()} s)`);
      }
    },
  });
  const took = (Date.now() - begin) / 1000;
  console.log(
    `rendered ${frames} frames (${(frames / 30).toFixed(1)} s of video) in ${took.toFixed(1)} s with ${concurrency} workers: ` +
      `${(frames / took).toFixed(2)} frames/s, ${(took / (frames / 30)).toFixed(2)} s of rendering per second of video`,
  );
  console.log(`RENDER_SECONDS=${took.toFixed(1)} FRAMES=${frames}`);
} else {
  const inputProps = {...plan, stamp: true};
  const composition = await selectComposition({serveUrl, id: 'ThreeD', inputProps, chromiumOptions});
  let times;
  if (opts.at) {
    times = opts.at.split(',').map(Number);
  } else {
    times = [];
    for (const beat of plan.beats) {
      times.push(Math.min(beat.e - 0.05, beat.s + 0.7), (beat.s + beat.e) / 2 + 0.5);
    }
    if (plan.end) times.push(Math.min(plan.end.e - 0.1, plan.end.s + 2.2));
  }
  fs.mkdirSync(out, {recursive: true});
  const browser = await openBrowser('chrome', {chromiumOptions});
  const scale = Number(opts.scale || 0.5);
  for (const [i, t] of times.entries()) {
    const frame = Math.max(0, Math.min(composition.durationInFrames - 1, Math.round(t * composition.fps)));
    const output = path.join(out, `still-${String(i + 1).padStart(3, '0')}.jpg`);
    await renderStill({serveUrl, composition, inputProps, frame, output, imageFormat: 'jpeg', jpegQuality: 88, scale, chromiumOptions, puppeteerInstance: browser});
    console.log(`${output}  (${(frame / composition.fps).toFixed(2)} s)`);
  }
  await browser.close({silent: true});
  console.log(`${times.length} stills in ${seconds()} s`);
}
