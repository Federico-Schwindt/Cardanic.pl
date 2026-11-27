import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render } from '@testing-library/preact';

afterEach(cleanup);
import type { ShaftConfig } from '@cardanic/shared';
import { ShaftDrawing } from '../src/components/configurator/ShaftDrawing.tsx';

const base: ShaftConfig = {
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

describe('ShaftDrawing', () => {
  it('labels the overall length in millimetres', () => {
    const { getByTestId } = render(<ShaftDrawing cfg={base} />);
    expect(getByTestId('dim-length').textContent).toBe('1400 mm');
  });

  it('labels tube OD and wall', () => {
    const { getByTestId } = render(<ShaftDrawing cfg={{ ...base, odMm: 89, wallMm: 3.0 }} />);
    expect(getByTestId('dim-od').textContent).toContain('Ø89');
    expect(getByTestId('dim-od').textContent).toContain('3');
  });

  it('draws a center support only on two-piece shafts', () => {
    const one = render(<ShaftDrawing cfg={base} />);
    expect(one.queryByTestId('center-support')).toBeNull();
    one.unmount();
    const two = render(<ShaftDrawing cfg={{ ...base, construction: 'two_piece', centerSupport: 'cardanic_pu' }} />);
    expect(two.getByTestId('center-support')).toBeTruthy();
  });

  it('draws a longer tube for a longer shaft', () => {
    const short = render(<ShaftDrawing cfg={{ ...base, lengthMm: 600 }} />);
    const wShort = Number(short.getByTestId('tube').getAttribute('width'));
    short.unmount();
    const long = render(<ShaftDrawing cfg={{ ...base, lengthMm: 2000 }} />);
    const wLong = Number(long.getByTestId('tube').getAttribute('width'));
    expect(wLong).toBeGreaterThan(wShort);
  });
});
