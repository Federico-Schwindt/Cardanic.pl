import { describe, expect, it } from 'vitest';
import {
  priceShaft,
  criticalSpeedRpm,
  validateShaft,
  normalizeShaft,
  sectionLengthsMm,
  suggestSplit,
  governingSpanMm,
  shaftRpm,
  systemRatingHp,
  ratedTorqueNm,
  leadTimeDays,
  jointRatingHp,
  ratedHp,
  shaftConfigSchema,
  DEFAULT_PRICING,
  JOINTS,
  ENDS,
  SUPPORTS,
  SLIPS,
  FINISHES,
  EXTRAS,
  ODS,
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

const threePiece: ShaftConfig = {
  ...twoPiece,
  construction: 'three_piece',
  lengthMm: 2000,
  centerSupport: 'cardanic_pu95',
};

const codes = (cfg: ShaftConfig) => validateShaft(cfg).map((i) => `${i.level}:${i.code}`);

describe('normalizeShaft', () => {
  it('fills every new option with a default without touching existing fields', () => {
    const n = normalizeShaft(onePiece);
    expect(n.position).toBe('rear');
    expect(n.centerJoint).toBe('ujoint_1350');
    expect(n.slip).toBe('slip_yoke');
    expect(n.slipTravelMm).toBeGreaterThan(0);
    expect(n.finish).toBe('satin_black');
    expect(n.accentSupports).toBe(false);
    expect(n.balancing).toBe('standard');
    expect(n.useCase).toBe('street');
    expect(n.extras).toEqual([]);
    expect(n.topGearRatio).toBe(1);
    expect(n.frontFitting.flange).toBe('round_4');
    expect(n.rearFitting.splines).toBeGreaterThan(0);
    expect(n.lengthMm).toBe(1400);
  });

  it('defaults slip to none when no end is a slip yoke', () => {
    const n = normalizeShaft({ ...onePiece, rearEnd: 'flange' });
    expect(n.slip).toBe('none');
    expect(n.slipTravelMm).toBe(0);
  });

  it('defaults carbon tubes to the carbon clear finish', () => {
    expect(normalizeShaft({ ...onePiece, material: 'carbon', odMm: 89 }).finish).toBe('carbon_clear');
  });

  it('defaults a flex disc end to the 3-arm flex flange', () => {
    expect(normalizeShaft({ ...onePiece, frontJoint: 'flex_disc' }).frontFitting.flange).toBe('flex_3arm');
  });

  it('copies support 1 into support 2 on three-piece shafts', () => {
    expect(normalizeShaft(threePiece).centerSupport2).toBe('cardanic_pu95');
  });

  it('dedupes extras', () => {
    expect(normalizeShaft({ ...onePiece, extras: ['hardware_kit', 'hardware_kit'] }).extras).toEqual(['hardware_kit']);
  });
});

describe('sections and split points', () => {
  it('one-piece is a single section', () => {
    expect(sectionLengthsMm(onePiece)).toEqual([1400]);
  });

  it('two-piece defaults to a 55/45 split and honours an explicit front section', () => {
    expect(sectionLengthsMm(twoPiece)).toEqual([935, 765]);
    expect(sectionLengthsMm({ ...twoPiece, frontSectionMm: 800 })).toEqual([800, 900]);
  });

  it('three-piece has three sections that add up to the overall length', () => {
    const s = sectionLengthsMm(threePiece);
    expect(s).toHaveLength(3);
    expect(s.reduce((a, b) => a + b, 0)).toBeCloseTo(2000, 6);
    const e = sectionLengthsMm({ ...threePiece, frontSectionMm: 700, midSectionMm: 650 });
    expect(e).toEqual([700, 650, 650]);
  });

  it('suggests split points rounded to 5 mm', () => {
    expect(suggestSplit('one_piece', 1400)).toEqual({});
    const two = suggestSplit('two_piece', 1703);
    expect(two.frontSectionMm! % 5).toBe(0);
    const three = suggestSplit('three_piece', 2000);
    expect(three.frontSectionMm! + three.midSectionMm!).toBeLessThan(2000);
  });

  it('critical speed uses the longest section', () => {
    expect(governingSpanMm({ ...twoPiece, frontSectionMm: 600 })).toBe(1100);
    const shortFront = criticalSpeedRpm({ ...twoPiece, frontSectionMm: 600 });
    const single = criticalSpeedRpm({ ...twoPiece, construction: 'one_piece', lengthMm: 1100 });
    expect(shortFront).toBeCloseTo(single, 3);
  });

  it('three-piece raises critical speed versus two-piece of the same length', () => {
    expect(criticalSpeedRpm(threePiece)).toBeGreaterThan(criticalSpeedRpm({ ...threePiece, construction: 'two_piece' }));
  });
});

describe('extended pricing', () => {
  it('keeps the legacy totals exactly', () => {
    expect(priceShaft(onePiece).totalEur).toBeCloseTo(697.1, 2);
    expect(priceShaft(twoPiece).totalEur).toBeCloseTo(1694.84, 2);
  });

  it('three-piece adds a section base, a second center joint and a second support', () => {
    const two = priceShaft({ ...threePiece, construction: 'two_piece' }).totalEur;
    const three = priceShaft(threePiece).totalEur;
    const extra = DEFAULT_PRICING.base.three_piece - DEFAULT_PRICING.base.two_piece + DEFAULT_PRICING.joints.ujoint_1410 + DEFAULT_PRICING.supports.cardanic_pu95;
    expect(three).toBeCloseTo(two + extra, 2);
    expect(priceShaft(threePiece).lines.filter((l) => /center support/i.test(l.label))).toHaveLength(2);
  });

  it('prices realistic bands', () => {
    const steel = priceShaft({ ...onePiece, powerHp: 750 }).totalEur;
    expect(steel).toBeGreaterThan(550);
    expect(steel).toBeLessThan(900);
    const carbon = priceShaft({ ...onePiece, material: 'carbon', odMm: 89, frontJoint: 'cv', rearJoint: 'cv', frontEnd: 'cv_flange', rearEnd: 'cv_flange', powerHp: 1000 }).totalEur;
    expect(carbon).toBeGreaterThan(1600);
    expect(carbon).toBeLessThan(2600);
    const three = priceShaft(threePiece).totalEur;
    expect(three).toBeGreaterThan(1800);
    expect(three).toBeLessThan(3200);
  });

  it('adds finish, balancing, slip and accent surcharges', () => {
    const base = priceShaft(twoPiece).totalEur;
    const r = priceShaft({
      ...twoPiece,
      rearEnd: 'flange',
      finish: 'gloss_black',
      balancing: 'high_speed',
      slip: 'in_tube_slip',
      slipTravelMm: 60,
      accentSupports: true,
    });
    const p = DEFAULT_PRICING;
    const expected =
      base - p.ends.slip_yoke + p.ends.flange + p.finish.gloss_black + p.balancing.high_speed + p.slip.in_tube_slip + p.options.slip_long_travel + p.options.accent_supports;
    expect(r.totalEur).toBeCloseTo(expected, 2);
    expect(r.lines.find((l) => /balancing/i.test(l.label))?.eur).toBe(p.balancing.high_speed);
  });

  it('adds flange type surcharges to the end line', () => {
    const r = priceShaft({ ...onePiece, frontFitting: { flange: 'lobed_4arm' } });
    expect(r.totalEur).toBeCloseTo(697.1 + DEFAULT_PRICING.flanges.lobed_4arm, 2);
  });

  it('lists extras including a negative exchange core credit', () => {
    const r = priceShaft({ ...onePiece, extras: ['hardware_kit', 'exchange_core', 'express'] });
    const core = r.lines.find((l) => /core/i.test(l.label));
    expect(core?.eur).toBeLessThan(0);
    expect(r.totalEur).toBeCloseTo(697.1 + DEFAULT_PRICING.extras.hardware_kit + DEFAULT_PRICING.extras.exchange_core + DEFAULT_PRICING.extras.express, 2);
  });

  it('does not charge the orange accent on a one-piece shaft', () => {
    expect(priceShaft({ ...onePiece, accentSupports: true }).totalEur).toBeCloseTo(697.1, 2);
  });

  it('falls back to default rules for groups missing from stored pricing', () => {
    const legacy = {
      base: { one_piece: 220, two_piece: 380 },
      tubePerMeter: DEFAULT_PRICING.tubePerMeter,
      odMultiplier: { '63.5': 1.0, '76.2': 1.15, '89': 1.3, '101.6': 1.5 },
      wallMultiplier: DEFAULT_PRICING.wallMultiplier,
      joints: { ujoint_1310: 45, ujoint_1350: 65, ujoint_1410: 95, cv: 180, flex_disc: 120 },
      ends: { flange: 60, slip_yoke: 110, weld_yoke: 40 },
      supports: { oem_rubber: 60, cardanic_pu: 149, jxb: 289 },
      power: { '500': 0, '750': 120, '1000': 260, '1500': 480 },
    };
    const r = priceShaft({ ...threePiece, odMm: 114.3, frontJoint: 'ujoint_1480', finish: 'gloss_black', extras: ['express'] }, legacy);
    expect(Number.isFinite(r.totalEur)).toBe(true);
    expect(r.totalEur).toBeGreaterThan(2000);
  });

  it('never returns NaN across the extended option space', () => {
    for (const construction of ['one_piece', 'two_piece', 'three_piece'] as const)
      for (const odMm of ODS)
        for (const j of JOINTS)
          for (const end of ENDS)
            for (const slip of SLIPS)
              for (const finish of FINISHES) {
                const cfg: ShaftConfig = {
                  ...onePiece,
                  construction,
                  lengthMm: 2000,
                  odMm,
                  frontJoint: j,
                  centerJoint: j,
                  rearJoint: j,
                  frontEnd: end,
                  rearEnd: end,
                  slip,
                  finish,
                  centerSupport: construction === 'one_piece' ? undefined : SUPPORTS[odMm % 4 | 0],
                  extras: [...EXTRAS],
                };
                const r = priceShaft(cfg);
                expect(Number.isFinite(r.totalEur)).toBe(true);
                expect(Number.isFinite(criticalSpeedRpm(cfg))).toBe(true);
              }
  });
});

describe('ratings', () => {
  it('offers 114.3 mm for steel, chromoly and aluminium but not carbon', () => {
    expect(ratedHp('steel', 114.3)).toBeGreaterThan(0);
    expect(ratedHp('chromoly', 114.3)).toBeGreaterThan(0);
    expect(ratedHp('aluminium', 114.3)).toBeGreaterThan(0);
    expect(ratedHp('carbon', 114.3)).toBeUndefined();
  });

  it('rates joint series in ascending order', () => {
    expect(jointRatingHp('ujoint_1310')).toBeLessThan(jointRatingHp('ujoint_1330'));
    expect(jointRatingHp('ujoint_1330')).toBeLessThan(jointRatingHp('ujoint_1350'));
    expect(jointRatingHp('ujoint_1350')).toBeLessThan(jointRatingHp('ujoint_1410'));
    expect(jointRatingHp('ujoint_1410')).toBeLessThan(jointRatingHp('ujoint_1480'));
  });

  it('system rating is the weakest link of tube and joints', () => {
    expect(systemRatingHp(twoPiece)).toBe(Math.min(ratedHp('chromoly', 89)!, jointRatingHp('ujoint_1410')));
    expect(systemRatingHp({ ...twoPiece, frontJoint: 'ujoint_1310' })).toBe(jointRatingHp('ujoint_1310'));
    expect(ratedTorqueNm(twoPiece)).toBeGreaterThan(systemRatingHp(twoPiece));
  });

  it('shaft rpm divides engine rpm by the top gear ratio', () => {
    expect(shaftRpm(onePiece)).toBe(7000);
    expect(shaftRpm({ ...onePiece, topGearRatio: 0.8 })).toBe(8750);
  });
});

describe('extended validation', () => {
  it('keeps the sound legacy configuration clean', () => {
    expect(validateShaft(twoPiece)).toEqual([]);
  });

  it('carbon only with flex disc, CV or 1350+ U-joints', () => {
    const carbon: ShaftConfig = { ...twoPiece, material: 'carbon', odMm: 89 };
    expect(codes({ ...carbon, frontJoint: 'ujoint_1310' })).toContain('error:carbon_joint');
    expect(codes({ ...carbon, centerJoint: 'ujoint_1330' })).toContain('error:carbon_joint');
    expect(codes(carbon)).not.toContain('error:carbon_joint');
    expect(codes({ ...carbon, frontJoint: 'cv', frontEnd: 'cv_flange' })).not.toContain('error:carbon_joint');
  });

  it('carbon cannot take weld yokes', () => {
    expect(codes({ ...twoPiece, material: 'carbon', odMm: 89, frontEnd: 'weld_yoke' })).toContain('error:carbon_weld_yoke');
  });

  it('double cardan cannot be combined with a flex disc', () => {
    expect(codes({ ...twoPiece, frontJoint: 'flex_disc', rearJoint: 'double_cardan', rearEnd: 'flange', slip: 'in_tube_slip' })).toContain('error:double_cardan_flex');
  });

  it('slip travel needs a slip option', () => {
    expect(codes({ ...twoPiece, rearEnd: 'flange', slip: 'none', slipTravelMm: 20 })).toContain('error:slip_travel_needs_slip');
    expect(codes({ ...twoPiece, rearEnd: 'flange', slip: 'none', slipTravelMm: 0 })).not.toContain('error:slip_travel_needs_slip');
  });

  it('slip yoke slip needs a slip yoke end, CV plunge needs a CV joint', () => {
    expect(codes({ ...twoPiece, rearEnd: 'flange', slip: 'slip_yoke' })).toContain('error:slip_yoke_end_required');
    expect(codes({ ...twoPiece, rearEnd: 'flange', slip: 'cv_plunge' })).toContain('error:cv_plunge_needs_cv');
  });

  it('three-piece needs at least 1800 mm', () => {
    expect(codes({ ...threePiece, lengthMm: 1700 })).toContain('error:three_piece_length');
    expect(codes(threePiece)).not.toContain('error:three_piece_length');
  });

  it('three-piece accepts up to 2600 mm, others stop at 2200 mm', () => {
    expect(codes({ ...threePiece, lengthMm: 2500 })).not.toContain('error:length_range');
    expect(codes({ ...twoPiece, lengthMm: 2500 })).toContain('error:length_range');
    expect(shaftConfigSchema.safeParse({ ...threePiece, lengthMm: 2500 }).success).toBe(true);
  });

  it('rejects sections shorter than 250 mm', () => {
    expect(codes({ ...twoPiece, frontSectionMm: 1500 })).toContain('error:section_too_short');
  });

  it('CV bolt pattern end needs a CV joint, CV joint cannot use a slip or weld yoke', () => {
    expect(codes({ ...twoPiece, frontEnd: 'cv_flange' })).toContain('error:cv_end_needs_cv');
    expect(codes({ ...twoPiece, rearJoint: 'cv', rearEnd: 'slip_yoke' })).toContain('error:cv_joint_end');
  });

  it('flex disc needs a flange end', () => {
    expect(codes({ ...twoPiece, frontJoint: 'flex_disc', frontEnd: 'weld_yoke' })).toContain('error:flex_disc_end');
  });

  it('carbon clear finish is carbon only', () => {
    expect(codes({ ...twoPiece, finish: 'carbon_clear' })).toContain('error:finish_carbon_only');
  });

  it('three-piece needs a center support', () => {
    expect(codes({ ...threePiece, centerSupport: undefined })).toContain('error:support_required');
  });

  it('recommends high-speed balancing above 7500 shaft rpm', () => {
    expect(codes({ ...twoPiece, maxRpm: 8000 })).toContain('warn:high_speed_balancing');
    expect(codes({ ...twoPiece, maxRpm: 8000, balancing: 'high_speed' })).not.toContain('warn:high_speed_balancing');
    expect(codes({ ...twoPiece, maxRpm: 7000, topGearRatio: 0.8 })).toContain('warn:high_speed_balancing');
  });

  it('warns when a joint is rated below the power target', () => {
    expect(codes({ ...twoPiece, frontJoint: 'ujoint_1310' })).toContain('warn:joint_rating');
  });

  it('warns when the torque target exceeds the rating', () => {
    expect(codes({ ...twoPiece, torqueNm: 4000 })).toContain('warn:torque_exceeds_rating');
    expect(codes({ ...twoPiece, torqueNm: 900 })).not.toContain('warn:torque_exceeds_rating');
  });

  it('suggests a safety loop for drag builds', () => {
    expect(codes({ ...twoPiece, useCase: 'drag' })).toContain('warn:drag_safety_loop');
    expect(codes({ ...twoPiece, useCase: 'drag', extras: ['safety_loop'] })).not.toContain('warn:drag_safety_loop');
  });

  it('critical speed check uses shaft rpm and the longest section', () => {
    expect(codes({ ...twoPiece, frontSectionMm: 300 })).toContain('warn:critical_speed');
  });
});

describe('leadTimeDays', () => {
  it('grows with complexity and shrinks with express build', () => {
    const one = leadTimeDays(onePiece);
    const three = leadTimeDays(threePiece);
    const carbon = leadTimeDays({ ...onePiece, material: 'carbon', odMm: 89 });
    expect(three.min).toBeGreaterThan(one.min);
    expect(carbon.min).toBeGreaterThan(one.min);
    expect(leadTimeDays({ ...threePiece, extras: ['express'] }).min).toBeLessThan(three.min);
    expect(one.max).toBeGreaterThanOrEqual(one.min);
  });
});

describe('extended schema', () => {
  it('accepts a fully specified config', () => {
    const full: ShaftConfig = {
      ...threePiece,
      position: 'rear',
      frontSectionMm: 700,
      midSectionMm: 650,
      slip: 'slip_yoke',
      slipTravelMm: 30,
      centerJoint: 'ujoint_1410',
      frontFitting: { flange: 'round_6' },
      rearFitting: { splines: 32, splineDiaMm: 35 },
      centerSupport2: 'jxb',
      finish: 'gloss_black',
      accentSupports: true,
      balancing: 'high_speed',
      torqueNm: 1400,
      topGearRatio: 1,
      useCase: 'track',
      extras: ['hardware_kit'],
      vehicleMake: 'BMW',
      vehicleModel: 'M3',
      vehicleYear: '2021',
    };
    expect(shaftConfigSchema.safeParse(full).success).toBe(true);
  });

  it('rejects slip travel above 80 mm and unknown extras', () => {
    expect(shaftConfigSchema.safeParse({ ...onePiece, slipTravelMm: 90 }).success).toBe(false);
    expect(shaftConfigSchema.safeParse({ ...onePiece, extras: ['rocket'] }).success).toBe(false);
  });

  it('still accepts the legacy shape', () => {
    expect(shaftConfigSchema.safeParse(onePiece).success).toBe(true);
    expect(shaftConfigSchema.safeParse(twoPiece).success).toBe(true);
  });
});
