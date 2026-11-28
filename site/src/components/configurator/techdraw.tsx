/**
 * Engineering-drawing primitives for the configurator: orthographic side views drawn like a workshop print.
 * Visible edges solid, hidden edges dashed, centre lines dash-dot, dimensions in the accent colour with letter tags.
 * Every end part is authored in a local frame: the U-joint cross (or the mating face) at x = 0, the axis on y = 0 and
 * the tube continuing to +x; rear ends are mirrored with scale(-1, 1). Sizes are in "u" = bearing cup radius
 * (a 1350 series cup is 15 mm), so the same parts draw a full-scale print or a 112 x 56 option icon.
 */
import type { ComponentChildren } from 'preact';

export const ACC = '#ff5b14';
export const SOLID = '#141518';
export const HID = '5 3.5';
export const CL = '16 4 3 4';

type Pt = [number, number];
const P = (pts: Pt[], u: number) => pts.map(([x, y], i) => `${i ? 'L' : 'M'}${(x * u).toFixed(2)} ${(y * u).toFixed(2)}`).join(' ');

export type OuterYoke = 'flange' | 'flange6' | 'slip' | 'stub' | 'open' | 'tube' | 'none';

/** Visible line weight helper so prints and icons keep crisp 1 px lines. */
export type Ink = { w: number; thin: number };
export const inkFor = (u: number): Ink => ({ w: Math.max(0.9, Math.min(1.5, u * 0.11)), thin: Math.max(0.6, Math.min(1, u * 0.075)) });

/**
 * A complete U-joint end in the local frame, drawn the workshop-print way: the tube yoke seen edge-on as a bold U
 * that wraps the joint (its ears hold the side cups at the top and bottom), the outer yoke seen face-on (bearing cup
 * and eye boss at the centre) with its neck running outward into whatever it carries: flange, slip barrel, stub.
 * `face` is the reference x for the overall length (flange face, or the cross centre for slip and open yokes),
 * `tube` the x where the tube starts.
 */
export function ujointGeometry(outer: OuterYoke, u: number) {
  const face = outer === 'flange' || outer === 'flange6' ? -4.1 * u : 0;
  const extent = outer === 'flange' || outer === 'flange6' ? 4.0 * u : 3.75 * u;
  return { face, tube: 3.15 * u, extent };
}

/** Tube yoke seen edge-on: neck from the tube, two ears wrapping the joint, opening toward -x. */
function tubeYokePath(u: number, rn: number) {
  const k = (x: number) => (x * u).toFixed(2);
  const top = [
    `M${k(3.15)} ${(-rn).toFixed(2)}`,
    `C${k(2.55)} ${(-rn).toFixed(2)} ${k(2.35)} ${k(-1.9)} ${k(2.05)} ${k(-2.35)}`,
    `C${k(1.75)} ${k(-2.95)} ${k(1.25)} ${k(-3.55)} ${k(0.45)} ${k(-3.62)}`,
    `L${k(-1.05)} ${k(-3.62)}`,
    `Q${k(-1.42)} ${k(-3.62)} ${k(-1.42)} ${k(-3.25)}`,
    `L${k(-1.42)} ${k(-2.55)}`,
    `Q${k(-1.42)} ${k(-2.18)} ${k(-1.05)} ${k(-2.18)}`,
    `L${k(0.1)} ${k(-2.18)}`,
    `C${k(1.25)} ${k(-2.18)} ${k(1.95)} ${k(-1.25)} ${k(1.95)} 0`,
  ];
  const bottom = [
    `C${k(1.95)} ${k(1.25)} ${k(1.25)} ${k(2.18)} ${k(0.1)} ${k(2.18)}`,
    `L${k(-1.05)} ${k(2.18)}`,
    `Q${k(-1.42)} ${k(2.18)} ${k(-1.42)} ${k(2.55)}`,
    `L${k(-1.42)} ${k(3.25)}`,
    `Q${k(-1.42)} ${k(3.62)} ${k(-1.05)} ${k(3.62)}`,
    `L${k(0.45)} ${k(3.62)}`,
    `C${k(1.25)} ${k(3.55)} ${k(1.75)} ${k(2.95)} ${k(2.05)} ${k(2.35)}`,
    `C${k(2.35)} ${k(1.9)} ${k(2.55)} ${rn.toFixed(2)} ${k(3.15)} ${rn.toFixed(2)}`,
    'Z',
  ];
  return top.join(' ') + ' ' + bottom.join(' ');
}

export function UJoint({ u, rNeck, outer, ink }: { u: number; rNeck: number; outer: OuterYoke; ink: Ink }) {
  const rn = Math.max(rNeck, 1.55 * u);
  const eye = 1.5 * u;
  // the outer yoke's neck, from the eye boss outward, and what it carries
  const neck = (x1: number, r1: number) => `M${-0.6 * u} ${-1.0 * u} C${-1.3 * u} ${-1.05 * u} ${-1.6 * u} ${-r1} ${x1} ${-r1} V${r1} C${-1.6 * u} ${r1} ${-1.3 * u} ${1.05 * u} ${-0.6 * u} ${1.0 * u} Z`;
  return (
    <g>
      {outer === 'flange' || outer === 'flange6' ? (
        <g>
          <path d={neck(-2.7 * u, 1.3 * u)} fill={SOLID} stroke-width={ink.w} />
          <rect x={-3.55 * u} y={-1.55 * u} width={0.85 * u} height={3.1 * u} fill={SOLID} stroke-width={ink.w} />
          <rect x={-4.1 * u} y={-4.0 * u} width={0.55 * u} height={8.0 * u} rx={0.12 * u} fill={SOLID} stroke-width={ink.w} />
          <rect x={-4.3 * u} y={-1.05 * u} width={0.2 * u} height={2.1 * u} fill={SOLID} stroke-width={ink.thin} />
          {(outer === 'flange6' ? [-3.1, -1.6, 1.6, 3.1] : [-3.1, 3.1]).map((y) => (
            <rect x={-4.1 * u} y={(y - 0.24) * u} width={0.55 * u} height={0.48 * u} stroke-width={ink.thin} stroke-dasharray={HID} />
          ))}
        </g>
      ) : outer === 'slip' ? (
        <g>
          <path d={neck(-2.25 * u, 1.25 * u)} fill={SOLID} stroke-width={ink.w} />
          <rect x={-2.75 * u} y={-1.7 * u} width={0.5 * u} height={3.4 * u} rx={0.1 * u} fill={SOLID} stroke-width={ink.w} />
          <path d={P([[-2.75, -1.45], [-6.85, -1.45], [-7.05, -1.25], [-7.05, 1.25], [-6.85, 1.45], [-2.75, 1.45]], u) + ' Z'} fill={SOLID} stroke-width={ink.w} />
          <path d={`M${-3.1 * u} ${-0.95 * u} H${-6.95 * u} M${-3.1 * u} ${0.95 * u} H${-6.95 * u}`} stroke-width={ink.thin} stroke-dasharray={HID} />
        </g>
      ) : outer === 'stub' ? (
        <g>
          <path d={neck(-2.3 * u, 1.1 * u)} fill={SOLID} stroke-width={ink.w} />
          <rect x={-4.6 * u} y={-1.1 * u} width={2.35 * u} height={2.2 * u} fill={SOLID} stroke-width={ink.w} />
          <path d={`M${-4.6 * u} ${-0.7 * u} H${-2.5 * u} M${-4.6 * u} ${0.7 * u} H${-2.5 * u}`} stroke-width={ink.thin} stroke-dasharray={HID} />
        </g>
      ) : outer === 'tube' ? (
        <path d={`M${-0.6 * u} ${-1.0 * u} C${-1.6 * u} ${-1.05 * u} ${-2.2 * u} ${-rn} ${-3.4 * u} ${-rn} V${rn} C${-2.2 * u} ${rn} ${-1.6 * u} ${1.05 * u} ${-0.6 * u} ${1.0 * u} Z`} fill={SOLID} stroke-width={ink.w} />
      ) : outer === 'open' ? (
        <path d={neck(-2.6 * u, 1.3 * u)} stroke-width={ink.thin} stroke-dasharray={HID} />
      ) : null}
      {/* tube yoke, edge-on, and its weld */}
      <path d={tubeYokePath(u, rn)} fill={SOLID} stroke-width={ink.w * 1.15} />
      <path d={`M${3.0 * u} ${-rn} V${rn}`} stroke-width={ink.thin} />
      {/* side cups inside the ear tips (hidden), with the protruding cup end and snap ring */}
      {[-1, 1].map((sg) => (
        <g>
          <rect x={-0.9 * u} y={sg < 0 ? -3.45 * u : 2.3 * u} width={1.8 * u} height={1.15 * u} stroke-width={ink.thin} stroke-dasharray={HID} />
          <path d={`M${-0.78 * u} ${sg * 3.62 * u} V${sg * 3.8 * u} H${0.78 * u} V${sg * 3.62 * u}`} fill={SOLID} stroke-width={ink.thin} />
          <path d={`M${-0.9 * u} ${sg * 3.2 * u} H${0.9 * u}`} stroke-width={ink.thin} stroke-dasharray="2 1.6" />
        </g>
      ))}
      {/* vertical centre line through the cross */}
      <path d={`M0 ${-4.1 * u} V${4.1 * u}`} stroke-width={ink.thin} stroke-dasharray={CL} opacity={0.5} />
      {/* outer yoke eye and bearing cup, face-on */}
      {outer !== 'open' && <circle r={eye} fill={SOLID} stroke-width={ink.w} />}
      <circle r={u} fill={SOLID} stroke-width={ink.w} />
      <circle r={u * 0.72} stroke-width={ink.thin} />
      <circle r={u * 0.3} stroke-width={ink.thin} />
    </g>
  );
}

/** Bellows boot between two radii over a length, with rounded folds. */
export function Boot({ x0, x1, r0, r1, folds, ink }: { x0: number; x1: number; r0: number; r1: number; folds: number; ink: Ink }) {
  const n = folds * 2;
  const top: string[] = [];
  const bot: string[] = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const x = x0 + (x1 - x0) * t;
    const base = r0 + (r1 - r0) * t;
    const r = i % 2 ? base * 0.8 : base;
    top.push(`${x.toFixed(2)} ${(-r).toFixed(2)}`);
    bot.push(`${x.toFixed(2)} ${r.toFixed(2)}`);
  }
  return <path d={`M${top.join(' L')} L${bot.reverse().join(' L')} Z`} fill="#2a2c31" stroke-width={ink.w} stroke-linejoin="round" />;
}

/** CV joint end: mating face at x = 0, housing with bolt bores, boot, stub into the swaged tube end. */
export function cvGeometry(u: number) {
  return { face: 0, tube: 7.0 * u, extent: 3.35 * u };
}
export function CvJoint({ u, ink }: { u: number; ink: Ink }) {
  return (
    <g>
      <rect x={0} y={-3.35 * u} width={2.55 * u} height={6.7 * u} rx={0.45 * u} fill={SOLID} stroke-width={ink.w} />
      <path d={`M${0.35 * u} ${-3.35 * u} V${3.35 * u}`} stroke-width={ink.thin} />
      {[-2.35, 2.35].map((y) => (
        <rect x={0} y={(y - 0.22) * u} width={2.55 * u} height={0.44 * u} stroke-width={ink.thin} stroke-dasharray={HID} />
      ))}
      <rect x={0.55 * u} y={-1.75 * u} width={1.55 * u} height={3.5 * u} rx={0.6 * u} stroke-width={ink.thin} stroke-dasharray={HID} />
      <Boot x0={2.55 * u} x1={5.5 * u} r0={2.25 * u} r1={0.95 * u} folds={3} ink={ink} />
      <rect x={2.5 * u} y={-2.45 * u} width={0.35 * u} height={4.9 * u} rx={0.1 * u} fill={SOLID} stroke-width={ink.thin} />
      <rect x={5.35 * u} y={-1.05 * u} width={0.3 * u} height={2.1 * u} rx={0.08 * u} fill={SOLID} stroke-width={ink.thin} />
      <rect x={5.6 * u} y={-0.78 * u} width={1.5 * u} height={1.56 * u} fill={SOLID} stroke-width={ink.w} />
    </g>
  );
}

/** Flex disc (guibo) end: gearbox-side face at x = 0, alternating bolt heads and nuts, three-arm flange, neck. */
export function flexGeometry(u: number) {
  return { face: 0, tube: 4.9 * u, extent: 4.15 * u };
}
export function FlexDisc({ u, rNeck, ink }: { u: number; rNeck: number; ink: Ink }) {
  const rn = Math.max(rNeck, 1.5 * u);
  return (
    <g>
      <rect x={0} y={-4.15 * u} width={1.45 * u} height={8.3 * u} rx={0.55 * u} fill={SOLID} stroke-width={ink.w} />
      {/* steel bushings moulded into the rubber */}
      {[-2.95, 2.95].map((y) => (
        <rect x={0} y={(y - 0.42) * u} width={1.45 * u} height={0.84 * u} stroke-width={ink.thin} stroke-dasharray={HID} />
      ))}
      {/* alternating hardware: head on the gearbox side at the top, nut at the bottom, and the reverse behind */}
      <rect x={-0.62 * u} y={-3.32 * u} width={0.62 * u} height={0.74 * u} fill={SOLID} stroke-width={ink.thin} />
      <rect x={1.45 * u} y={-3.25 * u} width={0.55 * u} height={0.6 * u} fill={SOLID} stroke-width={ink.thin} />
      <rect x={-0.5 * u} y={2.65 * u} width={0.5 * u} height={0.6 * u} fill={SOLID} stroke-width={ink.thin} />
      <rect x={1.45 * u} y={2.58 * u} width={0.62 * u} height={0.74 * u} fill={SOLID} stroke-width={ink.thin} />
      {/* three-arm flange and hub on the shaft side */}
      <rect x={2.0 * u} y={-3.7 * u} width={0.5 * u} height={7.4 * u} rx={0.15 * u} fill={SOLID} stroke-width={ink.w} />
      <path d={`M${2.5 * u} ${-1.45 * u} H${3.5 * u} C${4.1 * u} ${-1.45 * u} ${4.3 * u} ${-rn} ${4.9 * u} ${-rn} V${rn} C${4.3 * u} ${rn} ${4.1 * u} ${1.45 * u} ${3.5 * u} ${1.45 * u} H${2.5 * u} Z`} fill={SOLID} stroke-width={ink.w} />
      {/* centring pilot through the disc */}
      <rect x={-0.7 * u} y={-0.62 * u} width={2.7 * u} height={1.24 * u} stroke-width={ink.thin} stroke-dasharray={HID} />
    </g>
  );
}

/** Tube between two x positions: outline, hidden bore, weld beads at both ends and a balance weight. */
export function Tube({ x0, x1, r, wall, ink, weight = true }: { x0: number; x1: number; r: number; wall: number; ink: Ink; weight?: boolean }) {
  const ri = Math.max(r - wall, r * 0.55);
  const L = x1 - x0;
  return (
    <g>
      <rect x={x0} y={-r} width={L} height={2 * r} fill={SOLID} stroke-width={ink.w} />
      <path d={`M${x0} ${-ri} H${x1} M${x0} ${ri} H${x1}`} stroke-width={ink.thin} stroke-dasharray={HID} opacity={0.75} />
      <path d={`M${x0 + r * 0.16} ${-r} V${r} M${x1 - r * 0.16} ${-r} V${r}`} stroke-width={ink.thin} />
      {weight && L > r * 6 && <rect x={x0 + L * 0.18} y={-r - r * 0.16} width={Math.min(L * 0.08, r * 1.6)} height={r * 0.16} fill={SOLID} stroke-width={ink.thin} />}
    </g>
  );
}

/** Swaged reduction from tube radius down to a stub radius over a length (center bearing side). */
export function Swage({ x0, x1, r0, r1, ink }: { x0: number; x1: number; r0: number; r1: number; ink: Ink }) {
  const m = (x0 + x1) / 2;
  return <path d={`M${x0} ${-r0} C${m} ${-r0} ${m} ${-r1} ${x1} ${-r1} V${r1} C${m} ${r1} ${m} ${r0} ${x0} ${r0} Z`} fill={SOLID} stroke-width={ink.w} />;
}

export type SupportKind = 'oem_rubber' | 'cardanic_pu' | 'cardanic_pu95' | 'jxb';

/** Center support seen from the side at x = 0: cushion, bearing, bracket with mounting plate and bolt bores. */
export function CenterSupportSide({ u, kind, ink }: { u: number; kind: SupportKind; ink: Ink }) {
  const pu = kind === 'cardanic_pu' || kind === 'cardanic_pu95';
  const cushion = pu ? (kind === 'cardanic_pu95' ? '#c2410c' : ACC) : kind === 'jxb' ? '#202226' : SOLID;
  const id = `hatch-${kind}`;
  return (
    <g>
      <defs>
        <pattern id={id} patternUnits="userSpaceOnUse" width={u * 0.55} height={u * 0.55} patternTransform="rotate(45)">
          <path d={`M0 0 V${u * 0.55}`} stroke="currentColor" stroke-width={ink.thin} opacity={0.35} />
        </pattern>
      </defs>
      {/* mounting plate and legs */}
      <rect x={-4.6 * u} y={-4.55 * u} width={9.2 * u} height={0.55 * u} rx={0.1 * u} fill={SOLID} stroke-width={ink.w} />
      {[-3.7, 3.7].map((x) => (
        <rect x={(x - 0.28) * u} y={-4.55 * u} width={0.56 * u} height={0.55 * u} stroke-width={ink.thin} stroke-dasharray={HID} />
      ))}
      <path d={P([[-2.6, -4.0], [-1.9, -3.55], [1.9, -3.55], [2.6, -4.0]], u)} fill="none" stroke-width={ink.w} />
      {/* housing / strap */}
      <rect x={-1.45 * u} y={-3.65 * u} width={2.9 * u} height={7.3 * u} rx={kind === 'jxb' ? 0.35 * u : 0.9 * u} fill={kind === 'jxb' ? '#1c1d21' : SOLID} stroke-width={ink.w} />
      {/* cushion (section hatched) */}
      <rect x={-1.15 * u} y={-3.1 * u} width={2.3 * u} height={6.2 * u} rx={0.6 * u} fill={cushion} fill-opacity={pu ? 0.9 : 1} stroke-width={ink.thin} />
      {!pu && <rect x={-1.15 * u} y={-3.1 * u} width={2.3 * u} height={6.2 * u} rx={0.6 * u} fill={`url(#${id})`} stroke="none" />}
      {/* bearing */}
      <rect x={-0.8 * u} y={-1.5 * u} width={1.6 * u} height={3.0 * u} fill={SOLID} stroke-width={ink.w} />
      <path d={`M${-0.8 * u} ${-0.95 * u} H${0.8 * u} M${-0.8 * u} ${0.95 * u} H${0.8 * u}`} stroke-width={ink.thin} />
    </g>
  );
}

/** Centre line, dash-dot, across a span. */
export function CentreLine({ x0, x1, ink }: { x0: number; x1: number; ink: Ink }) {
  return <path d={`M${x0} 0 H${x1}`} stroke-width={ink.thin} stroke-dasharray={CL} opacity={0.55} />;
}

/** Linear dimension with extension lines, filled arrowheads and a letter tag. */
export function Dim({ x0, x1, y, from0, from1, tag, value, size = 13 }: { x0: number; x1: number; y: number; from0: number; from1: number; tag: string; value: string; size?: number }) {
  const up = y < from0;
  const ext = (x: number, from: number) => `M${x} ${from + (up ? -4 : 4)} V${y + (up ? -6 : 6)}`;
  const mid = (x0 + x1) / 2;
  const w = value.length * size * 0.62 + size * 2.2;
  return (
    <g>
      <path d={ext(x0, from0) + ' ' + ext(x1, from1)} stroke={ACC} stroke-width={0.9} opacity={0.8} />
      <path d={`M${x0} ${y} H${x1}`} stroke={ACC} stroke-width={1.2} />
      <path d={`M${x0} ${y} l9 -3.6 v7.2 z M${x1} ${y} l-9 -3.6 v7.2 z`} fill={ACC} stroke="none" />
      <g transform={`translate(${mid} ${y})`}>
        <rect x={-w / 2} y={-size * 0.85} width={w} height={size * 1.7} rx={2} fill="#0b0b0c" stroke={ACC} stroke-opacity={0.6} stroke-width={0.9} />
        <circle cx={-w / 2 + size * 0.85} cy={0} r={size * 0.58} fill={ACC} stroke="none" />
        <text x={-w / 2 + size * 0.85} y={size * 0.36} fill="#0b0b0c" stroke="none" font-size={size * 0.82} font-weight="800" text-anchor="middle">
          {tag}
        </text>
        <text x={-w / 2 + size * 1.75} y={size * 0.36} fill={ACC} stroke="none" font-size={size * 0.92} font-weight="700" letter-spacing="0.02em">
          {value}
        </text>
      </g>
    </g>
  );
}

/** Thin engineering grid behind a print. */
export function GridBg({ w, h, step }: { w: number; h: number; step: number }) {
  return (
    <g opacity={0.05} stroke-width={1}>
      {Array.from({ length: Math.floor(w / step) + 1 }, (_, i) => (
        <path d={`M${i * step} 0 V${h}`} />
      ))}
      {Array.from({ length: Math.floor(h / step) + 1 }, (_, i) => (
        <path d={`M0 ${i * step} H${w}`} />
      ))}
    </g>
  );
}

/** Places a locally authored end part at an absolute x on the axis, mirrored for the rear end. */
export function Place({ x, y, mirror, children }: { x: number; y: number; mirror?: boolean; children: ComponentChildren }) {
  return <g transform={`translate(${x.toFixed(2)} ${y.toFixed(2)})${mirror ? ' scale(-1 1)' : ''}`}>{children}</g>;
}
