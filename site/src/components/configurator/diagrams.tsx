import type { Construction, EndType, FlangeType, JointType, Position, SlipType, SupportType } from '@cardanic/shared';

/** Small line pictograms for option cards. Stroke uses currentColor; the accent marks the option's key feature. */

const ACC = '#ff5b14';
const svg = (children: preact.ComponentChildren, label?: string) => (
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
