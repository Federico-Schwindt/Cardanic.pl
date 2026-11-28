import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { CRITICAL_MARGIN, criticalSpeedRpm, normalizeShaft } from '@cardanic/shared';
import { LOOK, weldStyle } from '../src/components/configurator/look.ts';
import { balanceGeometry, balancePlates, heatReachMm, heatTint, rippleRepeat, weldBeadGeometry } from '../src/components/configurator/welds.ts';
import { spinRange } from '../src/components/configurator/SpinTest.tsx';
import { DEFAULT_CFG } from '../src/components/configurator/state.ts';

const MM = 0.001;
const R = 0.0445;
const radius = (p: THREE.BufferAttribute, i: number) => Math.hypot(p.getY(i), p.getZ(i));

describe('weld bead', () => {
  for (const [name, style] of Object.entries(LOOK.weld)) {
    it(`${name}: a closed ring that rises to its height and sinks under both surfaces at the toes`, () => {
      const segs = 96;
      const geo = weldBeadGeometry(R, style, 7, false, segs);
      const pos = geo.getAttribute('position') as THREE.BufferAttribute;
      const nor = geo.getAttribute('normal') as THREE.BufferAttribute;
      const uv = geo.getAttribute('uv') as THREE.BufferAttribute;
      const rows = pos.count / (segs + 1);
      let crown = 0;
      for (let i = 0; i < pos.count; i++) {
        expect(Number.isFinite(pos.getX(i) + pos.getY(i) + pos.getZ(i))).toBe(true);
        crown = Math.max(crown, radius(pos, i));
      }
      // crown within the wander of the style (the tie-in lump adds up to a third)
      expect(crown).toBeGreaterThan(R + style.height * MM * 0.8);
      expect(crown).toBeLessThan(R + style.height * MM * 1.6);
      for (let i = 0; i <= segs; i++) {
        // both toes of every section are under the tube surface: no gap shows
        expect(radius(pos, i * rows)).toBeLessThan(R);
        expect(radius(pos, i * rows + rows - 1)).toBeLessThan(R);
        // the middle of the bead faces outward
        const m = i * rows + (rows - 1) / 2;
        const out = (nor.getY(m) * pos.getY(m) + nor.getZ(m) * pos.getZ(m)) / radius(pos, m);
        expect(out).toBeGreaterThan(0.8);
      }
      // the ring closes on itself and the ripple texture tiles a whole number of times round it
      for (let j = 0; j < rows; j++) {
        const end = segs * rows + j;
        expect(pos.getX(end)).toBeCloseTo(pos.getX(j), 9);
        expect(pos.getY(end)).toBeCloseTo(pos.getY(j), 9);
        expect(nor.getY(end)).toBeCloseTo(nor.getY(j), 6);
      }
      expect(uv.getX(segs * rows)).toBe(rippleRepeat(R, style));
      expect(Number.isInteger(rippleRepeat(R, style))).toBe(true);
    });
  }

  it('a bare bead carries its heat colours, a painted one stays white', () => {
    const style = LOOK.weld.chromoly;
    const painted = weldBeadGeometry(R, style, 3, false, 48).getAttribute('color') as THREE.BufferAttribute;
    const bare = weldBeadGeometry(R, style, 3, true, 48).getAttribute('color') as THREE.BufferAttribute;
    let tinted = 0;
    for (let i = 0; i < painted.count; i++) {
      expect(painted.getX(i)).toBe(1);
      if (bare.getX(i) < 0.99 || bare.getZ(i) < 0.99) tinted++;
    }
    expect(tinted).toBeGreaterThan(bare.count * 0.8);
  });

  it('carbon tubes are bonded: no weld style', () => {
    expect(weldStyle('carbon')).toBeNull();
    expect(weldStyle('steel')).toBe(LOOK.weld.steel);
  });
});

describe('heat tint', () => {
  const c = new THREE.Color();
  it('colours the tube beside the weld and fades to the bare metal', () => {
    const style = LOOK.weld.chromoly;
    heatTint(style, 3, c);
    expect(c.b).toBeGreaterThan(c.r); // blue next to the bead
    heatTint(style, 10, c);
    expect(c.r).toBeGreaterThan(c.b); // straw further out
    heatTint(style, heatReachMm(style), c);
    expect([c.r, c.g, c.b]).toEqual([1, 1, 1]);
  });
  it('accepts a palette with a single stop', () => {
    const one = { ...LOOK.weld.steel, heat: [[8, 0xdcc58e]] as [number, number][] };
    heatTint(one, 2, c);
    expect(c.b).toBeLessThan(c.r);
    heatTint(one, 8, c);
    expect([c.r, c.g, c.b]).toEqual([1, 1, 1]);
  });
  it('leaves aluminium, carbon and painted tubes alone', () => {
    expect(heatReachMm(LOOK.weld.aluminium)).toBe(0);
    expect(heatReachMm(null)).toBe(0);
    heatTint(null, 2, c);
    expect([c.r, c.g, c.b]).toEqual([1, 1, 1]);
  });
});

describe('balance plates', () => {
  it('are the same for the same build and are placed from their own end of the tube', () => {
    const a = balancePlates(4242);
    expect(balancePlates(4242)).toEqual(a);
    expect(a.some((p) => p.end === 0) && a.some((p) => p.end === 1)).toBe(true);
    for (const p of a) {
      // inward from where the tube reaches its full diameter, and clear of that edge
      expect(p.end ? p.x : -p.x).toBeLessThan(0);
      expect(Math.abs(p.x) - p.len / 2).toBeGreaterThanOrEqual(LOOK.balance.insetMm * MM - 1e-9);
      // the two groups of a short tube do not meet: each stays in its half of the shortest run that carries plates
      expect(Math.abs(p.x) + p.len / 2).toBeLessThan((LOOK.balance.minRunMm * MM) / 2);
    }
    expect(balancePlates(4243)).not.toEqual(a);
  });
  it('sit on the tube and every face points the way its normals do', () => {
    const geo = balanceGeometry(R, balancePlates(99));
    const pos = geo.getAttribute('position') as THREE.BufferAttribute;
    const nor = geo.getAttribute('normal') as THREE.BufferAttribute;
    const idx = geo.getIndex()!;
    for (let i = 0; i < pos.count; i++) {
      expect(radius(pos, i)).toBeGreaterThan(R - 0.5 * MM);
      expect(radius(pos, i)).toBeLessThan(R + (LOOK.balance.thickMm + 0.1) * MM);
    }
    const [a, b, c, n, e1, e2] = [0, 1, 2, 3, 4, 5].map(() => new THREE.Vector3());
    for (let i = 0; i < idx.count; i += 3) {
      a.fromBufferAttribute(pos, idx.getX(i));
      b.fromBufferAttribute(pos, idx.getX(i + 1));
      c.fromBufferAttribute(pos, idx.getX(i + 2));
      n.fromBufferAttribute(nor, idx.getX(i));
      expect(e1.subVectors(b, a).cross(e2.subVectors(c, a)).dot(n)).toBeGreaterThanOrEqual(0);
    }
  });
});

describe('spin test range', () => {
  it('tops out just past the critical speed, between 4,000 and 12,000 rpm', () => {
    const n = normalizeShaft(DEFAULT_CFG);
    const r = spinRange(n);
    expect(r.max % 500).toBe(0);
    expect(r.max).toBeGreaterThanOrEqual(4000);
    expect(r.max).toBeLessThanOrEqual(12000);
    expect(Math.abs(r.critical - criticalSpeedRpm(n))).toBeLessThanOrEqual(5);
    if (r.critical * 1.12 <= 12000) expect(r.max).toBeGreaterThanOrEqual(r.critical * 1.12);
    // a short stiff shaft: the critical speed is off the scale and the range is capped
    const short = spinRange(normalizeShaft({ ...DEFAULT_CFG, lengthMm: 700 }));
    expect(short.critical).toBeGreaterThan(12000);
    expect(short.max).toBe(12000);
  });
  it('starts the whirl where the safety margin of the configurator begins', () => {
    expect(LOOK.spin.whirlFrom).toBeGreaterThanOrEqual(1 / CRITICAL_MARGIN);
  });
});
