import { describe, expect, it } from 'vitest';
import {
  priceShaft,
  criticalSpeedRpm,
  validateShaft,
  shaftConfigSchema,
  DEFAULT_PRICING,
  type ShaftConfig,
} from '../src/index.ts';

const onePiece: ShaftConfig = {
  construction: 'one_piece',
  lengthMm: 1400,
  material: 'steel',
  odMm: 76.2,
  wallMm: 2.1,
  frontJoint: 'ujoint_1350',
  rearJoint: 'ujoint_1350',
  frontEnd: 'flange',
  rearEnd: 'slip_yoke',
  powerHp: 500,
  maxRpm: 7000,
};

const twoPiece: ShaftConfig = {
  construction: 'two_piece',
  lengthMm: 1700,
  material: 'chromoly',
  odMm: 89,
  wallMm: 3.0,
  frontJoint: 'ujoint_1410',
  rearJoint: 'ujoint_1410',
  frontEnd: 'flange',
  rearEnd: 'slip_yoke',
  centerSupport: 'cardanic_pu',
  powerHp: 1000,
  maxRpm: 7500,
};

describe('priceShaft', () => {
  it('prices a one-piece steel shaft from the default rules', () => {
    const r = priceShaft(onePiece);
    expect(r.totalEur).toBeCloseTo(697.1, 2);
  });

  it('prices a two-piece chromoly 1000HP shaft including center joint and PU support', () => {
    const r = priceShaft(twoPiece);
    expect(r.totalEur).toBeCloseTo(1694.84, 2);
    expect(r.lines.some((l) => /center support/i.test(l.label))).toBe(true);
  });

  it('always lists dynamic balancing as an included line', () => {
    const r = priceShaft(onePiece);
    const bal = r.lines.find((l) => /balancing/i.test(l.label));
    expect(bal?.eur).toBe(0);
  });

  it('never returns NaN for any enum combination', () => {
    const mats = ['steel', 'chromoly', 'aluminium', 'carbon'] as const;
    const ods = [63.5, 76.2, 89, 101.6] as const;
    const walls = [1.65, 2.1, 3.0] as const;
    const joints = ['ujoint_1310', 'ujoint_1350', 'ujoint_1410', 'cv', 'flex_disc'] as const;
    const powers = [500, 750, 1000, 1500] as const;
    for (const construction of ['one_piece', 'two_piece'] as const)
      for (const material of mats)
        for (const odMm of ods)
          for (const wallMm of walls)
            for (const j of joints)
              for (const powerHp of powers) {
                const cfg: ShaftConfig = {
                  ...onePiece,
                  construction,
                  material,
                  odMm,
                  wallMm,
                  frontJoint: j,
                  rearJoint: j,
                  powerHp,
                  centerSupport: construction === 'two_piece' ? 'jxb' : undefined,
                };
                const r = priceShaft(cfg);
                expect(Number.isFinite(r.totalEur)).toBe(true);
                expect(Number.isFinite(criticalSpeedRpm(cfg))).toBe(true);
              }
  });

  it('uses rules passed in instead of defaults', () => {
    const rules = { ...DEFAULT_PRICING, base: { one_piece: 1000, two_piece: 380 } };
    expect(priceShaft(onePiece, rules).totalEur).toBeCloseTo(697.1 + 780, 2);
  });
});

describe('criticalSpeedRpm', () => {
  it('matches the standard formula for 3in x 2.1mm steel at 1400mm', () => {
    const n = criticalSpeedRpm(onePiece);
    expect(n).toBeGreaterThan(6392 * 0.99);
    expect(n).toBeLessThan(6392 * 1.01);
  });

  it('two-piece uses 55% of total length as the governing span', () => {
    const single = criticalSpeedRpm({ ...twoPiece, construction: 'one_piece', lengthMm: 1700 * 0.55 });
    expect(criticalSpeedRpm(twoPiece)).toBeCloseTo(single, 0);
  });
});

describe('validateShaft', () => {
  it('rejects aluminium in 63.5mm', () => {
    const issues = validateShaft({ ...onePiece, material: 'aluminium', odMm: 63.5 });
    expect(issues).toContainEqual(expect.objectContaining({ level: 'error', code: 'od_not_allowed' }));
  });

  it('requires a center support on two-piece shafts', () => {
    const issues = validateShaft({ ...twoPiece, centerSupport: undefined });
    expect(issues).toContainEqual(expect.objectContaining({ level: 'error', code: 'support_required' }));
  });

  it('rejects 1.65mm wall at 1000HP+', () => {
    const issues = validateShaft({ ...twoPiece, wallMm: 1.65 });
    expect(issues).toContainEqual(expect.objectContaining({ level: 'error', code: 'wall_too_thin' }));
  });

  it('warns when power exceeds the material/OD rating', () => {
    const issues = validateShaft({ ...onePiece, powerHp: 1000 });
    expect(issues).toContainEqual(expect.objectContaining({ level: 'warn', code: 'power_exceeds_rating' }));
  });

  it('warns when critical speed is below 1.15 x max RPM', () => {
    const issues = validateShaft({ ...onePiece, maxRpm: 7000 });
    expect(issues).toContainEqual(expect.objectContaining({ level: 'warn', code: 'critical_speed' }));
  });

  it('returns no issues for a sound configuration', () => {
    expect(validateShaft({ ...twoPiece })).toEqual([]);
  });
});

describe('shaftConfigSchema', () => {
  it('rejects a 5000mm length', () => {
    expect(shaftConfigSchema.safeParse({ ...onePiece, lengthMm: 5000 }).success).toBe(false);
  });
  it('rejects an unknown OD', () => {
    expect(shaftConfigSchema.safeParse({ ...onePiece, odMm: 80 }).success).toBe(false);
  });
  it('accepts a valid config', () => {
    expect(shaftConfigSchema.safeParse(onePiece).success).toBe(true);
  });
});
