/**
 * Weld beads, heat tint and balance weights of the 3D driveshaft. Every size and colour comes from look.ts.
 *
 * Frame: metres, shaft axis +X. A bead is centred on its weld at x = 0; radii are measured from the axis.
 * Nothing here is downloaded: geometry and textures are generated in the browser, so they cost no bytes on the wire.
 */
import * as THREE from 'three';
import { LOOK, type WeldStyle } from './look.ts';

const MM = 0.001;
const TAU = Math.PI * 2;

/** Ripples drawn in one tile of the ripple texture; the tile repeats round the seam. */
export const RIPPLES_PER_TILE = 28;

function rng(seed: number) {
  let s = Math.max(1, Math.floor(seed) % 2147483647);
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
}

const smoothstep = (a: number, b: number, x: number) => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** Smooth periodic wobble round the seam, in -1..1, different for every seed. */
function wobble(seed: number, freqs: number[]) {
  const r = rng(seed);
  const terms = freqs.map((f) => [f, r() * TAU, 0.5 + 0.5 * r()] as const);
  const norm = terms.reduce((s, t) => s + t[2], 0);
  return (a: number) => terms.reduce((s, [f, p, k]) => s + k * Math.sin(a * f + p), 0) / norm;
}

/* ------------------------------------------------------------------ ripple relief */

/**
 * Normal map of the weld ripples: u runs along the seam (tiles after RIPPLES_PER_TILE ripples), v across the bead.
 * MIG beads are fine overlapping crescents; TIG beads are rounder, deeper "stacked dimes" (WeldStyle.dime blends
 * the two).
 */
export function rippleNormalMap(style: WeldStyle, small = false): THREE.CanvasTexture {
  const W = small ? 512 : 1024;
  const H = small ? 64 : 128;
  const K = RIPPLES_PER_TILE;
  const r = rng(Math.round(style.pitch * 1000 + style.width * 10));
  // every ripple gets its own height, and the spacing drifts a little, like puddles laid one after another
  const amp = Array.from({ length: K }, () => 0.6 + 0.4 * r());
  const p1 = r() * TAU;
  const p2 = r() * TAU;
  const drift = 0.1 + 0.25 * style.wander;
  // one ripple, f = 0..1 along the seam: it rises over most of its length and rolls off where the next puddle
  // overlapped it. MIG rises almost straight and rolls off late; a TIG dime is rounder with a longer roll-off.
  const fall = 0.82 - 0.2 * style.dime;
  const round = 1 - 0.45 * style.dime;
  const ripple = (f: number) =>
    f < fall ? Math.pow(Math.sin((Math.PI / 2) * (f / fall)), round) : 0.5 + 0.5 * Math.cos((Math.PI * (f - fall)) / (1 - fall));
  const h = new Float32Array(W * H);
  for (let y = 0; y < H; y++) {
    const s = ((y + 0.5) / H) * 2 - 1;
    const env = Math.pow(Math.max(0, 1 - s * s), 0.55);
    for (let x = 0; x < W; x++) {
      const t = (x + 0.5) / W;
      const uu = t * K + style.sweep * s * s + drift * (Math.sin(TAU * 3 * t + p1) + 0.6 * Math.sin(TAU * 7 * t + p2));
      const k0 = Math.floor(uu);
      h[y * W + x] = style.ripple * env * amp[((k0 % K) + K) % K] * ripple(uu - k0);
    }
  }
  // soften the relief by a texel or two: no stair-steps along the curved edges of the ripples
  for (let pass = 0; pass < 2; pass++) {
    const src = h.slice();
    for (let y = 0; y < H; y++)
      for (let x = 0; x < W; x++) {
        const up = Math.max(0, y - 1) * W;
        const dn = Math.min(H - 1, y + 1) * W;
        const l = (x + W - 1) % W;
        const q = (x + 1) % W;
        h[y * W + x] = (4 * src[y * W + x] + 2 * (src[y * W + l] + src[y * W + q] + src[up + x] + src[dn + x]) + src[up + l] + src[up + q] + src[dn + l] + src[dn + q]) / 16;
      }
  }
  const cv = document.createElement('canvas');
  cv.width = W;
  cv.height = H;
  const c = cv.getContext('2d')!;
  const img = c.createImageData(W, H);
  // one texel in millimetres along and across the bead
  const du = (K * style.pitch) / W;
  const dv = style.width / H;
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const hx = (h[y * W + ((x + 1) % W)] - h[y * W + ((x + W - 1) % W)]) / (2 * du);
      const hy = (h[Math.min(H - 1, y + 1) * W + x] - h[Math.max(0, y - 1) * W + x]) / (2 * dv);
      // canvas rows run against v (flipY), hence the sign of the green channel
      const inv = 1 / Math.hypot(hx, hy, 1);
      const i = (y * W + x) * 4;
      img.data[i] = (-hx * inv * 0.5 + 0.5) * 255;
      img.data[i + 1] = (hy * inv * 0.5 + 0.5) * 255;
      img.data[i + 2] = (inv * 0.5 + 0.5) * 255;
      img.data[i + 3] = 255;
    }
  c.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(cv);
  t.wrapS = THREE.RepeatWrapping;
  t.wrapT = THREE.ClampToEdgeWrapping;
  t.colorSpace = THREE.NoColorSpace;
  t.anisotropy = 8;
  return t;
}

/** How many times the ripple tile repeats round a seam of radius r (m). */
export const rippleRepeat = (r: number, style: WeldStyle) => Math.max(1, Math.round((TAU * r) / MM / (RIPPLES_PER_TILE * style.pitch)));

/* ------------------------------------------------------------------ bead */

/**
 * Weld bead round the seam between a part (on -X) and the tube (on +X), centred on x = 0.
 * r = tube radius at the weld (m). The bead is a convex cap whose toes sink just under both surfaces; its width,
 * height and centre line wander a little, and where the weld ends over its own start it carries a tie-in lump.
 * The ripples are the normal map (rippleNormalMap), laid with u round the seam (a whole number of tiles) and v
 * across the bead.
 */
export function weldBeadGeometry(r: number, style: WeldStyle, seed: number, bare: boolean, segs = 144): THREE.BufferGeometry {
  const NV = 10;
  const W2 = (style.width / 2) * MM;
  const Hc = style.height * MM;
  const sink = 0.25 * MM;
  const wWidth = wobble(seed * 3 + 1, [2, 5, 9, 17]);
  const wHeight = wobble(seed * 5 + 2, [3, 7, 13]);
  const wCentre = wobble(seed * 7 + 3, [1, 4, 6]);
  const a0 = rng(seed * 11 + 5)() * TAU; // where the weld starts and ends
  const rep = rippleRepeat(r, style);
  const pos = new Float32Array((segs + 1) * (NV + 1) * 3);
  const uv = new Float32Array((segs + 1) * (NV + 1) * 2);
  const col = new Float32Array((segs + 1) * (NV + 1) * 3).fill(1);
  const crown = new THREE.Color(style.bare.crown);
  const toe = new THREE.Color(style.bare.toe);
  for (let i = 0; i <= segs; i++) {
    const a = (i / segs) * TAU;
    let d = a - a0;
    d -= Math.round(d / TAU) * TAU;
    const tie = Math.exp(-(d * d) / (0.1 * 0.1));
    const crater = Math.exp(-((d - 0.16) * (d - 0.16)) / (0.05 * 0.05));
    const half = W2 * (1 + 0.07 * style.wander * wWidth(a) + 0.16 * tie);
    const top = Hc * (1 + 0.14 * style.wander * wHeight(a) + 0.32 * tie - 0.3 * crater);
    const cx = 0.45 * MM * style.wander * wCentre(a);
    const ca = Math.cos(a);
    const sa = Math.sin(a);
    for (let j = 0; j <= NV; j++) {
      const s = (j / NV) * 2 - 1;
      // wetted toes: the bead runs out flat onto both surfaces instead of standing up like a ring
      const cap = Math.pow(Math.cos((Math.PI / 2) * s), 1.15);
      const rad = r - sink + (top + sink) * cap;
      const k = (i * (NV + 1) + j) * 3;
      pos[k] = cx + s * half;
      pos[k + 1] = rad * ca;
      pos[k + 2] = rad * sa;
      const q = (i * (NV + 1) + j) * 2;
      uv[q] = (i / segs) * rep;
      uv[q + 1] = j / NV;
      if (bare) {
        // a bare bead is tinted by its own heat: one colour on the crown, another at the toes
        const t = Math.pow(Math.abs(s), 1.5);
        col[k] = crown.r + (toe.r - crown.r) * t;
        col[k + 1] = crown.g + (toe.g - crown.g) * t;
        col[k + 2] = crown.b + (toe.b - crown.b) * t;
      }
    }
  }
  const idx: number[] = [];
  for (let i = 0; i < segs; i++)
    for (let j = 0; j < NV; j++) {
      const p = i * (NV + 1) + j;
      const q = p + NV + 1;
      idx.push(p, q, p + 1, q, q + 1, p + 1);
    }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  // the first and last column are the same place: share their normals so the seam does not show
  const n = geo.getAttribute('normal') as THREE.BufferAttribute;
  const last = segs * (NV + 1);
  for (let j = 0; j <= NV; j++) {
    const x = n.getX(j) + n.getX(last + j);
    const y = n.getY(j) + n.getY(last + j);
    const z = n.getZ(j) + n.getZ(last + j);
    const l = Math.hypot(x, y, z) || 1;
    n.setXYZ(j, x / l, y / l, z / l);
    n.setXYZ(last + j, x / l, y / l, z / l);
  }
  return geo;
}

/**
 * Smooth bonded collar of a carbon tube (no weld): a low, even ring over the joint.
 */
export function collarGeometry(r: number, segs = 96): THREE.BufferGeometry {
  const pts: THREE.Vector2[] = [];
  const w = 4 * MM;
  const N = 12;
  for (let i = 0; i <= N; i++) {
    const t = i / N;
    pts.push(new THREE.Vector2(r - 0.3 * MM + 1.2 * MM * Math.pow(Math.sin(Math.PI * t), 0.8), -w + 2 * w * t));
  }
  const geo = new THREE.LatheGeometry(pts, segs);
  geo.rotateZ(-Math.PI / 2);
  // the weld material reads vertex colours (heat tint of bare beads): plain white here
  geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(geo.getAttribute('position').count * 3).fill(1), 3));
  return geo;
}

/* ------------------------------------------------------------------ heat tint */

const _c = new THREE.Color();
/** Heat stops of a style as linear RGB, converted once: this runs for every vertex of a tube. */
const linearStops = new WeakMap<WeldStyle, Float32Array>();
function stopsOf(style: WeldStyle) {
  let s = linearStops.get(style);
  if (!s) {
    s = new Float32Array(style.heat.length * 4);
    style.heat.forEach(([d, hex], i) => {
      _c.setHex(hex);
      s!.set([d, _c.r, _c.g, _c.b], i * 4);
    });
    linearStops.set(style, s);
  }
  return s;
}

/**
 * Temper colour of a bare tube at `mm` from the toe of the bead, as a multiplier of the tube colour (white = none).
 * Thin oxide films tint the reflection of the steel: straw, bronze, purple, blue toward the weld.
 */
export function heatTint(style: WeldStyle | null, mm: number, out: THREE.Color): THREE.Color {
  if (!style || !style.heat.length || style.heatStrength <= 0) return out.setRGB(1, 1, 1);
  const s = stopsOf(style);
  const n = style.heat.length;
  const end = s[(n - 1) * 4];
  if (mm >= end) return out.setRGB(1, 1, 1);
  let i = 0;
  while (i < n - 2 && mm > s[(i + 1) * 4]) i++;
  const p = i * 4;
  const q = n > 1 ? p + 4 : p;
  const t = n > 1 ? smoothstep(0, 1, Math.max(0, Math.min(1, (mm - s[p]) / Math.max(1e-6, s[q] - s[p])))) : 0;
  // fade the whole band out toward its outer edge and by the style's strength
  const k = style.heatStrength * (1 - smoothstep(end * 0.72, end, mm));
  return out.setRGB(
    1 + (s[p + 1] + (s[q + 1] - s[p + 1]) * t - 1) * k,
    1 + (s[p + 2] + (s[q + 2] - s[p + 2]) * t - 1) * k,
    1 + (s[p + 3] + (s[q + 3] - s[p + 3]) * t - 1) * k,
  );
}

/** How far the heat tint reaches from the weld (mm from the bead centre), 0 = none. */
export const heatReachMm = (style: WeldStyle | null) => (style?.heat.length && style.heatStrength > 0 ? style.width / 2 + style.heat[style.heat.length - 1][0] : 0);

/* ------------------------------------------------------------------ balance weights */

export type BalancePlate = {
  /** which end of the tube run the plate sits near: 0 = its start, 1 = its end */
  end: 0 | 1;
  /** centre along the tube, from where the tube reaches its full diameter at that end (m, signed: inward) */
  x: number;
  /** place round the tube (rad) */
  angle: number;
  /** size along and round the tube (m) */
  len: number;
  width: number;
};

/**
 * Balance plates for a tube run: one or two near each end, on the heavy side the balancing machine found (a stable
 * pseudo-random angle per build, so the same configuration always shows the same shaft). Each plate is placed from
 * its own end of the tube, so the plates of an end move with it when the length changes. Runs shorter than
 * LOOK.balance.minRunMm carry none (the caller checks).
 */
export function balancePlates(seed: number): BalancePlate[] {
  const B = LOOK.balance;
  const out: BalancePlate[] = [];
  const r = rng(seed);
  const pick = () => B.plates[Math.floor(r() * B.plates.length) % B.plates.length];
  const inset = B.insetMm * MM;
  for (const end of [0, 1] as const) {
    const n = r() < 0.38 ? 2 : 1;
    const base = r() * TAU;
    for (let i = 0; i < n; i++) {
      const [l, w] = pick();
      const len = l * MM;
      const at = inset + len / 2 + i * 0.006;
      out.push({ end, x: end ? -at : at, angle: base + i * (0.55 + 0.5 * r()), len, width: w * MM });
    }
  }
  return out;
}

/**
 * One mesh for all the balance plates of a tube of radius R (m): curved steel plates sitting on the tube, with a
 * chamfered edge. UVs cover each plate's top once, so the spot-weld normal map lands on every plate.
 */
export function balanceGeometry(R: number, plates: BalancePlate[]): THREE.BufferGeometry {
  const t = LOOK.balance.thickMm * MM;
  const ch = 0.5 * MM;
  const NA = 8;
  const pos: number[] = [];
  const nor: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  const vert = (x: number, a: number, rad: number, nx: number, na: number, nr: number, u: number, v: number) => {
    // normal given along the tube (nx), round it (na) and outward (nr)
    const ca = Math.cos(a);
    const sa = Math.sin(a);
    const l = Math.hypot(nx, na, nr) || 1;
    pos.push(x, rad * ca, rad * sa);
    nor.push(nx / l, (nr * ca - na * sa) / l, (nr * sa + na * ca) / l);
    uv.push(u, v);
    return pos.length / 3 - 1;
  };
  const quad = (a: number, b: number, c: number, d: number) => idx.push(a, b, c, a, c, d);
  for (const p of plates) {
    const half = p.width / 2 / R;
    const x0 = p.x - p.len / 2;
    const x1 = p.x + p.len / 2;
    const dch = ch / R;
    const r0 = R - 0.2 * MM;
    const r1 = R + t - ch;
    const r2 = R + t;
    // top face, a strip round the tube
    for (let i = 0; i < NA; i++) {
      const f0 = i / NA;
      const f1 = (i + 1) / NA;
      const a0 = p.angle - half + dch + (2 * half - 2 * dch) * f0;
      const a1 = p.angle - half + dch + (2 * half - 2 * dch) * f1;
      quad(vert(x0 + ch, a0, r2, 0, 0, 1, 0.08, 0.08 + 0.84 * f0), vert(x0 + ch, a1, r2, 0, 0, 1, 0.08, 0.08 + 0.84 * f1), vert(x1 - ch, a1, r2, 0, 0, 1, 0.92, 0.08 + 0.84 * f1), vert(x1 - ch, a0, r2, 0, 0, 1, 0.92, 0.08 + 0.84 * f0));
    }
    // chamfer and wall on the two ends along the tube
    for (const [xe, dir] of [
      [x0, -1],
      [x1, 1],
    ] as const) {
      for (let i = 0; i < NA; i++) {
        const b0 = p.angle - half + 2 * half * (i / NA);
        const b1 = p.angle - half + 2 * half * ((i + 1) / NA);
        const c0 = p.angle - half + dch + (2 * half - 2 * dch) * (i / NA);
        const c1 = p.angle - half + dch + (2 * half - 2 * dch) * ((i + 1) / NA);
        const q = [vert(xe - dir * ch, c0, r2, dir, 0, 1, 0, 0), vert(xe - dir * ch, c1, r2, dir, 0, 1, 0, 0), vert(xe, b1, r1, dir, 0, 1, 0, 0), vert(xe, b0, r1, dir, 0, 1, 0, 0)];
        const w = [vert(xe, b0, r1, dir, 0, 0, 0, 0), vert(xe, b1, r1, dir, 0, 0, 0, 0), vert(xe, b1, r0, dir, 0, 0, 0, 0), vert(xe, b0, r0, dir, 0, 0, 0, 0)];
        if (dir > 0) {
          quad(q[1], q[0], q[3], q[2]);
          quad(w[1], w[0], w[3], w[2]);
        } else {
          quad(q[0], q[1], q[2], q[3]);
          quad(w[0], w[1], w[2], w[3]);
        }
      }
    }
    // chamfer and wall on the two sides round the tube
    for (const [ae, dir] of [
      [p.angle - half, -1],
      [p.angle + half, 1],
    ] as const) {
      const q = [vert(x0 + ch, ae - dir * dch, r2, 0, dir, 1, 0, 0), vert(x1 - ch, ae - dir * dch, r2, 0, dir, 1, 0, 0), vert(x1, ae, r1, 0, dir, 1, 0, 0), vert(x0, ae, r1, 0, dir, 1, 0, 0)];
      const w = [vert(x0, ae, r1, 0, dir, 0, 0, 0), vert(x1, ae, r1, 0, dir, 0, 0, 0), vert(x1, ae, r0, 0, dir, 0, 0, 0), vert(x0, ae, r0, 0, dir, 0, 0, 0)];
      if (dir > 0) {
        quad(q[0], q[1], q[2], q[3]);
        quad(w[0], w[1], w[2], w[3]);
      } else {
        quad(q[1], q[0], q[3], q[2]);
        quad(w[1], w[0], w[3], w[2]);
      }
    }
  }
  // every triangle faces the way its normals point (front faces only are drawn)
  for (let i = 0; i < idx.length; i += 3) {
    const [a, b, c] = [idx[i] * 3, idx[i + 1] * 3, idx[i + 2] * 3];
    const ux = pos[b] - pos[a];
    const uy = pos[b + 1] - pos[a + 1];
    const uz = pos[b + 2] - pos[a + 2];
    const vx = pos[c] - pos[a];
    const vy = pos[c + 1] - pos[a + 1];
    const vz = pos[c + 2] - pos[a + 2];
    const facing = (uy * vz - uz * vy) * nor[a] + (uz * vx - ux * vz) * nor[a + 1] + (ux * vy - uy * vx) * nor[a + 2];
    if (facing < 0) [idx[i + 1], idx[i + 2]] = [idx[i + 2], idx[i + 1]];
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  return geo;
}

/**
 * Normal map of a balance plate's top: two resistance-weld dimples with a raised rim. The border of the texture is
 * flat (the chamfers and walls sample its corner).
 */
export function spotWeldNormalMap(): THREE.CanvasTexture {
  const S = 128;
  const h = new Float32Array(S * S);
  const dimple = (x: number, y: number, cx: number, cy: number) => {
    const d = Math.hypot(x - cx, (y - cy) * 0.62) / 0.115;
    return -0.9 * Math.exp(-d * d * 1.6) + 0.34 * Math.exp(-(d - 1.25) * (d - 1.25) * 9);
  };
  for (let y = 0; y < S; y++)
    for (let x = 0; x < S; x++) {
      const u = (x + 0.5) / S;
      const v = (y + 0.5) / S;
      h[y * S + x] = dimple(u, v, 0.3, 0.5) + dimple(u, v, 0.7, 0.5);
    }
  const cv = document.createElement('canvas');
  cv.width = cv.height = S;
  const c = cv.getContext('2d')!;
  const img = c.createImageData(S, S);
  for (let y = 0; y < S; y++)
    for (let x = 0; x < S; x++) {
      const hx = (h[y * S + Math.min(S - 1, x + 1)] - h[y * S + Math.max(0, x - 1)]) * 6;
      const hy = (h[Math.min(S - 1, y + 1) * S + x] - h[Math.max(0, y - 1) * S + x]) * 6;
      const inv = 1 / Math.hypot(hx, hy, 1);
      const i = (y * S + x) * 4;
      img.data[i] = (-hx * inv * 0.5 + 0.5) * 255;
      img.data[i + 1] = (hy * inv * 0.5 + 0.5) * 255;
      img.data[i + 2] = (inv * 0.5 + 0.5) * 255;
      img.data[i + 3] = 255;
    }
  c.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(cv);
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  t.colorSpace = THREE.NoColorSpace;
  t.anisotropy = 4;
  return t;
}
