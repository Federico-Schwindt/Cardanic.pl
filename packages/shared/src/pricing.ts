import type {
  Balancing,
  Construction,
  EndType,
  Extra,
  Finish,
  FlangeType,
  JointType,
  Material,
  OdMm,
  PowerHp,
  ShaftConfig,
  SlipType,
  SupportType,
  WallMm,
} from './schemas.ts';
import { jointsInUse, normalizeShaft, pieceCount, supportsInUse, type NormalizedShaft, type ResolvedFitting } from './normalize.ts';

export type PricingOptionKey = 'accent_supports' | 'slip_long_travel';

export type PricingRules = {
  base: Record<Construction, number>;
  tubePerMeter: Record<Material, number>;
  odMultiplier: Record<string, number>;
  wallMultiplier: Record<string, number>;
  joints: Record<JointType, number>;
  ends: Record<EndType, number>;
  supports: Record<SupportType, number>;
  power: Record<string, number>;
  flanges: Record<FlangeType, number>;
  slip: Record<SlipType, number>;
  finish: Record<Finish, number>;
  balancing: Record<Balancing, number>;
  extras: Record<Extra, number>;
  options: Record<PricingOptionKey, number>;
};

/** Pricing rules as stored in settings: older rule sets may miss groups or keys; defaults fill the gaps. */
export type PricingRulesInput = { [K in keyof PricingRules]?: Partial<PricingRules[K]> };

export const DEFAULT_PRICING: PricingRules = {
  base: { one_piece: 220, two_piece: 380, three_piece: 520 },
  tubePerMeter: { steel: 110, chromoly: 170, aluminium: 190, carbon: 520 },
  odMultiplier: { '63.5': 1.0, '76.2': 1.15, '89': 1.3, '101.6': 1.5, '114.3': 1.75 },
  wallMultiplier: { '1.65': 0.95, '2.1': 1.0, '3': 1.2 },
  joints: {
    ujoint_1310: 45,
    ujoint_1330: 55,
    ujoint_1350: 65,
    ujoint_1410: 95,
    ujoint_1480: 140,
    cv: 180,
    flex_disc: 120,
    double_cardan: 260,
  },
  ends: { flange: 60, slip_yoke: 110, weld_yoke: 40, cv_flange: 70 },
  supports: { oem_rubber: 60, cardanic_pu: 149, cardanic_pu95: 169, jxb: 289 },
  power: { '500': 0, '750': 120, '1000': 260, '1500': 480, '2000': 720 },
  flanges: { round_4: 0, round_6: 20, flex_3arm: 25, lobed_4arm: 35 },
  slip: { none: 0, slip_yoke: 0, in_tube_slip: 180, cv_plunge: 95 },
  finish: { satin_black: 0, gloss_black: 35, raw_clear: 25, carbon_clear: 0 },
  balancing: { standard: 0, high_speed: 140 },
  extras: {
    flex_disc: 89,
    center_support: 149,
    cv_boot_kit: 59,
    hardware_kit: 39,
    safety_loop: 119,
    exchange_core: -120,
    express: 290,
  },
  options: { accent_supports: 29, slip_long_travel: 40 },
};

/** Slip travel above this needs a longer spline and costs extra. */
export const SLIP_LONG_TRAVEL_MM = 50;

export const LABELS = {
  material: { steel: 'Steel (DOM)', chromoly: 'Chromoly 4130', aluminium: 'Aluminium 6061-T6', carbon: 'Carbon fibre' },
  joint: {
    ujoint_1310: 'U-joint 1310',
    ujoint_1330: 'U-joint 1330',
    ujoint_1350: 'U-joint 1350',
    ujoint_1410: 'U-joint 1410',
    ujoint_1480: 'U-joint 1480',
    cv: 'CV joint',
    flex_disc: 'Flex disc (guibo)',
    double_cardan: 'Double cardan',
  },
  end: { flange: 'Flange', slip_yoke: 'Slip yoke', weld_yoke: 'Weld-on yoke', cv_flange: 'CV bolt pattern' },
  flange: { round_4: 'round 4-bolt', round_6: 'round 6-bolt', flex_3arm: '3-arm flex flange', lobed_4arm: '4-arm lobed' },
  support: { oem_rubber: 'OEM rubber', cardanic_pu: 'Cardanic PU 85A', cardanic_pu95: 'Cardanic PU 95A', jxb: 'JXB billet' },
  construction: { one_piece: 'One-piece', two_piece: 'Two-piece', three_piece: 'Three-piece' },
  position: { rear: 'Rear shaft', front: 'Front shaft' },
  slip: { none: 'No slip', slip_yoke: 'Slip yoke', in_tube_slip: 'In-tube slip', cv_plunge: 'CV plunge' },
  finish: { satin_black: 'Satin black powder coat', gloss_black: 'Gloss black powder coat', raw_clear: 'Raw with clear coat', carbon_clear: 'Carbon clear coat' },
  balancing: { standard: 'Dynamic balancing', high_speed: 'High-speed balancing with certificate' },
  useCase: { street: 'Street', track: 'Track', drag: 'Drag', drift: 'Drift', offroad: 'Off-road' },
  extra: {
    flex_disc: 'New flex disc',
    center_support: 'Spare center support',
    cv_boot_kit: 'CV boot kit',
    hardware_kit: 'Hardware kit (bolts, nuts)',
    safety_loop: 'Drag safety loop',
    exchange_core: 'Exchange core credit',
    express: 'Express build',
  },
} as const;

const key = (n: number) => String(Number(n));
const round2 = (n: number) => Math.round(n * 100) / 100;
const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : Number.isFinite(Number(v)) && v !== null && v !== '' ? Number(v) : undefined);

/** Merges stored rules over the defaults, group by group, so missing groups or keys never produce NaN. */
export function resolvePricing(rules: PricingRulesInput = DEFAULT_PRICING): PricingRules {
  const out = {} as Record<string, Record<string, number>>;
  for (const g of Object.keys(DEFAULT_PRICING) as (keyof PricingRules)[]) {
    const merged: Record<string, number> = { ...(DEFAULT_PRICING[g] as Record<string, number>) };
    const src = (rules?.[g] ?? {}) as Record<string, unknown>;
    for (const [k, v] of Object.entries(src)) {
      const n = num(v);
      if (n !== undefined) merged[k] = n;
    }
    out[g] = merged;
  }
  return out as unknown as PricingRules;
}

const wallMult = (rules: PricingRules, material: Material, wall: WallMm) =>
  material === 'carbon' ? 1 : (rules.wallMultiplier[key(wall)] ?? 1);

export type PriceLine = { label: string; eur: number };
export type PriceResult = { lines: PriceLine[]; totalEur: number };

/** Short human description of an end fitting, e.g. "Flange, round 6-bolt" or "Slip yoke, 32 spline Ø35 mm". */
export function fittingLabel(end: EndType, fit: ResolvedFitting): string {
  if (end === 'flange') return `${LABELS.end.flange}, ${LABELS.flange[fit.flange ?? 'round_4']}`;
  if (end === 'slip_yoke') return `${LABELS.end.slip_yoke}, ${fit.splines ?? '?'} spline Ø${fit.splineDiaMm ?? '?'} mm`;
  if (end === 'cv_flange') return `CV, ${fit.cvBolts ?? '?'}-bolt PCD ${fit.cvPcdMm ?? '?'} mm`;
  return LABELS.end[end];
}

const endPrice = (rules: PricingRules, end: EndType, fit: ResolvedFitting) =>
  (rules.ends[end] ?? 0) + (end === 'flange' ? (rules.flanges[fit.flange ?? 'round_4'] ?? 0) : 0);

export function priceShaft(cfg: ShaftConfig, input: PricingRulesInput = DEFAULT_PRICING): PriceResult {
  const rules = resolvePricing(input);
  const n: NormalizedShaft = normalizeShaft(cfg);
  const lines: PriceLine[] = [];
  lines.push({ label: `${LABELS.construction[n.construction]} base`, eur: rules.base[n.construction] ?? 0 });

  const tube =
    (n.lengthMm / 1000) *
    (rules.tubePerMeter[n.material] ?? 0) *
    (rules.odMultiplier[key(n.odMm)] ?? 1) *
    wallMult(rules, n.material, n.wallMm);
  const size = n.material === 'carbon' ? `Ø${n.odMm} mm` : `Ø${n.odMm} × ${n.wallMm} mm`;
  lines.push({ label: `${LABELS.material[n.material]} tube ${size}, ${n.lengthMm} mm`, eur: round2(tube) });

  lines.push({ label: `Front ${LABELS.joint[n.frontJoint]}`, eur: rules.joints[n.frontJoint] ?? 0 });
  lines.push({ label: `Rear ${LABELS.joint[n.rearJoint]}`, eur: rules.joints[n.rearJoint] ?? 0 });
  const centers = pieceCount(n.construction) - 1;
  if (centers === 1) {
    lines.push({ label: `Center ${LABELS.joint[n.centerJoint]}`, eur: rules.joints[n.centerJoint] ?? 0 });
  } else if (centers === 2) {
    lines.push({ label: `2 × center ${LABELS.joint[n.centerJoint]}`, eur: 2 * (rules.joints[n.centerJoint] ?? 0) });
  }

  lines.push({ label: `Front end: ${fittingLabel(n.frontEnd, n.frontFitting)}`, eur: endPrice(rules, n.frontEnd, n.frontFitting) });
  lines.push({ label: `Rear end: ${fittingLabel(n.rearEnd, n.rearFitting)}`, eur: endPrice(rules, n.rearEnd, n.rearFitting) });

  const supports = supportsInUse(n);
  supports.forEach((s, i) => {
    if (!s) return;
    const label = supports.length > 1 ? `Center support ${i + 1}: ${LABELS.support[s]}` : `Center support: ${LABELS.support[s]}`;
    lines.push({ label, eur: rules.supports[s] ?? 0 });
  });
  if (n.accentSupports && supports.some(Boolean)) {
    lines.push({ label: 'Orange accent on supports', eur: rules.options.accent_supports ?? 0 });
  }

  if (n.slip !== 'none') {
    const long = n.slipTravelMm > SLIP_LONG_TRAVEL_MM ? (rules.options.slip_long_travel ?? 0) : 0;
    lines.push({ label: `Slip: ${LABELS.slip[n.slip]}, ${n.slipTravelMm} mm travel`, eur: (rules.slip[n.slip] ?? 0) + long });
  }

  const powerEur = rules.power[key(n.powerHp)] ?? 0;
  if (powerEur > 0) lines.push({ label: `${n.powerHp}HP+ reinforcement`, eur: powerEur });

  lines.push({ label: `Finish: ${LABELS.finish[n.finish]}`, eur: rules.finish[n.finish] ?? 0 });
  lines.push({ label: LABELS.balancing[n.balancing], eur: rules.balancing[n.balancing] ?? 0 });

  for (const x of n.extras) lines.push({ label: LABELS.extra[x], eur: rules.extras[x] ?? 0 });

  const totalEur = round2(lines.reduce((s, l) => s + l.eur, 0));
  return { lines, totalEur };
}

/** Max rated horsepower per material and tube OD (guide values used for the configurator checks). */
export const POWER_RATING: Record<Material, Partial<Record<string, number>>> = {
  steel: { '63.5': 500, '76.2': 750, '89': 1000, '101.6': 1500, '114.3': 1500 },
  chromoly: { '63.5': 750, '76.2': 1000, '89': 1500, '101.6': 1500, '114.3': 2000 },
  aluminium: { '76.2': 500, '89': 750, '101.6': 1000, '114.3': 1000 },
  carbon: { '76.2': 1000, '89': 1500, '101.6': 1500 },
};

/** Guide power rating per joint type, HP. */
export const JOINT_RATING_HP: Record<JointType, number> = {
  ujoint_1310: 500,
  ujoint_1330: 650,
  ujoint_1350: 1000,
  ujoint_1410: 1500,
  ujoint_1480: 2000,
  cv: 1000,
  flex_disc: 800,
  double_cardan: 1000,
};

/** Torque guide: Nm the driveline carries per rated HP. */
export const NM_PER_HP = 1.4;

export const ratedHp = (material: Material, od: OdMm): number | undefined => POWER_RATING[material][key(od)];

export const powerAllowed = (material: Material, od: OdMm, hp: PowerHp) => (ratedHp(material, od) ?? 0) >= hp;

export const jointRatingHp = (j: JointType): number => JOINT_RATING_HP[j] ?? 0;

/** Weakest link of tube and every joint in use, HP. 0 when the tube OD is not offered in the material. */
export function systemRatingHp(cfg: ShaftConfig): number {
  const n = normalizeShaft(cfg);
  const tube = ratedHp(n.material, n.odMm) ?? 0;
  return Math.min(tube, ...jointsInUse(n).map(jointRatingHp));
}

export const ratedTorqueNm = (cfg: ShaftConfig): number => Math.round(systemRatingHp(cfg) * NM_PER_HP);

/** Estimated build lead time in working days, engineering review included. */
export function leadTimeDays(cfg: ShaftConfig): { min: number; max: number } {
  const n = normalizeShaft(cfg);
  let d = n.construction === 'three_piece' ? 12 : n.construction === 'two_piece' ? 9 : 7;
  if (n.material === 'carbon') d += 6;
  else if (n.material === 'chromoly' || n.odMm === 114.3) d += 1;
  const joints = jointsInUse(n);
  if (joints.includes('double_cardan')) d += 2;
  if (joints.includes('cv')) d += 1;
  if (n.slip === 'in_tube_slip') d += 1;
  if (n.balancing === 'high_speed') d += 1;
  if (n.extras.includes('express')) d = Math.max(3, Math.ceil(d * 0.5));
  return { min: d, max: d + (n.extras.includes('express') ? 1 : 3) };
}
