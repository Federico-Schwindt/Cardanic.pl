import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render } from '@testing-library/preact';
import { useState } from 'preact/hooks';
import { normalizeShaft, splitFits, validateShaft, type ShaftConfig } from '@cardanic/shared';
import { DraftContext, NumberInput, newDraftRegistry, type DraftRegistry } from '../src/components/configurator/controls.tsx';
import { fixesFor } from '../src/components/configurator/fixes.ts';
import { DEFAULT_CFG, PRESETS, applyChange, canonical, decodeConfig, encodeConfig, presetForVehicle, withPreset } from '../src/components/configurator/state.ts';

afterEach(cleanup);

function Harness({ reg, onCommit }: { reg: DraftRegistry; onCommit: (v: number | undefined) => void }) {
  const [v, setV] = useState<number | undefined>(1350);
  return (
    <DraftContext.Provider value={reg}>
      <NumberInput
        label="Overall length value"
        value={v}
        min={300}
        max={2200}
        unit="mm"
        onCommit={(x) => {
          setV(x);
          onCommit(x);
        }}
      />
    </DraftContext.Provider>
  );
}

describe('bug 1: invalid number drafts block navigation', () => {
  it('keeps an out-of-range draft, never commits it, shows the range and registers a blocker', () => {
    const reg: DraftRegistry = newDraftRegistry();
    const commits: (number | undefined)[] = [];
    const { getByLabelText, getByRole } = render(<Harness reg={reg} onCommit={(x) => commits.push(x)} />);
    const input = getByLabelText('Overall length value') as HTMLInputElement;
    fireEvent.input(input, { target: { value: '2700' } });
    fireEvent.blur(input);
    expect(input.value).toBe('2700');
    expect(commits).toEqual([]);
    expect(reg.entries.size).toBe(1);
    expect(reg.entries.values().next().value!.label).toBe('Overall length');
    expect(getByRole('alert').textContent).toBe('Enter 300 to 2200 mm');
    expect(input.getAttribute('aria-invalid')).toBe('true');
    // the configurator calls focus() on the first blocker instead of navigating
    reg.entries.values().next().value!.focus();
    expect(document.activeElement).toBe(input);
  });

  it('clears the blocker once the draft is corrected and commits the exact millimetres', () => {
    const reg: DraftRegistry = newDraftRegistry();
    const commits: (number | undefined)[] = [];
    const { getByLabelText, queryByRole } = render(<Harness reg={reg} onCommit={(x) => commits.push(x)} />);
    const input = getByLabelText('Overall length value') as HTMLInputElement;
    fireEvent.input(input, { target: { value: '2700' } });
    fireEvent.blur(input);
    fireEvent.input(input, { target: { value: '1412' } });
    fireEvent.blur(input);
    expect(reg.entries.size).toBe(0);
    // live value while typing, then the finished entry on blur
    expect(commits).toEqual([1412, 1412]);
    expect(queryByRole('alert')).toBeNull();
  });

  it('keeps an emptied required field empty and blocking instead of silently restoring it', () => {
    const reg: DraftRegistry = newDraftRegistry();
    const commits: (number | undefined)[] = [];
    const { getByLabelText, getByRole } = render(<Harness reg={reg} onCommit={(x) => commits.push(x)} />);
    const input = getByLabelText('Overall length value') as HTMLInputElement;
    fireEvent.input(input, { target: { value: '' } });
    fireEvent.blur(input);
    expect(input.value).toBe('');
    expect(reg.entries.size).toBe(1);
    expect(getByRole('alert').textContent).toBe('Enter 300 to 2200 mm');
    expect(commits).toEqual([]);
  });

  it('marks live values as previews and only the finished entry as final', () => {
    const calls: [number | undefined, boolean | undefined][] = [];
    const { getByLabelText } = render(<NumberInput label="Overall length value" value={1350} min={300} max={2600} onCommit={(v, final) => calls.push([v, final])} />);
    const input = getByLabelText('Overall length value') as HTMLInputElement;
    input.focus();
    for (const d of ['1', '16', '161', '1612', '16120']) fireEvent.input(input, { target: { value: d } });
    expect(calls).toEqual([[1612, false]]); // 16120 is out of range: never committed, and 1612 was only a preview
    fireEvent.input(input, { target: { value: '1612' } });
    fireEvent.blur(input);
    expect(calls.at(-1)).toEqual([1612, true]);
  });

  it('drops its blocker when it unmounts', async () => {
    const reg: DraftRegistry = newDraftRegistry();
    const r = render(<Harness reg={reg} onCommit={() => {}} />);
    fireEvent.input(r.getByLabelText('Overall length value'), { target: { value: 'abc' } });
    expect(reg.entries.size).toBe(1);
    const entry = reg.entries.values().next().value!;
    r.unmount();
    expect(entry.alive()).toBe(false);
    await new Promise((res) => setTimeout(res, 20));
    expect(reg.entries.size).toBe(0);
  });
});

describe('typing decimals', () => {
  it('does not reformat the draft mid-typing, so 0.85 stays 0.85', () => {
    const commits: (number | undefined)[] = [];
    function Ratio() {
      const [v, setV] = useState<number | undefined>(1);
      return (
        <NumberInput
          label="Gear ratio value"
          value={v}
          min={0.5}
          max={1.6}
          decimals={2}
          onCommit={(x) => {
            setV(x);
            commits.push(x);
          }}
        />
      );
    }
    const { getByLabelText } = render(<Ratio />);
    const input = getByLabelText('Gear ratio value') as HTMLInputElement;
    input.focus();
    for (const draft of ['0', '0.', '0.8', '0.85']) fireEvent.input(input, { target: { value: draft } });
    expect(input.value).toBe('0.85');
    fireEvent.blur(input);
    expect(commits.at(-1)).toBe(0.85);
    expect(input.value).toBe('0.85');
  });
});

const codes = (c: ShaftConfig) => validateShaft(c).map((i) => i.code);

describe('quick fixes resolve their issue', () => {
  const cases: [string, ShaftConfig][] = [
    ['section_too_short', { ...DEFAULT_CFG, construction: 'two_piece', lengthMm: 1700, frontSectionMm: 1500, centerSupport: 'cardanic_pu' }],
    ['section_too_short', { ...DEFAULT_CFG, construction: 'two_piece', lengthMm: 450, centerSupport: 'cardanic_pu' }],
    ['three_piece_length', { ...DEFAULT_CFG, construction: 'three_piece', lengthMm: 1500, centerSupport: 'cardanic_pu' }],
    ['oem_support2_power', { ...DEFAULT_CFG, construction: 'three_piece', lengthMm: 2000, powerHp: 1000, centerSupport: 'jxb', centerSupport2: 'oem_rubber' }],
    ['oem_support_power', { ...DEFAULT_CFG, construction: 'two_piece', lengthMm: 1600, powerHp: 1000, centerSupport: 'oem_rubber' }],
    ['joint_rating', { ...DEFAULT_CFG, powerHp: 1500 }],
    ['critical_speed', { ...DEFAULT_CFG, lengthMm: 1800, maxRpm: 7500 }],
    ['cv_end_needs_cv', { ...DEFAULT_CFG, frontEnd: 'cv_flange' }],
    ['od_not_allowed', { ...DEFAULT_CFG, material: 'aluminium', odMm: 63.5 }],
    ['high_speed_balancing', { ...DEFAULT_CFG, maxRpm: 8200 }],
  ];
  for (const [code, cfg] of cases) {
    it(`${code} on ${cfg.construction} ${cfg.lengthMm} mm`, () => {
      expect(codes(cfg)).toContain(code);
      const fixes = fixesFor(code, cfg);
      expect(fixes.length).toBeGreaterThan(0);
      for (const f of fixes) expect(codes(applyChange(cfg, f.patch))).not.toContain(code);
    });
  }

  it('offers a length change when no split fits', () => {
    const cfg: ShaftConfig = { ...DEFAULT_CFG, construction: 'two_piece', lengthMm: 450, centerSupport: 'cardanic_pu' };
    expect(splitFits('two_piece', 450)).toBe(false);
    expect(fixesFor('section_too_short', cfg).map((f) => f.label)).toContain('Set length to 500 mm');
  });

  it('fixes the flagged second carrier only', () => {
    const cfg: ShaftConfig = { ...DEFAULT_CFG, construction: 'three_piece', lengthMm: 2000, powerHp: 1000, centerSupport: 'jxb', centerSupport2: 'oem_rubber' };
    const after = applyChange(cfg, fixesFor('oem_support2_power', cfg)[0].patch);
    expect(after.centerSupport).toBe('jxb');
    expect(after.centerSupport2).toBe('cardanic_pu95');
  });
});

describe('state helpers', () => {
  it('presets keep the measured length and touched targets', () => {
    const mine = applyChange(DEFAULT_CFG, { lengthMm: 1612, powerHp: 1000 });
    const next = withPreset(mine, PRESETS['custom-two-piece-driveshaft'].cfg, new Set(['lengthMm', 'powerHp']));
    expect(next.lengthMm).toBe(1612);
    expect(next.powerHp).toBe(1000);
    expect(next.construction).toBe('two_piece');
  });

  it('switching to carbon sets the one carbon finish and restores satin black when leaving', () => {
    const carbon = applyChange({ ...DEFAULT_CFG, finish: 'gloss_black' }, { material: 'carbon' });
    expect(carbon.finish).toBe('carbon_clear');
    expect(normalizeShaft(carbon).wallMm).toBe(3);
    expect(applyChange(carbon, { material: 'steel' }).finish).toBe('satin_black');
  });

  it('canonical carbon configs share one share link', () => {
    const a = canonical({ ...DEFAULT_CFG, material: 'carbon', wallMm: 2.1, finish: 'raw_clear' });
    const b = canonical({ ...DEFAULT_CFG, material: 'carbon', wallMm: 3.0, finish: 'carbon_clear' });
    expect(encodeConfig(a)).toBe(encodeConfig(b));
  });

  it('old share links still decode', () => {
    const old = encodeConfig({ ...DEFAULT_CFG, construction: 'two_piece', lengthMm: 1700, centerSupport: 'cardanic_pu', finish: 'raw_clear', material: 'carbon' });
    expect(decodeConfig(old)?.construction).toBe('two_piece');
  });

  it('starts an RWD car from a generic build, not the xDrive catalog shaft', () => {
    const products = [{ slug: 'bmw-m3-g80-m4-g82-xdrive-two-piece', name: 'BMW M3 G80 / M4 G82 xDrive two-piece driveshaft', pieces: 2, oe: [], fit: ['bmw-m3-g80'] }];
    const drives = ['RWD', 'xDrive'];
    expect(presetForVehicle('bmw-m3-g80', products, { drive: 'RWD', drives })).toEqual({ key: 'custom-two-piece-driveshaft', otherDrive: 'xDrive' });
    expect(presetForVehicle('bmw-m3-g80', products, { drive: 'xDrive', drives }).key).toBe('bmw-g8x-xdrive-driveshaft');
    expect(presetForVehicle('bmw-m240i-g42', [{ ...products[0], slug: 'm240i', name: 'BMW M240i G42 xDrive two-piece driveshaft', fit: ['bmw-m240i-g42'] }]).key).toBe('custom-two-piece-driveshaft');
  });

  it('choosing three-piece never changes the measured length', () => {
    expect(applyChange(DEFAULT_CFG, { construction: 'three_piece' }).lengthMm).toBe(DEFAULT_CFG.lengthMm);
  });
});
