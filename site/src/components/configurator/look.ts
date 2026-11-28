/**
 * Look of the 3D driveshaft: the numbers and colours worth tuning live in this one file.
 *
 * Nothing here draws anything. welds.ts builds the weld beads, the heat tint and the balance weights from it and
 * scene.ts reads the spin settings. Change a value, save, and the configurator on /custom shows it.
 *
 * Units: lengths in millimetres, colours as 0xRRGGBB, speeds in shaft rpm.
 */
import type { NormalizedShaft } from '@cardanic/shared';

export type WeldStyle = {
  /** Bead width across the joint and crown height above the tube, mm. */
  width: number;
  height: number;
  /** Spacing of the ripples along the seam, mm. */
  pitch: number;
  /** Depth of the ripple relief, mm. */
  ripple: number;
  /** 0 = flat overlapping MIG ripples, 1 = separate TIG "dimes". */
  dime: number;
  /** How far the ripples sweep back at the toes of the bead (crescent shape), in ripples. */
  sweep: number;
  /** Unevenness of the bead: 0 = robot on a positioner, 1 = quick hand weld. */
  wander: number;
  /**
   * The bead when the tube is left bare (raw finish): its metal, and the tint its own heat leaves on the crown and at
   * the toes (multipliers of `color`, 0xffffff = none). Painted shafts paint the bead with the tube.
   */
  bare: { color: number; roughness: number; metalness: number; crown: number; toe: number };
  /**
   * Heat tint on a bare tube next to the bead: [distance from the bead toe in mm, colour], nearest first.
   * The tube returns to its own colour after the last stop. Empty = no tint (aluminium does not temper-colour).
   */
  heat: [number, number][];
  /** 0 = no tint, 1 = full colours. */
  heatStrength: number;
};

type Welded = Exclude<NormalizedShaft['material'], 'carbon'>;

export const LOOK = {
  /** One weld style per tube material. Carbon tubes are bonded: they keep a smooth collar instead of a bead. */
  weld: {
    // mild steel DOM tube: MIG on a positioner, even fine ripples
    steel: {
      width: 9.5,
      height: 1.3,
      pitch: 2.5,
      ripple: 0.26,
      dime: 0.15,
      sweep: 0.9,
      wander: 0.35,
      bare: { color: 0x8f9296, roughness: 0.5, metalness: 1, crown: 0xffffff, toe: 0xb3a999 },
      heat: [
        [0, 0x8d949c],
        [1.5, 0x6f8fb8],
        [4, 0x58609c],
        [6.5, 0x8a5f7c],
        [9, 0xb98a52],
        [12.5, 0xdcc58e],
        [17, 0xffffff],
      ],
      heatStrength: 0.62,
    },
    // chromoly 4130: TIG, tight stacked dimes, vivid temper colours
    chromoly: {
      width: 7.5,
      height: 1.15,
      pitch: 3.1,
      ripple: 0.3,
      dime: 0.85,
      sweep: 0.55,
      wander: 0.2,
      bare: { color: 0xa4a8ae, roughness: 0.3, metalness: 1, crown: 0xf2e3bd, toe: 0x8f97cf },
      heat: [
        [0, 0x9aa3ad],
        [1.2, 0x6a93c9],
        [3.5, 0x4f5fb0],
        [6, 0x8e5a8e],
        [8.5, 0xc48a4a],
        [11.5, 0xe6cd8a],
        [15, 0xffffff],
      ],
      heatStrength: 0.85,
    },
    // aluminium 6061: wide TIG dimes, bright, no temper colours
    aluminium: {
      width: 11,
      height: 1.9,
      pitch: 4.4,
      ripple: 0.42,
      dime: 1,
      sweep: 0.5,
      wander: 0.25,
      bare: { color: 0xcdd0d4, roughness: 0.36, metalness: 1, crown: 0xffffff, toe: 0xf0f0f0 },
      heat: [],
      heatStrength: 0,
    },
  } satisfies Record<Welded, WeldStyle>,

  /** Balance weights: small steel plates spot-welded to the tube on the balancing machine. */
  balance: {
    /** Plate sizes to pick from: [length along the tube, width round the tube], mm. */
    plates: [
      [22, 16],
      [30, 16],
      [38, 16],
    ] as [number, number][],
    thickMm: 2.2,
    /** Distance from the end of the tube's full diameter to the first plate, mm. */
    insetMm: 18,
    /** Shortest tube run that carries weights, mm. */
    minRunMm: 240,
    /** Bare plate (raw finish). Painted shafts paint the plates with the tube. */
    bare: { color: 0xb7babf, roughness: 0.4, metalness: 1 },
  },

  /** Spin test: the shaft itself turns at a chosen speed. */
  spin: {
    /** Picture speed, turns per second, at `fullRpm` and above (the picture is slowed so the eye can follow it). */
    maxTurns: 2.2,
    fullRpm: 9000,
    /** Shape of picture speed over rpm: 1 = proportional, below 1 = quick rise at low rpm. */
    curve: 0.55,
    /** Seconds to settle on a new speed. */
    rampSec: 1.4,
    /** Motion blur: none below `blurFrom` rpm, yokes and bolts are a full blur at `blurFull` rpm. */
    blurFrom: 450,
    blurFull: 3000,
    /** Frames blended at full blur: higher is smoother and takes longer to settle. */
    blurFrames: 20,
    /**
     * Whirl near the critical speed: the bow of each tube span starts at `whirlFrom` x its critical speed (0.88 is
     * where the configurator's 15% safety margin begins) and is capped at `whirlMaxMm`. Real deflections are far
     * smaller: the picture exaggerates them so they can be seen.
     */
    whirlFrom: 0.88,
    whirlMaxMm: 11,
    eccentricityMm: 0.45,
  },
};

/** Weld style of a build; null for bonded carbon tubes. */
export const weldStyle = (material: NormalizedShaft['material']): WeldStyle | null => (material === 'carbon' ? null : LOOK.weld[material]);
