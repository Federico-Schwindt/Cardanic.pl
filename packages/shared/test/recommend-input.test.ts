import { describe, expect, it } from 'vitest';
import {
  CONSTRUCTIONS, CRITICAL_MARGIN, HIGH_SPEED_RPM, MATERIALS, ODS, POWERS,
  constructionFits, criticalSpeedRpm, parseNumberDraft, ratedHp, recommendHardware, validateShaft,
  type ShaftConfig,
} from '../src/index.ts';

const base: ShaftConfig = {
  construction: 'one_piece', lengthMm: 600, material: 'steel', odMm: 89, wallMm: 2.1,
  frontJoint: 'ujoint_1310', rearJoint: 'ujoint_1330', frontEnd: 'flange', rearEnd: 'flange',
  powerHp: 500, maxRpm: 5000,
};

const fixableWarnings = new Set([
  'power_exceeds_rating', 'joint_rating', 'oem_support_power', 'oem_support2_power',
  'high_speed_balancing', 'drag_safety_loop',
]);

describe('hardware recommendations', () => {
  const layouts = CONSTRUCTIONS.flatMap((construction) =>
    [600, 1400, 1800, 2200, 2600].filter((length) => constructionFits(construction, length))
      .map((lengthMm) => ({ construction, lengthMm })));

  it.each(layouts)('meets the guide ratings in one pass for $construction at $lengthMm mm', (layout) => {
    for (const material of MATERIALS) {
      for (const odMm of ODS) {
        for (const powerHp of POWERS) {
          for (const maxRpm of [5000, HIGH_SPEED_RPM, 9000]) {
            const cfg: ShaftConfig = {
              ...base, ...layout, material, odMm, powerHp, maxRpm, useCase: 'drag',
              centerJoint: 'ujoint_1310', centerSupport: 'oem_rubber', centerSupport2: 'oem_rubber',
            };
            const errors = validateShaft(cfg).filter((i) => i.level === 'error').map((i) => i.code);
            const { patch, changes } = recommendHardware(cfg);
            const after = { ...cfg, ...patch };
            const context = JSON.stringify({ material, odMm, powerHp, maxRpm, patch });
            expect(ratedHp(after.material, after.odMm), context).toBeGreaterThanOrEqual(powerHp);
            const issues = validateShaft(after);
            const unresolved = issues.filter((i) =>
              i.level === 'error' ? !errors.includes(i.code) : fixableWarnings.has(i.code));
            expect(unresolved, context).toEqual([]);
            if (issues.some((i) => i.code === 'critical_speed')) {
              const canClearMargin = MATERIALS.some((m) => ODS.some((od) =>
                (ratedHp(m, od) ?? 0) >= powerHp &&
                criticalSpeedRpm({ ...cfg, material: m, odMm: od }) >= CRITICAL_MARGIN * maxRpm));
              expect(canClearMargin, context).toBe(false);
            }
            expect(recommendHardware(after), context).toEqual({ patch: {}, changes: [] });
            for (const change of changes) {
              expect(change, context).toMatch(/^[A-Z]/);
              expect(change, context).not.toMatch(/[\u2013\u2014\p{Extended_Pictographic}]/u);
            }
          }
        }
      }
    }
  });

  it('upgrades small U-joints on carbon while keeping an oversized rear joint', () => {
    const cfg: ShaftConfig = {
      ...base, construction: 'two_piece', material: 'carbon', centerSupport: 'jxb',
      centerJoint: 'ujoint_1330', rearJoint: 'ujoint_1480',
    };
    expect(recommendHardware(cfg).patch).toEqual({ frontJoint: 'ujoint_1350', centerJoint: 'ujoint_1350' });
  });

  it.each(['frontEnd', 'rearEnd'] as const)('keeps a weld-on yoke at the %s when only carbon clears the margin', (end) => {
    const cfg: ShaftConfig = { ...base, [end]: 'weld_yoke', lengthMm: 1800, maxRpm: 6500 };
    const after = { ...cfg, ...recommendHardware(cfg).patch };
    expect(after[end]).toBe('weld_yoke');
    expect(after.material).not.toBe('carbon');
    expect(criticalSpeedRpm(after)).toBeGreaterThan(criticalSpeedRpm(cfg));
  });

  it('replaces carbon-only settings when the power target requires a metal tube', () => {
    const cfg: ShaftConfig = { ...base, material: 'carbon', finish: 'carbon_clear', wallMm: 1.65, powerHp: 2000 };
    const after = { ...cfg, ...recommendHardware(cfg).patch };
    expect(ratedHp(after.material, after.odMm)).toBeGreaterThanOrEqual(cfg.powerHp);
    expect(validateShaft(after).filter((i) => i.level === 'error')).toEqual([]);
    expect(recommendHardware(after)).toEqual({ patch: {}, changes: [] });
  });

  it('evaluates critical speed with the wall required for the power target', () => {
    const cfg: ShaftConfig = { ...base, wallMm: 1.65, lengthMm: 1400, powerHp: 1000 };
    cfg.maxRpm = Math.floor(criticalSpeedRpm(cfg) / CRITICAL_MARGIN);
    const after = { ...cfg, ...recommendHardware(cfg).patch };
    expect(validateShaft(after).map((i) => i.code)).not.toContain('critical_speed');
    expect(recommendHardware(after)).toEqual({ patch: {}, changes: [] });
  });

  it.each(['cv', 'flex_disc', 'double_cardan'] as const)('preserves %s joints and a passing carbon tube', (joint) => {
    const cfg: ShaftConfig = {
      ...base, construction: 'two_piece', lengthMm: 1400, material: 'carbon', odMm: 101.6,
      powerHp: 1500, frontJoint: joint, centerJoint: joint, rearJoint: joint, centerSupport: 'jxb',
    };
    expect(recommendHardware(cfg)).toEqual({ patch: {}, changes: [] });
  });

  it('uses shaft rpm for balancing and adds the drag loop without replacing other extras', () => {
    const cfg: ShaftConfig = { ...base, maxRpm: 6000, topGearRatio: 0.8, extras: ['hardware_kit'] };
    expect(recommendHardware(cfg)).toEqual({ patch: {}, changes: [] });
    expect(recommendHardware({ ...cfg, maxRpm: 6001, useCase: 'drag' }).patch).toEqual({
      balancing: 'high_speed', extras: ['hardware_kit', 'safety_loop'],
    });
  });
});

describe('typed measurements', () => {
  const options = { min: 0.5, max: 1000, decimals: 2, unit: 'mm' };
  it.each([
    ['+12', 12], ['.5', 0.5], [' \t12,25 ', 12.25], ['1000', 1000],
    ['1.004', 1], ['1.005', 1.01],
  ] as const)('reads %j as %s', (raw, value) => {
    expect(parseNumberDraft(raw, options)).toEqual({ kind: 'ok', value });
  });

  it.each(['1e3', '1 0', '0.499', '1000.001'])('rejects %j before rounding', (raw) => {
    expect(parseNumberDraft(raw, options)).toEqual({ kind: 'invalid', message: 'Enter 0.5 to 1000 mm' });
  });

  it.each(['', ' \t '])('recognizes an empty draft %j', (raw) => {
    expect(parseNumberDraft(raw, options)).toEqual({ kind: 'empty' });
  });

  it.each([['3.5', 3], ['17.5', 18]] as const)('clamps %j to %s when step rounding crosses a bound', (raw, value) => {
    expect(parseNumberDraft(raw, { min: 3, max: 18, step: 10 })).toEqual({ kind: 'ok', value });
  });
});
