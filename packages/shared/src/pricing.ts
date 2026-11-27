import type { Construction, EndType, JointType, Material, OdMm, PowerHp, ShaftConfig, SupportType, WallMm } from './schemas.ts';

export type PricingRules = {
  base: Record<Construction, number>;
  tubePerMeter: Record<Material, number>;
  odMultiplier: Record<string, number>;
  wallMultiplier: Record<string, number>;
  joints: Record<JointType, number>;
  ends: Record<EndType, number>;
  supports: Record<SupportType, number>;
  power: Record<string, number>;
};

export const DEFAULT_PRICING: PricingRules = {
  base: { one_piece: 220, two_piece: 380 },
  tubePerMeter: { steel: 110, chromoly: 170, aluminium: 190, carbon: 520 },
  odMultiplier: { '63.5': 1.0, '76.2': 1.15, '89': 1.3, '101.6': 1.5 },
  wallMultiplier: { '1.65': 0.95, '2.1': 1.0, '3': 1.2 },
  joints: { ujoint_1310: 45, ujoint_1350: 65, ujoint_1410: 95, cv: 180, flex_disc: 120 },
  ends: { flange: 60, slip_yoke: 110, weld_yoke: 40 },
  supports: { oem_rubber: 60, cardanic_pu: 149, jxb: 289 },
  power: { '500': 0, '750': 120, '1000': 260, '1500': 480 },
};

export const LABELS = {
  material: { steel: 'Steel (DOM)', chromoly: 'Chromoly 4130', aluminium: 'Aluminium 6061-T6', carbon: 'Carbon fibre' },
  joint: {
    ujoint_1310: 'U-joint 1310',
    ujoint_1350: 'U-joint 1350',
    ujoint_1410: 'U-joint 1410',
    cv: 'CV joint',
    flex_disc: 'Flex disc (guibo)',
  },
  end: { flange: 'Flange', slip_yoke: 'Slip yoke', weld_yoke: 'Weld-on yoke' },
  support: { oem_rubber: 'OEM-style rubber support', cardanic_pu: 'Cardanic PU support', jxb: 'JXB Performance support' },
  construction: { one_piece: 'One-piece', two_piece: 'Two-piece' },
} as const;

const key = (n: number) => String(Number(n));
const round2 = (n: number) => Math.round(n * 100) / 100;

const wallMult = (rules: PricingRules, material: Material, wall: WallMm) =>
  material === 'carbon' ? 1 : (rules.wallMultiplier[key(wall)] ?? 1);

export type PriceLine = { label: string; eur: number };
export type PriceResult = { lines: PriceLine[]; totalEur: number };

export function priceShaft(cfg: ShaftConfig, rules: PricingRules = DEFAULT_PRICING): PriceResult {
  const lines: PriceLine[] = [];
  lines.push({ label: `${LABELS.construction[cfg.construction]} base`, eur: rules.base[cfg.construction] });

  const tube =
    (cfg.lengthMm / 1000) *
    rules.tubePerMeter[cfg.material] *
    (rules.odMultiplier[key(cfg.odMm)] ?? 1) *
    wallMult(rules, cfg.material, cfg.wallMm);
  lines.push({ label: `${LABELS.material[cfg.material]} tube Ø${cfg.odMm} × ${cfg.wallMm} mm, ${cfg.lengthMm} mm`, eur: round2(tube) });

  lines.push({ label: `Front ${LABELS.joint[cfg.frontJoint]}`, eur: rules.joints[cfg.frontJoint] });
  lines.push({ label: `Rear ${LABELS.joint[cfg.rearJoint]}`, eur: rules.joints[cfg.rearJoint] });
  if (cfg.construction === 'two_piece') {
    lines.push({ label: `Center ${LABELS.joint[cfg.rearJoint]}`, eur: rules.joints[cfg.rearJoint] });
  }

  lines.push({ label: `Front end: ${LABELS.end[cfg.frontEnd]}`, eur: rules.ends[cfg.frontEnd] });
  lines.push({ label: `Rear end: ${LABELS.end[cfg.rearEnd]}`, eur: rules.ends[cfg.rearEnd] });

  if (cfg.construction === 'two_piece' && cfg.centerSupport) {
    lines.push({ label: `Center support: ${LABELS.support[cfg.centerSupport]}`, eur: rules.supports[cfg.centerSupport] });
  }

  const powerEur = rules.power[key(cfg.powerHp)] ?? 0;
  if (powerEur > 0) lines.push({ label: `${cfg.powerHp}HP+ reinforcement`, eur: powerEur });

  lines.push({ label: 'Dynamic balancing', eur: 0 });

  const totalEur = round2(lines.reduce((s, l) => s + l.eur, 0));
  return { lines, totalEur };
}

/** Max rated horsepower per material and tube OD. */
export const POWER_RATING: Record<Material, Partial<Record<string, number>>> = {
  steel: { '63.5': 500, '76.2': 750, '89': 1000, '101.6': 1500 },
  chromoly: { '63.5': 750, '76.2': 1000, '89': 1500, '101.6': 1500 },
  aluminium: { '76.2': 500, '89': 750, '101.6': 1000 },
  carbon: { '76.2': 1000, '89': 1500, '101.6': 1500 },
};

export const ratedHp = (material: Material, od: OdMm): number | undefined => POWER_RATING[material][key(od)];

export const powerAllowed = (material: Material, od: OdMm, hp: PowerHp) => (ratedHp(material, od) ?? 0) >= hp;
