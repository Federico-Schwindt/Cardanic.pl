import type { ComponentChildren } from 'preact';
import type { Construction, EndType, FlangeType, JointType, Position, SlipType, SupportType } from '@cardanic/shared';

/** Small line pictograms for option cards. Stroke uses currentColor; the accent marks the option's key feature. */

const ACC = '#ff5b14';
const svg = (children: ComponentChildren, label?: string) => (
  <svg viewBox="0 0 64 40" width="64" height="40" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden={label ? undefined : 'true'} role={label ? 'img' : undefined} aria-label={label}>
    {children}
  </svg>
);

export function ConstructionIcon({ c }: { c: Construction }) {
  const n = c === 'three_piece' ? 3 : c === 'two_piece' ? 2 : 1;
  const x0 = 6;
  const x1 = 58;
  const seg = (x1 - x0) / n;
  const parts = [];
  for (let i = 0; i < n; i++) {
    const a = x0 + i * seg + (i ? 3 : 4);
    const b = x0 + (i + 1) * seg - (i < n - 1 ? 3 : 4);
    parts.push(<rect x={a} y={16} width={b - a} height={8} rx={1} />);
  }
  const supports = [];
  for (let i = 1; i < n; i++) {
    const x = x0 + i * seg;
    supports.push(
      <g>
        <rect x={x - 3} y={11} width={6} height={18} rx={1.5} stroke={ACC} />
        <line x1={x} y1={5} x2={x} y2={11} stroke={ACC} />
      </g>,
    );
  }
  return svg(
    <>
      <line x1={3} y1={13} x2={3} y2={27} />
      <line x1={61} y1={13} x2={61} y2={27} />
      {parts}
      {supports}
    </>,
  );
}

const SERIES_R: Partial<Record<JointType, number>> = { ujoint_1310: 7.5, ujoint_1330: 8.2, ujoint_1350: 9, ujoint_1410: 10, ujoint_1480: 11 };

function Cross({ cx, r }: { cx: number; r: number }) {
  return (
    <g>
      <line x1={cx - r} y1={20} x2={cx + r} y2={20} stroke={ACC} />
      <line x1={cx} y1={20 - r} x2={cx} y2={20 + r} stroke={ACC} />
      <circle cx={cx} cy={20} r={2} fill={ACC} stroke="none" />
      <path d={`M${cx - r - 8} ${20 - r} h6 v${2 * r} h-6`} />
      <path d={`M${cx + r + 8} ${20 - r} h-6 v${2 * r} h6`} />
    </g>
  );
}

export function JointIcon({ j }: { j: JointType }) {
  if (j === 'cv') {
    return svg(
      <>
        <line x1={4} y1={20} x2={18} y2={20} />
        <rect x={18} y={9} width={22} height={22} rx={8} />
        <circle cx={29} cy={20} r={5} stroke={ACC} />
        <line x1={40} y1={20} x2={60} y2={20} />
      </>,
    );
  }
  if (j === 'flex_disc') {
    return svg(
      <>
        <line x1={4} y1={20} x2={22} y2={20} />
        <path d="M32 6 L44 13 L44 27 L32 34 L20 27 L20 13 Z" stroke={ACC} />
        {[0, 1, 2, 3, 4, 5].map((i) => {
          const a = (i / 6) * Math.PI * 2 - Math.PI / 2;
          return <circle cx={32 + 8 * Math.cos(a)} cy={20 + 8 * Math.sin(a)} r={1.4} fill="currentColor" stroke="none" />;
        })}
        <line x1={44} y1={20} x2={60} y2={20} />
      </>,
    );
  }
  if (j === 'double_cardan') {
    return svg(
      <>
        <line x1={2} y1={20} x2={8} y2={20} />
        <Cross cx={20} r={6} />
        <rect x={29} y={15} width={6} height={10} rx={1} />
        <Cross cx={44} r={6} />
        <line x1={56} y1={20} x2={62} y2={20} />
      </>,
    );
  }
  const r = SERIES_R[j] ?? 9;
  return svg(
    <>
      <line x1={4} y1={20} x2={32 - r - 8} y2={20} />
      <Cross cx={32} r={r} />
      <line x1={32 + r + 8} y1={20} x2={60} y2={20} />
    </>,
  );
}

export function FlangeIcon({ f }: { f: FlangeType }) {
  const lobes = f === 'flex_3arm' ? 3 : f === 'lobed_4arm' ? 4 : 0;
  const bolts = f === 'round_6' ? 6 : f === 'flex_3arm' ? 3 : 4;
  const pts: string[] = [];
  for (let i = 0; i <= 96; i++) {
    const a = (i / 96) * Math.PI * 2 - Math.PI / 2;
    const w = lobes ? Math.pow((1 + Math.cos(lobes * (a + Math.PI / 2 - (f === 'lobed_4arm' ? Math.PI / 4 : 0)))) / 2, 1.4) : 1;
    const r = lobes ? 7 + 9 * w : 15;
    pts.push(`${(32 + r * Math.cos(a)).toFixed(2)},${(20 + r * Math.sin(a)).toFixed(2)}`);
  }
  return svg(
    <>
      <polygon points={pts.join(' ')} />
      <circle cx={32} cy={20} r={4} />
      {Array.from({ length: bolts }, (_, i) => {
        const a = (i / bolts) * Math.PI * 2 - Math.PI / 2 + (f === 'lobed_4arm' ? Math.PI / 4 : f === 'round_4' ? Math.PI / 4 : 0);
        return <circle cx={32 + 11.5 * Math.cos(a)} cy={20 + 11.5 * Math.sin(a)} r={1.6} fill={ACC} stroke="none" />;
      })}
    </>,
  );
}

export function EndIcon({ e }: { e: EndType }) {
  if (e === 'slip_yoke') {
    return svg(
      <>
        <line x1={4} y1={20} x2={14} y2={20} />
        <rect x={14} y={13} width={30} height={14} rx={2} />
        {[20, 26, 32, 38].map((x) => (
          <line x1={x} y1={13} x2={x} y2={27} stroke-width={1} opacity={0.5} />
        ))}
        <rect x={44} y={16} width={14} height={8} rx={1} stroke={ACC} />
      </>,
    );
  }
  if (e === 'weld_yoke') {
    return svg(
      <>
        <line x1={4} y1={20} x2={24} y2={20} />
        <path d="M24 10 h14 M24 30 h14 M24 10 v20" />
        <rect x={38} y={14} width={20} height={12} rx={1} stroke={ACC} stroke-dasharray="2 2" />
      </>,
    );
  }
  if (e === 'cv_flange') {
    return svg(
      <>
        <line x1={4} y1={20} x2={20} y2={20} />
        <rect x={20} y={8} width={18} height={24} rx={6} />
        <line x1={38} y1={6} x2={38} y2={34} stroke={ACC} stroke-width={2} />
        {[11, 17, 23, 29].map((y) => (
          <line x1={38} y1={y} x2={46} y2={y} stroke={ACC} />
        ))}
      </>,
    );
  }
  return svg(
    <>
      <line x1={4} y1={20} x2={30} y2={20} />
      <rect x={30} y={13} width={8} height={14} rx={1} />
      <rect x={38} y={5} width={5} height={30} rx={1} stroke={ACC} />
      {[10, 30].map((y) => (
        <line x1={43} y1={y} x2={50} y2={y} />
      ))}
    </>,
  );
}

const SUPPORT_FILL: Record<SupportType, string> = { oem_rubber: '#1d1e21', cardanic_pu: '#ff5b14', cardanic_pu95: '#d9440c', jxb: '#c9ccd2' };

export function SupportIcon({ s }: { s: SupportType }) {
  return svg(
    <>
      <line x1={4} y1={24} x2={60} y2={24} />
      <path d="M18 8 h28" stroke-width={2} />
      <path d="M22 8 v4 M42 8 v4" />
      {s === 'jxb' ? (
        <rect x={20} y={11} width={24} height={24} rx={3} fill="#2a2c30" />
      ) : (
        <rect x={20} y={11} width={24} height={24} rx={11} />
      )}
      <circle cx={32} cy={24} r={8} fill={s === 'jxb' ? '#1d1e21' : SUPPORT_FILL[s]} stroke={s === 'oem_rubber' ? 'currentColor' : 'none'} />
      <circle cx={32} cy={24} r={3.2} fill="#0b0b0c" stroke="currentColor" />
    </>,
  );
}

export function SlipIcon({ s }: { s: SlipType }) {
  if (s === 'none') {
    return svg(
      <>
        <rect x={6} y={16} width={52} height={8} rx={1} />
        <line x1={6} y1={10} x2={58} y2={10} stroke-dasharray="2 3" opacity={0.5} />
      </>,
    );
  }
  if (s === 'in_tube_slip') {
    return svg(
      <>
        <rect x={6} y={14} width={30} height={12} rx={1} />
        <rect x={26} y={16.5} width={32} height={7} rx={1} stroke={ACC} />
        <path d="M30 8 h14 M40 5 l4 3 -4 3" stroke={ACC} />
      </>,
    );
  }
  if (s === 'cv_plunge') {
    return svg(
      <>
        <rect x={6} y={16} width={22} height={8} rx={1} />
        <rect x={28} y={10} width={16} height={20} rx={7} />
        <circle cx={36} cy={20} r={4} stroke={ACC} />
        <line x1={44} y1={20} x2={58} y2={20} />
        <path d="M29 5 h14 M39 2 l4 3 -4 3" stroke={ACC} />
      </>,
    );
  }
  return svg(
    <>
      <rect x={6} y={16} width={26} height={8} rx={1} />
      <rect x={32} y={13} width={16} height={14} rx={2} />
      <rect x={44} y={17} width={14} height={6} rx={1} stroke={ACC} />
      <path d="M34 7 h14 M44 4 l4 3 -4 3" stroke={ACC} />
    </>,
  );
}

export function PositionIcon({ p }: { p: Position }) {
  return svg(
    <>
      <path d="M4 27 h4 a5 5 0 0 1 10 0 h26 a5 5 0 0 1 10 0 h6 v-6 l-6 -3 l-8 -7 h-20 l-9 7 l-11 2 z" stroke-width={1.2} />
      <circle cx={13} cy={28} r={3.5} />
      <circle cx={49} cy={28} r={3.5} />
      {p === 'rear' ? (
        <line x1={20} y1={24} x2={45} y2={24} stroke={ACC} stroke-width={2.5} />
      ) : (
        <line x1={13} y1={24} x2={24} y2={24} stroke={ACC} stroke-width={2.5} />
      )}
    </>,
  );
}

const MATERIAL_SWATCH: Record<string, string> = {
  steel: 'linear-gradient(135deg,#55595f,#2a2c30 55%,#6a6e75)',
  chromoly: 'linear-gradient(135deg,#6f747c,#34373c 50%,#8a8f97)',
  aluminium: 'linear-gradient(135deg,#d5d8dc,#9aa0a7 50%,#e4e6e9)',
  carbon: 'repeating-linear-gradient(45deg,#1a1c1f 0 4px,#2e3136 4px 8px),#111',
};

export const materialSwatch = (m: string) => MATERIAL_SWATCH[m] ?? '#222';

const FINISH_SWATCH: Record<string, string> = {
  satin_black: 'radial-gradient(120% 90% at 30% 20%,#2b2d31,#101113 60%)',
  gloss_black: 'radial-gradient(60% 50% at 30% 25%,#5a5d63,#0b0b0c 55%)',
  raw_clear: 'linear-gradient(135deg,#b9bdc3,#6c7077 45%,#d7dadf)',
  carbon_clear: 'repeating-linear-gradient(45deg,#15171a 0 4px,#33363b 4px 8px)',
};

export const finishSwatch = (f: string) => FINISH_SWATCH[f] ?? '#222';

/**
 * How to measure, drawn like a workshop manual figure: faint body side, the driveline in section, the shaft being
 * measured, flange faces A and B in the accent colour and a CAD-style dimension line between them.
 * Rear shaft: gearbox output flange (A) to rear diff input flange (B). Front shaft: transfer case front output (A)
 * to front diff input flange (B). Labels stay large enough to read at phone width.
 */
const BODY =
  'M52 206 C45 197 44 186 50 178 L66 166 C100 156 152 150 214 146 L262 117 C281 105 301 100 327 100 L405 100 ' +
  'C431 100 449 108 467 122 L495 142 C531 144 566 148 586 154 C597 159 601 173 599 190 L597 206 L534 206 ' +
  'A34 34 0 0 0 466 206 L184 206 A34 34 0 0 0 116 206 Z';
const GROUND = 235;

function Dimension({ x1, x2, y, label }: { x1: number; x2: number; y: number; label: string }) {
  const mid = (x1 + x2) / 2;
  const w = label.length * 8.6 + 22;
  return (
    <g>
      <path d={`M${x1} ${y} H${x2}`} stroke={ACC} stroke-width="1.6" />
      <path d={`M${x1} ${y} l10 -4.5 v9 z M${x2} ${y} l-10 -4.5 v9 z`} fill={ACC} stroke="none" />
      <rect x={mid - w / 2} y={y - 27} width={w} height="20" rx="2" fill="#0b0b0c" stroke={ACC} stroke-opacity="0.55" />
      <text x={mid} y={y - 12.5} fill={ACC} stroke="none" font-size="13" font-weight="700" text-anchor="middle" letter-spacing="0.04em">
        {label}
      </text>
    </g>
  );
}

function FaceMark({ x, top, bottom, tag, dim }: { x: number; top: number; bottom: number; tag: string; dim: number }) {
  return (
    <g>
      {/* extension line up to the dimension, flange face highlighted */}
      <path d={`M${x} ${top - 4} V${dim - 6}`} stroke={ACC} stroke-width="1" stroke-dasharray="3 3" />
      <path d={`M${x} ${top} V${bottom}`} stroke={ACC} stroke-width="3" stroke-linecap="butt" />
      <circle cx={x} cy={bottom + 15} r="10" fill={ACC} stroke="none" />
      <text x={x} y={bottom + 19.5} fill="#0b0b0c" stroke="none" font-size="12.5" font-weight="800" text-anchor="middle">
        {tag}
      </text>
    </g>
  );
}

function Frame({ label, children }: { label: string; children: ComponentChildren }) {
  return (
    <svg viewBox="0 90 640 178" class="h-auto w-full" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" role="img" aria-label={label}>
      {/* ground with hatching, car on its wheels */}
      <path d={`M24 ${GROUND} H616`} stroke-opacity="0.5" stroke-width="1.2" />
      <path d={Array.from({ length: 30 }, (_, i) => `M${30 + i * 20} ${GROUND + 1} l-8 9`).join(' ')} stroke-opacity="0.22" stroke-width="1" />
      <path d={BODY} stroke-opacity="0.28" stroke-width="1.3" />
      <path d="M266 118 L300 146 M404 101 L398 146 M262 146 H495" stroke-opacity="0.14" stroke-width="1" />
      {[150, 500].map((cx) => (
        <g>
          <circle cx={cx} cy="206" r="29" stroke-opacity="0.45" stroke-width="1.3" />
          <circle cx={cx} cy="206" r="17" stroke-opacity="0.2" />
          <circle cx={cx} cy="206" r="3" fill="currentColor" fill-opacity="0.35" stroke="none" />
        </g>
      ))}
      {children}
      <text x="28" y="258" fill="currentColor" fill-opacity="0.55" stroke="none" font-size="11.5" letter-spacing="0.06em">
        ON ITS WHEELS · RIDE HEIGHT
      </text>
    </svg>
  );
}

const PART = { fill: '#1a1b1f', stroke: 'currentColor', 'stroke-opacity': 0.7, 'stroke-width': 1.2 } as const;

function Yoke({ x, dir }: { x: number; dir: 1 | -1 }) {
  // small U-joint/yoke silhouette on a shaft end, dir = side the tube continues to
  return <path d={`M${x} 181 h${8 * dir} q${6 * dir} 0 ${6 * dir} 5 v8 q0 5 ${-6 * dir} 5 h${-8 * dir} z`} {...PART} />;
}

export function MeasureDiagram({ position = 'rear' }: { position?: Position }) {
  if (position === 'front') return <FrontMeasureDiagram />;
  return (
    <Frame label="Workshop figure: the car stands on its wheels at ride height. Measure the overall length from the gearbox output flange face, A, to the rear differential input flange face, B.">
      {/* engine and gearbox */}
      <path d="M78 160 h82 v38 h-82 z" {...PART} stroke-opacity="0.35" fill="#141518" />
      <path d="M160 166 h44 l52 9 v22 l-52 6 h-44 z" {...PART} />
      <path d="M256 172 h6 v28 h-6 z" {...PART} />
      {/* driveshaft: tube, joints, center bearing */}
      <Yoke x={268} dir={1} />
      <path d="M282 185 H446 v10 H282 z" fill="#232428" stroke="currentColor" stroke-opacity="0.85" stroke-width="1.2" />
      <path d="M284 187.6 H444" stroke="currentColor" stroke-opacity="0.28" stroke-width="1" />
      <path d="M356 178 h12 v24 h-12 z M350 202 h24" {...PART} />
      <Yoke x={452} dir={-1} />
      {/* rear diff */}
      <path d="M458 176 h10 v28 h-10 z" {...PART} />
      <path d="M468 182 h12 a22 22 0 1 1 0 20 h-12 z" {...PART} />
      <circle cx="500" cy="192" r="22" {...PART} />
      <text x="208" y="160" fill="currentColor" fill-opacity="0.55" stroke="none" font-size="10.5" text-anchor="middle" letter-spacing="0.08em">GEARBOX</text>
      <text x="500" y="164" fill="currentColor" fill-opacity="0.55" stroke="none" font-size="10.5" text-anchor="middle" letter-spacing="0.08em">REAR DIFF</text>
      <FaceMark x={262} top={168} bottom={204} tag="A" dim={134} />
      <FaceMark x={458} top={172} bottom={208} tag="B" dim={134} />
      <Dimension x1={262} x2={458} y={134} label="OVERALL LENGTH" />
    </Frame>
  );
}

function FrontMeasureDiagram() {
  const LABEL = { fill: 'currentColor', 'fill-opacity': 0.55, stroke: 'none', 'font-size': 10.5, 'letter-spacing': '0.08em' } as const;
  return (
    <Frame label="Workshop figure: the car stands on its wheels at ride height. Front shaft: measure from the transfer case front output flange face, A, to the front differential input flange face, B.">
      {/* engine and gearbox as ghosts above the front shaft, transfer case solid */}
      <path d="M74 146 h92 v30 h-92 z" stroke="currentColor" stroke-opacity="0.2" stroke-dasharray="4 4" />
      <path d="M166 150 h46 l48 7 v16 l-48 5 h-46 z" stroke="currentColor" stroke-opacity="0.22" stroke-dasharray="4 4" />
      <path d="M262 168 h38 v38 h-38 z" {...PART} />
      {/* rear shaft for context, faint */}
      <path d="M302 190 H470" stroke="currentColor" stroke-opacity="0.16" stroke-width="7" stroke-linecap="butt" />
      {/* front diff, front shaft and its joints */}
      <circle cx="152" cy="200" r="18" {...PART} />
      <path d="M170 189 h6 v22 h-6 z" {...PART} />
      <Yoke x={182} dir={1} />
      <path d="M196 195 H240 v9 H196 z" fill="#232428" stroke="currentColor" stroke-opacity="0.85" stroke-width="1.2" />
      <path d="M198 197.4 H238" stroke="currentColor" stroke-opacity="0.28" stroke-width="1" />
      <Yoke x={254} dir={-1} />
      <path d="M256 189 h6 v22 h-6 z" {...PART} />
      {/* part labels with leaders */}
      <text x="96" y="140" text-anchor="middle" {...LABEL}>FRONT DIFF</text>
      <path d="M110 144 L144 184" stroke="currentColor" stroke-opacity="0.35" stroke-width="1" />
      <text x="330" y="160" text-anchor="start" {...LABEL}>TRANSFER CASE</text>
      <path d="M328 157 L302 170" stroke="currentColor" stroke-opacity="0.35" stroke-width="1" />
      <FaceMark x={256} top={186} bottom={214} tag="A" dim={128} />
      <FaceMark x={176} top={186} bottom={214} tag="B" dim={128} />
      <Dimension x1={176} x2={256} y={128} label="LENGTH" />
    </Frame>
  );
}
