// The 2D layer over the 3D scene: hook title, timer, big caption and sub line of each beat (timed to the voice),
// optional subtitles, end card, the voice credit. Sizes and colours come from the look (src/look.ts, provisional).
import React from 'react';
import {AbsoluteFill, Easing, interpolate} from 'remotion';
import type {Look} from './look';
import {beatAt, clamp, endAt, timerAt, type Beat, type Plan} from './plan';

const W = 1080;

/** Text split into plain and highlighted pieces: "もし{鉄}が" -> もし | 鉄 (highlighted) | が. */
export function pieces(text: string): {text: string; hl: boolean}[] {
  const out: {text: string; hl: boolean}[] = [];
  const re = /\{([^{}]*)\}/g;
  let last = 0;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) {
    if (m.index > last) out.push({text: text.slice(last, m.index), hl: false});
    out.push({text: m[1], hl: true});
    last = m.index + m[0].length;
  }
  if (last < text.length) out.push({text: text.slice(last), hl: false});
  return out;
}

const plain = (text: string) => text.replace(/[{}]/g, '');

/** About how wide a line is, in font sizes (full-width characters 1, Latin letters and digits about 0.6). */
export function widthOf(line: string) {
  let w = 0;
  for (const ch of plain(line)) w += /[\u0000-ÿ]/.test(ch) ? 0.6 : 1;
  return w;
}

/** The font size that keeps every line of `text` within `width` pixels, at most `size`. */
export const fitSize = (text: string, size: number, width: number) =>
  Math.min(size, Math.floor(width / Math.max(1, ...text.split('\n').map(widthOf))));

/** Lines of text with a rounded outline (SVG: stroke painted under the fill), centred horizontally. */
export const Outlined: React.FC<{
  text: string;
  size: number;
  outline: number;
  look: Look;
  y: number; // top of the first line, or its centre with `middle`
  middle?: boolean;
  color?: string;
  opacity?: number;
  scale?: number;
}> = ({text, size, outline, look, y, middle = false, color, opacity = 1, scale = 1}) => {
  const lines = text.split('\n');
  const lineHeight = size * 1.22;
  const height = lineHeight * (lines.length - 1) + size * 1.25 + outline * 2;
  const top = middle ? y - height / 2 : y;
  const fill = color ?? look.text;
  return (
    <svg
      width={W}
      height={height}
      style={{position: 'absolute', left: 0, top, overflow: 'visible', opacity, transform: `scale(${scale})`, transformOrigin: '50% 50%'}}
    >
      <text
        x={W / 2}
        y={outline + size * 0.98}
        fontFamily={look.font}
        fontWeight={look.weight}
        fontSize={size}
        textAnchor="middle"
        fill={fill}
        stroke={look.outline}
        strokeWidth={outline * 2}
        strokeLinejoin="round"
        paintOrder="stroke"
      >
        {lines.map((line, i) => (
          <tspan key={i} x={W / 2} dy={i === 0 ? 0 : lineHeight}>
            {pieces(line).map((piece, j) => (
              <tspan key={j} fill={piece.hl ? look.accent : fill}>
                {piece.text}
              </tspan>
            ))}
          </tspan>
        ))}
      </text>
    </svg>
  );
};

/** How far a pop-in is at time t (0 before `at`, 1 once in): opacity and a slight overshoot of the scale. */
const pop = (t: number, at: number, length: number) => {
  const k = clamp((t - at) / Math.max(0.01, length));
  return {opacity: k, scale: interpolate(k, [0, 1], [0.86, 1], {easing: Easing.out(Easing.back(2.2))})};
};

// -------------------------------------------------------------------------------------------------------------

/** Where the large hook title and its sub line sit, and where the timer goes below them during a hook beat. */
function hookLayout(plan: Plan, look: Look, beat: Beat) {
  const size = fitSize(plan.title, look.hook.size, 1000);
  const lines = plan.title.split('\n').length;
  const titleBottom = look.hook.top + size * 1.22 * (lines - 1) + size * 1.25 + look.hook.outline * 2;
  const subSize = fitSize(beat.sub || ' ', look.hook.sub, 1000);
  const subTop = titleBottom + 14;
  const bottom = beat.sub ? subTop + subSize * 1.25 + look.sub.outline * 2 : titleBottom;
  return {size, subSize, subTop, timerTop: bottom + 36};
}

const Title: React.FC<{plan: Plan; look: Look; beat: Beat; t: number}> = ({plan, look, beat, t}) => {
  if (!plan.title) return null;
  if (beat.hook) {
    // an opening hook beat shows its title complete from the very first frame (no pop-in on beat 1)
    const layout = hookLayout(plan, look, beat);
    const k = beat.n === 1 ? {opacity: 1, scale: 1} : pop(t, beat.s, look.pop * 1.5);
    const sub = pop(t, beat.subAt, look.pop);
    return (
      <>
        <Outlined text={plan.title} size={layout.size} outline={look.hook.outline} look={look} y={look.hook.top} opacity={k.opacity} scale={k.scale} />
        {beat.sub && <Outlined text={beat.sub} size={layout.subSize} outline={look.sub.outline} look={look} y={layout.subTop} opacity={sub.opacity} />}
      </>
    );
  }
  // after a hook beat the title settles at the top: a short fade in
  const settle = plan.beats[beat.n - 2]?.hook ? clamp((t - beat.s) / 0.3) : 1;
  const line = plan.title.replace(/\n/g, '');
  return <Outlined text={line} size={fitSize(line, look.title.size, 1000)} outline={look.title.outline} look={look} y={look.title.top} opacity={settle} />;
};

/** Digits laid out one by one at a fixed width, so the timer does not wobble while it runs. */
const Clock: React.FC<{text: string; size: number; look: Look; x: number; y: number; unit: string; right: boolean}> = ({
  text,
  size,
  look,
  x,
  y,
  unit,
  right,
}) => {
  const advance = (ch: string) => (/[0-9]/.test(ch) ? size * 0.62 : size * 0.34);
  const widths = [...text].map(advance);
  const total = widths.reduce((a, b) => a + b, 0) + (unit ? size * 0.5 : 0);
  let cursor = right ? x - total : x;
  const outline = look.timer.outline;
  return (
    <svg width={W} height={size * 1.4} style={{position: 'absolute', left: 0, top: y, overflow: 'visible'}}>
      <g fontFamily={look.font} fontWeight={look.weight} fill={look.text} stroke={look.outline} strokeWidth={outline * 2} strokeLinejoin="round" paintOrder="stroke">
        {[...text].map((ch, i) => {
          const at = cursor + widths[i] / 2;
          cursor += widths[i];
          return (
            <text key={i} x={at} y={size} fontSize={size} textAnchor="middle">
              {ch}
            </text>
          );
        })}
        {unit && (
          <text x={cursor + size * 0.08} y={size} fontSize={size * 0.42} textAnchor="start">
            {unit}
          </text>
        )}
      </g>
    </svg>
  );
};

const Timer: React.FC<{plan: Plan; look: Look; beat: Beat; t: number}> = ({plan, look, beat, t}) => {
  const timer = timerAt(beat, t);
  if (!timer) return null;
  const right = look.timer.side === 'right';
  const x = right ? W - look.timer.x : look.timer.x;
  const anchor = right ? 'end' : 'start';
  const small = (text: string, size: number, y: number) => (
    <svg width={W} height={size * 1.5} style={{position: 'absolute', left: 0, top: y, overflow: 'visible'}}>
      <text
        x={x}
        y={size * 1.05}
        fontFamily={look.font}
        fontWeight={look.weight}
        fontSize={size}
        textAnchor={anchor}
        fill={look.text}
        stroke={look.outline}
        strokeWidth={Math.max(4, look.timer.outline * 0.8) * 2}
        strokeLinejoin="round"
        paintOrder="stroke"
      >
        {text}
      </text>
    </svg>
  );
  // during a hook beat the large title fills the top: the timer goes under it
  const top = beat.hook && plan.title ? hookLayout(plan, look, beat).timerTop : look.timer.top;
  return (
    <>
      {timer.label && small(timer.label, look.timer.label, top)}
      <Clock text={timer.text} size={look.timer.size} look={look} x={x} y={top + look.timer.label * 1.25} unit={timer.unit} right={right} />
      {timer.note && small(timer.note, look.timer.note, top + look.timer.label * 1.25 + look.timer.size * 1.25)}
    </>
  );
};

const Caption: React.FC<{look: Look; beat: Beat; t: number}> = ({look, beat, t}) => {
  if (beat.hook || !beat.caption) return null;
  const k = pop(t, beat.captionAt, look.pop);
  if (k.opacity <= 0) return null;
  const size = fitSize(beat.caption, look.caption.size, look.caption.width);
  const lines = beat.caption.split('\n').length;
  const height = size * 1.22 * (lines - 1) + size * 1.25;
  const sub = pop(t, beat.subAt, look.pop);
  return (
    <>
      <Outlined text={beat.caption} size={size} outline={look.caption.outline} look={look} y={look.caption.center} middle opacity={k.opacity} scale={k.scale} />
      {beat.sub && sub.opacity > 0 && (
        <Outlined
          text={beat.sub}
          size={fitSize(beat.sub, look.sub.size, look.caption.width)}
          outline={look.sub.outline}
          look={look}
          y={look.caption.center + height / 2 + look.sub.gap}
          opacity={sub.opacity}
        />
      )}
    </>
  );
};

const Subtitles: React.FC<{plan: Plan; look: Look; t: number}> = ({plan, look, t}) => {
  if (!look.subtitles.show) return null;
  const now = plan.subtitles.find((s) => s.s <= t && t < s.e);
  if (!now) return null;
  const size = fitSize(now.text, look.subtitles.size, 960);
  return (
    <div style={{position: 'absolute', left: 0, right: 0, top: look.subtitles.top, display: 'flex', justifyContent: 'center'}}>
      <div
        style={{
          background: look.subtitles.box,
          color: look.text,
          fontFamily: look.font,
          fontWeight: look.weight,
          fontSize: size,
          lineHeight: 1.3,
          padding: '10px 26px',
          borderRadius: 14,
          whiteSpace: 'pre',
          textAlign: 'center',
        }}
      >
        {plain(now.text)}
      </div>
    </div>
  );
};

const EndCardLayer: React.FC<{plan: Plan; look: Look; t: number}> = ({plan, look, t}) => {
  const end = endAt(plan, t);
  if (!end) return null;
  const at = (delay: number) => clamp((t - end.s - delay) / 0.5);
  return (
    <AbsoluteFill style={{background: look.end.dim, opacity: at(0)}}>
      {end.fact && <Outlined text={end.fact} size={fitSize(end.fact, look.end.fact, 960)} outline={8} look={look} y={520} opacity={at(0.2)} />}
      {end.headline && (
        <Outlined text={end.headline} size={fitSize(end.headline, look.end.headline, 980)} outline={13} look={look} y={820} opacity={at(0.9)} />
      )}
      {end.ask && <Outlined text={end.ask} size={look.end.ask} outline={7} look={look} y={1110} opacity={at(1.6)} />}
      {end.source && (
        <Outlined text={end.source} size={fitSize(end.source, look.end.source, 960)} outline={4} look={look} y={1560} opacity={at(0.4) * 0.9} />
      )}
    </AbsoluteFill>
  );
};

/** How a beat arrives: "fade" (a dip to black) or "flash" (a white flash), around its start. */
const CutLayer: React.FC<{plan: Plan; look: Look; t: number}> = ({plan, look, t}) => {
  for (const beat of plan.beats) {
    if (beat.cut === 'hard' || beat.n === 1) continue;
    const half = beat.cut === 'flash' ? 0.18 : look.fade / 2;
    const dt = t - beat.s;
    if (dt < -half || dt > half * 2) continue;
    const k = dt < 0 ? 1 + dt / half : 1 - dt / (half * 2);
    return <AbsoluteFill style={{background: beat.cut === 'flash' ? '#ffffff' : '#000000', opacity: clamp(k)}} />;
  }
  return null;
};

const Credit: React.FC<{plan: Plan; look: Look}> = ({plan, look}) => (
  <div
    style={{
      position: 'absolute',
      right: look.credit.right,
      bottom: look.credit.bottom,
      color: look.credit.color,
      fontFamily: look.font,
      fontSize: look.credit.size,
      fontWeight: 400,
      textShadow: '0 0 4px rgba(0,0,0,0.9), 0 0 2px rgba(0,0,0,0.9)',
    }}
  >
    {plan.credit}
  </div>
);

/** For the stills sheet only: the time and the beat, in a corner. */
const Stamp: React.FC<{plan: Plan; beat: Beat; t: number}> = ({plan, beat, t}) => (
  <div
    style={{
      position: 'absolute',
      left: 0,
      top: 0,
      padding: '6px 14px',
      background: 'rgba(0,0,0,0.75)',
      color: '#ffe14d',
      fontFamily: 'monospace',
      fontSize: 34,
    }}
  >
    {`${t.toFixed(1)}s  ${endAt(plan, t) ? 'end' : `beat ${beat.n}/${plan.beats.length}`}  ${beat.scene}`}
  </div>
);

export const Overlays: React.FC<{plan: Plan; look: Look; t: number}> = ({plan, look, t}) => {
  const beat = beatAt(plan, t);
  const ending = Boolean(endAt(plan, t));
  return (
    <AbsoluteFill>
      <CutLayer plan={plan} look={look} t={t} />
      {!ending && (
        <>
          <Title plan={plan} look={look} beat={beat} t={t} />
          <Timer plan={plan} look={look} beat={beat} t={t} />
          <Caption look={look} beat={beat} t={t} />
          <Subtitles plan={plan} look={look} t={t} />
        </>
      )}
      <EndCardLayer plan={plan} look={look} t={t} />
      <Credit plan={plan} look={look} />
      {plan.stamp && <Stamp plan={plan} beat={beat} t={t} />}
    </AbsoluteFill>
  );
};
