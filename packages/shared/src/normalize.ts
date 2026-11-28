import type {
  Balancing,
  Construction,
  EndFitting,
  EndType,
  Extra,
  Finish,
  FlangeType,
  JointType,
  Position,
  ShaftConfig,
  SlipType,
  SupportType,
  UseCase,
} from './schemas.ts';

/** End fitting with the fields relevant to its end type filled in. */
export type ResolvedFitting = EndFitting;

/** A ShaftConfig with every optional v2 option resolved to its default. */
export type NormalizedShaft = ShaftConfig & {
  position: Position;
  slip: SlipType;
  slipTravelMm: number;
  centerJoint: JointType;
  frontFitting: ResolvedFitting;
  rearFitting: ResolvedFitting;
  centerSupport2?: SupportType;
  finish: Finish;
  accentSupports: boolean;
  balancing: Balancing;
  useCase: UseCase;
  extras: Extra[];
  topGearRatio: number;
  /** Section lengths front to rear, mm. They add up to lengthMm. */
  sectionsMm: number[];
};

export const DEFAULT_SLIP_TRAVEL_MM = 25;
export const DEFAULT_SPLINES = 32;
export const DEFAULT_SPLINE_DIA_MM = 35;
export const DEFAULT_CV_BOLTS = 6;
export const DEFAULT_CV_PCD_MM = 100;

/** Default split, percent of overall length: two-piece 55/45, three-piece 36/32/32 (front, middle, rear). */
const SPLIT = { two_piece: [55], three_piece: [36, 32] } as const;
const pct = (L: number, p: number) => (L * p) / 100;

export const pieceCount = (c: Construction) => (c === 'three_piece' ? 3 : c === 'two_piece' ? 2 : 1);

/** Section lengths front to rear for the given layout. Missing split points use the default ratios. */
export function sectionLengthsMm(cfg: Pick<ShaftConfig, 'construction' | 'lengthMm' | 'frontSectionMm' | 'midSectionMm'>): number[] {
  const L = cfg.lengthMm;
  if (cfg.construction === 'two_piece') {
    const front = cfg.frontSectionMm ?? pct(L, SPLIT.two_piece[0]);
    return [front, L - front];
  }
  if (cfg.construction === 'three_piece') {
    const front = cfg.frontSectionMm ?? pct(L, SPLIT.three_piece[0]);
    const mid = cfg.midSectionMm ?? pct(L, SPLIT.three_piece[1]);
    return [front, mid, L - front - mid];
  }
  return [L];
}

const round5 = (n: number) => Math.round(n / 5) * 5;

/** Auto-suggested split points for a layout, rounded to 5 mm. Empty for one-piece. */
export function suggestSplit(construction: Construction, lengthMm: number): { frontSectionMm?: number; midSectionMm?: number } {
  if (construction === 'two_piece') return { frontSectionMm: round5(pct(lengthMm, SPLIT.two_piece[0])) };
  if (construction === 'three_piece') {
    return { frontSectionMm: round5(pct(lengthMm, SPLIT.three_piece[0])), midSectionMm: round5(pct(lengthMm, SPLIT.three_piece[1])) };
  }
  return {};
}

function resolveFitting(end: EndType, joint: JointType, f: EndFitting | undefined): ResolvedFitting {
  const fit = f ?? {};
  switch (end) {
    case 'flange': {
      const flange: FlangeType = fit.flange ?? (joint === 'flex_disc' ? 'flex_3arm' : 'round_4');
      return { flange };
    }
    case 'slip_yoke':
      return { splines: fit.splines ?? DEFAULT_SPLINES, splineDiaMm: fit.splineDiaMm ?? DEFAULT_SPLINE_DIA_MM };
    case 'cv_flange':
      return { cvBolts: fit.cvBolts ?? DEFAULT_CV_BOLTS, cvPcdMm: fit.cvPcdMm ?? DEFAULT_CV_PCD_MM };
    default:
      return {};
  }
}

/** Applies defaults for every optional option. Price and validation always run on the normalized shape. */
export function normalizeShaft(cfg: ShaftConfig): NormalizedShaft {
  const hasSlipYoke = cfg.frontEnd === 'slip_yoke' || cfg.rearEnd === 'slip_yoke';
  const slip: SlipType = cfg.slip ?? (hasSlipYoke ? 'slip_yoke' : 'none');
  const slipTravelMm = cfg.slipTravelMm ?? (slip === 'none' ? 0 : DEFAULT_SLIP_TRAVEL_MM);
  const centerJoint = cfg.centerJoint ?? cfg.rearJoint;
  const multi = cfg.construction !== 'one_piece';
  return {
    ...cfg,
    position: cfg.position ?? 'rear',
    slip,
    slipTravelMm,
    centerJoint,
    frontFitting: resolveFitting(cfg.frontEnd, cfg.frontJoint, cfg.frontFitting),
    rearFitting: resolveFitting(cfg.rearEnd, cfg.rearJoint, cfg.rearFitting),
    centerSupport: multi ? cfg.centerSupport : undefined,
    centerSupport2: cfg.construction === 'three_piece' ? (cfg.centerSupport2 ?? cfg.centerSupport) : undefined,
    finish: cfg.finish ?? (cfg.material === 'carbon' ? 'carbon_clear' : 'satin_black'),
    accentSupports: cfg.accentSupports ?? false,
    balancing: cfg.balancing ?? 'standard',
    useCase: cfg.useCase ?? 'street',
    extras: [...new Set(cfg.extras ?? [])],
    topGearRatio: cfg.topGearRatio && cfg.topGearRatio > 0 ? cfg.topGearRatio : 1,
    sectionsMm: sectionLengthsMm(cfg),
  };
}

/** Joints in use, front to rear. Three-piece shafts have two center joints. */
export function jointsInUse(n: Pick<NormalizedShaft, 'construction' | 'frontJoint' | 'centerJoint' | 'rearJoint'>): JointType[] {
  const center = n.construction === 'three_piece' ? [n.centerJoint, n.centerJoint] : n.construction === 'two_piece' ? [n.centerJoint] : [];
  return [n.frontJoint, ...center, n.rearJoint];
}

/** Center supports in use, front to rear. */
export function supportsInUse(n: Pick<NormalizedShaft, 'construction' | 'centerSupport' | 'centerSupport2'>): (SupportType | undefined)[] {
  if (n.construction === 'three_piece') return [n.centerSupport, n.centerSupport2];
  if (n.construction === 'two_piece') return [n.centerSupport];
  return [];
}
