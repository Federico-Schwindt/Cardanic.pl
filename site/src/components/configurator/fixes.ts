import {
  LABELS,
  ODS,
  THREE_PIECE_MIN_MM,
  LENGTH_MAX_MM,
  LENGTH_MAX_THREE_PIECE_MM,
  criticalOk,
  minLengthForSplit,
  normalizeShaft,
  ratedHp,
  recommendConstruction,
  recommendSupport,
  recommendTube,
  recommendUJoint,
  splitFits,
  upgradeJoint,
  type EndType,
  type Extra,
  type JointType,
  type ShaftConfig,
} from '@cardanic/shared';
import type { QuickFix } from './controls.tsx';

const pieceWord = (c: ShaftConfig['construction']) => LABELS.construction[c].toLowerCase();

/** Joint patch that steps up every U-joint below the power target (or below 1350 on carbon). */
function jointUpgrade(cfg: ShaftConfig): Partial<ShaftConfig> {
  const n = normalizeShaft(cfg);
  const patch: Partial<ShaftConfig> = {};
  const f = upgradeJoint(n.frontJoint, cfg.powerHp, cfg.material);
  const r = upgradeJoint(n.rearJoint, cfg.powerHp, cfg.material);
  if (f !== n.frontJoint) patch.frontJoint = f;
  if (r !== n.rearJoint) patch.rearJoint = r;
  if (n.construction !== 'one_piece') {
    const c = upgradeJoint(n.centerJoint, cfg.powerHp, cfg.material);
    if (c !== n.centerJoint) patch.centerJoint = c;
  }
  return patch;
}

function tubeFix(cfg: ShaftConfig, needCritical: boolean): QuickFix[] {
  const t = recommendTube(cfg);
  if (t.material === cfg.material && t.odMm === cfg.odMm) return [];
  if (needCritical && !criticalOk({ ...cfg, ...t })) return [];
  return [{ label: `Use ${LABELS.material[t.material]} Ø${t.odMm}`, patch: t.material !== cfg.material ? { material: t.material, odMm: t.odMm } : { odMm: t.odMm } }];
}

function endPatch(cfg: ShaftConfig, test: (end: EndType, joint: JointType) => boolean, to: EndType): Partial<ShaftConfig> {
  const patch: Partial<ShaftConfig> = {};
  if (test(cfg.frontEnd, cfg.frontJoint)) patch.frontEnd = to;
  if (test(cfg.rearEnd, cfg.rearJoint)) patch.rearEnd = to;
  return patch;
}

/** One-click fixes for a validation code. Each patch goes through applyChange, so dependent options follow. */
export function fixesFor(code: string, cfg: ShaftConfig): QuickFix[] {
  const n = normalizeShaft(cfg);
  const without = (x: Extra) => ({ extras: n.extras.filter((e) => e !== x) });
  switch (code) {
    case 'three_piece_length':
      return [
        { label: 'Use a two-piece', patch: { construction: 'two_piece' } },
        { label: `Set length to ${THREE_PIECE_MIN_MM} mm`, patch: { lengthMm: THREE_PIECE_MIN_MM } },
      ];
    case 'length_range':
      if (cfg.construction !== 'three_piece' && cfg.lengthMm > LENGTH_MAX_MM && cfg.lengthMm <= LENGTH_MAX_THREE_PIECE_MM) return [{ label: 'Use a three-piece', patch: { construction: 'three_piece' } }];
      return [];
    case 'section_too_short':
      if (splitFits(cfg.construction, cfg.lengthMm)) return [{ label: 'Reset split to auto', patch: { frontSectionMm: undefined, midSectionMm: undefined } }];
      return [
        ...(cfg.construction === 'two_piece' ? [{ label: 'Use a one-piece', patch: { construction: 'one_piece' } } as QuickFix] : []),
        { label: `Set length to ${minLengthForSplit(cfg.construction)} mm`, patch: { lengthMm: minLengthForSplit(cfg.construction), frontSectionMm: undefined, midSectionMm: undefined } },
      ];
    case 'front_multi_piece':
      return [{ label: 'Use a one-piece', patch: { construction: 'one_piece' } }];
    case 'critical_speed': {
      const out: QuickFix[] = [];
      const c = recommendConstruction(cfg);
      if (c !== cfg.construction && criticalOk({ ...cfg, construction: c, frontSectionMm: undefined, midSectionMm: undefined })) out.push({ label: `Use a ${pieceWord(c)}`, patch: { construction: c } });
      return [...out, ...tubeFix(cfg, true)];
    }
    case 'power_exceeds_rating':
      return tubeFix(cfg, false);
    case 'od_not_allowed': {
      const ok = ODS.filter((o) => ratedHp(cfg.material, o) !== undefined);
      const od = ok.reduce((best, o) => (Math.abs(o - cfg.odMm) < Math.abs(best - cfg.odMm) ? o : best), ok[0]);
      return [{ label: `Use Ø${od}`, patch: { odMm: od } }];
    }
    case 'wall_too_thin':
      return [{ label: 'Use 2.1 mm wall', patch: { wallMm: 2.1 } }];
    case 'joint_rating':
    case 'carbon_joint': {
      const patch = jointUpgrade(cfg);
      if (!Object.keys(patch).length) return [];
      const to = [...new Set(Object.values(patch) as JointType[])];
      return [{ label: `Use ${to.map((j) => LABELS.joint[j]).join(' and ')}`, patch }];
    }
    case 'carbon_weld_yoke':
      return [{ label: 'Use a flange end', patch: endPatch(cfg, (e) => e === 'weld_yoke', 'flange') }];
    case 'double_cardan_flex': {
      const u = recommendUJoint(cfg.powerHp, cfg.material);
      const patch: Partial<ShaftConfig> = {};
      if (n.frontJoint === 'double_cardan') patch.frontJoint = u;
      if (n.rearJoint === 'double_cardan') patch.rearJoint = u;
      if (n.construction !== 'one_piece' && n.centerJoint === 'double_cardan') patch.centerJoint = u;
      return [{ label: `Use ${LABELS.joint[u]} instead of the double cardan`, patch }];
    }
    case 'cv_end_needs_cv':
      return [{ label: 'Use a flange end', patch: endPatch(cfg, (e, j) => e === 'cv_flange' && j !== 'cv', 'flange') }];
    case 'cv_joint_end':
      return [{ label: 'Use the CV bolt pattern', patch: endPatch(cfg, (e, j) => j === 'cv' && (e === 'slip_yoke' || e === 'weld_yoke'), 'cv_flange') }];
    case 'flex_disc_end':
      return [{ label: 'Use a flange end', patch: endPatch(cfg, (e, j) => j === 'flex_disc' && e !== 'flange', 'flange') }];
    case 'support_required': {
      const s = recommendSupport(cfg);
      return [{ label: `Use ${LABELS.support[s]}`, patch: { centerSupport: s } }];
    }
    case 'oem_support_power':
      return [{ label: 'Use Cardanic PU 95A', patch: { centerSupport: 'cardanic_pu95', ...(cfg.centerSupport2 === cfg.centerSupport ? { centerSupport2: undefined } : {}) } }];
    case 'oem_support2_power':
      return [{ label: 'Use Cardanic PU 95A for support 2', patch: { centerSupport2: 'cardanic_pu95' } }];
    case 'slip_travel_needs_slip':
      return [{ label: 'Set travel to 0 mm', patch: { slipTravelMm: 0 } }];
    case 'slip_no_travel':
      return [{ label: 'Set 25 mm travel', patch: { slipTravelMm: 25 } }];
    case 'slip_yoke_end_required': {
      const out: QuickFix[] = [];
      if (n.rearJoint !== 'cv' && n.rearJoint !== 'flex_disc') out.push({ label: 'Use a rear slip yoke', patch: { rearEnd: 'slip_yoke' } });
      out.push({ label: 'Remove the slip', patch: { slip: 'none' } });
      return out;
    }
    case 'cv_plunge_needs_cv':
      return n.rearJoint === 'flex_disc' ? [{ label: 'Remove the slip', patch: { slip: 'none' } }] : [{ label: 'Use a slip yoke instead', patch: { slip: 'slip_yoke', rearEnd: 'slip_yoke' } }];
    case 'double_slip':
      return [{ label: 'Keep the slip yoke only', patch: { slip: 'slip_yoke' } }];
    case 'finish_carbon_only':
      return [{ label: 'Use satin black', patch: { finish: 'satin_black' } }];
    case 'high_speed_balancing':
      return [{ label: 'Add high-speed balancing', patch: { balancing: 'high_speed' } }];
    case 'drag_safety_loop':
      return [{ label: 'Add a safety loop', patch: { extras: [...n.extras, 'safety_loop'] } }];
    case 'extra_cv_boot':
      return [{ label: 'Remove CV boot kit', patch: without('cv_boot_kit') }];
    case 'extra_flex_disc':
      return [{ label: 'Remove spare flex disc', patch: without('flex_disc') }];
    case 'extra_center_support':
      return [{ label: 'Remove spare support', patch: without('center_support') }];
    default:
      return [];
  }
}
