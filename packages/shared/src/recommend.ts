import {
  CONSTRUCTIONS,
  LENGTH_MAX_MM,
  LENGTH_MAX_THREE_PIECE_MM,
  MATERIALS,
  ODS,
  THREE_PIECE_MIN_MM,
  type Construction,
  type JointType,
  type Material,
  type OdMm,
  type ShaftConfig,
  type SupportType,
} from './schemas.ts';
import { LABELS, jointRatingHp, priceShaft, ratedHp } from './pricing.ts';
import { CRITICAL_MARGIN, HIGH_SPEED_RPM, criticalSpeedRpm, shaftRpm } from './critical-speed.ts';
import { normalizeShaft, splitFits } from './normalize.ts';

/**
 * Hardware recommendations from the guide ratings in this package. They only address shortfalls (power rating,
 * critical speed, support strength, balancing speed) and leave deliberate choices such as CV joints or a carbon tube alone.
 */

const U_SERIES: readonly JointType[] = ['ujoint_1310', 'ujoint_1330', 'ujoint_1350', 'ujoint_1410', 'ujoint_1480'];
const CARBON_MIN_SERIES: ReadonlySet<JointType> = new Set(['ujoint_1310', 'ujoint_1330']);

/** Critical speed clears max shaft rpm by CRITICAL_MARGIN. */
export const criticalOk = (cfg: ShaftConfig) => criticalSpeedRpm(cfg) >= CRITICAL_MARGIN * shaftRpm(cfg);

/** Whether a construction accepts this overall length (three-piece from 1800 mm, multi-piece splits need room). */
export function constructionFits(c: Construction, lengthMm: number): boolean {
  if (c === 'three_piece') return lengthMm >= THREE_PIECE_MIN_MM && lengthMm <= LENGTH_MAX_THREE_PIECE_MM;
  return lengthMm <= LENGTH_MAX_MM && splitFits(c, lengthMm);
}

const withConstruction = (cfg: ShaftConfig, c: Construction): ShaftConfig => ({ ...cfg, construction: c, frontSectionMm: undefined, midSectionMm: undefined });

/** Simplest construction that fits the length and keeps critical speed clear with the current tube; else the one with the highest critical speed. */
export function recommendConstruction(cfg: ShaftConfig): Construction {
  const fits = CONSTRUCTIONS.filter((c) => constructionFits(c, cfg.lengthMm));
  if (!fits.length) return cfg.construction;
  const ok = fits.find((c) => criticalOk(withConstruction(cfg, c)));
  if (ok) return ok;
  return fits.reduce((best, c) => (criticalSpeedRpm(withConstruction(cfg, c)) > criticalSpeedRpm(withConstruction(cfg, best)) ? c : best));
}

/** Smallest U-joint series rated for the power (1350 or larger on carbon tubes). */
export function recommendUJoint(powerHp: number, material: Material): JointType {
  const allowed = U_SERIES.filter((j) => material !== 'carbon' || !CARBON_MIN_SERIES.has(j));
  return allowed.find((j) => jointRatingHp(j) >= powerHp) ?? allowed[allowed.length - 1];
}

/** Keeps the joint family and upgrades U-joints for the power rating or the minimum carbon series. */
export function upgradeJoint(j: JointType, powerHp: number, material: Material): JointType {
  if (!U_SERIES.includes(j)) return j;
  const needsCarbonSize = material === 'carbon' && CARBON_MIN_SERIES.has(j);
  return jointRatingHp(j) < powerHp || needsCarbonSize ? recommendUJoint(powerHp, material) : j;
}

const recommendedWall = (cfg: ShaftConfig, material: Material) =>
  material !== 'carbon' && cfg.wallMm === 1.65 && cfg.powerHp >= 1000 ? 2.1 : cfg.wallMm;

/**
 * Keeps a passing tube, then prefers the smallest passing OD in the same material, then the cheapest passing tube.
 * If the margin is unreachable, uses the power-rated tube with the highest critical speed.
 */
export function recommendTube(cfg: ShaftConfig): { material: Material; odMm: OdMm } {
  const t = (material: Material, odMm: OdMm): ShaftConfig => ({ ...cfg, material, odMm, wallMm: recommendedWall(cfg, material) });
  const rated = (m: Material, od: OdMm) => (ratedHp(m, od) ?? 0) >= cfg.powerHp;
  const ok = (m: Material, od: OdMm) => rated(m, od) && criticalOk(t(m, od));
  if (ok(cfg.material, cfg.odMm)) return { material: cfg.material, odMm: cfg.odMm };
  const same = ODS.find((od) => ok(cfg.material, od));
  if (same !== undefined) return { material: cfg.material, odMm: same };
  const hasWeldYoke = cfg.frontEnd === 'weld_yoke' || cfg.rearEnd === 'weld_yoke';
  const materials = [cfg.material, ...MATERIALS.filter((m) => m !== cfg.material && !(m === 'carbon' && hasWeldYoke))];
  const all = materials.flatMap((material) => ODS.filter((od) => ok(material, od)).map((odMm) => ({ material, odMm })));
  const price = (x: { material: Material; odMm: OdMm }) => priceShaft(t(x.material, x.odMm)).totalEur;
  if (all.length) return all.reduce((a, b) => (price(b) < price(a) ? b : a));
  const strong = materials.flatMap((material) => ODS.filter((od) => rated(material, od)).map((odMm) => ({ material, odMm })));
  const nc = (x: { material: Material; odMm: OdMm }) => criticalSpeedRpm(t(x.material, x.odMm));
  if (strong.length) return strong.reduce((a, b) => (nc(b) > nc(a) ? b : a));
  return { material: cfg.material, odMm: cfg.odMm };
}

/** Support recommended for the power and use: PU 95A for 1000HP+ or drag, PU 85A otherwise. */
export const recommendSupport = (cfg: Pick<ShaftConfig, 'powerHp' | 'useCase'>): SupportType =>
  cfg.powerHp >= 1000 || cfg.useCase === 'drag' ? 'cardanic_pu95' : 'cardanic_pu';

export type Recommendation = { patch: Partial<ShaftConfig>; changes: string[] };

/** Addresses tube, joint, support, balancing and drag loop shortfalls while keeping the layout and joint families. */
export function recommendHardware(cfg: ShaftConfig): Recommendation {
  const n = normalizeShaft(cfg);
  const patch: Partial<ShaftConfig> = {};
  const changes: string[] = [];

  const tube = recommendTube(cfg);
  if (tube.material !== cfg.material || tube.odMm !== cfg.odMm) {
    if (tube.material !== cfg.material) patch.material = tube.material;
    patch.odMm = tube.odMm;
    changes.push(`${LABELS.material[tube.material]} tube, ${tube.odMm} mm outside diameter`);
  }
  const material = tube.material;
  const wallMm = recommendedWall(cfg, material);
  if (wallMm !== cfg.wallMm) {
    patch.wallMm = wallMm;
    changes.push(`Use a ${wallMm} mm wall`);
  }
  if (cfg.material === 'carbon' && material !== 'carbon' && cfg.finish === 'carbon_clear') {
    patch.finish = 'satin_black';
    changes.push('Use a satin black finish');
  }

  const multi = n.construction !== 'one_piece';
  const front = upgradeJoint(n.frontJoint, cfg.powerHp, material);
  const rear = upgradeJoint(n.rearJoint, cfg.powerHp, material);
  const center = multi ? upgradeJoint(n.centerJoint, cfg.powerHp, material) : n.centerJoint;
  if (front !== n.frontJoint) patch.frontJoint = front;
  if (rear !== n.rearJoint) patch.rearJoint = rear;
  if (multi && center !== n.centerJoint) patch.centerJoint = center;
  const upgraded = [...new Set([front !== n.frontJoint ? front : null, rear !== n.rearJoint ? rear : null, multi && center !== n.centerJoint ? center : null].filter(Boolean))] as JointType[];
  if (upgraded.length) changes.push(`Use ${upgraded.map((j) => LABELS.joint[j]).join(', ')}`);

  if (multi) {
    const rec = recommendSupport(cfg);
    const weak = (s: SupportType | undefined) => !s || (s === 'oem_rubber' && cfg.powerHp >= 1000);
    if (weak(n.centerSupport)) {
      patch.centerSupport = rec;
      changes.push(`Use ${LABELS.support[rec]} for the center support`);
    }
    if (n.construction === 'three_piece' && cfg.centerSupport2 !== undefined && weak(cfg.centerSupport2)) {
      patch.centerSupport2 = rec;
      changes.push(`Use ${LABELS.support[rec]} for the second center support`);
    }
  }

  if (shaftRpm(n) > HIGH_SPEED_RPM && n.balancing !== 'high_speed') {
    patch.balancing = 'high_speed';
    changes.push('High-speed balancing with certificate');
  }
  if (n.useCase === 'drag' && !n.extras.includes('safety_loop')) {
    patch.extras = [...n.extras, 'safety_loop'];
    changes.push('Drag safety loop');
  }
  return { patch, changes };
}
