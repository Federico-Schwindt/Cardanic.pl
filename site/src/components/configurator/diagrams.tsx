import type { ComponentChildren } from 'preact';
import type { Construction, EndType, FlangeType, JointType, NormalizedShaft, Position, SlipType, SupportType } from '@cardanic/shared';
import { Boot, CentreLine, CenterSupportSide, CvJoint, Dim, FlexDisc, GridBg, Place, SOLID, Swage, Tube, UJoint, cvGeometry, flexGeometry, inkFor, ujointGeometry, type Ink, type OuterYoke } from './techdraw.tsx';

/** Small line pictograms for option cards. Stroke uses currentColor; the accent marks the option's key feature. */

const ACC = '#ff5b14';
/** Option-card drawing tile, 112 x 56, same print language as the measuring sheet. */
const TW = 128;
const TH = 72;
const HID_ICON = '3 2';
const svg = (children: ComponentChildren, label?: string) => (
  <svg viewBox={`0 0 ${TW} ${TH}`} class="block h-auto w-full rounded-[2px] bg-[#0d0e10]" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" aria-hidden={label ? undefined : 'true'} role={label ? 'img' : undefined} aria-label={label}>
    <g opacity={0.06} stroke-width={1}>
      {[16, 32, 48, 64, 80, 96, 112].map((x) => (
        <path d={`M${x} 0 V${TH}`} />
      ))}
      {[18, 36, 54].map((y) => (
        <path d={`M0 ${y} H${TW}`} />
      ))}
    </g>
    <g transform={`translate(0 ${TH / 2})`}>
      <path d={`M2 0 H${TW - 2}`} stroke-width={0.6} stroke-dasharray="7 2 1.5 2" opacity={0.45} />
      {/* drawings are authored on a 112 x 56 grid and scaled to the tile */}
      <g transform={`scale(${TW / 112})`}>{children}</g>
    </g>
  </svg>
);
const ICON_INK: Ink = { w: 1.25, thin: 0.8 };

export function ConstructionIcon({ c }: { c: Construction }) {
  const n = c === 'three_piece' ? 3 : c === 'two_piece' ? 2 : 1;
  const u = 2.7;
  const x0 = 14;
  const x1 = TW - 12;
  const supports = Array.from({ length: n - 1 }, (_, i) => x0 + ((x1 - x0) * (i + 1)) / n);
  const rt = 5.8;
  const segs: [number, number][] = [];
  for (let i = 0; i < n; i++) segs.push([i === 0 ? x0 + 6 : supports[i - 1]! + 7, i === n - 1 ? x1 - 6 : supports[i]! - 7]);
  return svg(
    <>
      {segs.map(([a, b]) => (
        <Tube x0={a} x1={b} r={rt} wall={1.2} ink={ICON_INK} weight={false} />
      ))}
      {[x0, x1].map((x, i) => (
        <Place x={x} y={0} mirror={i === 1}>
          <UJoint u={u} rNeck={rt} outer="flange" ink={ICON_INK} />
        </Place>
      ))}
      {supports.map((x) => (
        <g>
          <rect x={x - 6.5} y={-1.6} width={6} height={3.2} fill={SOLID} stroke-width={0.7} />
          <Place x={x} y={0}>
            <CenterSupportSide u={2.9} kind="cardanic_pu" ink={ICON_INK} />
          </Place>
        </g>
      ))}
    </>,
  );
}

const SERIES_U: Partial<Record<JointType, number>> = { ujoint_1310: 6.0, ujoint_1330: 6.4, ujoint_1350: 6.7, ujoint_1410: 7.3, ujoint_1480: 7.9 };

export function JointIcon({ j }: { j: JointType }) {
  if (j === 'cv') {
    const u = 5.1;
    return svg(
      <>
        <rect x={14} y={-15} width={6} height={30} rx={1} stroke-width={0.7} stroke-dasharray={HID_ICON} />
        <Place x={22} y={0}>
          <CvJoint u={u} ink={ICON_INK} />
        </Place>
        <Tube x0={22 + 7 * u} x1={TW + 4} r={9} wall={2} ink={ICON_INK} weight={false} />
      </>,
    );
  }
  if (j === 'flex_disc') {
    const u = 5.0;
    return svg(
      <>
        <rect x={10} y={-12} width={6} height={24} rx={1} stroke-width={0.7} stroke-dasharray={HID_ICON} />
        <Place x={26} y={0}>
          <FlexDisc u={u} rNeck={9} ink={ICON_INK} />
        </Place>
        <Tube x0={26 + 4.9 * u} x1={TW + 4} r={9} wall={2} ink={ICON_INK} weight={false} />
      </>,
    );
  }
  if (j === 'double_cardan') {
    const u = 4.5;
    const c1 = 36;
    const c2 = c1 + 5.4 * u;
    return svg(
      <>
        <Tube x0={-4} x1={c1 - 2.9 * u} r={8} wall={2} ink={ICON_INK} weight={false} />
        <Tube x0={c2 + 2.9 * u} x1={TW + 4} r={8} wall={2} ink={ICON_INK} weight={false} />
        {/* centring yoke holding both crosses */}
        {[-1, 1].map((sg) => (
          <rect x={c1 - 1.3 * u} y={sg < 0 ? -3.45 * u : 1.9 * u} width={c2 - c1 + 2.6 * u} height={1.55 * u} rx={0.5 * u} fill={SOLID} stroke-width={1} />
        ))}
        <Place x={c1} y={0} mirror>
          <UJoint u={u} rNeck={8} outer="none" ink={ICON_INK} />
        </Place>
        <Place x={c2} y={0}>
          <UJoint u={u} rNeck={8} outer="none" ink={ICON_INK} />
        </Place>
      </>,
    );
  }
  const u = SERIES_U[j] ?? 6.7;
  const cx = 54;
  return svg(
    <>
      <Tube x0={-4} x1={cx - 3.35 * u} r={10.5} wall={2.4} ink={ICON_INK} weight={false} />
      <Tube x0={cx + 2.9 * u} x1={TW + 4} r={10.5} wall={2.4} ink={ICON_INK} weight={false} />
      <Place x={cx} y={0}>
        <UJoint u={u} rNeck={10.5} outer="tube" ink={ICON_INK} />
      </Place>
    </>,
  );
}

/** Flanges seen end-on: outline, pilot, bolt circle (dash-dot) and bolt holes with centre marks. */
export function FlangeIcon({ f }: { f: FlangeType }) {
  const lobes = f === 'flex_3arm' ? 3 : f === 'lobed_4arm' ? 4 : 0;
  const bolts = f === 'round_6' ? 6 : f === 'flex_3arm' ? 3 : 4;
  const R = 22;
  const pts: string[] = [];
  for (let i = 0; i <= 120; i++) {
    const a = (i / 120) * Math.PI * 2 - Math.PI / 2;
    const w = lobes ? Math.pow((1 + Math.cos(lobes * (a + Math.PI / 2 - (f === 'lobed_4arm' ? Math.PI / 4 : 0)))) / 2, 1.6) : 1;
    const r = lobes ? 10 + 12 * w : R;
    pts.push(`${(56 + r * Math.cos(a)).toFixed(2)},${(r * Math.sin(a)).toFixed(2)}`);
  }
  const pcd = 16;
  return svg(
    <>
      <path d={`M56 ${-R - 3} V${R + 3}`} stroke-width={0.6} stroke-dasharray="7 2 1.5 2" opacity={0.45} />
      <polygon points={pts.join(' ')} fill={SOLID} stroke-width={1} />
      <circle cx={56} cy={0} r={pcd} stroke-width={0.6} stroke-dasharray="7 2 1.5 2" opacity={0.5} />
      <circle cx={56} cy={0} r={6.5} stroke-width={1} />
      <circle cx={56} cy={0} r={4.2} stroke-width={0.7} />
      {Array.from({ length: bolts }, (_, i) => {
        const a = (i / bolts) * Math.PI * 2 - Math.PI / 2 + (f === 'lobed_4arm' || f === 'round_4' ? Math.PI / 4 : 0);
        const x = 56 + pcd * Math.cos(a);
        const y = pcd * Math.sin(a);
        return (
          <g>
            <circle cx={x} cy={y} r={2.3} fill="#0d0e10" stroke={ACC} stroke-width={1} />
            <path d={`M${x - 3.4} ${y} H${x + 3.4} M${x} ${y - 3.4} V${y + 3.4}`} stroke-width={0.5} opacity={0.6} />
          </g>
        );
      })}
    </>,
  );
}

export function EndIcon({ e }: { e: EndType }) {
  if (e === 'cv_flange') {
    const u = 5.1;
    return svg(
      <>
        <Place x={24} y={0}>
          <CvJoint u={u} ink={ICON_INK} />
        </Place>
        <Tube x0={24 + 7 * u} x1={TW + 4} r={9} wall={2} ink={ICON_INK} weight={false} />
        <path d="M24 -16 V16" stroke={ACC} stroke-width={1.4} />
      </>,
    );
  }
  const outer: OuterYoke = e === 'slip_yoke' ? 'slip' : e === 'weld_yoke' ? 'open' : 'flange';
  const u = 5.9;
  const cx = outer === 'slip' ? 60 : 40;
  return svg(
    <>
      <Tube x0={cx + 2.9 * u} x1={TW + 4} r={12} wall={2.4} ink={ICON_INK} weight={false} />
      <Place x={cx} y={0}>
        <UJoint u={u} rNeck={12} outer={outer} ink={ICON_INK} />
      </Place>
      {outer === 'flange' && <path d={`M${cx - 4.1 * u} -26 V26`} stroke={ACC} stroke-width={1.4} />}
      {outer === 'slip' && <path d={`M${cx - 6.6 * u} ${-1.5 * u} H${cx - 2.8 * u} M${cx - 6.6 * u} ${1.5 * u} H${cx - 2.8 * u}`} stroke={ACC} stroke-width={1.2} />}
    </>,
  );
}

const SUPPORT_RING: Record<SupportType, string> = { oem_rubber: '#26272b', cardanic_pu: ACC, cardanic_pu95: '#c2410c', jxb: '#26272b' };

/** Center supports seen end-on: each bracket drawn the way the real part is made. */
export function SupportIcon({ s }: { s: SupportType }) {
  const cx = 56;
  const ring = SUPPORT_RING[s];
  const bearing = (
    <g>
      <circle cx={cx} cy={2} r={8.2} fill={SOLID} stroke-width={1} />
      <circle cx={cx} cy={2} r={5.6} stroke-width={0.7} />
      <circle cx={cx} cy={2} r={3.6} fill="#0d0e10" stroke-width={0.8} />
    </g>
  );
  if (s === 'jxb') {
    return svg(
      <>
        {/* billet bracket: tall arch with drilled mounting eyes, black anodised */}
        <path d={`M${cx - 30} 20 H${cx - 20} L${cx - 15} 6 A15 15 0 0 1 ${cx + 15} 6 L${cx + 20} 20 H${cx + 30} V24 H${cx - 30} Z`} fill="#1b1c20" stroke-width={1} />
        {[cx - 25, cx + 25].map((x) => (
          <circle cx={x} cy={21.5} r={1.6} fill="#0d0e10" stroke-width={0.8} />
        ))}
        <circle cx={cx} cy={2} r={17} fill="#1b1c20" stroke-width={1} />
        <circle cx={cx} cy={2} r={14} fill={ring} stroke-width={0.8} />
        <path d={`M${cx - 11} -9 A16 16 0 0 1 ${cx + 11} -9`} stroke-width={0.5} opacity={0.6} />
        {bearing}
      </>,
    );
  }
  if (s === 'oem_rubber') {
    return svg(
      <>
        {/* stamped zinc strap with flat feet, rubber with moulded voids */}
        <path d={`M${cx - 30} 18 H${cx - 18} C${cx - 18} -20 ${cx + 18} -20 ${cx + 18} 18 H${cx + 30}`} stroke-width={1.6} />
        <path d={`M${cx - 30} 21 H${cx - 16} M${cx + 16} 21 H${cx + 30}`} stroke-width={1} />
        {[cx - 24, cx + 24].map((x) => (
          <path d={`M${x - 2.5} 19.5 H${x + 2.5}`} stroke-width={1} stroke-dasharray="1.5 1" />
        ))}
        <circle cx={cx} cy={2} r={16} fill={ring} stroke-width={1} />
        <path d={`M${cx - 12} -2 A12.5 12.5 0 0 1 ${cx - 3} -9.6 M${cx + 3} -9.6 A12.5 12.5 0 0 1 ${cx + 12} -2`} stroke-width={1.6} opacity={0.6} />
        {bearing}
      </>,
    );
  }
  return svg(
    <>
      {/* machined aluminium housing with two slotted tabs, polyurethane insert */}
      <path d={`M${cx - 32} -2 H${cx - 16} V10 H${cx - 32} Z M${cx + 16} -2 H${cx + 32} V10 H${cx + 16} Z`} fill={SOLID} stroke-width={1} />
      {[cx - 25, cx + 25].map((x) => (
        <rect x={x - 3.2} y={2} width={6.4} height={3} rx={1.5} fill="#0d0e10" stroke-width={0.8} />
      ))}
      <circle cx={cx} cy={2} r={18} fill={SOLID} stroke-width={1.2} />
      <circle cx={cx} cy={2} r={15.5} stroke-width={0.6} />
      <circle cx={cx} cy={2} r={13.5} fill={ring} stroke-width={0.8} />
      {bearing}
    </>,
  );
}

export function SlipIcon({ s }: { s: SlipType }) {
  const arrow = (x0: number, x1: number, y: number) => (
    <path d={`M${x0} ${y} H${x1} M${x0 + 4} ${y - 2.6} L${x0} ${y} L${x0 + 4} ${y + 2.6} M${x1 - 4} ${y - 2.6} L${x1} ${y} L${x1 - 4} ${y + 2.6}`} stroke={ACC} stroke-width={1.2} />
  );
  if (s === 'none') {
    return svg(
      <>
        <Tube x0={20} x1={92} r={8} wall={2} ink={ICON_INK} weight={false} />
        {[14, 98].map((x) => (
          <g>
            <rect x={x - 3} y={-14} width={6} height={28} rx={1} fill={SOLID} stroke-width={1} />
            <path d={`M${x - 3} -14 L${x + 3} -8 M${x - 3} -6 L${x + 3} 0 M${x - 3} 2 L${x + 3} 8`} stroke-width={0.5} opacity={0.6} />
          </g>
        ))}
      </>,
    );
  }
  if (s === 'in_tube_slip') {
    return svg(
      <>
        <Tube x0={-4} x1={58} r={9} wall={2} ink={ICON_INK} weight={false} />
        <Boot x0={58} x1={74} r0={8} r1={5} folds={3} ink={ICON_INK} />
        <rect x={34} y={-4.2} width={60} height={8.4} fill={SOLID} stroke-width={1} />
        <path d="M34 -2.4 H58 M34 2.4 H58" stroke-width={0.6} stroke-dasharray={HID_ICON} />
        <Tube x0={92} x1={TW + 4} r={9} wall={2} ink={ICON_INK} weight={false} />
        {arrow(40, 80, -19)}
      </>,
    );
  }
  if (s === 'cv_plunge') {
    const u = 3.6;
    return svg(
      <>
        <Place x={30} y={0}>
          <CvJoint u={u} ink={ICON_INK} />
        </Place>
        <Tube x0={30 + 7 * u} x1={TW + 4} r={8} wall={2} ink={ICON_INK} weight={false} />
        {arrow(22, 62, -20)}
      </>,
    );
  }
  const u = 3.8;
  return svg(
    <>
      <Place x={66} y={0}>
        <UJoint u={u} rNeck={9} outer="slip" ink={ICON_INK} />
      </Place>
      <Tube x0={66 + 2.9 * u} x1={TW + 4} r={9} wall={2} ink={ICON_INK} weight={false} />
      <rect x={6} y={-3.4} width={22} height={6.8} fill="none" stroke-width={0.8} stroke-dasharray={HID_ICON} />
      {arrow(18, 52, -20)}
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
 * How to measure: a live engineering print of the shaft being configured, drawn to scale where it fits.
 * A = overall length between the two reference points (flange faces on bolted ends, the U-joint cross centre on
 * slip and open yokes). B and C = from the front reference to each center bearing centre, then bearing to bearing.
 */
type EndDraw = { kind: 'u'; outer: OuterYoke; f: number } | { kind: 'cv' } | { kind: 'flex' };
const SERIES_F: Partial<Record<JointType, number>> = { ujoint_1310: 0.89, ujoint_1330: 0.95, ujoint_1350: 1, ujoint_1410: 1.12, ujoint_1480: 1.2, double_cardan: 1.05 };

function endDraw(joint: JointType, end: EndType, flange?: string): EndDraw {
  if (joint === 'cv') return { kind: 'cv' };
  if (joint === 'flex_disc') return { kind: 'flex' };
  const outer: OuterYoke = end === 'slip_yoke' ? 'slip' : end === 'weld_yoke' ? 'open' : flange === 'round_6' ? 'flange6' : 'flange';
  return { kind: 'u', outer, f: SERIES_F[joint] ?? 1 };
}
const geomOf = (e: EndDraw, u: number) => (e.kind === 'cv' ? cvGeometry(u) : e.kind === 'flex' ? flexGeometry(u) : ujointGeometry(e.outer, u * e.f));
export const refLabel = (joint: JointType, end: EndType) => {
  const e = endDraw(joint, end);
  return e.kind === 'u' && (e.outer === 'slip' || e.outer === 'open') ? 'centre of the U-joint cross' : 'flange face';
};

function EndPart({ e, u, rNeck, ink }: { e: EndDraw; u: number; rNeck: number; ink: Ink }) {
  if (e.kind === 'cv') return <CvJoint u={u} ink={ink} />;
  if (e.kind === 'flex') return <FlexDisc u={u} rNeck={rNeck} ink={ink} />;
  return <UJoint u={u * e.f} rNeck={rNeck} outer={e.outer} ink={ink} />;
}

/** Face of the companion flange behind a centre bearing (in u from the bearing centre), and where the next tube
 *  starts for the joint that sits there. */
const CENTER_FACE = { cv: 2.6, flex: 3.1 };
const centerTube = (j: JointType, u: number) => (j === 'cv' ? CENTER_FACE.cv * u + cvGeometry(u).tube : j === 'flex_disc' ? CENTER_FACE.flex * u + flexGeometry(u).tube : 6.5 * u);

/**
 * The joint behind a centre bearing, origin at the bearing centre: a U-joint on its end yoke, or a companion flange
 * on the stub that carries the bolt-on CV joint or the flex disc (the way the 3D parts are built).
 */
function CenterJoint({ j, u, rNeck, ink }: { j: JointType; u: number; rNeck: number; ink: Ink }) {
  if (j !== 'cv' && j !== 'flex_disc')
    return (
      <Place x={3.6 * u} y={0}>
        <UJoint u={u * (SERIES_F[j] ?? 1)} rNeck={rNeck} outer="stub" ink={ink} />
      </Place>
    );
  const cv = j === 'cv';
  const face = (cv ? CENTER_FACE.cv : CENTER_FACE.flex) * u;
  const t = 0.5 * u;
  const r = (cv ? 3.35 : 3.7) * u;
  return (
    <g>
      <Place x={face} y={0}>
        {cv ? <CvJoint u={u} ink={ink} /> : <FlexDisc u={u} rNeck={rNeck} ink={ink} />}
      </Place>
      {/* companion flange on the stub: hub, then the flange the joint bolts to */}
      <rect x={1.0 * u} y={-1.35 * u} width={face - t - 1.0 * u} height={2.7 * u} fill={SOLID} stroke-width={ink.w} />
      <rect x={face - t} y={-r} width={t} height={2 * r} rx={0.12 * u} fill={SOLID} stroke-width={ink.w} />
      {/* flex disc: the hardware of the companion arms sits on its back face */}
      {!cv && <rect x={face - t - 0.62 * u} y={-3.32 * u} width={0.62 * u} height={0.74 * u} fill={SOLID} stroke-width={ink.thin} />}
      {!cv && <rect x={face - t - 0.5 * u} y={2.65 * u} width={0.5 * u} height={0.6 * u} fill={SOLID} stroke-width={ink.thin} />}
    </g>
  );
}

const DETAIL_H = 168;

export function MeasureDiagram({ n }: { n: NormalizedShaft; position?: Position }) {
  const W = 1000;
  const L = Math.max(200, n.lengthMm);
  const front = endDraw(n.frontJoint, n.frontEnd, n.frontFitting?.flange);
  const rear = endDraw(n.rearJoint, n.rearEnd, n.rearFitting?.flange);
  // how far each end reaches outward past its reference point, in u, so nothing runs off the sheet
  const outward = (e: EndDraw) => (e.kind === 'cv' ? 0.2 : e.kind === 'flex' ? 0.8 : e.outer === 'slip' ? 7.15 * e.f : e.outer === 'open' ? 2.7 * e.f : 0.3 * e.f);
  let u = 10;
  let X0 = 60;
  let X1 = W - 60;
  let s = 1;
  for (let k = 0; k < 3; k++) {
    X0 = 40 + outward(front) * u;
    X1 = W - 40 - outward(rear) * u;
    s = (X1 - X0) / L;
    u = Math.max(6, Math.min(15 * s * 1.5, 12.5));
  }
  const ink = inkFor(u * 1.1);
  const rt = (n.odMm / 30) * u;
  const wall = ((n.material === 'carbon' ? 3 : n.wallMm) / 15) * u;
  const gf = geomOf(front, u);
  const gr = geomOf(rear, u);
  const xf = X0 - gf.face;
  const xr = X1 + gr.face;
  const supports = (n.sectionsMm ?? [L]).length - 1;
  const xs: number[] = [];
  let acc = 0;
  for (let i = 0; i < supports; i++) {
    acc += n.sectionsMm[i]!;
    xs.push(X0 + acc * s);
  }
  const ext = Math.max(gf.extent, gr.extent, supports ? 4.6 * u : 0, rt) + 6;
  const top = 34 + (supports ? 40 : 0);
  const axis = top + ext;
  const dimA = axis + ext + 30;
  const H = dimA + 52;
  const tubes: [number, number][] = [];
  for (let i = 0; i <= supports; i++) {
    const a = i === 0 ? xf + gf.tube : xs[i - 1]! + centerTube(n.centerJoint, u);
    const b = i === supports ? xr - gr.tube : xs[i]! - 6.9 * u;
    if (b > a + 4) tubes.push([a, b]);
  }
  const rear0 = n.position === 'front';
  const leftLabel = rear0 ? 'FRONT DIFF' : 'GEARBOX';
  const rightLabel = rear0 ? 'TRANSFER CASE' : 'REAR DIFF';
  const support2 = (i: number) => (i === 0 ? n.centerSupport : (n.centerSupport2 ?? n.centerSupport)) ?? 'oem_rubber';
  const fmtMm = (v: number) => `${Math.round(v).toLocaleString('en-GB')} mm`;
  const label = `Engineering drawing of your ${supports + 1}-piece shaft. A, overall length ${fmtMm(L)}, from the front ${refLabel(n.frontJoint, n.frontEnd)} to the rear ${refLabel(n.rearJoint, n.rearEnd)}.${supports ? ` B, front reference to the center bearing centre, ${fmtMm(n.sectionsMm[0]!)}.` : ''}`;
  return (
    <svg viewBox={`0 0 ${W} ${H + DETAIL_H + 52}`} class="h-auto w-full" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" role="img" aria-label={label}>
      <GridBg w={W} h={H} step={25} />
      <g transform={`translate(0 ${axis})`}>
        <CentreLine x0={18} x1={W - 18} ink={ink} />
        {tubes.map(([a, b]) => (
          <Tube x0={a} x1={b} r={rt} wall={wall} ink={ink} />
        ))}
        {xs.map((x, i) => (
          <g>
            <Swage x0={x - 6.9 * u} x1={x - 5.6 * u} r0={rt} r1={1.25 * u} ink={ink} />
            <rect x={x - 5.6 * u} y={-1.05 * u} width={4.6 * u} height={2.1 * u} fill={SOLID} stroke-width={ink.w} />
            <Boot x0={x - 5.2 * u} x1={x - 1.6 * u} r0={1.8 * u} r1={1.32 * u} folds={4} ink={ink} />
            <Place x={x} y={0}>
              <CenterSupportSide u={u} kind={support2(i)} ink={ink} />
            </Place>
            <Place x={x} y={0}>
              <CenterJoint j={n.centerJoint} u={u} rNeck={rt} ink={ink} />
            </Place>
          </g>
        ))}
        <Place x={xf} y={0}>
          <EndPart e={front} u={u} rNeck={rt} ink={ink} />
        </Place>
        <Place x={xr} y={0} mirror>
          <EndPart e={rear} u={u} rNeck={rt} ink={ink} />
        </Place>
        {/* reference faces */}
        {[X0, X1].map((x) => (
          <path d={`M${x} ${-ext + 2} V${ext - 2}`} stroke={ACC} stroke-width={1.6} stroke-dasharray="2 3" />
        ))}
      </g>
      <Dim x0={X0} x1={X1} y={dimA} from0={axis + gf.extent} from1={axis + gr.extent} tag="A" value={fmtMm(L)} size={15} />
      {supports > 0 && <Dim x0={X0} x1={xs[0]!} y={top - 16} from0={axis - gf.extent} from1={axis - 4.6 * u} tag="B" value={fmtMm(n.sectionsMm[0]!)} size={15} />}
      {supports > 1 && <Dim x0={xs[0]!} x1={xs[1]!} y={top - 16} from0={axis - 4.6 * u} from1={axis - 4.6 * u} tag="C" value={fmtMm(n.sectionsMm[1]!)} size={15} />}
      <text x={18} y={H - 12} fill="currentColor" fill-opacity="0.6" stroke="none" font-size="14" letter-spacing="0.12em">
        FRONT · {leftLabel}
      </text>
      <text x={W - 18} y={H - 12} fill="currentColor" fill-opacity="0.6" stroke="none" font-size="14" letter-spacing="0.12em" text-anchor="end">
        REAR · {rightLabel}
      </text>
      {/* detail views, enlarged: front end, center bearing, rear end */}
      <g transform={`translate(0 ${H + 8})`}>
        {(() => {
          const panels: { key: string; title: string; note: string }[] = [
            { key: 'front', title: 'DETAIL · FRONT END', note: `A starts at the ${refLabel(n.frontJoint, n.frontEnd)}` },
            ...(supports ? [{ key: 'center', title: 'DETAIL · CENTER BEARING', note: 'B ends at the bearing centre' }] : []),
            { key: 'rear', title: 'DETAIL · REAR END', note: `A ends at the ${refLabel(n.rearJoint, n.rearEnd)}` },
          ];
          const gap = 14;
          const pw = (W - 36 - gap * (panels.length - 1)) / panels.length;
          const ph = DETAIL_H;
          const du = Math.min(16, pw / 21);
          const dink = inkFor(du * 1.1);
          const drt = (n.odMm / 30) * du;
          const dwall = ((n.material === 'carbon' ? 3 : n.wallMm) / 15) * du;
          return panels.map((pnl, i) => {
            const x0 = 18 + i * (pw + gap);
            const cy = 34 + ph / 2 - 4;
            const clip = `clip-detail-${pnl.key}`;
            let body: preact.JSX.Element;
            let refX = 0;
            if (pnl.key === 'center') {
              // a companion flange and its joint run longer than a U-joint: slide the view so the next tube shows
              const cx = pw / 2 - Math.max(0, centerTube(n.centerJoint, du) - 8 * du);
              refX = cx;
              const sk = support2(0);
              body = (
                <g>
                  <CentreLine x0={8} x1={pw - 8} ink={dink} />
                  <Tube x0={-40} x1={cx - 6.9 * du} r={drt} wall={dwall} ink={dink} weight={false} />
                  <Swage x0={cx - 6.9 * du} x1={cx - 5.6 * du} r0={drt} r1={1.25 * du} ink={dink} />
                  <rect x={cx - 5.6 * du} y={-1.05 * du} width={4.6 * du} height={2.1 * du} fill={SOLID} stroke-width={dink.w} />
                  <Boot x0={cx - 5.2 * du} x1={cx - 1.6 * du} r0={1.8 * du} r1={1.32 * du} folds={4} ink={dink} />
                  <Tube x0={cx + centerTube(n.centerJoint, du)} x1={pw + 40} r={drt} wall={dwall} ink={dink} weight={false} />
                  <Place x={cx} y={0}>
                    <CenterSupportSide u={du} kind={sk} ink={dink} />
                  </Place>
                  <Place x={cx} y={0}>
                    <CenterJoint j={n.centerJoint} u={du} rNeck={drt} ink={dink} />
                  </Place>
                </g>
              );
            } else {
              const e = pnl.key === 'front' ? front : rear;
              const g = geomOf(e, du);
              const mirror = pnl.key === 'rear';
              const px = mirror ? pw - 64 + g.face : 64 - g.face;
              refX = mirror ? px - g.face : px + g.face;
              body = (
                <g>
                  <CentreLine x0={8} x1={pw - 8} ink={dink} />
                  {mirror ? <Tube x0={-40} x1={px - g.tube} r={drt} wall={dwall} ink={dink} weight={false} /> : <Tube x0={px + g.tube} x1={pw + 40} r={drt} wall={dwall} ink={dink} weight={false} />}
                  <Place x={px} y={0} mirror={mirror}>
                    <EndPart e={e} u={du} rNeck={drt} ink={dink} />
                  </Place>
                </g>
              );
            }
            return (
              <g transform={`translate(${x0} 0)`}>
                <defs>
                  <clipPath id={clip}>
                    <rect x={0} y={0} width={pw} height={ph + 34} />
                  </clipPath>
                </defs>
                <rect x={0} y={0} width={pw} height={ph + 34} rx={3} fill="#0b0b0c" stroke="currentColor" stroke-opacity={0.18} />
                <text x={12} y={20} fill="currentColor" fill-opacity="0.7" stroke="none" font-size="12.5" letter-spacing="0.12em">
                  {pnl.title}
                </text>
                <g clip-path={`url(#${clip})`}>
                  <g transform={`translate(0 ${cy})`}>
                    {body}
                    <path d={`M${refX} ${-ph / 2 + 10} V${ph / 2 - 6}`} stroke={ACC} stroke-width={1.6} stroke-dasharray="2 3" />
                  </g>
                </g>
                <text x={pnl.key === 'rear' ? pw - 12 : 12} y={ph + 26} fill={ACC} stroke="none" font-size="12.5" font-weight="700" text-anchor={pnl.key === 'rear' ? 'end' : 'start'}>
                  {pnl.note}
                </text>
              </g>
            );
          });
        })()}
      </g>
    </svg>
  );
}
