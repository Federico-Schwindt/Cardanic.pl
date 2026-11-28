import { SECTION_MIN_MM } from './schemas.ts';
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
  WallMm,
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

/**
 * Carbon tubes have one finish and one layup assumption, so price, critical speed and the 3D view never disagree:
 * a UV-stable clear coat over the weave, and a layup treated as a 3.0 mm equivalent wall in the critical speed estimate
 * (carbon stiffness factor 1.6 vs steel). Engineering confirms the final layup for the power and length.
 */
export const CARBON_FINISH: Finish = 'carbon_clear';
export const CARBON_LAYUP_WALL_MM: WallMm = 3.0;

/** Default split, percent of overall length: two-piece 55/45, three-piece 36/32/32 (front, middle, rear). */
const SPLIT = { two_piece: [55], three_piece: [36, 32] } as const;
const pct = (L: number, p: number) => (L * p) / 100;
const round5 = (n: number) => Math.round(n / 5) * 5;
const floor5 = (n: number) => Math.floor(n / 5) * 5;
/** Clamps into [a, b] with the upper bound floored to 5 mm, so the result stays rounded; an empty range returns a. */
const clampRange = (v: number, a: number, b: number) => {
  const hi = floor5(b);
  return hi < a ? a : Math.min(hi, Math.max(a, v));
};

export const pieceCount = (c: Construction) => (c === 'three_piece' ? 3 : c === 'two_piece' ? 2 : 1);

/** Shortest overall length on which every section can reach SECTION_MIN_MM. */
export const minLengthForSplit = (c: Construction) => pieceCount(c) * SECTION_MIN_MM;

/** True when an automatic split can keep every section at or above SECTION_MIN_MM. */
export const splitFits = (c: Construction, lengthMm: number) => lengthMm >= minLengthForSplit(c);

/** Auto middle section for a three-piece with the given front section: default ratio, rounded, kept inside the limits. */
const autoMid = (L: number, front: number) => clampRange(round5(pct(L, SPLIT.three_piece[1])), SECTION_MIN_MM, L - front - SECTION_MIN_MM);

/**
 * The one split used everywhere (sliders, review, geometry, validation): default ratios rounded to 5 mm and kept so
 * every section is at least SECTION_MIN_MM whenever the length allows it. Empty for one-piece.
 */
export function suggestSplit(construction: Construction, lengthMm: number): { frontSectionMm?: number; midSectionMm?: number } {
  const L = lengthMm;
  if (construction === 'two_piece') return { frontSectionMm: clampRange(round5(pct(L, SPLIT.two_piece[0])), SECTION_MIN_MM, L - SECTION_MIN_MM) };
  if (construction === 'three_piece') {
    const front = clampRange(round5(pct(L, SPLIT.three_piece[0])), SECTION_MIN_MM, L - 2 * SECTION_MIN_MM);
    return { frontSectionMm: front, midSectionMm: autoMid(L, front) };
  }
  return {};
}

/** Allowed range for the front section slider (and the middle one given the front), so the UI can only offer valid splits. */
export function splitLimits(construction: Construction, lengthMm: number, frontMm?: number) {
  const n = pieceCount(construction);
  const front = { min: SECTION_MIN_MM, max: Math.max(SECTION_MIN_MM, lengthMm - SECTION_MIN_MM * (n - 1)) };
  const f = frontMm ?? suggestSplit(construction, lengthMm).frontSectionMm ?? SECTION_MIN_MM;
  const mid = { min: SECTION_MIN_MM, max: Math.max(SECTION_MIN_MM, lengthMm - f - SECTION_MIN_MM) };
  return { front, mid };
}

/** Section lengths front to rear for the given layout. Missing split points use the constrained auto split. */
export function sectionLengthsMm(cfg: Pick<ShaftConfig, 'construction' | 'lengthMm' | 'frontSectionMm' | 'midSectionMm'>): number[] {
  const L = cfg.lengthMm;
  const auto = suggestSplit(cfg.construction, L);
  if (cfg.construction === 'two_piece') {
    const front = cfg.frontSectionMm ?? auto.frontSectionMm!;
    return [front, L - front];
  }
  if (cfg.construction === 'three_piece') {
    const front = cfg.frontSectionMm ?? auto.frontSectionMm!;
    const mid = cfg.midSectionMm ?? (cfg.frontSectionMm === undefined ? auto.midSectionMm! : autoMid(L, front));
    return [front, mid, L - front - mid];
  }
  return [L];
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
    wallMm: cfg.material === 'carbon' ? CARBON_LAYUP_WALL_MM : cfg.wallMm,
    finish: cfg.material === 'carbon' ? CARBON_FINISH : (cfg.finish ?? 'satin_black'),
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
