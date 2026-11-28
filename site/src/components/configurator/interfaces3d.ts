import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js';

/** Caller-owned finishes for hardware built in the shaft's +X axial frame. */
export type IfaceMats = {
  zinc: THREE.Material;
  zincDark: THREE.Material;
  oxide: THREE.Material;
  seal: THREE.Material;
  blackOxide: THREE.Material;
  machined: THREE.Material;
  splines: THREE.Material;
  paint: THREE.Material;
  rubber: THREE.Material;
};

/** Multiply millimetres by MM to obtain part-frame metres. */
export const MM = 0.001;

type Profile = [number, number][];
const TAU = 2 * Math.PI;

/** Normalized reducer radius at axial fraction t, eased over fraction b at each end. */
export const shoulder = (t: number, b = 0.3) => {
  const k = 1 / (1 - b);
  if (t < b) return (k * t * t) / (2 * b);
  if (t > 1 - b) return 1 - (k * (1 - t) * (1 - t)) / (2 * b);
  return k * (t - b / 2);
};

/** Revolve clockwise [x, radius] stations in mm about +X, optionally over a sector in radians. */
export function latheX(pts: Profile, segs = 64, phiStart = 0, phiLength = Math.PI * 2) {
  const geo = new THREE.LatheGeometry(
    pts.map(([x, r]) => new THREE.Vector2(Math.max(r, 0.2) * MM, x * MM)),
    segs,
    phiStart,
    phiLength,
  );
  geo.rotateZ(-Math.PI / 2);
  return geo;
}

/** Round corners of an [x, radius] profile in mm with n quadratic steps per fillet of size r mm. */
export function filleted(pts: Profile, r: number, n = 3, closed = false): Profile {
  const out: Profile = [];
  const N = pts.length;
  for (let i = 0; i < N; i++) {
    const B = pts[i];
    if (!closed && (i === 0 || i === N - 1)) {
      out.push(B);
      continue;
    }
    const A = pts[(i - 1 + N) % N];
    const C = pts[(i + 1) % N];
    const ab = Math.hypot(A[0] - B[0], A[1] - B[1]);
    const cb = Math.hypot(C[0] - B[0], C[1] - B[1]);
    const rr = Math.min(r, ab / 2.05, cb / 2.05);
    if (rr < 0.05) {
      out.push(B);
      continue;
    }
    const p1: [number, number] = [B[0] + ((A[0] - B[0]) / ab) * rr, B[1] + ((A[1] - B[1]) / ab) * rr];
    const p2: [number, number] = [B[0] + ((C[0] - B[0]) / cb) * rr, B[1] + ((C[1] - B[1]) / cb) * rr];
    for (let k = 0; k <= n; k++) {
      const t = k / n;
      const u = 1 - t;
      out.push([u * u * p1[0] + 2 * u * t * B[0] + t * t * p2[0], u * u * p1[1] + 2 * u * t * B[1] + t * t * p2[1]]);
    }
  }
  if (closed) out.push(out[0]);
  return out;
}

/** Wrap part-frame geometry (m) in the supplied finish, optionally casting shadows. */
export function mesh(geo: THREE.BufferGeometry, mat: THREE.Material, shadow = true) {
  const m = new THREE.Mesh(geo, mat);
  m.castShadow = shadow;
  m.receiveShadow = true;
  return m;
}

/**
 * Smooth normals across faces that meet at less than `deg`, crisp edges beyond. three's toCreasedNormals hashes
 * positions at 0.01 units (1 cm in this metre frame, which welds mm-scale detail into facets), so it runs in mm.
 */
export function creased(geo: THREE.BufferGeometry, deg = 20) {
  geo.scale(1000, 1000, 1000);
  const out = toCreasedNormals(geo, THREE.MathUtils.degToRad(deg));
  out.scale(0.001, 0.001, 0.001);
  if (out !== geo) geo.scale(0.001, 0.001, 0.001);
  return out;
}

/** Extrude an XY outline (m) along +Z by depth mm, including the edge bevel (mm). */
export function plateGeo(shape: THREE.Shape, depth: number, bevel = 0.7, curveSegments = 24) {
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: depth * MM - 2 * bevel * MM,
    bevelEnabled: bevel > 0,
    bevelThickness: bevel * MM,
    bevelSize: bevel * MM,
    bevelSegments: 2,
    curveSegments,
  }).translate(0, 0, bevel * MM);
  const out = creased(geo, 20);
  if (out !== geo) geo.dispose();
  return out;
}

/** Build an XY extrusion outline. The callback supplies coordinates in metres. */
export function mmShape(build: (s: THREE.Shape) => void) {
  const s = new THREE.Shape();
  build(s);
  return s;
}

/** Closed internal spline in the XY plane, with n teeth between root and tip radii in metres. */
export function splinePath(n: number, rRoot: number, rTip: number) {
  // Fractions of angular pitch and radial tooth depth. The shallow ends of the
  // flanks blend into concentric lands, with the tooth tip spanning 40% of pitch.
  const tooth: Profile = [
    [0, 0], [0.10, 0], [0.14, 0.08], [0.22, 0.68], [0.26, 0.94],
    [0.30, 1], [0.50, 1], [0.70, 1], [0.74, 0.94], [0.78, 0.68],
    [0.86, 0.08], [0.90, 0],
  ];
  const path = new THREE.Path();
  path.moveTo(rRoot, 0);
  for (let i = 0; i < n; i++) {
    for (const [pitch, depth] of tooth) {
      if (i === 0 && pitch === 0) continue;
      const a = ((i + pitch) / n) * TAU;
      const r = rRoot + depth * (rTip - rRoot);
      path.lineTo(r * Math.cos(a), r * Math.sin(a));
    }
  }
  path.closePath();
  return path;
}

function circleHole(x: number, y: number, radius: number) {
  const path = new THREE.Path();
  path.absarc(x * MM, y * MM, radius * MM, 0, TAU, false);
  return path;
}

function axialPlate(shape: THREE.Shape, start: number, depth: number, bevel: number, segments: number) {
  return plateGeo(shape, depth, bevel, segments).rotateY(Math.PI / 2).translate(start * MM, 0, 0);
}

function boreDisc(x: number, radius: number) {
  return new THREE.CircleGeometry(radius * MM, 64).rotateY(-Math.PI / 2).translate(x * MM, 0, 0);
}

function clampBand(x: number, r: number, halfWidth: number, thickness: number) {
  return latheX(filleted([
    [x - halfWidth, r], [x - halfWidth, r + thickness],
    [x + halfWidth, r + thickness], [x + halfWidth, r],
  ], 0.45, 2), 96);
}

/**
 * Bolt-on CV in the end-part frame. The face points toward -X and the housing extends 36 mm toward +X.
 * PCD is in mm. Axial positions, boot and shaft radii, and the returned housing radius are in metres.
 * The kit adds a flanged hex bolt at each hole on the back face.
 */
export function buildCVInterface(
  M: IfaceMats, bolts: number, pcdMm: number, kit: boolean, xFace: number, canX: number,
  bootR: number, shaftR: number, smallClampX: number,
): { g: THREE.Group; Rh: number } {
  const g = new THREE.Group();
  const n = THREE.MathUtils.clamp(Math.round(bolts), 3, 12);
  const pitchR = pcdMm / 2;
  const holeR = pcdMm >= 90 ? 5.2 : 4.4;
  const Rh = Math.max(pitchR + holeR + 7.5, 44);
  const opening = Rh * 0.42;
  const face = xFace / MM;
  const split = face + 36 * 0.38;
  const back = face + 36;
  const firstAngle = Math.PI / 2 + Math.PI / n;
  const centres = Array.from({ length: n }, (_, i) => {
    const a = firstAngle + (i * TAU) / n;
    return new THREE.Vector2(pitchR * Math.cos(a), pitchR * Math.sin(a));
  });
  const pierce = (shape: THREE.Shape, drill: number, centre: number) => {
    for (const p of centres) shape.holes.push(circleHole(p.x, p.y, drill));
    shape.holes.push(circleHole(0, 0, centre));
    return shape;
  };

  // The flat face ends exactly at the turned rim and the countersink lips.
  // Full-circle absarc uses twice curveSegments; match the lathes at those seams.
  const faceShape = mmShape(sh => sh.absarc(0, 0, (Rh - 0.9) * MM, 0, TAU, false));
  g.add(mesh(axialPlate(pierce(faceShape, holeR + 0.6, opening), face, split - face, 0, 64), M.zincDark));
  g.add(mesh(latheX([
    [face, Rh - 0.9], [face + 0.9, Rh], [split, Rh], [split, Rh - 0.9],
  ], 160), M.zincDark));

  const backBevel = 0.45;
  const lobes = mmShape(sh => {
    const steps = n * 64;
    for (let j = 0; j < steps; j++) {
      const a = (j * TAU) / steps;
      const lobe = (1 + Math.cos(n * (a - firstAngle))) / 2;
      const r = ((Rh - 0.6) * (0.985 + 0.015 * lobe) - backBevel) * MM;
      if (j === 0) sh.moveTo(r, 0);
      else sh.lineTo(r * Math.cos(a), r * Math.sin(a));
    }
    sh.closePath();
  });
  g.add(mesh(axialPlate(pierce(lobes, holeR + backBevel, opening + backBevel),
    split, back - split, backBevel, 64), M.zincDark));

  for (const p of centres) {
    // Rotating +Z onto +X maps outline (u, v) to (y, z) = (v, -u).
    const y = p.y * MM;
    const z = -p.x * MM;
    const seat = latheX([[split, holeR], [face + 0.6, holeR], [face, holeR + 0.6]]);
    g.add(mesh(seat.translate(0, y, z), M.zincDark));
    if (kit) {
      const flange = latheX(filleted([
        [back, 0], [back, 8.2], [back + 1.6, 8.2], [back + 2.2, 6.4], [back + 2.2, 0],
      ], 0.3, 2), 32);
      g.add(mesh(flange.translate(0, y, z), M.blackOxide));
      const hex = new THREE.CylinderGeometry(6.7 * MM, 6.7 * MM, 6.2 * MM, 6).toNonIndexed();
      hex.computeVertexNormals();
      g.add(mesh(hex.rotateZ(-Math.PI / 2).translate((back + 2.2 + 3.1) * MM, y, z), M.blackOxide));
    }
  }

  const race = mmShape(sh => sh.absarc(0, 0, Rh * 0.29 * MM, 0, TAU, false));
  race.holes.push(splinePath(22, Rh * 0.20 * MM, Rh * 0.166 * MM));
  g.add(mesh(axialPlate(race, face + 5.5, 7, 0, 32), M.oxide));
  g.add(mesh(latheX([
    [face + 9, Rh * 0.29], [face + 5.5, Rh * 0.29], [face + 4.5, Rh * 0.32],
    [face + 4.5, Rh * 0.40], [face + 7, opening + 0.2], [face + 9, opening + 0.2],
  ]), M.oxide));
  g.add(mesh(boreDisc(face + 20, opening + 0.2), M.seal, false));

  const can = canX / MM;
  const boot = bootR / MM;
  const seatR = pitchR - 8.7;
  const lipR = Math.max(opening + 1, seatR + 1.5);
  // Keep the drawn collar inside the bolt flanges until it clears the heads.
  g.add(mesh(latheX(filleted([
    [back - 0.8, lipR], [back - 0.3, lipR], [back - 0.3, seatR],
    [back + (can - back) * 0.55, seatR],
    [can - 2, boot + 1.1], [can, boot - 0.6],
  ], 1.2), 128), M.zinc));
  const clampEar = (x: number, r: number, a: number) => {
    const ear = new RoundedBoxGeometry(5.6 * MM, 3.4 * MM, 6.2 * MM, 2, 0.9 * MM);
    ear.translate(0, (r + 2.4) * MM, 0).rotateX(a).translate(x * MM, 0, 0);
    g.add(mesh(ear, M.zinc, false));
  };
  g.add(mesh(clampBand(smallClampX / MM, shaftR / MM + 1.6, 3.2, 1.7), M.zinc, false));
  clampEar(smallClampX / MM, shaftR / MM + 1.6, 0.9);
  g.add(mesh(clampBand(can + 3.6, boot + 0.4, 3.2, 1.7), M.zinc, false));
  clampEar(can + 3.6, boot + 0.4, 2.1);
  return { g, Rh: Rh * MM };
}

/**
 * Gearbox slip barrel running toward -X from the neck (xStart, rStart) to the mouth at xTip, all in metres.
 * diaMm is the major spline diameter. Physical spline and journal dimensions compensate for series scale s.
 */
export function buildSlipBarrel(
  M: IfaceMats, splines: number, diaMm: number, xStart: number, rStart: number, xTip: number, s: number,
): THREE.Group {
  const g = new THREE.Group();
  const n = THREE.MathUtils.clamp(Math.round(splines), 10, 48);
  const dia = THREE.MathUtils.clamp(diaMm, 15, 70);
  const toothDepth = THREE.MathUtils.clamp((dia / (n + 1)) * 1.35, 0.9, 2.8);
  const root = dia / (2 * s);
  const tip = (dia / 2 - toothDepth) / s;
  const wall = Math.max(dia / 2 + 6.5, 17) / s;
  const xt = xTip / MM;
  const x0 = xStart / MM;
  const r0 = rStart / MM;
  const length = x0 - xt;
  const floor = xt + Math.min(46 / s, length * 0.5);
  const lead = Math.min(1.5 / s, (floor - xt) / 2);
  const flare = lead;
  const bandEnd = xt + length * 0.6;
  const journal = wall + 0.25 / s;
  const groove = Math.min(6 / s, (bandEnd - xt) * 0.5);
  const grooveHalf = Math.min(0.8 / s, groove * 0.2);

  // The mouth and ground journal share a turned profile. The groove cuts below
  // the nominal wall so it stays visible across the whole seal land.
  const journalProfile: Profile = [
    [xt + lead, root], [xt, root + flare], [xt, wall - flare], [xt + lead, journal],
    [xt + groove - grooveHalf, journal], [xt + groove - grooveHalf / 2, wall - 0.45 / s],
    [xt + groove + grooveHalf / 2, wall - 0.45 / s], [xt + groove + grooveHalf, journal],
    [bandEnd - 1.2 / s, wall],
  ];
  // the seal journal blends into the plain barrel in one turned profile, so the normals stay continuous
  const neck = x0 - Math.min(9 / s, length * 0.3);
  g.add(mesh(latheX(journalProfile.concat(filleted([
    [bandEnd - 1.2 / s, wall], [neck, wall], [x0 - (x0 - neck) / 3, r0], [x0, r0], [x0, 0],
  ], 0.6 / s, 2).slice(1)), 128), M.machined));

  const teeth = mmShape(sh => sh.absarc(0, 0, (root + 0.35 / s) * MM, 0, TAU, false));
  teeth.holes.push(splinePath(n, root * MM, tip * MM));
  g.add(mesh(axialPlate(teeth, xt + lead, floor - xt - lead, 0, 32), M.splines, false));
  g.add(mesh(boreDisc(floor, root + 0.1 / s), M.seal));
  return g;
}

/**
 * In-tube slip from the weld at x = 0 toward +X. R is the tube radius in metres and travelMm is the stroke;
 * rStart (default R) is the radius at the front weld when the slip is welded straight to an end fitting.
 * Returns the overall span, sleeve end and rear cone start (stub) as axial stations in metres.
 */
export function buildInlineSlip(
  M: IfaceMats, R: number, travelMm: number, rStart = R,
): { g: THREE.Group; span: number; sleeveEnd: number; stub: number } {
  const g = new THREE.Group();
  const r = R / MM;
  const r0 = rStart / MM;
  const sleeveR = Math.max(26, r * 0.78);
  const stubR = Math.max(15, r * 0.36);
  const travel = THREE.MathUtils.clamp(travelMm, 0, 80);
  const reducerLen = Math.max(18, r * 0.45);
  const sleeveStart = reducerLen + 6;
  const sleeveEnd = sleeveStart + Math.max(52, r * 1.05);
  const bootLen = 44 + travel * 0.9;
  const bootEnd = sleeveEnd + bootLen;
  const stub = bootEnd + travel;
  const coneLen = Math.max(28, r * 0.75);
  const span = stub + coneLen + 4;

  const sleeve: Profile = [[0, 0], [0, r0]];
  for (let i = 1; i <= 10; i++) {
    const t = i / 10;
    sleeve.push([reducerLen * t, r0 + (sleeveR - r0) * shoulder(t, 0.2)]);
  }
  sleeve.push([sleeveEnd - 1.6, sleeveR], [sleeveEnd, sleeveR - 1.4], [sleeveEnd, 0]);
  g.add(mesh(latheX(sleeve, 80), M.paint));
  g.add(mesh(latheX(filleted([
    [sleeveStart - 1.7, sleeveR - 0.1], [sleeveStart - 0.5, sleeveR + 0.85],
    [sleeveStart + 0.5, sleeveR + 0.85], [sleeveStart + 1.7, sleeveR - 0.1],
  ], 0.65), 64), M.paint));

  const ribs = THREE.MathUtils.clamp(Math.round(bootLen / 13), 4, 8);
  const pitch = (bootLen - 12) / ribs;
  const boot: Profile = [[sleeveEnd - 7, 0], [sleeveEnd - 7, sleeveR + 0.9], [sleeveEnd + 2, sleeveR + 0.9]];
  for (let i = 0; i < ribs; i++) {
    const rr = sleeveR + (stubR + 4 - sleeveR) * ((i + 0.5) / ribs);
    const x = sleeveEnd + 4 + pitch * i;
    boot.push([x + 0.3 * pitch, rr + 2.4], [x + 0.8 * pitch, rr - 2.6]);
  }
  boot.push([bootEnd - 6, stubR + 2.2], [bootEnd, stubR + 2.2], [bootEnd, 0]);
  g.add(mesh(latheX(filleted(boot, 2.2, 4), 64), M.rubber));

  const clamp = (x: number, radius: number) => {
    g.add(mesh(clampBand(x, radius, 3.5, 1.8), M.zinc, false));
    const ear = new RoundedBoxGeometry(5.2 * MM, 3.6 * MM, 6.4 * MM, 2, 0.8 * MM);
    g.add(mesh(ear.translate(x * MM, (radius + 2.8) * MM, 0), M.zinc, false));
  };
  clamp(sleeveEnd - 3.2, sleeveR + 0.9);
  clamp(bootEnd - 3.5, stubR + 2.2);
  if (travel > 0) {
    g.add(mesh(latheX([[bootEnd - 1, stubR], [stub + 0.5, stubR]]), M.machined));
  }
  const cone: Profile = [[stub, 0], [stub, stubR + 1], [stub + 1.5, stubR + 3]];
  for (let i = 1; i <= 12; i++) {
    const t = i / 12;
    cone.push([stub + 1.5 + coneLen * t, stubR + 3 + (r - stubR - 3) * shoulder(t, 0.18)]);
  }
  cone.push([span, r], [span, 0]);
  g.add(mesh(latheX(cone, 80), M.paint));
  return { g, span: span * MM, sleeveEnd: sleeveEnd * MM, stub: stub * MM };
}
