import {
  LABELS,
  ODS,
  THREE_PIECE_MIN_MM,
  ratedHp,
  shaftConfigSchema,
  suggestSplit,
  sectionLengthsMm,
  SECTION_MIN_MM,
  normalizeShaft,
  fittingLabel,
  type EndType,
  type JointType,
  type ShaftConfig,
} from '@cardanic/shared';
import { configKey } from '../../stores/cart.ts';

export const DEFAULT_CFG: ShaftConfig = {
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
  position: 'rear',
  useCase: 'street',
};

export type Preset = { label: string; note: string; cfg: ShaftConfig };

/** Presets selectable from the Vehicle step and through ?from=<product slug>. Starting points, not fitment claims. */
export const PRESETS: Record<string, Preset> = {
  'custom-one-piece-driveshaft': { label: 'One-piece steel', note: 'Street, up to 750 HP', cfg: { ...DEFAULT_CFG } },
  'custom-two-piece-driveshaft': {
    label: 'Two-piece 1000HP',
    note: 'Chromoly, 1410 joints, PU support',
    cfg: {
      ...DEFAULT_CFG,
      construction: 'two_piece',
      lengthMm: 1700,
      material: 'chromoly',
      odMm: 89,
      wallMm: 3.0,
      frontJoint: 'ujoint_1410',
      centerJoint: 'ujoint_1410',
      rearJoint: 'ujoint_1410',
      centerSupport: 'cardanic_pu',
      powerHp: 1000,
      maxRpm: 7500,
      useCase: 'track',
    },
  },
  'aluminium-one-piece-driveshaft': {
    label: 'Aluminium one-piece',
    note: 'Light, 101.6 mm tube',
    cfg: { ...DEFAULT_CFG, material: 'aluminium', odMm: 101.6, wallMm: 3.0, powerHp: 750, lengthMm: 1450, maxRpm: 6800 },
  },
  'bmw-e36-one-piece-driveshaft': {
    label: 'BMW E36 one-piece',
    note: 'Flex disc front, in-tube slip',
    cfg: {
      ...DEFAULT_CFG,
      material: 'chromoly',
      odMm: 101.6,
      wallMm: 2.1,
      powerHp: 750,
      lengthMm: 1380,
      frontJoint: 'flex_disc',
      frontEnd: 'flange',
      frontFitting: { flange: 'flex_3arm' },
      rearJoint: 'ujoint_1350',
      rearEnd: 'flange',
      slip: 'in_tube_slip',
      slipTravelMm: 30,
      maxRpm: 7500,
      vehicleMake: 'BMW',
      vehicleModel: '3 Series (E36)',
      vehicle: 'BMW 3 Series (E36)',
    },
  },
  'bmw-g8x-xdrive-driveshaft': {
    label: 'BMW G8x xDrive',
    note: 'Carbon two-piece, CV both ends',
    cfg: {
      ...DEFAULT_CFG,
      construction: 'two_piece',
      lengthMm: 1500,
      material: 'carbon',
      odMm: 89,
      wallMm: 3.0,
      frontJoint: 'cv',
      frontEnd: 'cv_flange',
      centerJoint: 'ujoint_1410',
      rearJoint: 'cv',
      rearEnd: 'cv_flange',
      centerSupport: 'cardanic_pu95',
      slip: 'cv_plunge',
      slipTravelMm: 20,
      finish: 'carbon_clear',
      powerHp: 1000,
      torqueNm: 1300,
      maxRpm: 7200,
      useCase: 'street',
      extras: ['cv_boot_kit', 'hardware_kit'],
      vehicleMake: 'BMW',
      vehicleModel: 'M3 / M4 (G80, G82) xDrive',
      vehicleYear: '2021+',
      vehicle: 'BMW M3 / M4 (G80, G82) xDrive 2021+',
    },
  },
};

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

/** Applies a user change and keeps dependent options coherent (ends follow joints, slip follows ends, splits stay valid). */
export function applyChange(prev: ShaftConfig, patch: Partial<ShaftConfig>): ShaftConfig {
  let c: ShaftConfig = { ...prev, ...patch };
  const has = (k: keyof ShaftConfig) => Object.prototype.hasOwnProperty.call(patch, k);

  if (has('construction')) {
    if (c.construction === 'one_piece') {
      c = { ...c, frontSectionMm: undefined, midSectionMm: undefined, centerSupport: undefined, centerSupport2: undefined };
    } else {
      c.centerSupport = c.centerSupport ?? 'cardanic_pu';
      c.frontSectionMm = undefined;
      c.midSectionMm = undefined;
      if (c.construction !== 'three_piece') c.centerSupport2 = undefined;
    }
  }

  if (has('material')) {
    if (ratedHp(c.material, c.odMm) === undefined) {
      const ok = ODS.filter((o) => ratedHp(c.material, o) !== undefined);
      c.odMm = ok.reduce((best, o) => (Math.abs(o - c.odMm) < Math.abs(best - c.odMm) ? o : best), ok[0]);
    }
    if (c.material === 'carbon' && (!c.finish || c.finish === 'satin_black')) c.finish = 'carbon_clear';
    if (c.material !== 'carbon' && c.finish === 'carbon_clear') c.finish = 'satin_black';
  }

  for (const side of ['front', 'rear', 'center'] as const) {
    const jk = `${side}Joint` as 'frontJoint' | 'rearJoint' | 'centerJoint';
    if (!has(jk) || side === 'center') continue;
    const ek = `${side}End` as 'frontEnd' | 'rearEnd';
    const fk = `${side}Fitting` as 'frontFitting' | 'rearFitting';
    const j = c[jk] as JointType;
    const pj = prev[jk] as JointType;
    if (j === 'cv') c[ek] = 'cv_flange';
    else if (j === 'flex_disc') {
      c[ek] = 'flange';
      c[fk] = { ...(c[fk] ?? {}), flange: 'flex_3arm' };
    } else {
      if (c[ek] === 'cv_flange') c[ek] = 'flange';
      if (pj === 'flex_disc' && c[fk]?.flange === 'flex_3arm') c[fk] = { ...(c[fk] ?? {}), flange: 'round_4' };
    }
  }

  if (has('frontEnd') || has('rearEnd') || has('frontJoint') || has('rearJoint')) {
    const slipYoke = c.frontEnd === 'slip_yoke' || c.rearEnd === 'slip_yoke';
    const prevSlipYoke = prev.frontEnd === 'slip_yoke' || prev.rearEnd === 'slip_yoke';
    const slip = normalizeShaft(prev).slip;
    if (slipYoke && !prevSlipYoke && (slip === 'none' || slip === 'slip_yoke')) {
      c.slip = 'slip_yoke';
      c.slipTravelMm = c.slipTravelMm || 25;
    }
    if (!slipYoke && slip === 'slip_yoke') {
      const cv = [c.frontJoint, c.rearJoint].includes('cv');
      c.slip = cv ? 'cv_plunge' : 'none';
      c.slipTravelMm = cv ? c.slipTravelMm || 20 : 0;
    }
  }

  if (has('slip')) {
    if (c.slip === 'none') c.slipTravelMm = 0;
    else if (!c.slipTravelMm) c.slipTravelMm = c.slip === 'cv_plunge' ? 20 : 25;
  }

  if (has('lengthMm') || has('construction')) {
    if (c.frontSectionMm !== undefined || c.midSectionMm !== undefined) {
      const s = sectionLengthsMm(c);
      const last = s[s.length - 1];
      if (last < SECTION_MIN_MM || s.some((x) => x < SECTION_MIN_MM)) {
        c.frontSectionMm = undefined;
        c.midSectionMm = undefined;
      }
    }
  }
  if (c.construction === 'three_piece' && has('construction') && c.lengthMm < THREE_PIECE_MIN_MM) c.lengthMm = THREE_PIECE_MIN_MM;
  c.lengthMm = clamp(Math.round(c.lengthMm), 300, 2600);
  return c;
}

/** The split points shown in the UI: explicit values, or the auto suggestion. */
export const splitValues = (c: ShaftConfig) => {
  const auto = suggestSplit(c.construction, c.lengthMm);
  return {
    auto: c.frontSectionMm === undefined && c.midSectionMm === undefined,
    front: c.frontSectionMm ?? auto.frontSectionMm ?? 0,
    mid: c.midSectionMm ?? auto.midSectionMm ?? 0,
  };
};

/* ------------------------------------------------------------------ share link */

const toB64Url = (s: string) => btoa(unescape(encodeURIComponent(s))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const fromB64Url = (s: string) => decodeURIComponent(escape(atob(s.replace(/-/g, '+').replace(/_/g, '/'))));

export function encodeConfig(cfg: ShaftConfig): string {
  const diff: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(cfg)) {
    if (v === undefined || v === '' || (Array.isArray(v) && !v.length)) continue;
    if (JSON.stringify((DEFAULT_CFG as Record<string, unknown>)[k]) === JSON.stringify(v)) continue;
    diff[k] = v;
  }
  return toB64Url(JSON.stringify(diff));
}

export function decodeConfig(s: string): ShaftConfig | null {
  try {
    const raw = JSON.parse(fromB64Url(s)) as Record<string, unknown>;
    const merged = { ...DEFAULT_CFG, ...raw };
    for (const k of Object.keys(merged)) if ((merged as Record<string, unknown>)[k] === null) delete (merged as Record<string, unknown>)[k];
    const parsed = shaftConfigSchema.safeParse(merged);
    return parsed.success ? (parsed.data as ShaftConfig) : null;
  } catch {
    return null;
  }
}

/* ------------------------------------------------------------------ cart */

const hash = (s: string) => {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return (h >>> 0).toString(36);
};

/** configKey covers the legacy fields; the hash keeps two specs that differ only in v2 options apart. */
export const cartKey = (cfg: ShaftConfig) => `${configKey(cfg)}|${hash(encodeConfig(cfg))}`;

export const pieceName = (c: ShaftConfig) => LABELS.construction[c.construction].toLowerCase();

export function cartMeta(cfg: ShaftConfig): string {
  const n = normalizeShaft(cfg);
  const parts = [
    `${LABELS.material[n.material]} Ø${n.odMm}${n.material === 'carbon' ? '' : `×${n.wallMm}`}`,
    `${n.lengthMm} mm`,
    `${LABELS.joint[n.frontJoint]} / ${LABELS.joint[n.rearJoint]}`,
    `${n.powerHp}HP`,
  ];
  if (n.construction !== 'one_piece') parts.push(LABELS.support[n.centerSupport ?? 'cardanic_pu']);
  if (n.balancing === 'high_speed') parts.push('high-speed balanced');
  if (n.extras.includes('express')) parts.push('express');
  return parts.join(' · ');
}

export const endSummary = (end: EndType, cfg: ShaftConfig, side: 'front' | 'rear') => {
  const n = normalizeShaft(cfg);
  return fittingLabel(end, side === 'front' ? n.frontFitting : n.rearFitting);
};
