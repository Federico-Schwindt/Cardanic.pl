import type { ShaftConfig } from './schemas.ts';
import { ratedHp } from './pricing.ts';

const MM_PER_IN = 25.4;
const MATERIAL_FACTOR = { steel: 1, chromoly: 1, aluminium: 1, carbon: 1.6 } as const;

/** Governing span: full length for one-piece, the longer (≈55%) section for two-piece. */
export const governingSpanMm = (cfg: Pick<ShaftConfig, 'construction' | 'lengthMm'>) =>
  cfg.construction === 'two_piece' ? cfg.lengthMm * 0.55 : cfg.lengthMm;

/** First critical speed estimate, rpm: Nc = 4.705e6 · √(D² + d²) / L² (inches). */
export function criticalSpeedRpm(cfg: ShaftConfig): number {
  const D = cfg.odMm / MM_PER_IN;
  const d = Math.max(D - (2 * cfg.wallMm) / MM_PER_IN, 0);
  const L = governingSpanMm(cfg) / MM_PER_IN;
  return (4.705e6 * Math.sqrt(D * D + d * d) * MATERIAL_FACTOR[cfg.material]) / (L * L);
}

export type ShaftIssue = { level: 'warn' | 'error'; code: string; message: string };

export function validateShaft(cfg: ShaftConfig): ShaftIssue[] {
  const issues: ShaftIssue[] = [];
  const rating = ratedHp(cfg.material, cfg.odMm);

  if (rating === undefined) {
    issues.push({ level: 'error', code: 'od_not_allowed', message: `Ø${cfg.odMm} mm is not available in this material.` });
  }
  if (cfg.construction === 'two_piece' && !cfg.centerSupport) {
    issues.push({ level: 'error', code: 'support_required', message: 'Two-piece shafts need a center support bearing.' });
  }
  if (cfg.wallMm === 1.65 && cfg.powerHp >= 1000) {
    issues.push({ level: 'error', code: 'wall_too_thin', message: '1.65 mm wall is not approved for 1000HP+ builds.' });
  }
  if (cfg.lengthMm < 300 || cfg.lengthMm > 2200) {
    issues.push({ level: 'error', code: 'length_range', message: 'Length must be between 300 and 2200 mm.' });
  }
  if (rating !== undefined && cfg.powerHp > rating) {
    issues.push({
      level: 'warn',
      code: 'power_exceeds_rating',
      message: `This tube is rated to about ${rating} HP. Choose a larger OD or stronger material for ${cfg.powerHp}HP+.`,
    });
  }
  const nc = criticalSpeedRpm(cfg);
  if (nc < 1.15 * cfg.maxRpm) {
    issues.push({
      level: 'warn',
      code: 'critical_speed',
      message: `Estimated critical speed ${Math.round(nc).toLocaleString('en')} rpm is too close to ${cfg.maxRpm.toLocaleString('en')} rpm. Go larger OD, carbon, or two-piece.`,
    });
  }
  return issues;
}
