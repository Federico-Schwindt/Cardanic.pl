import {
  LENGTH_MAX_MM,
  LENGTH_MAX_THREE_PIECE_MM,
  LENGTH_MIN_MM,
  SECTION_MIN_MM,
  THREE_PIECE_MIN_MM,
  type JointType,
  type ShaftConfig,
} from './schemas.ts';
import { jointRatingHp, ratedHp, ratedTorqueNm, systemRatingHp } from './pricing.ts';
import { CARBON_LAYUP_WALL_MM, jointsInUse, normalizeShaft, sectionLengthsMm, supportsInUse } from './normalize.ts';

const MM_PER_IN = 25.4;
const MATERIAL_FACTOR = { steel: 1, chromoly: 1, aluminium: 1, carbon: 1.6 } as const;

/** Shaft rpm above which high-speed balancing with a certificate is recommended. */
export const HIGH_SPEED_RPM = 7500;
/** Required margin between first critical speed and max shaft rpm. */
export const CRITICAL_MARGIN = 1.15;

/** Governing span: the longest section (full length for one-piece; 55% for a default two-piece). */
export const governingSpanMm = (cfg: Pick<ShaftConfig, 'construction' | 'lengthMm' | 'frontSectionMm' | 'midSectionMm'>) =>
  Math.max(...sectionLengthsMm(cfg));

/** Max shaft rpm: engine rpm divided by the gear ratio at max rpm. */
export const shaftRpm = (cfg: Pick<ShaftConfig, 'maxRpm' | 'topGearRatio'>) =>
  cfg.maxRpm / (cfg.topGearRatio && cfg.topGearRatio > 0 ? cfg.topGearRatio : 1);

/**
 * First critical speed estimate, rpm: Nc = 4.705e6 · √(D² + d²) / L² (inches), L = longest section.
 * Carbon tubes use the documented layup assumption (CARBON_LAYUP_WALL_MM), never the hidden wall field.
 */
export function criticalSpeedRpm(cfg: ShaftConfig): number {
  const wall = cfg.material === 'carbon' ? CARBON_LAYUP_WALL_MM : cfg.wallMm;
  const D = cfg.odMm / MM_PER_IN;
  const d = Math.max(D - (2 * wall) / MM_PER_IN, 0);
  const L = Math.max(governingSpanMm(cfg), 1) / MM_PER_IN;
  return (4.705e6 * Math.sqrt(D * D + d * d) * MATERIAL_FACTOR[cfg.material]) / (L * L);
}

export type ShaftIssue = { level: 'warn' | 'error'; code: string; message: string };

const CARBON_OK: ReadonlySet<JointType> = new Set(['ujoint_1350', 'ujoint_1410', 'ujoint_1480', 'cv', 'flex_disc', 'double_cardan']);
const fmt = (n: number) => Math.round(n).toLocaleString('en');

export function validateShaft(cfg: ShaftConfig): ShaftIssue[] {
  const issues: ShaftIssue[] = [];
  const err = (code: string, message: string) => issues.push({ level: 'error', code, message });
  const warn = (code: string, message: string) => issues.push({ level: 'warn', code, message });

  const n = normalizeShaft(cfg);
  const rating = ratedHp(n.material, n.odMm);
  const joints = jointsInUse(n);
  const ends = [
    { side: 'Front', end: n.frontEnd, joint: n.frontJoint },
    { side: 'Rear', end: n.rearEnd, joint: n.rearJoint },
  ];
  const hasSlipYokeEnd = ends.some((e) => e.end === 'slip_yoke');
  const three = n.construction === 'three_piece';
  const multi = n.construction !== 'one_piece';

  // Errors: block add to cart
  if (rating === undefined) {
    err('od_not_allowed', `Ø${n.odMm} mm is not available in this material.`);
  }
  if (multi && supportsInUse(n).some((s) => !s)) {
    err('support_required', three ? 'Three-piece shafts need two center support bearings.' : 'Two-piece shafts need a center support bearing.');
  }
  if (n.wallMm === 1.65 && n.powerHp >= 1000 && n.material !== 'carbon') {
    err('wall_too_thin', '1.65 mm wall is not approved for 1000HP+ builds.');
  }
  const maxLen = three ? LENGTH_MAX_THREE_PIECE_MM : LENGTH_MAX_MM;
  if (n.lengthMm < LENGTH_MIN_MM || n.lengthMm > maxLen) {
    err('length_range', `Length must be between ${LENGTH_MIN_MM} and ${maxLen} mm.`);
  }
  if (three && n.lengthMm < THREE_PIECE_MIN_MM) {
    err('three_piece_length', `Three-piece shafts start at ${THREE_PIECE_MIN_MM} mm. Use a two-piece below that.`);
  }
  if (multi && n.sectionsMm.some((s) => s < SECTION_MIN_MM)) {
    const pieces = n.sectionsMm.length;
    if (n.lengthMm < pieces * SECTION_MIN_MM) {
      err('section_too_short', `${pieces === 2 ? 'Two' : 'Three'} sections of at least ${SECTION_MIN_MM} mm need ${pieces * SECTION_MIN_MM} mm overall.`);
    } else err('section_too_short', `Every section needs at least ${SECTION_MIN_MM} mm. Move the split point.`);
  }
  if (n.material === 'carbon' && joints.some((j) => !CARBON_OK.has(j))) {
    err('carbon_joint', 'Carbon tubes need a flex disc, CV joint or a 1350-series or larger U-joint at every position.');
  }
  if (n.material === 'carbon' && ends.some((e) => e.end === 'weld_yoke')) {
    err('carbon_weld_yoke', 'Carbon tubes use bonded steel ends. A weld-on yoke is not possible; choose a flange or CV end.');
  }
  if (joints.includes('double_cardan') && joints.includes('flex_disc')) {
    err('double_cardan_flex', 'A double cardan joint cannot be combined with a flex disc on the same shaft.');
  }
  if (n.slip === 'none' && n.slipTravelMm > 0) {
    err('slip_travel_needs_slip', 'Slip travel needs a slip element. Choose a slip yoke, in-tube slip or CV plunge, or set travel to 0.');
  }
  if (n.slip === 'slip_yoke' && !hasSlipYokeEnd) {
    err('slip_yoke_end_required', 'Slip yoke slip needs a slip yoke end fitting at the front or rear.');
  }
  if (n.slip === 'cv_plunge' && !joints.includes('cv')) {
    err('cv_plunge_needs_cv', 'CV plunge needs a CV joint at one of the positions.');
  }
  for (const e of ends) {
    if (e.end === 'cv_flange' && e.joint !== 'cv') {
      err('cv_end_needs_cv', `${e.side} end: a CV bolt pattern needs a CV joint at that end.`);
    }
    if (e.joint === 'cv' && (e.end === 'slip_yoke' || e.end === 'weld_yoke')) {
      err('cv_joint_end', `${e.side} end: a CV joint bolts on. Use the CV bolt pattern or a flange, not a ${e.end === 'slip_yoke' ? 'slip yoke' : 'weld-on yoke'}.`);
    }
    if (e.joint === 'flex_disc' && e.end !== 'flange') {
      err('flex_disc_end', `${e.side} end: a flex disc bolts between two flanges. Choose a flange end.`);
    }
  }
  if (n.finish === 'carbon_clear' && n.material !== 'carbon') {
    err('finish_carbon_only', 'Carbon clear coat is only available on carbon tubes.');
  }

  // Warnings: explain, do not block
  if (rating !== undefined && n.powerHp > rating) {
    warn(
      'power_exceeds_rating',
      `This tube is rated to about ${rating} HP. Choose a larger OD or stronger material for ${n.powerHp}HP+.`,
    );
  }
  const weakest = joints.reduce<JointType | undefined>((w, j) => (w === undefined || jointRatingHp(j) < jointRatingHp(w) ? j : w), undefined);
  if (weakest && jointRatingHp(weakest) < n.powerHp) {
    warn('joint_rating', `The weakest joint is rated to about ${jointRatingHp(weakest)} HP, below the ${n.powerHp} HP target. Step up the joint series.`);
  }
  if (n.torqueNm !== undefined && rating !== undefined && n.torqueNm > ratedTorqueNm(n)) {
    warn('torque_exceeds_rating', `Torque target ${fmt(n.torqueNm)} Nm is above the ${fmt(ratedTorqueNm(n))} Nm guide rating (${systemRatingHp(n)} HP driveline).`);
  }
  if (multi && n.powerHp >= 1000) {
    // every carrier is checked; support 2 follows support 1 unless it was chosen separately
    const [s1, s2] = supportsInUse(n);
    const follows = !three || cfg.centerSupport2 === undefined || cfg.centerSupport2 === cfg.centerSupport;
    const why = 'OEM rubber supports flex and tear under 1000HP+ torque. A Cardanic PU or JXB billet support is recommended.';
    if (s1 === 'oem_rubber') warn('oem_support_power', three ? (follows ? `Both center supports: ${why}` : `Center support 1: ${why}`) : why);
    if (three && s2 === 'oem_rubber' && !(s1 === 'oem_rubber' && follows)) warn('oem_support2_power', `Center support 2: ${why}`);
  }
  if ((n.slip === 'in_tube_slip' || n.slip === 'cv_plunge') && hasSlipYokeEnd) {
    warn('double_slip', 'You have a slip yoke end and a second slip element. One slip element is usually enough.');
  }
  if (n.slip !== 'none' && n.slipTravelMm === 0) {
    warn('slip_no_travel', 'Set the required slip travel so we can size the spline engagement.');
  }
  if (n.slip === 'none' && !joints.includes('cv')) {
    warn('no_slip', 'No slip element: the gearbox or diff must take up all length change. Confirm this with your setup.');
  }
  if (n.position === 'front' && multi) {
    warn('front_multi_piece', 'Front shafts are normally one-piece. Check the space around the sump and steering rack.');
  }
  const srpm = shaftRpm(n);
  if (srpm > HIGH_SPEED_RPM && n.balancing !== 'high_speed') {
    warn('high_speed_balancing', `Max shaft speed is about ${fmt(srpm)} rpm. High-speed balancing with a certificate is recommended above ${fmt(HIGH_SPEED_RPM)} rpm.`);
  }
  const nc = criticalSpeedRpm(n);
  if (nc < CRITICAL_MARGIN * srpm) {
    warn(
      'critical_speed',
      `Estimated critical speed ${fmt(nc)} rpm is too close to ${fmt(srpm)} rpm shaft speed. Go larger OD, carbon, more pieces or a shorter longest section.`,
    );
  }
  if (n.useCase === 'drag' && !n.extras.includes('safety_loop')) {
    warn('drag_safety_loop', 'Drag builds: most sanctioning bodies require a driveshaft safety loop on fast cars. Add one in Extras.');
  }
  if (n.extras.includes('cv_boot_kit') && !joints.includes('cv')) {
    warn('extra_cv_boot', 'CV boot kit added, but this shaft has no CV joint.');
  }
  if (n.extras.includes('flex_disc') && !joints.includes('flex_disc')) {
    warn('extra_flex_disc', 'Spare flex disc added, but this shaft has no flex disc joint. Keep it only if the car uses one elsewhere.');
  }
  if (n.extras.includes('center_support') && !multi) {
    warn('extra_center_support', 'Spare center support added to a one-piece shaft.');
  }
  return issues;
}
