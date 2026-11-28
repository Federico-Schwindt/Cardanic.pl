import { describe, expect, it } from 'vitest';
import {
  CARBON_LAYUP_WALL_MM,
  SECTION_MIN_MM,
  criticalSpeedRpm,
  minLengthForSplit,
  normalizeShaft,
  parseNumberDraft,
  priceShaft,
  rangeText,
  recommendConstruction,
  recommendHardware,
  recommendTube,
  recommendUJoint,
  sectionLengthsMm,
  splitFits,
  splitLimits,
  suggestSplit,
  validateShaft,
  type ShaftConfig,
} from '../src/index.ts';

const base: ShaftConfig = {
  construction: 'one_piece',
  lengthMm: 1350,
  material: 'steel',
  odMm: 89,
  wallMm: 2.1,
  frontJoint: 'ujoint_1350',
  rearJoint: 'ujoint_1350',
  frontEnd: 'flange',
  rearEnd: 'slip_yoke',
  powerHp: 750,
  maxRpm: 6800,
};

const codes = (cfg: ShaftConfig) => validateShaft(cfg).map((i) => `${i.level}:${i.code}`);

describe('bug 1: typed number drafts', () => {
  const length = { min: 300, max: 2200, unit: 'mm' };

  it('rejects out-of-range and non-numeric drafts with the allowed range', () => {
    expect(parseNumberDraft('2700', length)).toEqual({ kind: 'invalid', message: 'Enter 300 to 2200 mm' });
    expect(parseNumberDraft('12x', length).kind).toBe('invalid');
    expect(parseNumberDraft('1,350', length).kind).toBe('invalid');
    expect(parseNumberDraft('-5', length).kind).toBe('invalid');
  });

  it('accepts valid drafts, a decimal comma, and rounds to the step or decimals', () => {
    expect(parseNumberDraft(' 1412 ', length)).toEqual({ kind: 'ok', value: 1412 });
    expect(parseNumberDraft('1412', { ...length, step: 5 })).toEqual({ kind: 'ok', value: 1410 });
    expect(parseNumberDraft('35,25', { min: 15, max: 70, decimals: 1 })).toEqual({ kind: 'ok', value: 35.3 });
  });

  it('reports an empty draft separately so optional fields can clear', () => {
    expect(parseNumberDraft('   ', length)).toEqual({ kind: 'empty' });
  });

  it('formats the range without thousands separators', () => {
    expect(rangeText({ min: 0.5, max: 1.6, decimals: 2 })).toBe('Enter 0.5 to 1.6');
    expect(rangeText({ min: 3000, max: 12000, unit: 'rpm' })).toBe('Enter 3000 to 12000 rpm');
  });
});

describe('bug 4: carbon has one finish and one layup assumption', () => {
  const carbon: ShaftConfig = { ...base, material: 'carbon', odMm: 89 };

  it('resolves every finish on a carbon tube to the carbon clear coat', () => {
    for (const finish of ['satin_black', 'gloss_black', 'raw_clear', 'carbon_clear'] as const) {
      expect(normalizeShaft({ ...carbon, finish }).finish).toBe('carbon_clear');
    }
  });

  it('prices visually identical carbon choices the same', () => {
    const totals = (['satin_black', 'gloss_black', 'raw_clear', 'carbon_clear'] as const).map((finish) => priceShaft({ ...carbon, finish }).totalEur);
    expect(new Set(totals).size).toBe(1);
  });

  it('ignores the hidden wall for carbon in pricing and critical speed', () => {
    const walls = [1.65, 2.1, 3.0] as const;
    expect(new Set(walls.map((wallMm) => priceShaft({ ...carbon, wallMm }).totalEur)).size).toBe(1);
    expect(new Set(walls.map((wallMm) => Math.round(criticalSpeedRpm({ ...carbon, wallMm })))).size).toBe(1);
    expect(normalizeShaft({ ...carbon, wallMm: 2.1 }).wallMm).toBe(CARBON_LAYUP_WALL_MM);
  });

  it('still changes price and critical speed with wall on metal tubes', () => {
    expect(priceShaft({ ...base, wallMm: 3.0 }).totalEur).toBeGreaterThan(priceShaft(base).totalEur);
    expect(criticalSpeedRpm({ ...base, wallMm: 3.0 })).not.toBeCloseTo(criticalSpeedRpm(base), 0);
  });
});

describe('bug 5: one constrained, rounded split', () => {
  it('auto split of a 500 mm two-piece keeps both sections at the minimum', () => {
    const cfg: ShaftConfig = { ...base, construction: 'two_piece', lengthMm: 500, centerSupport: 'cardanic_pu' };
    expect(suggestSplit('two_piece', 500)).toEqual({ frontSectionMm: 250 });
    expect(sectionLengthsMm(cfg)).toEqual([250, 250]);
    expect(codes(cfg)).not.toContain('error:section_too_short');
  });

  it('auto split values are rounded to 5 mm and every section meets the minimum', () => {
    for (let L = 500; L <= 2200; L += 7) {
      const s = sectionLengthsMm({ construction: 'two_piece', lengthMm: L });
      expect(s[0] % 5).toBe(0);
      expect(Math.min(...s)).toBeGreaterThanOrEqual(SECTION_MIN_MM);
      expect(s[0] + s[1]).toBe(L);
    }
    for (let L = 1800; L <= 2600; L += 11) {
      const s = sectionLengthsMm({ construction: 'three_piece', lengthMm: L });
      expect(Math.min(...s)).toBeGreaterThanOrEqual(SECTION_MIN_MM);
      expect(s.reduce((a, b) => a + b, 0)).toBe(L);
    }
  });

  it('suggestSplit and the default sections agree', () => {
    const s = suggestSplit('three_piece', 2000);
    expect(sectionLengthsMm({ construction: 'three_piece', lengthMm: 2000 }).slice(0, 2)).toEqual([s.frontSectionMm, s.midSectionMm]);
  });

  it('keeps an explicit front section and fits the middle around it', () => {
    const s = sectionLengthsMm({ construction: 'three_piece', lengthMm: 1800, frontSectionMm: 1200 });
    expect(s[0]).toBe(1200);
    expect(Math.min(...s)).toBeGreaterThanOrEqual(SECTION_MIN_MM);
  });

  it('tells when no split fits so the UI can offer a length change', () => {
    expect(splitFits('two_piece', 480)).toBe(false);
    expect(minLengthForSplit('two_piece')).toBe(500);
    expect(codes({ ...base, construction: 'two_piece', lengthMm: 480, centerSupport: 'cardanic_pu' })).toContain('error:section_too_short');
    const msg = validateShaft({ ...base, construction: 'two_piece', lengthMm: 480, centerSupport: 'cardanic_pu' }).find((i) => i.code === 'section_too_short')?.message;
    expect(msg).toBe('Two sections of at least 250 mm need 500 mm overall.');
  });

  it('slider limits only allow valid splits', () => {
    const lim = splitLimits('three_piece', 1800, 700);
    expect(lim.front).toEqual({ min: 250, max: 1300 });
    expect(lim.mid).toEqual({ min: 250, max: 850 });
  });
});

describe('bug 6: every center carrier is validated', () => {
  const three: ShaftConfig = {
    ...base,
    construction: 'three_piece',
    lengthMm: 2000,
    material: 'chromoly',
    odMm: 89,
    wallMm: 3.0,
    frontJoint: 'ujoint_1410',
    rearJoint: 'ujoint_1410',
    powerHp: 1000,
    maxRpm: 7000,
    centerSupport: 'jxb',
  };

  it('flags an OEM rubber second carrier at 1000 HP', () => {
    expect(codes({ ...three, centerSupport2: 'oem_rubber' })).toContain('warn:oem_support2_power');
    expect(codes({ ...three, centerSupport2: 'oem_rubber' })).not.toContain('warn:oem_support_power');
  });

  it('flags the first carrier only when the second is strong', () => {
    const c = codes({ ...three, centerSupport: 'oem_rubber', centerSupport2: 'jxb' });
    expect(c).toContain('warn:oem_support_power');
    expect(c).not.toContain('warn:oem_support2_power');
  });

  it('reports one warning when the second carrier follows the first', () => {
    const c = codes({ ...three, centerSupport: 'oem_rubber' });
    expect(c.filter((x) => x.includes('oem_support'))).toEqual(['warn:oem_support_power']);
  });

  it('flags both carriers when both were chosen as OEM rubber separately', () => {
    const c = codes({ ...three, centerSupport: 'oem_rubber', centerSupport2: 'oem_rubber' });
    expect(c).toContain('warn:oem_support_power');
  });
});

describe('hardware recommendations', () => {
  it('leaves a sound build alone', () => {
    expect(recommendHardware(base)).toEqual({ patch: {}, changes: [] });
  });

  it('steps up under-rated U-joints and tubes for the power, keeping CV joints', () => {
    const r = recommendHardware({ ...base, powerHp: 1500 });
    expect(r.patch.frontJoint).toBe('ujoint_1410');
    expect(r.patch.rearJoint).toBe('ujoint_1410');
    expect(r.patch.odMm).toBe(101.6);
    const after = { ...base, powerHp: 1500 as const, ...r.patch };
    expect(codes(after).filter((c) => /rating|critical/.test(c))).toEqual([]);
    expect(recommendHardware({ ...base, frontJoint: 'cv', frontEnd: 'cv_flange', powerHp: 1000 }).patch.frontJoint).toBeUndefined();
  });

  it('uses 1350 or larger joints on carbon', () => {
    expect(recommendUJoint(500, 'carbon')).toBe('ujoint_1350');
    expect(recommendUJoint(500, 'steel')).toBe('ujoint_1310');
  });

  it('recommends the simplest construction that clears critical speed', () => {
    expect(recommendConstruction(base)).toBe('one_piece');
    expect(recommendConstruction({ ...base, lengthMm: 1900, maxRpm: 7500 })).not.toBe('one_piece');
    expect(recommendConstruction({ ...base, lengthMm: 450 })).toBe('one_piece');
  });

  it('finds a tube that clears critical speed when the current one does not', () => {
    const cfg: ShaftConfig = { ...base, lengthMm: 1700, maxRpm: 7000 };
    const t = recommendTube(cfg);
    expect(criticalSpeedRpm({ ...cfg, ...t })).toBeGreaterThan(criticalSpeedRpm(cfg));
  });

  it('upgrades a weak support and adds high-speed balancing when needed', () => {
    const two: ShaftConfig = { ...base, construction: 'two_piece', lengthMm: 1700, powerHp: 1000, centerSupport: 'oem_rubber', maxRpm: 8000 };
    const r = recommendHardware(two);
    expect(r.patch.centerSupport).toBe('cardanic_pu95');
    expect(r.patch.balancing).toBe('high_speed');
  });
});
