import type { EndType, JointType, ShaftConfig } from '@cardanic/shared';

/** Live technical drawing of a configured shaft. Pure SVG, renders on the server and in the configurator island. */

const W = 1000;
const H = 280;
const CY = 120;
const ORANGE = '#ff5b14';
const LINE = 'rgba(236,236,232,0.55)';
const DIM = 'rgba(236,236,232,0.28)';

const drawnLength = (mm: number) => 300 + ((Math.min(Math.max(mm, 300), 2200) - 300) / 1900) * 560;
const tubeH = (od: number) => Math.round(od * 0.5);

function Joint({ x, type, dir }: { x: number; type: JointType; dir: 1 | -1 }) {
  const fill = '#2a2b2f';
  if (type === 'cv') {
    return <rect x={dir === 1 ? x : x - 46} y={CY - 30} width={46} height={60} rx={14} fill={fill} stroke={LINE} stroke-width={1.2} />;
  }
  if (type === 'flex_disc') {
    return (
      <g>
        <rect x={dir === 1 ? x : x - 14} y={CY - 42} width={14} height={84} rx={5} fill="#141416" stroke={LINE} stroke-width={1.2} />
        {[-28, 0, 28].map((dy) => (
          <circle cx={x + (dir === 1 ? 7 : -7)} cy={CY + dy} r={3} fill={LINE} />
        ))}
      </g>
    );
  }
  const size = type === 'ujoint_1410' ? 34 : type === 'ujoint_1350' ? 30 : 26;
  const x0 = dir === 1 ? x : x - 40;
  return (
    <g>
      <rect x={x0} y={CY - size} width={40} height={size * 2} rx={4} fill={fill} stroke={LINE} stroke-width={1.2} />
      <rect x={x0 + 14} y={CY - size - 6} width={12} height={size * 2 + 12} rx={3} fill="#3a3b40" stroke={LINE} stroke-width={1} />
      <circle cx={x0 + 20} cy={CY} r={5} fill={LINE} />
    </g>
  );
}

function End({ x, type, dir }: { x: number; type: EndType; dir: 1 | -1 }) {
  if (type === 'flange') {
    return <rect x={dir === 1 ? x - 10 : x} y={CY - 44} width={10} height={88} rx={2} fill="#3a3b40" stroke={LINE} stroke-width={1.2} />;
  }
  if (type === 'slip_yoke') {
    const x0 = dir === 1 ? x - 54 : x;
    return (
      <g>
        <rect x={x0} y={CY - 15} width={54} height={30} rx={3} fill="#3a3b40" stroke={LINE} stroke-width={1.2} />
        {[10, 20, 30, 40].map((dx) => (
          <line x1={x0 + dx} y1={CY - 15} x2={x0 + dx} y2={CY + 15} stroke={DIM} stroke-width={1} />
        ))}
      </g>
    );
  }
  return <rect x={dir === 1 ? x - 20 : x} y={CY - 22} width={20} height={44} rx={3} fill="#3a3b40" stroke={LINE} stroke-width={1.2} />;
}

export function ShaftDrawing({ cfg, class: cls = '' }: { cfg: ShaftConfig; class?: string }) {
  const len = drawnLength(cfg.lengthMm);
  const x0 = (W - len) / 2;
  const x1 = x0 + len;
  const th = tubeH(cfg.odMm);
  const two = cfg.construction === 'two_piece';
  const split = x0 + len * 0.45;
  const jointW = 40;
  const tubeX = x0 + jointW;
  const tubeW = len - jointW * 2;
  const labelW = Math.min(150, tubeW * 0.28);
  const labelX = two ? split + 70 : tubeX + tubeW * 0.52;

  return (
    <svg viewBox={`0 0 ${W} ${H}`} class={cls} role="img" aria-label={`Technical drawing: ${cfg.construction === 'two_piece' ? 'two-piece' : 'one-piece'} shaft, ${cfg.lengthMm} mm, tube ${cfg.odMm} mm`}>
      <defs>
        <pattern id="grid" width="20" height="20" patternUnits="userSpaceOnUse">
          <path d="M20 0H0V20" fill="none" stroke="rgba(236,236,232,0.045)" stroke-width="1" />
        </pattern>
        <linearGradient id="tubeShade" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stop-color="#3a3b40" />
          <stop offset="0.45" stop-color="#1b1c1f" />
          <stop offset="1" stop-color="#0e0f10" />
        </linearGradient>
        <marker id="arrow" viewBox="0 0 10 10" refX="5" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
          <path d="M0 1L9 5L0 9z" fill={ORANGE} />
        </marker>
      </defs>
      <rect width={W} height={H} fill="url(#grid)" />
      <line x1={20} y1={CY} x2={W - 20} y2={CY} stroke={DIM} stroke-width={1} stroke-dasharray="14 6 3 6" />

      <rect data-testid="tube" x={tubeX} y={CY - th / 2} width={tubeW} height={th} rx={th / 2.6} fill="url(#tubeShade)" stroke={LINE} stroke-width={1.2} />

      <g>
        <rect x={labelX} y={CY - th / 2 + 5} width={labelW} height={th - 10} rx={2} fill="#f2f2ed" />
        <text x={labelX + 8} y={CY - 2} font-size={Math.max(8, th / 4.6)} font-weight="800" fill="#121212" style="font-stretch:125%">
          CARDANIC
        </text>
        <text x={labelX + 8} y={CY + th / 4.2} font-size={Math.max(8, th / 4)} font-weight="800" fill="#121212">
          {cfg.powerHp >= 1000 ? `${cfg.powerHp}HP+ UPGRADE` : 'UPGRADE'}
        </text>
      </g>

      {two && (
        <g data-testid="center-support">
          <path d={`M${split - 58} ${CY - th / 2 - 46} H${split + 58} L${split + 40} ${CY - th / 2 - 30} H${split - 40} Z`} fill="#2a2b2f" stroke={LINE} stroke-width={1.2} />
          <rect x={split - 22} y={CY - th / 2 - 31} width={44} height={th + 40} rx={6} fill="#5a5b60" stroke={LINE} stroke-width={1.2} />
          <rect x={split - 16} y={CY - th / 2 - 24} width={32} height={th + 26} rx={5} fill={cfg.centerSupport === 'cardanic_pu' ? ORANGE : cfg.centerSupport === 'jxb' ? '#9aa0a8' : '#1a1a1a'} />
          <rect x={split - 6} y={CY - th / 2 - 4} width={12} height={th + 8} rx={2} fill="#3a3b40" />
          <Joint x={split + 26} type={cfg.rearJoint} dir={1} />
        </g>
      )}

      <Joint x={x0} type={cfg.frontJoint} dir={1} />
      <Joint x={x1} type={cfg.rearJoint} dir={-1} />
      <End x={x0} type={cfg.frontEnd} dir={1} />
      <End x={x1} type={cfg.rearEnd} dir={-1} />

      <g class="dim-line">
        <line x1={x0} y1={CY + 52} x2={x0} y2={CY + 112} stroke={DIM} stroke-width={1} />
        <line x1={x1} y1={CY + 52} x2={x1} y2={CY + 112} stroke={DIM} stroke-width={1} />
        <line x1={x0 + 4} y1={CY + 98} x2={x1 - 4} y2={CY + 98} stroke={ORANGE} stroke-width={1.5} marker-start="url(#arrow)" marker-end="url(#arrow)" />
        <rect x={W / 2 - 58} y={CY + 84} width={116} height={28} fill="#0b0b0c" />
        <text data-testid="dim-length" x={W / 2} y={CY + 103} text-anchor="middle" font-size="16" fill="#ececE8" font-family="'JetBrains Mono Variable', monospace">
          {`${cfg.lengthMm} mm`}
        </text>
      </g>

      <g>
        <line x1={tubeX + tubeW * 0.2} y1={CY - th / 2} x2={tubeX + tubeW * 0.2 - 30} y2={CY - th / 2 - 48} stroke={DIM} stroke-width={1} />
        <line x1={tubeX + tubeW * 0.2 - 30} y1={CY - th / 2 - 48} x2={tubeX + tubeW * 0.2 - 30 + 150} y2={CY - th / 2 - 48} stroke={DIM} stroke-width={1} />
        <text data-testid="dim-od" x={tubeX + tubeW * 0.2 - 26} y={CY - th / 2 - 55} font-size="14" fill="#a2a29c" font-family="'JetBrains Mono Variable', monospace">
          {`Ø${cfg.odMm} × ${cfg.wallMm} mm`}
        </text>
      </g>
    </svg>
  );
}
