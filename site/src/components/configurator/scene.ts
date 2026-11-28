/**
 * Live 3D driveshaft for the configurator. Loaded with a dynamic import only on /custom.
 *
 * Part contract for real meshes in /models/parts/*.glb (units: metres): exact B-rep CAD models (Spicer 1350
 * geometry, true fillets) built by blender/parts_cad/make_parts.py:
 *  - axis is +X, origin at the weld point where the tube starts, the part extends toward -X.
 *    The front end is used as authored; the rear end is mirrored with scale.x = -1.
 *  - the root node may carry glTF extras: weld_r_mm (tube radius at the weld, the tube is swaged to it).
 *  - center_bearing*.glb extend +X from the front tube weld to the next tube weld and carry
 *    userData.length_mm (glTF extras) for that span, plus weld_r2_mm for the second weld. One file per centre
 *    joint: center_bearing (U-joint, scaled by series), center_bearing_cv (companion flange and bolt-on CV; the
 *    race, its bolts, the can and the clamps are built here), center_bearing_flex, center_bearing_dc.
 *  - U-joint parts (and the U-joint center bearing) are scaled by series
 *    (1310 0.89, 1330 0.95, 1350 1.0, 1410 1.12, 1480 1.2); they are authored as a 1350.
 *  - materials are matched by name (paint_*, steel_machined, steel_faced, steel_cup, steel_black_oxide,
 *    zinc_*, rubber*, support_bush, support_bracket) and replaced with the viewer's physical materials.
 *  - center_bearing.glb also carries bearing_at_mm (bearing station from the front weld). The carrier around that
 *    bearing (OEM stamped bracket, Cardanic PU billet, JXB anodised) is placed here at its real size, independent
 *    of the joint series; support_bracket / support_bush meshes in older files are hidden. It comes from
 *    carrier_oem.glb, carrier_pu.glb or carrier_jxb.glb (bearing centre at the origin, modelled round a 34 mm seat,
 *    scaled to the bearing; billet_aluminium, anodized_black, pu_orange and insert_black take the finish the options
 *    ask for).
 * Option-driven interfaces are generated around the GLB joint cores by interfaces3d.ts: the CV bolt circle (race,
 * holes, bolts), the slip-yoke barrel with its internal splines, and the in-tube slip (sleeve, boot, stub) with its
 * travel. Bearing caps carry exporter UVs and get the maker's mark as a normal map.
 * Missing files fall back to procedural stand-ins built below.
 *
 * Weld beads, the heat tint of bare tubes and the balance plates come from welds.ts; their sizes and colours, and the
 * settings of the spin test (the shaft turning at a real rpm, with motion blur and whirl), are edited in look.ts.
 */
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { HorizontalBlurShader } from 'three/addons/shaders/HorizontalBlurShader.js';
import { VerticalBlurShader } from 'three/addons/shaders/VerticalBlurShader.js';
import { MM, buildCVInterface, buildInlineSlip, buildSlipBarrel, creased, filleted, latheX, mesh, mmShape, plateGeo, shoulder } from './interfaces3d.ts';
import { LOOK, weldStyle, type WeldStyle } from './look.ts';
import { balanceGeometry, balancePlates, collarGeometry, heatReachMm, heatTint, rippleNormalMap, rippleRepeat, spotWeldNormalMap, weldBeadGeometry } from './welds.ts';
import { LABELS, criticalSpeedRpm, type EndFitting, type FlangeType, type JointType, type NormalizedShaft, type SupportType } from '@cardanic/shared';

export type SceneOptions = {
  /** Site base path without trailing slash, e.g. "/Cardanic.pl". */
  base: string;
  reducedMotion: boolean;
  /** Overlay element for hotspot labels (absolutely positioned children are created here). */
  labels?: HTMLElement | null;
  /** Fraction of the canvas height covered by UI at the bottom; the shaft is framed above it. */
  bottomInset?: number;
  /** Called when the camera mode changes: a focus target, or 'free' once the user orbits or zooms. */
  onView?: (view: CameraView) => void;
};

/** Camera targets: the whole assembly or a close-up of one part ('center2' is the second carrier of a three-piece). */
export type FocusTarget = 'all' | 'front' | 'center' | 'center2' | 'rear';
export type CameraView = FocusTarget | 'free';

export type ShaftScene = {
  update(n: NormalizedShaft): void;
  /** Idle turntable: the camera circles the shaft. */
  setSpin(on: boolean): void;
  /**
   * Spin test: the shaft itself turns at a real speed in rpm (0 stops it). The picture is slowed and motion-blurred
   * (look.ts, LOOK.spin); near a tube span's critical speed that span bows and whirls. Pauses the idle turntable.
   */
  setRpm(rpm: number): void;
  setLabels(on: boolean): void;
  setBottomInset(f: number): void;
  zoom(factor: number): void;
  /** Same as fitAll(). */
  resetView(): void;
  /** Smooth camera move to the whole assembly or to a part close-up (with room for its label). Re-applied on resize
   *  and layout changes until the user orbits. A missing part (center on a one-piece) frames the whole shaft. */
  focus(target: FocusTarget): void;
  /** Frames the whole assembly at 90-94% of the stage width on a 12-18 degree diagonal. */
  fitAll(): void;
  /** Current camera mode. */
  view(): CameraView;
  /** Resolves once shaders are compiled and the first frame is on screen. */
  firstFrame(): Promise<void>;
  dispose(): void;
};

export const SERIES_SCALE: Partial<Record<JointType, number>> = {
  ujoint_1310: 0.89,
  ujoint_1330: 0.95,
  ujoint_1350: 1.0,
  ujoint_1410: 1.12,
  ujoint_1480: 1.2,
};

type PartFile =
  | 'flex_end'
  | 'ujoint_end_flange'
  | 'ujoint_end_flange6'
  | 'ujoint_end_flange_lobed'
  | 'ujoint_end_slip'
  | 'ujoint_end_weld'
  | 'double_cardan'
  | 'double_cardan_flange6'
  | 'double_cardan_lobed'
  | 'double_cardan_slip'
  | 'double_cardan_weld'
  | 'cv_end'
  | 'center_bearing'
  | 'center_bearing_cv'
  | 'center_bearing_flex'
  | 'center_bearing_dc'
  | 'carrier_oem'
  | 'carrier_pu'
  | 'carrier_jxb';
type Measured = {
  root: THREE.Object3D;
  len: number;
  weldR: number;
  weldR2?: number;
  span?: number;
  jointAt?: number;
  /** centre parts: bearing station from the front weld, bearing outer radius, shaft radius in front of it (m) */
  bearingAt?: number;
  bearingR?: number;
  stubR?: number;
  /** stations recorded by the exporter for option-driven hardware (mm, positive distances from the weld) */
  extras?: Record<string, number>;
  /** radial reach and swept radius of the part (m, unscaled), measured once per part and kept */
  reach?: number;
  sweep?: number;
};

const STATION_KEYS = ['barrel_at_mm', 'barrel_r_mm', 'cv_tip_mm', 'can_at_mm', 'boot_r_mm', 'shaft_r_mm', 'clamp_at_mm'];
type Mats = ReturnType<typeof makeMaterials>;

const BG = 0x0c0c0e;
const TAU = Math.PI * 2;
/** Angle round the tube (rad, from +Y toward +Z) that the label and the alignment arrows face. */
const DECAL_PHASE = 1.22;
const TILE = 0.0105;
const isUJ = (j: JointType) => j.startsWith('ujoint_');
const smooth = (t: number) => t * t * (3 - 2 * t);
/** Smootherstep: zero slope and curvature at both ends (rounded swage shoulders). */
const smoother = (t: number) => t * t * t * (t * (t * 6 - 15) + 10);

/* ------------------------------------------------------------------ textures */

function canvasTexture(w: number, h: number, draw: (c: CanvasRenderingContext2D) => void, color = true) {
  const cv = document.createElement('canvas');
  cv.width = w;
  cv.height = h;
  draw(cv.getContext('2d')!);
  const t = new THREE.CanvasTexture(cv);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = color ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.anisotropy = 4;
  return t;
}

const brushedTexture = () =>
  canvasTexture(
    256,
    256,
    (c) => {
      c.fillStyle = '#8a8a8a';
      c.fillRect(0, 0, 256, 256);
      for (let i = 0; i < 1600; i++) {
        const g = 90 + Math.random() * 90;
        c.strokeStyle = `rgba(${g},${g},${g},${0.18 + Math.random() * 0.25})`;
        c.lineWidth = Math.random() * 1.4;
        const y = Math.random() * 256;
        c.beginPath();
        c.moveTo(0, y);
        c.lineTo(256, y + (Math.random() - 0.5) * 2);
        c.stroke();
      }
    },
    false,
  );

/**
 * 2x2 twill carbon weave, one repeat (4 x 4 tows): the colour with its fibre streaks, and a normal map of the rounded
 * tows (each float runs over two tows and dives under at its ends). The clear coat on top stays smooth.
 */
function carbonTextures(size: number) {
  const n = 4;
  const s = size / n;
  const hgt = new Float32Array(size * size);
  const shade = new Float32Array(size * size);
  const streak = (a: number, b: number) => {
    const v = Math.sin(a * 127.1 + b * 311.7) * 43758.5453;
    return v - Math.floor(v);
  };
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const i = Math.floor(x / s);
      const j = Math.floor(y / s);
      const fx = x / s - i;
      const fy = y / s - j;
      const k = (i + j) % 4;
      const horizontal = k < 2;
      const across = horizontal ? fy : fx;
      const along = ((k % 2 === 0 ? 0 : 1) + (horizontal ? fx : fy)) / 2;
      const round = Math.pow(Math.max(0, 1 - (2 * across - 1) * (2 * across - 1)), 0.4);
      hgt[y * size + x] = round * (0.5 + 0.5 * Math.sin(Math.PI * along));
      // fibres: fine streaks along the tow, a touch brighter where the tow crowns
      const fibre = streak(Math.floor(across * 22), horizontal ? j * 7 + 1 : i * 13 + 5);
      shade[y * size + x] = (horizontal ? 0.088 : 0.068) + 0.03 * round + 0.02 * fibre;
    }
  const pixels = (fill: (i: number, x: number, y: number, d: Uint8ClampedArray) => void) => (c: CanvasRenderingContext2D) => {
    const img = c.createImageData(size, size);
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) fill((y * size + x) * 4, x, y, img.data);
    c.putImageData(img, 0, 0);
  };
  const at = (x: number, y: number) => hgt[((y + size) % size) * size + ((x + size) % size)];
  const color = canvasTexture(
    size,
    size,
    pixels((i, x, y, d) => {
      const v = shade[y * size + x] * 255;
      d[i] = v;
      d[i + 1] = v * 1.02;
      d[i + 2] = v * 1.08;
      d[i + 3] = 255;
    }),
  );
  const normal = canvasTexture(
    size,
    size,
    pixels((i, x, y, d) => {
      const k = size / 90;
      const hx = (at(x + 1, y) - at(x - 1, y)) * k;
      const hy = (at(x, y + 1) - at(x, y - 1)) * k;
      const inv = 1 / Math.hypot(hx, hy, 1);
      d[i] = (-hx * inv * 0.5 + 0.5) * 255;
      d[i + 1] = (hy * inv * 0.5 + 0.5) * 255;
      d[i + 2] = (inv * 0.5 + 0.5) * 255;
      d[i + 3] = 255;
    }),
    false,
  );
  color.anisotropy = normal.anisotropy = 8;
  return { color, normal };
}

/** Seeded random numbers (stable decals and surface variation between visits). */
function rng(seed: number) {
  let s = seed;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
}

/**
 * Workshop label as on the shipped shafts: white vinyl, black CARDANIC wordmark, a spec line and a small barcode.
 * Canvas x runs along the tube, canvas y around it (see wrapPatch).
 */
function labelTexture(power: number) {
  return canvasTexture(640, 256, (c) => {
    c.clearRect(0, 0, 640, 256);
    c.fillStyle = '#efefe9';
    c.beginPath();
    c.roundRect(6, 6, 628, 244, 12);
    c.fill();
    c.fillStyle = '#111111';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    (c as CanvasRenderingContext2D & { fontStretch?: string }).fontStretch = 'expanded';
    c.font = '800 104px "Archivo Variable", "Archivo", system-ui, sans-serif';
    c.fillText('CARDANIC', 320, 86, 580);
    c.font = '700 34px "Archivo Variable", "Archivo", system-ui, sans-serif';
    c.fillText(power >= 1000 ? `${power} HP+ UPGRADE` : 'PERFORMANCE DRIVESHAFT', 320, 152, 560);
    const r = rng(11);
    let x = 120;
    while (x < 520) {
      const w = 2 + Math.floor(r() * 4);
      c.fillRect(x, 186, w, 40);
      x += w + 2 + Math.floor(r() * 4);
    }
  });
}

/** Alignment arrow decal (white vinyl square, solid black arrow pointing along +u), as on the multi-piece shafts. */
function arrowTexture() {
  return canvasTexture(512, 232, (c) => {
    c.clearRect(0, 0, 512, 232);
    c.fillStyle = '#ecece6';
    c.beginPath();
    c.roundRect(6, 6, 500, 220, 10);
    c.fill();
    c.fillStyle = '#141414';
    c.beginPath();
    c.moveTo(44, 96);
    c.lineTo(330, 96);
    c.lineTo(330, 44);
    c.lineTo(468, 116);
    c.lineTo(330, 188);
    c.lineTo(330, 136);
    c.lineTo(44, 136);
    c.closePath();
    c.fill();
  });
}

/**
 * Normal map of the maker's mark pressed into a bearing cap face, as on the workshop U-joints: a raised ring and an
 * S swirl on the cap's centre boss. UV 0.5 is the cap axis, one UV unit is one cap diameter (exporter cap UVs).
 */
function capStampTexture() {
  const N = 256;
  const H = new Float32Array(N * N);
  const pts: [number, number][] = [];
  for (let i = 0; i <= 40; i++) {
    const t = (i / 40) * Math.PI * 1.45;
    pts.push([0.078 * Math.cos(t + 0.15), 0.07 + 0.07 * Math.sin(t + 0.15)]);
    pts.push([-0.078 * Math.cos(t + 0.15), -0.07 - 0.07 * Math.sin(t + 0.15)]);
  }
  const bump = (d: number, w: number) => Math.exp(-(d * d) / (w * w));
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++) {
      const u = (x + 0.5) / N - 0.5;
      const v = (y + 0.5) / N - 0.5;
      const r = Math.hypot(u, v);
      let h = bump(r - 0.262, 0.011) + 0.55 * bump(r - 0.228, 0.006);
      if (r < 0.2) {
        let dm = 1;
        for (const [px, py] of pts) dm = Math.min(dm, Math.hypot(u - px, v - py));
        h += 0.9 * bump(dm, 0.016);
      }
      H[y * N + x] = h;
    }
  // tone: the pressed ridges catch light, the recess around them holds a little grime
  const color = canvasTexture(N, N, (c) => {
    const img = c.createImageData(N, N);
    for (let i = 0; i < N * N; i++) {
      const g = Math.round(255 * Math.min(1, 0.72 + 0.32 * H[i]));
      img.data[i * 4] = img.data[i * 4 + 1] = img.data[i * 4 + 2] = g;
      img.data[i * 4 + 3] = 255;
    }
    c.putImageData(img, 0, 0);
  });
  const normal = canvasTexture(
    N,
    N,
    (c) => {
      const img = c.createImageData(N, N);
      for (let y = 0; y < N; y++)
        for (let x = 0; x < N; x++) {
          const dx = H[y * N + Math.min(N - 1, x + 1)] - H[y * N + Math.max(0, x - 1)];
          const dy = H[Math.min(N - 1, y + 1) * N + x] - H[Math.max(0, y - 1) * N + x];
          const n = new THREE.Vector3(-dx * 2.4, dy * 2.4, 1).normalize();
          const i = (y * N + x) * 4;
          img.data[i] = (n.x * 0.5 + 0.5) * 255;
          img.data[i + 1] = (n.y * 0.5 + 0.5) * 255;
          img.data[i + 2] = (n.z * 0.5 + 0.5) * 255;
          img.data[i + 3] = 255;
        }
      c.putImageData(img, 0, 0);
    },
    false,
  );
  return { normal, color };
}

/** Laser-etched text round a carrier face, drawn for a RingGeometry of outer radius 1 (planar UVs). */
function etchTexture(text: string, rText: number) {
  return canvasTexture(1024, 1024, (c) => {
    c.clearRect(0, 0, 1024, 1024);
    c.translate(512, 512);
    c.fillStyle = '#ffffff';
    c.font = '700 38px "Archivo Variable", "Archivo", system-ui, sans-serif';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    const R = rText * 512;
    const chars = [...text];
    const step = (Math.PI * 2) / chars.length;
    chars.forEach((ch, i) => {
      c.save();
      c.rotate(i * step);
      c.translate(0, -R);
      c.fillText(ch, 0, 0);
      c.restore();
    });
  });
}

/* ------------------------------------------------------------------ surface detail (no UVs needed) */

/**
 * Procedural surface detail for the GLB parts, which carry no UVs. Computed from the position in the shaft's own frame
 * (its axis is world X; a turning shaft takes its detail round with it, see Frame), faded out where a pattern gets
 * finer than a pixel so nothing shimmers:
 *  - bump: [amplitude m, frequency 1/m] octaves of value noise (forging scale, powder-coat orange peel, moulded rubber)
 *  - turned: concentric turning marks in the roughness, rings by radius on faces and along X on cylinders.
 * `amp` scales the bump at runtime (0 for clear-coated carbon).
 */
type Surface = { key: string; bump?: [number, number][]; turned?: number; mottle?: [number, number] };
type SurfacedMaterial = THREE.MeshStandardMaterial & { userData: { cfgAmp?: { value: number }; cfgSurface?: Surface } };
/** No surface detail: the material only follows the shaft's frame (spin, whirl). */
const PLAIN: Surface = { key: 'plain' };

/**
 * Frame a material's parts live in: the turning shaft, or the parts that stand still (centre bearing carriers).
 *  - spin rotates world coordinates back into the shaft's own frame, so the procedural detail turns with the metal;
 *  - bow holds up to three tube spans (x0, x1, amplitude in m) that bow near their critical speed, along `whirl`
 *    (unit direction in world y, z; it turns with the shaft: a synchronous whirl).
 */
type Frame = { spin: { value: THREE.Matrix3 }; bow: { value: THREE.Vector4[] }; whirl: { value: THREE.Vector2 } };
const newFrame = (): Frame => ({
  spin: { value: new THREE.Matrix3() },
  bow: { value: [new THREE.Vector4(), new THREE.Vector4(), new THREE.Vector4()] },
  whirl: { value: new THREE.Vector2(1, 0) },
});

const GLSL_NOISE = /* glsl */ `
varying vec3 vCfgW;
varying vec3 vCfgN;
float cfgHash(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float cfgNoise(vec3 x) {
  vec3 i = floor(x); vec3 f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(cfgHash(i), cfgHash(i + vec3(1, 0, 0)), f.x), mix(cfgHash(i + vec3(0, 1, 0)), cfgHash(i + vec3(1, 1, 0)), f.x), f.y),
             mix(mix(cfgHash(i + vec3(0, 0, 1)), cfgHash(i + vec3(1, 0, 1)), f.x), mix(cfgHash(i + vec3(0, 1, 1)), cfgHash(i + vec3(1, 1, 1)), f.x), f.y), f.z);
}
vec3 cfgBump(vec3 p, vec3 n, float h, float face) {
  vec3 sx = dFdx(p); vec3 sy = dFdy(p);
  vec3 r1 = cross(sy, n); vec3 r2 = cross(n, sx);
  float det = dot(sx, r1) * face;
  vec3 g = sign(det) * (dFdx(h) * r1 + dFdy(h) * r2);
  return normalize(abs(det) * n - g);
}
`;

function surface<T extends THREE.MeshStandardMaterial>(mat: T, s: Surface, frame: Frame): T {
  const amp = { value: 1 };
  (mat as SurfacedMaterial).userData.cfgAmp = amp;
  (mat as SurfacedMaterial).userData.cfgSurface = s;
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.cfgAmp = amp;
    sh.uniforms.cfgSpin = frame.spin;
    sh.uniforms.cfgBow = frame.bow;
    sh.uniforms.cfgWhirl = frame.whirl;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vCfgW;\nvarying vec3 vCfgN;\nuniform mat3 cfgSpin;\nuniform vec4 cfgBow[3];\nuniform vec2 cfgWhirl;')
      .replace(
        '#include <project_vertex>',
        `#include <project_vertex>
        {
          vec4 cfgP = modelMatrix * vec4(transformed, 1.0);
          vCfgW = cfgSpin * cfgP.xyz;
          vCfgN = normalize(mat3(modelMatrix) * objectNormal);
          float cfgB = 0.0;
          for (int i = 0; i < 3; i++) {
            float cfgT = clamp((cfgP.x - cfgBow[i].x) / max(cfgBow[i].y - cfgBow[i].x, 1e-4), 0.0, 1.0);
            cfgB += cfgBow[i].z * sin(3.14159265 * cfgT);
          }
          if (cfgB != 0.0) {
            cfgP.yz += cfgB * cfgWhirl;
            mvPosition = viewMatrix * cfgP;
            gl_Position = projectionMatrix * mvPosition;
          }
        }`,
      );
    let frag = sh.fragmentShader.replace('#include <common>', `#include <common>\nuniform float cfgAmp;\n${GLSL_NOISE}`);
    if (s.bump?.length) {
      const terms = s.bump
        .map(([a, f]) => `h += ${a.toExponential(3)} * cfgNoise(vCfgW * ${f.toFixed(1)}) * clamp(1.0 - px * ${(f * 2.2).toFixed(1)}, 0.0, 1.0);`)
        .join('\n');
      const bump = `{ float px = length(fwidth(vCfgW)); float h = 0.0;\n${terms}\nh *= cfgAmp; cfgH = h; normal = cfgBump(-vViewPosition, normal, h, faceDirection); }`;
      frag = frag
        .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\nfloat cfgH = 0.0;\n${bump}`)
        .replace(
          '#include <clearcoat_normal_fragment_maps>',
          '#include <clearcoat_normal_fragment_maps>\n#ifdef USE_CLEARCOAT\nclearcoatNormal = cfgBump(-vViewPosition, clearcoatNormal, cfgH * 0.6, faceDirection);\n#endif',
        );
    }
    if (s.mottle) {
      const [ma, mf] = s.mottle;
      frag = frag.replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
        { float px = length(fwidth(vCfgW));
          roughnessFactor = clamp(roughnessFactor * (1.0 + ${ma.toFixed(2)} * (cfgNoise(vCfgW * ${mf.toFixed(1)}) - 0.5) * clamp(1.0 - px * ${(mf * 2).toFixed(1)}, 0.0, 1.0)), 0.05, 1.0); }`,
      );
    }
    if (s.turned) {
      frag = frag.replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
        { vec3 nW = normalize(vCfgN); float px = length(fwidth(vCfgW));
          float ph = mix(vCfgW.x, length(vCfgW.yz), abs(nW.x));
          float fine = sin(ph * 17950.0) * clamp(1.0 - px / 0.00009, 0.0, 1.0);
          float band = (cfgNoise(vec3(ph * 900.0, 0.5, 0.5)) - 0.5) * clamp(1.0 - px / 0.0007, 0.0, 1.0);
          roughnessFactor = clamp(roughnessFactor * (1.0 + ${(0.18 * s.turned).toFixed(2)} * fine + ${(0.22 * s.turned).toFixed(2)} * band), 0.05, 1.0); }`,
      );
    }
    sh.fragmentShader = frag;
  };
  mat.customProgramCacheKey = () => `cfg-${s.key}`;
  return mat;
}

/* ------------------------------------------------------------------ materials */

function makeMaterials(frame: Frame, small: boolean) {
  const brushed = brushedTexture();
  brushed.repeat.set(3, 1);
  const { color: carbon, normal: carbonNormal } = carbonTextures(small ? 128 : 256);
  const spots = spotWeldNormalMap();
  const stampTex = capStampTexture();
  const stamp = stampTex.normal;
  const stampColor = stampTex.color;
  for (const t of [stamp, stampColor]) t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  const sf = <T extends THREE.MeshStandardMaterial>(mat: T, s: Surface) => surface(mat, s, frame);
  const phys = (p: THREE.MeshPhysicalMaterialParameters) => new THREE.MeshPhysicalMaterial(p);
  // forged yokes under satin powder coat: soft forging undulation plus a fine orange peel
  const forging: Surface = { key: 'forged', bump: [[7e-5, 560], [8e-5, 1400], [3.2e-5, 3200]], mottle: [0.3, 1100] };
  const peel: Surface = { key: 'peel', bump: [[1.3e-5, 1150], [4e-5, 90]] };
  const moulded: Surface = { key: 'moulded', bump: [[1.2e-5, 2200], [6e-5, 300]] };
  const turned: Surface = { key: 'turned', turned: 1 };
  const decal = (map: THREE.Texture | null = null) =>
    sf(new THREE.MeshStandardMaterial({ map, roughness: 0.42, metalness: 0, alphaTest: 0.5, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }), PLAIN);
  return {
    brushed,
    carbon,
    carbonNormal,
    /** ripple relief of the weld beads, one texture per weld style in use (see rippleFor) */
    ripples: new Map<WeldStyle, THREE.Texture>(),
    spots,
    stamp,
    stampColor,
    // real-part materials (GLB meshes carry no UVs: detail comes from surface())
    // satin powder coat: a dielectric (no metalness), broad soft sheen, thin low-gloss top coat
    paint: sf(phys({ color: 0x131416, metalness: 0, roughness: 0.6, clearcoat: 0.08, clearcoatRoughness: 0.5 }), forging),
    weld: sf(phys({ color: 0x121315, metalness: 0, roughness: 0.46, clearcoat: 0.2, clearcoatRoughness: 0.36, vertexColors: true }), peel),
    // balance plates: bare zinc on a raw tube, painted with the shaft otherwise (applyFinish)
    weight: sf(phys({ color: 0x121315, metalness: 0, roughness: 0.46, clearcoat: 0.2, clearcoatRoughness: 0.36, normalMap: spots, normalScale: new THREE.Vector2(1.1, 1.1) }), peel),
    machined: sf(phys({ color: 0xc6c9ce, metalness: 1, roughness: 0.25 }), turned),
    faced: sf(phys({ color: 0xb2b5ba, metalness: 1, roughness: 0.32 }), turned),
    // caps are sprayed with the assembled shaft: dark semi-gloss so the chamfer and the clip still catch light
    cup: sf(phys({ color: 0x2a2c30, map: stampColor, metalness: 0.45, roughness: 0.34, clearcoat: 0.25, clearcoatRoughness: 0.3, normalMap: stamp, normalScale: new THREE.Vector2(1.2, 1.2) }), { key: 'cup', bump: [[1.2e-5, 1500]] }),
    // snap rings and small hardware: blued spring steel, a step brighter than the sprayed caps so the ring reads
    oxide: sf(phys({ color: 0x303236, metalness: 0.9, roughness: 0.26 }), { key: 'oxide', bump: [[1e-5, 2000]] }),
    // spot-faced seat round the bearing bores: machined, then sprayed thin with the shaft
    spot: sf(phys({ color: 0x2c2e32, metalness: 0.6, roughness: 0.42, clearcoat: 0.2, clearcoatRoughness: 0.35 }), turned),
    // forged spider seen through the forks: dark phosphated steel (bright trunnions only where ground)
    cross: sf(phys({ color: 0x55585e, metalness: 1, roughness: 0.42 }), PLAIN),
    zinc: sf(phys({ color: 0xbcc0c3, metalness: 1, roughness: 0.34 }), { key: 'zinc', bump: [[8e-6, 2600]] }),
    zincDark: sf(phys({ color: 0x8b8f94, metalness: 1, roughness: 0.46 }), { key: 'zincdark', bump: [[8e-6, 2600]] }),
    bronze: sf(phys({ color: 0xb98a63, metalness: 1, roughness: 0.32 }), PLAIN),
    seal: sf(phys({ color: 0x0d0d0f, metalness: 0, roughness: 0.55 }), PLAIN),
    rubberDisc: sf(phys({ color: 0x1a1b1d, metalness: 0, roughness: 0.84, sheen: 0.3, sheenRoughness: 0.8, sheenColor: 0x2a2b2e }), moulded),
    // black anodised billet (JXB): satin, bead-blasted, soft broad highlights
    anodized: sf(phys({ color: 0x18191c, metalness: 0.55, roughness: 0.34, clearcoat: 0.12, clearcoatRoughness: 0.4 }), { key: 'anod', bump: [[6e-6, 3000]] }),
    // cast aluminium (OEM carrier arch): grey, dull, fine casting skin
    cast: sf(phys({ color: 0xa9adb2, metalness: 1, roughness: 0.56 }), { key: 'cast', bump: [[2.6e-5, 900], [8e-6, 3000]], mottle: [0.35, 500] }),
    // machined aluminium (Cardanic PU housing): turned band, bright but not chrome
    billetBare: sf(phys({ color: 0xd3d6da, metalness: 1, roughness: 0.3 }), turned),
    insert: phys({ color: 0x0f0f11, metalness: 0, roughness: 0.62 }),
    // vertex colours carry the heat tint next to the welds of a bare tube (white everywhere else)
    tube: sf(phys({ color: 0x111214, metalness: 0, roughness: 0.4, clearcoat: 0.2, clearcoatRoughness: 0.32, vertexColors: true }), peel),
    steel: sf(phys({ color: 0xc3c6cb, metalness: 1, roughness: 0.3 }), turned),
    forged: sf(phys({ color: 0x131416, metalness: 0, roughness: 0.5, clearcoat: 0.14, clearcoatRoughness: 0.42 }), forging),
    darkSteel: sf(phys({ color: 0x5d6168, metalness: 1, roughness: 0.38 }), turned),
    blackOxide: sf(phys({ color: 0x232427, metalness: 0.85, roughness: 0.42 }), { key: 'oxide', bump: [[1e-5, 2000]] }),
    rubber: sf(phys({ color: 0x222326, metalness: 0, roughness: 0.92, sheen: 0.35, sheenRoughness: 0.85, sheenColor: 0x34353a }), moulded),
    // cast polyurethane: saturated orange (kept below clipping so the tone mapper does not wash it to salmon)
    // (not tone mapped: AgX washes a lit saturated orange to salmon; the PU in the photos is a deep cast orange)
    pu85: phys({ color: 0xd9570b, metalness: 0, roughness: 0.4, clearcoat: 0.3, clearcoatRoughness: 0.3, toneMapped: false }),
    pu95: phys({ color: 0xc23e08, metalness: 0, roughness: 0.38, clearcoat: 0.3, clearcoatRoughness: 0.3, toneMapped: false }),
    puDeep: phys({ color: 0x5a1e04, metalness: 0, roughness: 0.6, toneMapped: false }),
    splines: sf(phys({ color: 0x5e6167, metalness: 1, roughness: 0.52 }), { key: 'oxide', bump: [[1e-5, 2000]] }),
    billet: sf(phys({ color: 0xc9ccd2, metalness: 1, roughness: 0.22, roughnessMap: brushed, anisotropy: 0.4 }), PLAIN),
    bracket: phys({ color: 0x17181b, metalness: 0.55, roughness: 0.5, clearcoat: 0.3 }),
    accent: sf(phys({ color: 0xff5b14, metalness: 0, roughness: 0.42, clearcoat: 0.45, clearcoatRoughness: 0.3 }), { key: 'accent', bump: [[1.3e-5, 1150]] }),
    label: decal(),
    arrow: decal(),
    etch: new THREE.MeshStandardMaterial({ color: 0xf2f3f5, emissive: 0x3a3b3d, roughness: 0.6, metalness: 0, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }),
  };
}

function applyFinish(m: Mats, n: NormalizedShaft, small: boolean) {
  const t = m.tube;
  t.map = null;
  t.roughnessMap = null;
  t.normalMap = null;
  t.color.set(0xffffff);
  const carbonLook = n.material === 'carbon' && (n.finish === 'carbon_clear' || n.finish === 'raw_clear');
  const amp = (t as SurfacedMaterial).userData.cfgAmp;
  if (amp) amp.value = carbonLook || n.finish === 'gloss_black' ? 0.15 : n.finish === 'raw_clear' ? 0.3 : 1;
  if (carbonLook) {
    // woven tows under a smooth clear coat: the weave catches the light tow by tow, the resin on top stays glossy
    Object.assign(t, { map: m.carbon, normalMap: m.carbonNormal, metalness: 0.15, roughness: 0.34, clearcoat: 1, clearcoatRoughness: 0.035 });
    t.normalScale.setScalar(0.3);
  } else if (n.finish === 'gloss_black') {
    t.color.set(0x09090a);
    Object.assign(t, { metalness: 0, roughness: 0.2, clearcoat: 1, clearcoatRoughness: 0.03 });
  } else if (n.finish === 'raw_clear') {
    t.color.set(n.material === 'aluminium' ? 0xc8ccd1 : n.material === 'chromoly' ? 0x8f949b : 0x7f8389);
    Object.assign(t, { metalness: 1, roughness: 0.3, roughnessMap: m.brushed, clearcoat: 1, clearcoatRoughness: 0.08 });
  } else {
    // satin black powder coat
    t.color.set(0x111214);
    Object.assign(t, { metalness: 0, roughness: 0.4, clearcoat: 0.2, clearcoatRoughness: 0.32 });
  }
  // the shader only changes with the set of maps: a new colour or gloss is just uniforms
  const maps = `${!!t.map}|${!!t.roughnessMap}|${!!t.normalMap}`;
  if (t.userData.maps !== maps) {
    t.userData.maps = maps;
    t.needsUpdate = true;
  }
  // yokes and weld beads are painted with the assembled shaft; bare metal tubes keep painted forgings
  const gloss = n.finish === 'gloss_black';
  Object.assign(m.paint, gloss ? { roughness: 0.3, clearcoat: 1, clearcoatRoughness: 0.06 } : { roughness: 0.5, clearcoat: 0.14, clearcoatRoughness: 0.42 });
  // carbon tubes are bonded to their steel ends (smooth collar); metal tubes get the weld of their material (look.ts)
  const w = m.weld;
  const wt = m.weight;
  const style = weldStyle(n.material);
  const ripple = style ? rippleFor(m, style, small) : null;
  if (w.normalMap !== ripple) {
    if (!w.normalMap !== !ripple) w.needsUpdate = true;
    w.normalMap = ripple;
  }
  if (n.finish === 'raw_clear' && style) {
    // bare metal under clear coat: the bead keeps its own duller colour, the balance plates are plain steel
    w.color.setHex(style.bare.color);
    Object.assign(w, { metalness: style.bare.metalness, roughness: style.bare.roughness, clearcoat: 0.3, clearcoatRoughness: 0.2 });
    w.normalScale.setScalar(1);
    const b = LOOK.balance.bare;
    wt.color.setHex(b.color);
    Object.assign(wt, { metalness: b.metalness, roughness: b.roughness, clearcoat: 0.6, clearcoatRoughness: 0.2 });
  } else {
    // the paint film softens the ripples a little
    w.normalScale.setScalar(gloss ? 0.7 : 0.82);
    for (const x of [w, wt]) {
      x.color.set(gloss ? 0x09090a : 0x121315);
      Object.assign(x, { metalness: 0, roughness: gloss ? 0.3 : 0.48, clearcoat: gloss ? 1 : 0.14, clearcoatRoughness: gloss ? 0.08 : 0.4 });
    }
  }
}

/** Ripple relief of a weld style, generated the first time a build uses it. */
function rippleFor(m: Mats, style: WeldStyle, small: boolean) {
  let t = m.ripples.get(style);
  if (!t) {
    t = rippleNormalMap(style, small);
    m.ripples.set(style, t);
  }
  return t;
}

/** Replaces the plain glTF materials of a real part with the viewer's physical materials, by material name. */
function glbMaterial(m: Mats, name: string): THREE.Material | null {
  const s = name.toLowerCase();
  if (s.startsWith('paint')) return m.paint;
  if (s.includes('steel_machined')) return m.machined;
  if (s.includes('steel_faced')) return m.faced;
  if (s.includes('steel_cup')) return m.cup;
  if (s.includes('steel_spot')) return m.spot;
  if (s.includes('steel_cross')) return m.cross;
  if (s.includes('black_oxide') || s.includes('steel_cast')) return m.oxide;
  if (s.includes('zinc_dark')) return m.zincDark;
  if (s.includes('zinc')) return m.zinc;
  if (s.includes('bronze')) return m.bronze;
  if (s.includes('rubber_disc')) return m.rubberDisc;
  if (s.includes('rubber_seal')) return m.seal;
  if (s.includes('rubber') || s.includes('support_bush')) return m.rubber;
  if (s.includes('support_bracket')) return m.zinc;
  return null;
}

const supportMat = (m: Mats, s: SupportType | undefined) => (s === 'cardanic_pu' ? m.pu85 : s === 'cardanic_pu95' ? m.pu95 : m.rubber);

/* ------------------------------------------------------------------ procedural stand-ins */

function polarShape(lobes: number, rHub: number, rTip: number, k = 1.4, phase = 0, samples = 160) {
  const s = new THREE.Shape();
  for (let i = 0; i <= samples; i++) {
    const a = (i / samples) * Math.PI * 2;
    const w = lobes > 0 ? Math.pow((1 + Math.cos(lobes * (a - phase))) / 2, k) : 1;
    const r = rHub + (rTip - rHub) * w;
    const x = r * Math.cos(a);
    const y = r * Math.sin(a);
    if (i === 0) s.moveTo(x, y);
    else s.lineTo(x, y);
  }
  return s;
}

function gearShape(teeth: number, r: number, h: number) {
  const s = new THREE.Shape();
  const n = teeth * 8;
  for (let i = 0; i <= n; i++) {
    const a = (i / n) * Math.PI * 2;
    const rr = r - h / 2 + (h / 2) * Math.max(-1, Math.min(1, Math.sin(teeth * a) * 2.5));
    if (i === 0) s.moveTo(rr * Math.cos(a), rr * Math.sin(a));
    else s.lineTo(rr * Math.cos(a), rr * Math.sin(a));
  }
  return s;
}

/** Builds geometry toward -X from the weld origin. Distances are "t", measured along -X. */
class PB {
  g = new THREE.Group();
  constructor(public M: Mats) {}
  add<T extends THREE.Mesh>(m: T): T {
    m.castShadow = true;
    m.receiveShadow = true;
    this.g.add(m);
    return m;
  }
  /** Solid of revolution from [t, r] points (t along -X). */
  lathe(pts: [number, number][], mat: THREE.Material, segs = 44) {
    const geo = new THREE.LatheGeometry(pts.map(([t, r]) => new THREE.Vector2(Math.max(r, 0.0004), t)), segs);
    geo.rotateZ(Math.PI / 2);
    return this.add(new THREE.Mesh(geo, mat));
  }
  /** Closed ring of revolution between radii ri..ro and t0..t1. */
  ring(t0: number, t1: number, ri: number, ro: number, mat: THREE.Material, bevel = 0.002) {
    return this.lathe(
      [
        [t0, ri],
        [t0, ro - bevel],
        [t0 + bevel, ro],
        [t1 - bevel, ro],
        [t1, ro - bevel],
        [t1, ri],
        [t0, ri],
      ],
      mat,
    );
  }
  disk(t0: number, t1: number, r: number, mat: THREE.Material, bevel = 0.0015) {
    return this.lathe(
      [
        [t0, 0],
        [t0, r - bevel],
        [t0 + bevel, r],
        [t1 - bevel, r],
        [t1, r - bevel],
        [t1, 0],
      ],
      mat,
    );
  }
  box(sx: number, sy: number, sz: number, t: number, y: number, z: number, mat: THREE.Material, r = 0.0025) {
    const m = this.add(new THREE.Mesh(new RoundedBoxGeometry(sx, sy, sz, 2, Math.min(r, sx / 2.2, sy / 2.2, sz / 2.2)), mat));
    m.position.set(-t, y, z);
    return m;
  }
  /** Cylinder along an axis through (-t, y, z). */
  cyl(r: number, h: number, axis: 'x' | 'y' | 'z', t: number, y: number, z: number, mat: THREE.Material, segs = 24) {
    const geo = new THREE.CylinderGeometry(r, r, h, segs);
    if (axis === 'x') geo.rotateZ(Math.PI / 2);
    if (axis === 'z') geo.rotateX(Math.PI / 2);
    const m = this.add(new THREE.Mesh(geo, mat));
    m.position.set(-t, y, z);
    return m;
  }
  /** Extruded YZ plate from t0 to t0 + depth. */
  plate(shape: THREE.Shape, t0: number, depth: number, mat: THREE.Material) {
    const geo = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: true, bevelThickness: 0.001, bevelSize: 0.001, bevelSegments: 2, curveSegments: 6 });
    geo.rotateY(-Math.PI / 2);
    const m = this.add(new THREE.Mesh(geo, mat));
    m.position.x = -t0;
    return m;
  }
  bolts(count: number, radius: number, t0: number, mat: THREE.Material, phase = 0, r = 0.0055, h = 0.007) {
    for (let i = 0; i < count; i++) {
      const a = phase + (i / count) * Math.PI * 2;
      this.cyl(r, h, 'x', t0 + h / 2, radius * Math.cos(a), radius * Math.sin(a), mat, 6);
    }
  }
}

/** U-joint: cross, four caps and two yokes centered at t = tc. Sized for a 1350 series. */
function ujointCore(b: PB, tc: number) {
  const M = b.M;
  b.cyl(0.0078, 0.07, 'y', tc, 0, 0, M.steel, 20);
  b.cyl(0.0078, 0.07, 'z', tc, 0, 0, M.steel, 20);
  for (const s of [-1, 1]) {
    b.cyl(0.0118, 0.013, 'y', tc, s * 0.034, 0, M.steel, 24);
    b.cyl(0.0118, 0.013, 'z', tc, 0, s * 0.034, M.steel, 24);
    b.box(0.046, 0.013, 0.034, tc - 0.006, s * 0.0395, 0, M.forged);
    b.box(0.046, 0.034, 0.013, tc + 0.006, 0, s * 0.0395, M.forged);
  }
  b.disk(tc - 0.04, tc - 0.022, 0.033, M.forged);
  b.disk(tc + 0.022, tc + 0.04, 0.033, M.forged);
}

function flangeShape(type: FlangeType | undefined) {
  if (type === 'flex_3arm') return { shape: polarShape(3, 0.027, 0.06, 1.6), bolts: 3, r: 0.047 };
  if (type === 'lobed_4arm') return { shape: polarShape(4, 0.04, 0.06, 1.2, Math.PI / 4), bolts: 4, r: 0.047, phase: Math.PI / 4 };
  return { shape: polarShape(0, 0.058, 0.058), bolts: type === 'round_6' ? 6 : 4, r: 0.046, phase: Math.PI / (type === 'round_6' ? 6 : 4) };
}

function endFitting(b: PB, t0: number, end: 'flange' | 'slip' | 'weld', fit: EndFitting): number {
  const M = b.M;
  if (end === 'flange') {
    const f = flangeShape(fit.flange);
    b.plate(f.shape, t0, 0.011, M.darkSteel);
    b.bolts(f.bolts, f.r, t0 + 0.011, M.blackOxide, f.phase ?? 0);
    return t0 + 0.018;
  }
  if (end === 'slip') {
    const rs = Math.max(0.0245, (fit.splineDiaMm ?? 35) / 2000 + 0.007);
    b.lathe(
      [
        [t0, 0],
        [t0, 0.03],
        [t0 + 0.012, 0.03],
        [t0 + 0.024, rs],
        [t0 + 0.118, rs],
        [t0 + 0.121, rs - 0.002],
        [t0 + 0.121, 0],
      ],
      M.steel,
    );
    b.ring(t0 + 0.121, t0 + 0.129, 0.008, rs - 0.0015, M.rubber, 0.0015);
    const sr = (fit.splineDiaMm ?? 35) / 2000;
    b.plate(gearShape(Math.max(10, Math.min(48, fit.splines ?? 32)), sr, 0.0018), t0 + 0.129, 0.034, M.darkSteel);
    return t0 + 0.163;
  }
  b.lathe(
    [
      [t0, 0],
      [t0, 0.03],
      [t0 + 0.02, 0.028],
      [t0 + 0.022, 0.034],
      [t0 + 0.048, 0.034],
      [t0 + 0.05, 0],
    ],
    M.forged,
  );
  return t0 + 0.05;
}

function buildUJEnd(M: Mats, end: 'flange' | 'slip' | 'weld', fit: EndFitting, cores = 1): Measured {
  const b = new PB(M);
  const weldR = 0.0315;
  b.lathe(
    [
      [0, 0],
      [0, weldR],
      [0.004, weldR + 0.0012],
      [0.014, weldR + 0.0012],
      [0.022, 0.028],
      [0.026, 0],
    ],
    M.forged,
  );
  let tc = 0.064;
  ujointCore(b, tc);
  if (cores === 2) {
    b.lathe(
      [
        [tc + 0.036, 0],
        [tc + 0.036, 0.034],
        [tc + 0.042, 0.038],
        [tc + 0.074, 0.038],
        [tc + 0.08, 0.034],
        [tc + 0.08, 0],
      ],
      M.forged,
    );
    tc += 0.116;
    ujointCore(b, tc);
  }
  const len = endFitting(b, tc + 0.04, end, fit);
  return { root: b.g, len, weldR: weldR + 0.0012 };
}

function buildCVEnd(M: Mats, fit: EndFitting): Measured {
  const b = new PB(M);
  const pcdR = (fit.cvPcdMm ?? 100) / 2000;
  const hr = pcdR + 0.012;
  const weldR = 0.03;
  b.lathe(
    [
      [0, 0],
      [0, weldR],
      [0.012, weldR],
      [0.016, 0.022],
      [0.018, 0],
    ],
    M.steel,
  );
  const boot: [number, number][] = [[0.014, 0]];
  const N = 40;
  for (let i = 0; i <= N; i++) {
    const u = i / N;
    const base = 0.02 + (hr - 0.03) * smooth(u);
    boot.push([0.014 + u * 0.044, base + 0.0045 * (0.5 - 0.5 * Math.cos(u * Math.PI * 2 * 4))]);
  }
  boot.push([0.058, 0]);
  b.lathe(boot, M.rubber, 48);
  b.disk(0.058, 0.1, hr, M.steel, 0.003);
  b.ring(0.1, 0.103, 0.012, pcdR - 0.008, M.darkSteel, 0.001);
  const bolts = Math.max(3, Math.min(12, fit.cvBolts ?? 6));
  b.bolts(bolts, pcdR, 0.1, M.blackOxide, Math.PI / bolts, 0.0052, 0.008);
  return { root: b.g, len: 0.108, weldR };
}

function flexCore(b: PB, t0: number) {
  const M = b.M;
  b.plate(polarShape(3, 0.026, 0.058, 1.6), t0, 0.011, M.darkSteel);
  b.plate(polarShape(6, 0.06, 0.07, 0.9), t0 + 0.012, 0.026, M.rubber);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    b.cyl(0.0085, 0.03, 'x', t0 + 0.025, 0.049 * Math.cos(a), 0.049 * Math.sin(a), M.steel, 16);
  }
  const companion = b.plate(polarShape(3, 0.026, 0.058, 1.6, Math.PI / 3), t0 + 0.039, 0.011, M.darkSteel);
  companion.castShadow = true;
  b.bolts(3, 0.049, t0 + 0.05, M.blackOxide, Math.PI / 3, 0.0065, 0.008);
  b.bolts(3, 0.049, t0 - 0.008, M.blackOxide, 0, 0.0065, 0.008);
  return t0 + 0.058;
}

function buildFlexEnd(M: Mats): Measured {
  const b = new PB(M);
  const weldR = 0.03;
  b.lathe(
    [
      [0, 0],
      [0, weldR],
      [0.012, weldR],
      [0.018, 0.024],
      [0.02, 0],
    ],
    M.forged,
  );
  const t = flexCore(b, 0.02);
  b.disk(t - 0.004, t + 0.008, 0.013, M.steel);
  return { root: b.g, len: t + 0.008, weldR };
}

/** Procedural centre section for joints without a GLB (CV, double cardan, flex disc): stub, bearing, joint core. */
function buildCenter(M: Mats, joint: JointType): Measured {
  const b = new PB(M);
  const weldR = 0.03;
  const tS = 0.06;
  b.lathe(
    [
      [0, 0],
      [0, weldR],
      [0.012, weldR],
      [0.022, 0.022],
      [0.09, 0.022],
      [0.092, 0],
    ],
    M.forged,
  );
  // sealed bearing on the stub; the carrier round it is added by the scene at its own size
  b.ring(tS - 0.011, tS + 0.011, 0.0215, 0.031, M.machined, 0.0008);
  b.ring(tS - 0.0112, tS - 0.0102, 0.024, 0.029, M.seal, 0.0003);
  // joint core, scaled by series for U-joints
  const core = new PB(M);
  const tc = 0.13;
  let after = 0.04;
  if (isUJ(joint)) ujointCore(core, 0);
  else if (joint === 'double_cardan') {
    ujointCore(core, 0);
    core.disk(0.036, 0.08, 0.038, M.forged);
    ujointCore(core, 0.116);
    after = 0.156;
  } else if (joint === 'cv') {
    core.disk(-0.024, 0.024, 0.062, M.zincDark, 0.003);
    core.bolts(6, 0.05, 0.024, M.blackOxide, Math.PI / 6);
    core.lathe(
      [
        [0.024, 0],
        [0.024, 0.045],
        [0.05, 0.026],
        [0.06, 0],
      ],
      M.rubber,
    );
    after = 0.06;
  } else {
    flexCore(core, -0.029);
    after = 0.03;
  }
  const s = SERIES_SCALE[joint] ?? 1;
  core.g.scale.setScalar(s);
  core.g.position.x = -tc;
  b.g.add(core.g);
  const tEnd = tc + after * s + 0.012;
  const span = tEnd + 0.026;
  b.lathe(
    [
      [tEnd - 0.002, 0],
      [tEnd - 0.002, 0.026],
      [span - 0.012, 0.03],
      [span, 0.03],
      [span, 0],
    ],
    M.forged,
  );
  b.g.scale.x = -1; // authored toward -X, the center part extends +X
  const w = new THREE.Group();
  w.add(b.g);
  return { root: w, len: 0, span, weldR, weldR2: 0.03, jointAt: tc, bearingAt: tS, bearingR: 0.031, stubR: 0.022 };
}

/* ------------------------------------------------------------------ option-driven hardware */

/** Mirrors a geometry through z = 0 and keeps it front facing (winding and normals fixed). */
function mirrorZ(geo: THREE.BufferGeometry) {
  geo.scale(1, 1, -1);
  const idx = geo.getIndex();
  if (idx) {
    for (let i = 0; i < idx.count; i += 3) {
      const t = idx.getX(i + 1);
      idx.setX(i + 1, idx.getX(i + 2));
      idx.setX(i + 2, t);
    }
    idx.needsUpdate = true;
  } else {
    for (const name of Object.keys(geo.attributes)) {
      const a = geo.getAttribute(name) as THREE.BufferAttribute;
      for (let i = 0; i < a.count; i += 3)
        for (let c = 0; c < a.itemSize; c++) {
          const t = a.getComponent(i + 1, c);
          a.setComponent(i + 1, c, a.getComponent(i + 2, c));
          a.setComponent(i + 2, c, t);
        }
      a.needsUpdate = true;
    }
  }
  const nor = geo.getAttribute('normal') as THREE.BufferAttribute | undefined;
  if (nor) {
    for (let i = 0; i < nor.count; i++) nor.setZ(i, -nor.getZ(i));
    nor.needsUpdate = true;
  }
  return geo;
}

/**
 * Horizontal mounting ear (thickness along Y, top face at yTop) reaching sideways to a hole at |z| = zHole, plus the
 * concave fillet web that blends it into a housing of radius R. side = +1 / -1 picks the +Z / -Z ear. All mm.
 */
function earGeometries(R: number, yTop: number, thick: number, width: number, zStart: number, zHole: number, endR: number, holeR: number, side: 1 | -1, slot = 0, square = false, fillet = 8) {
  const k = MM;
  const hw = width / 2;
  const plate = mmShape((s) => {
    if (square) {
      const zEnd = zHole + endR;
      const c = 5;
      s.moveTo(-hw * k, zStart * k);
      s.lineTo(hw * k, zStart * k);
      s.lineTo(hw * k, (zEnd - c) * k);
      s.quadraticCurveTo(hw * k, zEnd * k, (hw - c) * k, zEnd * k);
      s.lineTo((-hw + c) * k, zEnd * k);
      s.quadraticCurveTo(-hw * k, zEnd * k, -hw * k, (zEnd - c) * k);
      s.lineTo(-hw * k, zStart * k);
    } else {
      s.moveTo(-hw * k, zStart * k);
      s.lineTo(hw * k, zStart * k);
      s.lineTo(hw * k, zHole * k);
      s.absarc(0, zHole * k, hw * k, 0, Math.PI, false);
      s.lineTo(-hw * k, zStart * k);
    }
    const h = new THREE.Path();
    if (slot > 0) {
      h.moveTo(holeR * k, (zHole - slot / 2) * k);
      h.lineTo(holeR * k, (zHole + slot / 2) * k);
      h.absarc(0, (zHole + slot / 2) * k, holeR * k, 0, Math.PI, false);
      h.lineTo(-holeR * k, (zHole - slot / 2) * k);
      h.absarc(0, (zHole - slot / 2) * k, holeR * k, Math.PI, Math.PI * 2, false);
    } else h.absarc(0, zHole * k, holeR * k, 0, Math.PI * 2, false);
    s.holes.push(h);
  });
  const pg = plateGeo(plate, thick, 0.8);
  pg.rotateX(Math.PI / 2); // shape (x, z) -> world (x, -depth, z)
  pg.translate(0, yTop * k, 0);
  // fillet web between the ear's top face and the housing (cross-section in Z-Y, extruded along X)
  const yc = yTop + fillet;
  const zc = Math.sqrt(Math.max((R + fillet) ** 2 - yc * yc, 1));
  const tz = (zc * R) / (R + fillet);
  const ty = (yc * R) / (R + fillet);
  const zIn = Math.sqrt(Math.max(R * R - yTop * yTop, 1)) - 5;
  const web = mmShape((s) => {
    s.moveTo(zIn * k, yTop * k);
    s.lineTo(zc * k, yTop * k);
    const a0 = -Math.PI / 2;
    let a1 = Math.atan2(ty - yc, tz - zc);
    if (a1 > a0) a1 -= Math.PI * 2; // sweep through the side facing the corner
    for (let i = 1; i <= 8; i++) {
      const a = a0 + ((a1 - a0) * i) / 8;
      s.lineTo((zc + fillet * Math.cos(a)) * k, (yc + fillet * Math.sin(a)) * k);
    }
    s.lineTo((tz - 5) * k, (ty - 5) * k);
    s.lineTo(zIn * k, (yTop + 0.5) * k);
  });
  const wg = plateGeo(web, width - 1, 0);
  // shape (z, y) extruded along +Z: map (a, b, d) -> (x = d, y = b, z = a)
  const pos = wg.getAttribute('position') as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const a = pos.getX(i);
    const b = pos.getY(i);
    const d = pos.getZ(i);
    pos.setXYZ(i, d - (width - 1) * k * 0.5, b, a);
  }
  // that swap is a reflection: flip the winding back
  const idx = wg.getIndex();
  if (idx) {
    for (let i = 0; i < idx.count; i += 3) {
      const t = idx.getX(i + 1);
      idx.setX(i + 1, idx.getX(i + 2));
      idx.setX(i + 2, t);
    }
  } else {
    const uv = wg.getAttribute('uv') as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i += 3) {
      const t = [pos.getX(i + 1), pos.getY(i + 1), pos.getZ(i + 1)];
      pos.setXYZ(i + 1, pos.getX(i + 2), pos.getY(i + 2), pos.getZ(i + 2));
      pos.setXYZ(i + 2, t[0], t[1], t[2]);
      if (uv) {
        const u = [uv.getX(i + 1), uv.getY(i + 1)];
        uv.setXY(i + 1, uv.getX(i + 2), uv.getY(i + 2));
        uv.setXY(i + 2, u[0], u[1]);
      }
    }
  }
  const wgs = creased(wg, 20);
  wg.dispose();
  if (side < 0) {
    mirrorZ(pg);
    mirrorZ(wgs);
  }
  return [pg, wgs];
}

/**
 * Centre-support carrier round a bearing at x = 0 (shaft axis X), built at its real size whatever the joint series.
 *  - jxb: black anodised billet ring, laser-etched face, recessed black split insert, stepped boot toward the front
 *    tube, two drilled ears low on the sides, a set screw (bmw-m3-g80 / jxb photos)
 *  - cardanic_pu / pu95: machined aluminium band, orange PU insert with a face lip and a raised collar, flat bar tabs
 *    with slotted holes (pu-bmw photo); orange powder coat when accented
 *  - oem_rubber: rubber donut in a pressed steel ring with a stamped zinc hat bracket and stiffened ears
 * boreR: outer radius of the bearing race (m); stubR: radius of the shaft in front of it (m).
 */
function buildCarrier(M: Mats, support: SupportType | undefined, accent: boolean, boreR: number, stubR: number, etch: THREE.Texture | null) {
  const g = new THREE.Group();
  const rb = Math.max(34, boreR / MM + 0.6);
  const add = (geo: THREE.BufferGeometry, mat: THREE.Material, shadow = true) => {
    const m = mesh(geo, mat, shadow);
    g.add(m);
    return m;
  };
  if (support === 'jxb') {
    const Ro = 58;
    const Ri = 47;
    const housing = accent ? M.accent : M.anodized;
    add(latheX(filleted([[-18, Ri + 0.8], [-18, Ro - 1.4], [-16.6, Ro], [16.6, Ro], [18, Ro - 1.4], [18, Ri + 0.8], [17.2, Ri], [-17.2, Ri]], 0.9, 2, true), 96), housing);
    // recessed black split insert round the bearing
    add(latheX([[16.5, rb], [-15.6, rb], [-16.4, rb + 0.8], [-16.4, Ri - 0.5], [16.5, Ri - 0.5], [16.5, rb]], 72), M.insert);
    for (const sgn of [1, -1]) {
      const split = new THREE.BoxGeometry(0.0007, 0.0007, (Ri - rb - 1) * MM);
      split.translate(-16.45 * MM, 0, sgn * ((Ri + rb) / 2) * MM);
      add(split, M.seal, false);
    }
    // stepped boot from the insert toward the front tube
    const r0 = Math.max(rb + 5, 40);
    const r1 = Math.max(stubR / MM + 1.5, 20);
    const steps = 3;
    const pts: [number, number][] = [[-15, r1 - 1.5], [-15, r0 - 1]];
    let x = -16.5;
    for (let i = 0; i < steps; i++) {
      const r = r0 - ((r0 - r1) * i) / steps;
      const rn = r0 - ((r0 - r1) * (i + 1)) / steps;
      pts.push([x, r], [x - 5.2, r], [x - 6, rn + 0.6]);
      x -= 6;
    }
    pts.push([x - 2.5, r1], [x - 3, r1 - 1.5]);
    // traverse clockwise: reverse the list (it was built from the carrier outward)
    add(latheX(filleted(pts.reverse(), 0.5, 2), 72), M.insert);
    // ears low on both sides, drilled with big mounting eyes
    for (const side of [1, -1] as const) for (const geo of earGeometries(Ro, -0.6 * Ro + 3.5, 7, 32, 36, 84, 16, 8.4, side, 0, false, 9)) add(geo, housing);
    // set screw in the band
    const ss = new THREE.CylinderGeometry(2.6 * MM, 2.6 * MM, 1.4 * MM, 16);
    const ssm = add(ss, M.blackOxide, false);
    const a = 0.55;
    ssm.position.set(6 * MM, Math.cos(a) * (Ro - 0.3) * MM, Math.sin(a) * (Ro - 0.3) * MM);
    ssm.rotation.x = a;
    if (etch) {
      const ring = new THREE.RingGeometry(49.2 * MM, 56 * MM, 96, 1).rotateY(-Math.PI / 2).translate(-18.06 * MM, 0, 0);
      const mat = M.etch.clone();
      mat.map = etch;
      const em = add(ring, mat, false);
      em.userData.ownMaterial = true;
    }
  } else if (support === 'cardanic_pu' || support === 'cardanic_pu95') {
    const Ro = 60;
    const housing = accent ? M.accent : M.billetBare;
    add(latheX(filleted([[-22, 51], [-22, 59.2], [-21.2, Ro], [-3, Ro], [-2.4, 59.4], [2.4, 59.4], [3, Ro], [21.2, Ro], [22, 59.2], [22, 51], [21.4, 50.2], [-21.4, 50.2]], 0.6, 2, true), 96), housing);
    // orange insert: lip over the housing face, recess, raised collar round the bearing
    add(
      latheX(
        filleted(
          [[21.6, rb], [-31.2, rb], [-32, rb + 0.9], [-32, 36.8], [-31.2, 37.6], [-6, 37.6], [-6, 48.6], [-23, 48.6], [-23, 58.6], [-22.4, 59.2], [-22, 59.2], [-22, 50.6], [21.6, 50.6]],
          2.2,
          4,
          true,
        ),
        96,
      ),
      supportMat(M, support),
    );
    // the channel between the face lip and the raised sleeve sits in shadow
    add(latheX([[-8.8, 37.8], [-8.8, 48.4], [-8.05, 48.4], [-8.05, 37.8], [-8.8, 37.8]], 96), M.puDeep, false);
    add(latheX([[-17, 37.5], [-17, 37.66], [-8.1, 37.66], [-8.1, 37.5], [-17, 37.5]], 96), M.puDeep, false);
    add(latheX([[-16, 48.44], [-16, 48.56], [-8.1, 48.56], [-8.1, 48.44], [-16, 48.44]], 96), M.puDeep, false);
    for (const side of [1, -1] as const) for (const geo of earGeometries(Ro, -Ro + 5.2, 5.2, 38, 20, 80, 10, 4.6, side, 9, true, 10)) add(geo, housing);
  } else {
    // OEM: rubber donut, pressed steel ring, stamped hat bracket with ears at the centre line
    add(latheX(filleted([[19, rb], [-19, rb], [-20, rb + 1.5], [-20, 38], [-15, 43], [-15, 49], [-20, 53], [-20, 55.5], [20, 55.5], [20, 53], [15, 49], [15, 43], [20, 38], [20, rb + 1.5]], 1.2, 2, true), 72), M.rubber);
    add(latheX([[-20.8, 54.4], [-20.8, 57.2], [-20, 58], [20, 58], [20.8, 57.2], [20.8, 54.4], [20, 54.4], [20, 57], [-20, 57], [-20, 54.4], [-20.8, 54.4]], 96), M.zinc);
    // cast aluminium arch housing round the donut with two pocketed (ribbed) legs down to drilled feet, as on the
    // OEM carrier in the workshop photo
    add(latheX(filleted([[-17, 58.2], [-17, 62.6], [-15.4, 64.2], [15.4, 64.2], [17, 62.6], [17, 58.2], [-17, 58.2]], 1.2, 2), 96), M.cast);
    const leg = mmShape((sh) => {
      const P: [number, number][] = [[44.5, 46], [66, 34], [86, 0], [97, -38], [99, -44], [99, -51], [62, -51], [62, -44], [66, -36], [63.5, -8]];
      sh.moveTo(P[0][0] * MM, P[0][1] * MM);
      for (const [x, y] of P.slice(1)) sh.lineTo(x * MM, y * MM);
      sh.lineTo(P[0][0] * MM, P[0][1] * MM);
      const pocket = new THREE.Path();
      const Q: [number, number][] = [[61, 22], [76, 9], [86, -30], [70, -32]];
      pocket.moveTo(Q[0][0] * MM, Q[0][1] * MM);
      for (const [x, y] of Q.slice(1)) pocket.lineTo(x * MM, y * MM);
      pocket.lineTo(Q[0][0] * MM, Q[0][1] * MM);
      sh.holes.push(pocket);
    });
    const web = mmShape((sh) => {
      const Q: [number, number][] = [[61, 22], [76, 9], [86, -30], [70, -32]];
      sh.moveTo(Q[0][0] * MM, Q[0][1] * MM);
      for (const [x, y] of Q.slice(1)) sh.lineTo(x * MM, y * MM);
      sh.lineTo(Q[0][0] * MM, Q[0][1] * MM);
    });
    // shape (z, y) extruded along +Z, turned so the extrusion runs along X and the outline lies in Z-Y
    const toYZ = (geo: THREE.BufferGeometry, width: number) => {
      geo.rotateY(-Math.PI / 2);
      geo.translate((width / 2) * MM, 0, 0);
      return geo;
    };
    for (const side of [1, -1] as const) {
      const frame = toYZ(plateGeo(leg, 30, 1.4, 12), 30);
      const rib = toYZ(plateGeo(web, 7, 0.6, 12), 7);
      if (side < 0) {
        mirrorZ(frame);
        mirrorZ(rib);
      }
      add(frame, M.cast);
      add(rib, M.cast);
      const hole = new THREE.CircleGeometry(5.6 * MM, 24).rotateX(-Math.PI / 2);
      hole.translate(0, -43.9 * MM, side * 86 * MM);
      add(hole, M.seal, false);
    }
  }
  return g;
}

/** Thin decal patch wrapped on a cylinder of radius R: u runs along +X over len, v round the axis over arc (rad). */
function wrapPatch(R: number, len: number, arc: number, phase: number, flipU = false) {
  const nu = 6;
  const nv = 16;
  const pos: number[] = [];
  const nor: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  for (let j = 0; j <= nv; j++) {
    const a = phase - arc / 2 + (arc * j) / nv;
    const y = Math.cos(a);
    const z = Math.sin(a);
    for (let i = 0; i <= nu; i++) {
      pos.push((i / nu - 0.5) * len, y * R, z * R);
      nor.push(0, y, z);
      uv.push(flipU ? 1 - i / nu : i / nu, 1 - j / nv);
    }
  }
  for (let j = 0; j < nv; j++)
    for (let i = 0; i < nu; i++) {
      const a = j * (nu + 1) + i;
      const b = a + nu + 1;
      idx.push(a, b, a + 1, a + 1, b, b + 1);
    }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  return geo;
}

/* ------------------------------------------------------------------ GLB library */

/**
 * Draws the painted neck of a GLB part down to the tube where its weld is bigger than the tube (a 1410 yoke on an
 * 89 mm tube is made for that tube; the tube is never swaged up). necks: weld x in the part frame, the direction into
 * the part, and the radial factor at the weld; blended out over L1. Works on a copy of the geometry.
 */
/** Neck-fitted copies of library geometry, by source and fit: a diameter chosen before costs nothing the second time. */
type NeckCache = Map<string, THREE.BufferGeometry>;

function fitNecks(obj: THREE.Object3D, necks: { x: number; dir: 1 | -1; f: number }[], cache: NeckCache, L1 = 0.036) {
  obj.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(obj.matrixWorld).invert();
  const rel = new THREE.Matrix4();
  const relInv = new THREE.Matrix4();
  const v = new THREE.Vector3();
  const box = new THREE.Box3();
  const sig = necks.map((n) => `${n.x.toFixed(5)},${n.dir},${n.f.toFixed(5)}`).join(';');
  obj.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh || !/^paint/i.test(String(m.userData.glbMaterial ?? ''))) return;
    rel.multiplyMatrices(inv, m.matrixWorld);
    // most meshes of a part are nowhere near a weld: their box tells, and they are left alone
    if (!m.geometry.boundingBox) m.geometry.computeBoundingBox();
    box.copy(m.geometry.boundingBox!).applyMatrix4(rel);
    if (!necks.some((n) => (n.dir > 0 ? box.max.x > n.x - 0.003 && box.min.x < n.x + L1 : box.min.x < n.x + 0.003 && box.max.x > n.x - L1))) return;
    const src = m.geometry;
    const key = `${src.uuid}|${sig}|${rel.elements.map((e) => e.toFixed(6)).join(',')}`;
    const hit = cache.get(key);
    if (hit) {
      m.geometry = hit;
      return;
    }
    relInv.copy(rel).invert();
    // a copy of the positions only: normals, UVs and the index stay shared with the library part
    const geo = new THREE.BufferGeometry();
    geo.setIndex(src.index);
    for (const name of Object.keys(src.attributes)) geo.setAttribute(name, name === 'position' ? src.attributes[name].clone() : src.attributes[name]);
    for (const g of src.groups) geo.addGroup(g.start, g.count, g.materialIndex);
    const pos = geo.getAttribute('position') as THREE.BufferAttribute;
    // Where the part's axis is the mesh's own X (every library part), a vertex is tested on its raw X alone: the
    // thousands of vertices away from the necks cost one multiplication each instead of a full transform.
    const e = rel.elements;
    const plain = !(pos as unknown as { isInterleavedBufferAttribute?: boolean }).isInterleavedBufferAttribute && Math.abs(e[4]) < 1e-9 && Math.abs(e[8]) < 1e-9 && Math.abs(e[0]) > 1e-9;
    const raw = pos.array as ArrayLike<number>;
    const unit = pos.normalized ? (raw instanceof Int16Array ? 1 / 32767 : raw instanceof Uint16Array ? 1 / 65535 : raw instanceof Int8Array ? 1 / 127 : raw instanceof Uint8Array ? 1 / 255 : 1) : 1;
    const lo = Math.min(...necks.map((n) => (n.dir > 0 ? n.x - 0.003 : n.x - L1)));
    const hi = Math.max(...necks.map((n) => (n.dir > 0 ? n.x + L1 : n.x + 0.003)));
    let changed = false;
    for (let i = 0; i < pos.count; i++) {
      if (plain) {
        const x = e[0] * raw[i * 3] * unit + e[12];
        if (x < lo || x > hi) continue;
      }
      v.fromBufferAttribute(pos, i).applyMatrix4(rel);
      let k = 1;
      for (const n of necks) {
        const d = (v.x - n.x) * n.dir;
        if (d > -0.003 && d < L1) k *= 1 + (n.f - 1) * smoother(1 - Math.max(0, d) / L1);
      }
      if (Math.abs(k - 1) > 1e-6) {
        v.y *= k;
        v.z *= k;
        v.applyMatrix4(relInv);
        pos.setXYZ(i, v.x, v.y, v.z);
        changed = true;
      }
    }
    if (changed) {
      pos.needsUpdate = true;
      geo.computeBoundingBox();
      geo.computeBoundingSphere();
      m.geometry = geo;
      cache.set(key, geo);
    } else geo.dispose();
  });
}

function radiusNear(root: THREE.Object3D, x0: number, tol = 0.006) {
  let best = 0;
  const v = new THREE.Vector3();
  root.updateMatrixWorld(true);
  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    const pos = mesh.geometry.getAttribute('position');
    if (!pos) return;
    for (let i = 0; i < pos.count; i += 1) {
      v.fromBufferAttribute(pos as THREE.BufferAttribute, i).applyMatrix4(mesh.matrixWorld);
      if (Math.abs(v.x - x0) < tol) best = Math.max(best, Math.hypot(v.y, v.z));
    }
  });
  return best;
}

/** Sets every normal of a planar primitive to its mean direction snapped to the nearest axis (machined faces). */
function flattenNormals(geo: THREE.BufferGeometry) {
  const n = geo.getAttribute('normal') as THREE.BufferAttribute | undefined;
  if (!n) return;
  const avg = new THREE.Vector3();
  for (let i = 0; i < n.count; i++) avg.x += n.getX(i), (avg.y += n.getY(i)), (avg.z += n.getZ(i));
  const ax = Math.abs(avg.x) >= Math.max(Math.abs(avg.y), Math.abs(avg.z)) ? new THREE.Vector3(Math.sign(avg.x), 0, 0) : avg.normalize();
  const flat = new THREE.Float32BufferAttribute(n.count * 3, 3);
  for (let i = 0; i < n.count; i++) flat.setXYZ(i, ax.x, ax.y, ax.z);
  geo.setAttribute('normal', flat);
}

/** First positive numeric glTF extra with that key anywhere in the part. */
function findExtraMm(root: THREE.Object3D, key: string): number | undefined {
  let out: number | undefined;
  root.traverse((o) => {
    const v = Number((o.userData as Record<string, unknown>)?.[key]);
    if (out === undefined && Number.isFinite(v) && v > 0) out = v;
  });
  return out;
}

class PartLibrary {
  private loader = new GLTFLoader();
  private state = new Map<PartFile, Measured | null | 'loading'>();
  constructor(
    private base: string,
    private mats: Mats,
    private onLoaded: () => void,
    /** phones: <name>_lite.glb (about half the triangles), falling back to the full part */
    private lite = false,
  ) {
    this.loader.setMeshoptDecoder(MeshoptDecoder);
  }
  /** Returns the measured part, or undefined while loading or when the file is missing. */
  get(file: PartFile): Measured | undefined {
    const s = this.state.get(file);
    if (s === undefined) {
      this.state.set(file, 'loading');
      this.load(file);
      return undefined;
    }
    return s === 'loading' || s === null ? undefined : s;
  }
  private async load(file: PartFile) {
    try {
      const url = (name: string) => `${this.base}/models/parts/${name}.glb`;
      const gltf = this.lite ? await this.loader.loadAsync(url(`${file}_lite`)).catch(() => this.loader.loadAsync(url(file))) : await this.loader.loadAsync(url(file));
      const scene = gltf.scene;
      let root: THREE.Object3D = scene;
      const box = new THREE.Box3().setFromObject(scene);
      const size = box.getSize(new THREE.Vector3());
      if (Math.max(size.x, size.y, size.z) > 5) {
        // authored in millimetres
        const w = new THREE.Group();
        w.scale.setScalar(0.001);
        w.add(scene);
        root = w;
        box.setFromObject(root);
      }
      root.traverse((o) => {
        const m = o as THREE.Mesh;
        if (m.isMesh) {
          m.castShadow = true;
          m.receiveShadow = true;
          const src = m.material as THREE.Material;
          m.userData.glbMaterial = src.name;
          m.material = glbMaterial(this.mats, src.name) ?? src;
          if (/steel_faced/i.test(src.name)) flattenNormals(m.geometry);
        }
      });
      const center = file.startsWith('center_bearing');
      const lenMm = findExtraMm(root, 'length_mm');
      const weldMm = findExtraMm(root, 'weld_r_mm');
      const weld2Mm = findExtraMm(root, 'weld_r2_mm');
      const span = center ? (lenMm ? lenMm / 1000 : Math.max(box.max.x, 0.05)) : undefined;
      const jointMm = findExtraMm(root, 'joint_at_mm');
      const bearingMm = findExtraMm(root, 'bearing_at_mm');
      // the exported tip (mm, negative toward -X) covers hardware the viewer adds itself (slip barrel, CV race)
      let tipMm = 0;
      root.traverse((o) => {
        const v = Number((o.userData as Record<string, unknown>)?.tip_mm);
        if (Number.isFinite(v) && Math.abs(v) > Math.abs(tipMm)) tipMm = v;
      });
      const m: Measured = {
        root,
        len: center ? 0 : Math.max(-box.min.x, tipMm < 0 ? -tipMm / 1000 : 0, 0.01),
        weldR: weldMm ? weldMm / 1000 : radiusNear(root, 0) || 0.031,
        span,
        weldR2: center ? (weld2Mm ? weld2Mm / 1000 : radiusNear(root, span!) || 0.031) : undefined,
        jointAt: center ? (jointMm ? jointMm / 1000 : span! / 2) : undefined,
        bearingAt: center ? (bearingMm ? bearingMm / 1000 : span! * 0.4) : undefined,
        bearingR: center ? (findExtraMm(root, 'bearing_r_mm') ?? 33.4) / 1000 : undefined,
        stubR: center ? (findExtraMm(root, 'stub_r_mm') ?? 20) / 1000 : undefined,
        extras: Object.fromEntries(STATION_KEYS.map((k) => [k, findExtraMm(root, k)]).filter(([, v]) => v !== undefined)),
      };
      this.state.set(file, m);
      this.onLoaded();
    } catch {
      this.state.set(file, null); // missing or unreadable: procedural stand-in stays
    }
  }
}

/* ------------------------------------------------------------------ tube */

/** Lengths of a tube run's reduced ends (m): parallel neck and swaged taper at A (start) and B (end). */
function tubeEnds(len: number, R: number, rA: number, rB: number) {
  const dA = Math.abs(R - rA);
  const dB = Math.abs(R - rB);
  const neck = (d: number) => (d > 0.0008 ? Math.min(len * 0.12, Math.max(0.016, R * 0.42)) : 0.002);
  const neckA = neck(dA);
  const neckB = neck(dB);
  const swA = Math.max(0.004, Math.min(len * 0.3 - neckA, Math.max(0.02, dA * 3.4)));
  const swB = Math.max(0.004, Math.min(len * 0.3 - neckB, Math.max(0.02, dB * 3.4)));
  // flatFrom..flatTo: where the tube has its full diameter (balance plates sit there)
  return { neckA, neckB, swA, swB, flatFrom: neckA + swA, flatTo: len - neckB - swB };
}

const _tint = new THREE.Color();
/** Rings along the straight run of a tube (it bows as a curve when a span whirls); the same number on every tube. */
const TUBE_RINGS = 20;
const TUBE_SEGS = 80;
type TubeInfo = { key: string; P: number; shape: string; exact: boolean };
const TUBE_SIN = Array.from({ length: TUBE_SEGS + 1 }, (_, i) => Math.sin((i / TUBE_SEGS) * Math.PI * 2));
const TUBE_COS = Array.from({ length: TUBE_SEGS + 1 }, (_, i) => Math.cos((i / TUBE_SEGS) * Math.PI * 2));
const tubeShape = (len: number, R: number, rA: number, rB: number) => `${len.toFixed(6)}:${R.toFixed(6)}:${rA.toFixed(6)}:${rB.toFixed(6)}`;

/**
 * Profile of a tube run: axial stations (m from its start) and their radii. Where the tube is bigger than the part
 * at the weld it is reduced like the photographed shafts: a parallel neck at the weld, then a swaged taper with
 * rounded shoulders up to the full diameter. The number of stations does not depend on the length, so a tube can
 * follow a length change by moving its rings (updateTube) instead of being built again.
 */
function tubeProfile(len: number, R: number, rA: number, rB: number, tint: WeldStyle | null) {
  const e = tubeEnds(len, R, rA, rB);
  const rad = (x: number) =>
    x <= e.neckA
      ? rA
      : x < e.flatFrom
        ? rA + (R - rA) * shoulder((x - e.neckA) / e.swA, 0.2)
        : x <= e.flatTo
          ? R
          : x < len - e.neckB
            ? R + (rB - R) * shoulder((x - e.flatTo) / e.swB, 0.2)
            : rB;
  const xs: number[] = [0, len];
  for (let i = 0; i <= 16; i++) xs.push(e.neckA + (e.swA * i) / 16, e.flatTo + (e.swB * i) / 16);
  for (let i = 1; i < TUBE_RINGS; i++) xs.push(e.flatFrom + ((e.flatTo - e.flatFrom) * i) / TUBE_RINGS);
  const reach = heatReachMm(tint);
  if (reach > 0) for (let d = 1; d <= reach + 4; d += d < 8 ? 1 : d < 16 ? 1.5 : 2.5) xs.push(d * MM, len - d * MM);
  for (let i = 0; i < xs.length; i++) xs[i] = Math.min(len, Math.max(0, xs[i]));
  xs.sort((p, q) => p - q);
  return { xs, rs: xs.map(rad), reach };
}

/**
 * Tube run from weld to weld (see tubeProfile).
 * `tint` = weld style of a bare tube: its vertex colours then carry the heat tint beside both welds (white otherwise).
 */
function tubeGeometry(len: number, R: number, rA: number, rB: number, tint: WeldStyle | null) {
  const { xs, rs, reach } = tubeProfile(len, R, rA, rB, tint);
  const pts: THREE.Vector2[] = [new THREE.Vector2(0.0004, 0)];
  for (let j = 0; j < xs.length; j++) pts.push(new THREE.Vector2(rs[j], xs[j]));
  pts.push(new THREE.Vector2(0.0004, len));
  const geo = new THREE.LatheGeometry(pts, TUBE_SEGS);
  // metric UVs so carbon weave and brushing keep their scale on any length
  const arc: number[] = [0];
  for (let j = 1; j < pts.length; j++) arc.push(arc[j - 1] + pts[j].distanceTo(pts[j - 1]));
  const uv = geo.getAttribute('uv') as THREE.BufferAttribute;
  const P = pts.length;
  const circ = (2 * Math.PI * R) / TILE;
  const col = new Float32Array(uv.count * 3);
  const toe = tint ? tint.width / 2 : 0;
  for (let k = 0; k < uv.count; k++) {
    const i = Math.floor(k / P);
    const j = k % P;
    uv.setXY(k, (i / TUBE_SEGS) * Math.round(circ), arc[j] / TILE);
    if (reach > 0) {
      // the tint band wavers a little round the tube, as the heat never spreads perfectly evenly
      const a = (i / TUBE_SEGS) * Math.PI * 2;
      const x = pts[j].y;
      const d = Math.min(x, len - x) / MM - toe + 0.9 * Math.sin(3 * a + 1.7) + 0.5 * Math.sin(7 * a + 0.4);
      heatTint(tint, Math.max(0, d), _tint);
    } else _tint.setRGB(1, 1, 1);
    col[k * 3] = _tint.r;
    col[k * 3 + 1] = _tint.g;
    col[k * 3 + 2] = _tint.b;
  }
  uv.needsUpdate = true;
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  geo.rotateZ(-Math.PI / 2);
  geo.userData.tube = { key: tubeKey(tint), P, shape: tubeShape(len, R, rA, rB), exact: true } satisfies TubeInfo;
  return geo;
}

/** What a tube keeps while its rings move: the heat tint in its vertex colours (and with it the number of rings). */
const tubeKey = (tint: WeldStyle | null) => (tint ? `${tint.width}/${tint.pitch}/${tint.heatStrength}` : '-');

/**
 * Moves the rings of a tube to a new length and new radii without building it again (a layout animation changes
 * them on every frame). Positions and the UVs that follow them are written in place; normals and colours stay, so
 * the result is exact along the straight run and approximate on a taper that changes: the caller builds the tube
 * once more when the animation ends. Returns false when it has to be built now (another tint, another ring count).
 */
function updateTube(geo: THREE.BufferGeometry, len: number, R: number, rA: number, rB: number, tint: WeldStyle | null) {
  const info = geo.userData.tube as TubeInfo | undefined;
  if (!info || info.key !== tubeKey(tint)) return false;
  const shape = tubeShape(len, R, rA, rB);
  if (info.shape === shape) return true;
  const { xs, rs } = tubeProfile(len, R, rA, rB, tint);
  if (xs.length + 2 !== info.P) return false;
  const P = info.P;
  const pos = geo.getAttribute('position') as THREE.BufferAttribute;
  const uv = geo.getAttribute('uv') as THREE.BufferAttribute;
  const p = pos.array as Float32Array;
  const u = uv.array as Float32Array;
  const turns = Math.round((2 * Math.PI * R) / TILE);
  let arc = 0;
  let x0 = 0;
  let r0 = 0.0004;
  for (let j = 0; j < P; j++) {
    const x = j === 0 ? 0 : j === P - 1 ? len : xs[j - 1];
    const r = j === 0 || j === P - 1 ? 0.0004 : rs[j - 1];
    if (j > 0) arc += Math.hypot(x - x0, r - r0);
    x0 = x;
    r0 = r;
    const v = arc / TILE;
    for (let i = 0; i <= TUBE_SEGS; i++) {
      const k = i * P + j;
      // a lathe about Y turned onto the X axis: (x, -r sin, r cos)
      p[k * 3] = x;
      p[k * 3 + 1] = -r * TUBE_SIN[i];
      p[k * 3 + 2] = r * TUBE_COS[i];
      u[k * 2] = (i / TUBE_SEGS) * turns;
      u[k * 2 + 1] = v;
    }
  }
  pos.needsUpdate = true;
  uv.needsUpdate = true;
  info.shape = shape;
  info.exact = false;
  geo.boundingSphere = null;
  geo.boundingBox = null;
  return true;
}

/* ------------------------------------------------------------------ scene */

type Layout = {
  L: number;
  R: number;
  splits: number[];
  frontLen: number;
  rearLen: number;
  frontR: number;
  rearR: number;
  spans: number[];
  joints: number[];
  cR1: number[];
  cR2: number[];
  bearings: number[];
  /** in-tube slip: start from the front face and span (m), 0 span = none */
  slipAt: number;
  slipSpan: number;
};

type Slot = {
  sig: string;
  obj: THREE.Object3D;
  m: Measured;
  pop: number;
  baseScale: THREE.Vector3;
  mirror: boolean;
  /** option-driven hardware inside the holder (CV pattern, slip barrel), rebuilt when its signature changes */
  extra?: { sig: string; obj: THREE.Object3D };
  /** centre carrier: lives in the shaft group at its real size, placed at the bearing station */
  carrier?: { sig: string; obj: THREE.Object3D; shared?: boolean };
  /** radial reach of the part (m, scaled), for framing */
  reach: number;
  /** radius of the circle the part sweeps when the shaft turns (m, scaled) */
  sweep: number;
  /** tube radius at the weld(s) after neck fitting (m, scaled) */
  weldR: number;
  weldR2: number;
};

/**
 * Product-studio environment for reflections: a dark room with ONE long overhead strip along the shaft (the streak on
 * the tube, as in the workshop photos), a cool strip behind for the rim, a soft frontal card and two dim side strips
 * for the vertical faces of flanges and carriers.
 */
function studioEnvironment() {
  const env = new THREE.Scene();
  const geos: THREE.BufferGeometry[] = [];
  const mats: THREE.Material[] = [];
  const room = new THREE.BoxGeometry(14, 8, 14);
  geos.push(room);
  const wall = new THREE.MeshBasicMaterial({ color: 0x1b1c1f, side: THREE.BackSide });
  mats.push(wall);
  const r = new THREE.Mesh(room, wall);
  r.position.y = 2.5;
  env.add(r);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(14, 14), new THREE.MeshBasicMaterial({ color: 0x313236 }));
  geos.push(floor.geometry);
  mats.push(floor.material);
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = -1.2;
  env.add(floor);
  const panel = (w: number, h: number, k: number, pos: [number, number, number], color = 0xffffff) => {
    const g = new THREE.PlaneGeometry(w, h);
    const m = new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(k), side: THREE.DoubleSide });
    geos.push(g);
    mats.push(m);
    const p = new THREE.Mesh(g, m);
    p.position.set(...pos);
    p.lookAt(0, 0, 0);
    env.add(p);
  };
  panel(10, 0.4, 18, [0, 4.6, 1.1]); // the long overhead strip
  panel(12, 7, 0.32, [0, 6.4, -1.5]); // dim ceiling bounce
  panel(9, 0.2, 6.5, [0, 1.5, -5.4], 0xdfe8ff); // narrow cool rim strip behind
  panel(6.5, 2.6, 1.7, [0.4, 1.0, 5.8], 0xfaf7f2); // soft frontal card (machined faces and zinc read as metal)
  panel(2.4, 3.2, 1.6, [-6.2, 1.2, 1.4]); // side cards for flange and carrier faces
  panel(2.4, 3.2, 1.6, [6.2, 1.2, 1.4]);
  panel(3.4, 2.2, 1.9, [-5.6, -0.2, -3.6]); // low back cards: machined mating faces seen from the front read as metal
  panel(3.4, 2.2, 1.9, [5.6, -0.2, -3.6]);
  return {
    env,
    dispose() {
      geos.forEach((g) => g.dispose());
      mats.forEach((m) => m.dispose());
    },
  };
}

/**
 * Contact shadow: depth of everything above the floor seen from the floor, blurred twice and laid on the floor.
 * Re-rendered only when the layout changes (the camera orbits, the shaft does not move).
 */
function contactShadow(renderer: THREE.WebGLRenderer, scene: THREE.Scene, floorY: number, res: number, hide: (THREE.Object3D | null)[]) {
  const W = 3.4;
  const D = 0.9;
  const H = 0.26;
  const target = new THREE.WebGLRenderTarget(res, Math.round((res * D) / W));
  const blurTarget = new THREE.WebGLRenderTarget(target.width, target.height);
  target.texture.generateMipmaps = blurTarget.texture.generateMipmaps = false;
  const group = new THREE.Group();
  group.position.y = floorY + 0.0006;
  const geo = new THREE.PlaneGeometry(W, D).rotateX(Math.PI / 2);
  const planeMat = new THREE.MeshBasicMaterial({ map: target.texture, transparent: true, opacity: 0.92, depthWrite: false });
  const plane = new THREE.Mesh(geo, planeMat);
  plane.renderOrder = 1;
  plane.scale.y = -1;
  group.add(plane);
  const blurPlane = new THREE.Mesh(geo);
  blurPlane.visible = false;
  group.add(blurPlane);
  const cam = new THREE.OrthographicCamera(-W / 2, W / 2, D / 2, -D / 2, 0, H);
  cam.rotation.x = Math.PI / 2;
  group.add(cam);
  const depth = new THREE.MeshDepthMaterial();
  depth.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      'gl_FragColor = vec4( vec3( 1.0 - fragCoordZ ), opacity );',
      'gl_FragColor = vec4( vec3( 0.0 ), pow( 1.0 - fragCoordZ, 2.4 ) * 1.75 );',
    );
  };
  depth.depthTest = false;
  depth.depthWrite = false;
  const hBlur = new THREE.ShaderMaterial(HorizontalBlurShader);
  const vBlur = new THREE.ShaderMaterial(VerticalBlurShader);
  hBlur.depthTest = vBlur.depthTest = false;
  scene.add(group);
  const blur = (amount: number) => {
    blurPlane.visible = true;
    blurPlane.material = hBlur;
    hBlur.uniforms.tDiffuse.value = target.texture;
    hBlur.uniforms.h.value = amount / target.width;
    renderer.setRenderTarget(blurTarget);
    renderer.render(blurPlane, cam);
    blurPlane.material = vBlur;
    vBlur.uniforms.tDiffuse.value = blurTarget.texture;
    vBlur.uniforms.v.value = amount / target.height;
    renderer.setRenderTarget(target);
    renderer.render(blurPlane, cam);
    blurPlane.visible = false;
  };
  const api = {
    dirty: true,
    setLength(L: number) {
      group.scale.x = Math.max(1, (L + 0.5) / W);
      api.dirty = true;
    },
    setFloor(y: number) {
      if (Math.abs(group.position.y - (y + 0.0006)) < 1e-5) return;
      group.position.y = y + 0.0006;
      api.dirty = true;
    },
    render() {
      const bg = scene.background;
      const fog = scene.fog;
      const hidden = [...hide, plane].filter((o): o is THREE.Object3D => !!o && o.visible);
      scene.background = null;
      scene.fog = null;
      hidden.forEach((o) => (o.visible = false));
      scene.overrideMaterial = depth;
      const clear = renderer.getClearAlpha();
      try {
        renderer.setClearAlpha(0);
        renderer.setRenderTarget(target);
        renderer.clear();
        renderer.render(scene, cam);
        scene.overrideMaterial = null;
        blur(1.3);
        blur(0.5);
      } finally {
        scene.overrideMaterial = null;
        renderer.setRenderTarget(null);
        renderer.setClearAlpha(clear);
        hidden.forEach((o) => (o.visible = true));
        scene.background = bg;
        scene.fog = fog;
        api.dirty = false;
      }
    },
    dispose() {
      scene.remove(group);
      [target, blurTarget, geo, planeMat, depth, hBlur, vBlur].forEach((d) => d.dispose());
    },
  };
  return api;
}

/** Runs an optional feature; a failure is logged and the stage carries on without it. */
function optional<T>(what: string, fn: () => T): T | null {
  try {
    return fn();
  } catch (e) {
    console.error(`3D stage: ${what} disabled`, e);
    return null;
  }
}

export async function createShaftScene(canvas: HTMLCanvasElement, opts: SceneOptions): Promise<ShaftScene> {
  const cleanup: (() => void)[] = [];
  try {
    return await buildShaftScene(canvas, opts, true, cleanup);
  } catch (e) {
    console.error('3D stage: high quality renderer failed, retrying in safe mode', e);
    cleanup.splice(0).forEach((f) => optional('cleanup', f));
    return buildShaftScene(canvas, opts, false, cleanup);
  }
}

/** Yields to the browser between heavy setup steps (falls back to a timer when rAF is throttled). */
const nextFrame = () =>
  new Promise<void>((resolve) => {
    let done = false;
    const go = () => {
      if (done) return;
      done = true;
      resolve();
    };
    requestAnimationFrame(go);
    setTimeout(go, 120);
  });

const easeInOut = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

/** Camera direction (unit, target to camera) from an azimuth off the shaft's normal and an elevation, degrees. */
function viewDir(azDeg: number, elDeg: number) {
  const a = THREE.MathUtils.degToRad(azDeg);
  const e = THREE.MathUtils.degToRad(elDeg);
  return new THREE.Vector3(-Math.sin(a) * Math.cos(e), Math.sin(e), Math.cos(a) * Math.cos(e));
}

/** Azimuth that tilts the shaft axis by `diagDeg` on screen at elevation `elDeg` (tan(diag) = tan(az) sin(el)). */
const azimuthFor = (diagDeg: number, elDeg: number) =>
  THREE.MathUtils.radToDeg(Math.atan(Math.tan(THREE.MathUtils.degToRad(diagDeg)) / Math.max(0.05, Math.sin(THREE.MathUtils.degToRad(elDeg)))));

async function buildShaftScene(canvas: HTMLCanvasElement, opts: SceneOptions, hq: boolean, cleanup: (() => void)[]): Promise<ShaftScene> {
  // phones and small-memory devices: no shadow map, no contact shadow, small environment; everywhere: render on demand
  const small = window.matchMedia('(max-width: 767px)').matches;
  const lowPower = !hq || small || ((navigator as Navigator & { deviceMemory?: number }).deviceMemory ?? 8) < 4;
  const dpr = window.devicePixelRatio || 1;
  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: hq && !(lowPower && dpr >= 2),
    alpha: false,
    powerPreference: lowPower ? 'default' : 'high-performance',
  });
  cleanup.push(() => renderer.dispose());
  renderer.setPixelRatio(Math.min(dpr, 1.5));
  // reading the compile log of every new shader stalls the page: only worth it while developing
  renderer.debug.checkShaderErrors = !!import.meta.env?.DEV;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.AgXToneMapping;
  renderer.toneMappingExposure = 1.25;
  renderer.shadowMap.enabled = !lowPower;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  // the shaft never moves while the camera orbits: the shadow map is redrawn only when the layout changes
  renderer.shadowMap.autoUpdate = false;
  renderer.shadowMap.needsUpdate = true;
  await nextFrame();

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(BG);
  const fog = new THREE.Fog(BG, 4, 12);
  scene.fog = fog;
  const pmrem = new THREE.PMREMGenerator(renderer);
  cleanup.push(() => pmrem.dispose());
  const envTex = optional('studio environment', () => {
    const studio = studioEnvironment();
    const tex = pmrem.fromScene(studio.env, 0.02, 0.1, 100, { size: lowPower ? 64 : 256 }).texture;
    studio.dispose();
    return tex;
  });
  scene.environment = envTex;
  scene.environmentIntensity = 0.9;
  await nextFrame();

  const camera = new THREE.PerspectiveCamera(26, 1, 0.02, 40);

  // lights: overhead key along the strip (with shadow), cool rim behind at half the key, neutral frontal fill at a quarter
  const KEY = 2.1;
  const key = new THREE.DirectionalLight(0xffffff, KEY);
  key.position.set(0.5, 3.4, 1.3);
  key.castShadow = !lowPower;
  key.shadow.mapSize.set(1024, 1024);
  Object.assign(key.shadow.camera, { left: -1.7, right: 1.7, top: 1.1, bottom: -1.1, near: 0.5, far: 7 });
  key.shadow.radius = 4;
  key.shadow.intensity = 0.72; // self-shadowing reads, but joint cavities never drop to pure black
  key.shadow.bias = -0.0003;
  key.shadow.normalBias = 0.012;
  scene.add(key);
  const rim = new THREE.DirectionalLight(0xd9e4ff, KEY * 0.5);
  rim.position.set(-1.4, 1.5, -3);
  scene.add(rim);
  const fill = new THREE.DirectionalLight(0xffffff, KEY * 0.25);
  fill.position.set(0.4, 0.5, 3);
  scene.add(fill);
  const graze = new THREE.DirectionalLight(0xfff6ec, KEY * 0.32);
  graze.position.set(-3, 0.45, 0.9);
  scene.add(graze);
  scene.add(new THREE.HemisphereLight(0xdfe6ff, 0x26272b, envTex ? 0.2 : 0.6));

  // charcoal floor under the shaft, fading into the page black; unlit and not tone mapped so it reads as a backdrop
  const FLOOR_Y = -0.092;
  const floorTex = canvasTexture(256, 256, (c) => {
    const g = c.createRadialGradient(128, 128, 0, 128, 128, 128);
    g.addColorStop(0, '#1b1c1f');
    g.addColorStop(0.45, '#141517');
    g.addColorStop(1, '#0c0c0e');
    c.fillStyle = g;
    c.fillRect(0, 0, 256, 256);
  });
  floorTex.wrapS = floorTex.wrapT = THREE.ClampToEdgeWrapping;
  const floorMat = new THREE.MeshBasicMaterial({ color: 0xffffff, map: floorTex, toneMapped: false });
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), floorMat);
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = FLOOR_Y;
  floor.scale.set(4, 1.6, 1);
  scene.add(floor);

  let contact: ReturnType<typeof contactShadow> | null = lowPower ? null : optional('contact shadow', () => contactShadow(renderer, scene, FLOOR_Y, 1024, [floor]));
  // phones: a static soft blob under the shaft instead of the rendered contact shadow
  const blob = contact
    ? null
    : optional('blob shadow', () => {
        const tex = canvasTexture(256, 64, (c) => {
          const g = c.createRadialGradient(128, 32, 0, 128, 32, 128);
          g.addColorStop(0, 'rgba(0,0,0,0.8)');
          g.addColorStop(0.55, 'rgba(0,0,0,0.38)');
          g.addColorStop(1, 'rgba(0,0,0,0)');
          c.fillStyle = g;
          c.fillRect(0, 0, 256, 64);
        });
        tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
        const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 0.2), new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, toneMapped: false }));
        m.rotation.x = -Math.PI / 2;
        m.position.y = FLOOR_Y + 0.0006;
        m.renderOrder = 1;
        scene.add(m);
        return m;
      });

  // `shaft` holds everything that turns in the spin test; the centre bearing carriers stand still in `stand` and
  // use twins of the shaft's materials that stay in the fixed frame (their surface detail must not turn)
  const rotorFrame = newFrame();
  const stillFrame = newFrame();
  const M = makeMaterials(rotorFrame, lowPower);
  const arrowTex = optional('arrow decal', () => arrowTexture());
  M.arrow.map = arrowTex;
  const shaft = new THREE.Group();
  scene.add(shaft);
  const stand = new THREE.Group();
  scene.add(stand);
  const twins = new Map<THREE.Material, THREE.Material>();
  const stillTwin = (mat: THREE.Material) => {
    const s = (mat as SurfacedMaterial).userData.cfgSurface;
    if (!s) return mat;
    let t = twins.get(mat);
    if (!t) {
      t = surface((mat as THREE.MeshStandardMaterial).clone(), s, stillFrame);
      twins.set(mat, t);
    }
    return t;
  };
  // hidden samples of every material, so compileAsync builds their shaders before the GLBs and options arrive
  const warmGeo = new THREE.BoxGeometry(0.001, 0.001, 0.001);
  const warmup = new THREE.Group();
  warmup.visible = false;
  for (const mat of [M.paint, M.weld, M.weight, M.machined, M.faced, M.cup, M.oxide, M.cross, M.zinc, M.zincDark, M.bronze, M.seal, M.rubberDisc, M.anodized, M.billetBare, M.insert, M.rubber, M.pu85, M.pu95, M.accent, M.blackOxide, M.splines, M.spot, M.cast, M.puDeep, M.arrow, M.etch]) {
    const w = new THREE.Mesh(warmGeo, mat);
    w.castShadow = w.receiveShadow = true;
    warmup.add(w);
  }
  scene.add(warmup);
  await nextFrame();

  // ctrl/cmd + wheel zooms; plain wheel keeps scrolling the page
  const onWheel = (e: WheelEvent) => {
    if (!e.ctrlKey && !e.metaKey) e.stopImmediatePropagation();
  };
  canvas.addEventListener('wheel', onWheel, { capture: true });

  const controls = new OrbitControls(camera, canvas);
  controls.enableDamping = true;
  controls.dampingFactor = 0.075;
  controls.enablePan = false;
  controls.rotateSpeed = 0.7;
  controls.zoomSpeed = 0.8;
  controls.minDistance = 0.14;
  controls.maxDistance = 8;
  controls.minPolarAngle = Math.PI * 0.12;
  controls.maxPolarAngle = Math.PI * 0.53;
  controls.autoRotateSpeed = 0.55;
  controls.target.set(0, 0, 0);

  let disposed = false;
  let dirty = true;
  let spin = false;
  let labelsOn = true;
  let bottomInset = opts.bottomInset ?? 0;
  let mode: CameraView = 'all';
  let tween: { p0: THREE.Vector3; t0: THREE.Vector3; p1: THREE.Vector3; t1: THREE.Vector3; t: number; dur: number } | null = null;
  const setMode = (m: CameraView) => {
    if (m === mode) return;
    mode = m;
    opts.onView?.(m);
  };
  controls.addEventListener('start', () => {
    tween = null;
    setMode('free');
    requestRender();
  });
  controls.addEventListener('change', () => requestRender());

  const tubes: THREE.Mesh[] = [];
  const beads: THREE.Mesh[] = [];
  /** balance plates, two meshes per tube run: the plates near its start and near its end move with that end */
  const weights: THREE.Mesh[] = [];
  /** size of the canvas in CSS pixels, kept by resize(): reading it from the DOM on every frame forces a layout */
  let cssW = canvas.clientWidth || 1;
  let cssH = canvas.clientHeight || 1;
  /** neck-fitted geometry of the parts, kept for the life of the stage (see fitNecks) */
  const neckCache: NeckCache = new Map();
  /** widths of the part labels, measured once per text */
  const hotWidth = new Map<HTMLElement, number>();
  const label = new THREE.Mesh(new THREE.BufferGeometry(), M.label);
  label.castShadow = false;
  shaft.add(label);
  let labelPower = -1;
  const arrows: THREE.Mesh[] = [];
  const etchTex = optional('carrier etching', () => etchTexture('DRIVESHAFT CARRIER  ·  UPPER  ·  FRONT  ·  DRIVESHAFT CARRIER  ·  LOWER  ·  FRONT  ·  ', 52.6 / 56));

  let front: Slot | null = null;
  let rear: Slot | null = null;
  let centers: Slot[] = [];
  let slip: { sig: string; obj: THREE.Object3D; span: number; pop: number } | null = null;
  let cfg: NormalizedShaft | null = null;
  let cur: Layout | null = null;
  let goal: Layout | null = null;

  const lib = new PartLibrary(opts.base, M, () => {
    if (cfg) {
      rebuildParts(cfg, true);
      setGoal(cfg);
      applyLayout();
      refit(true);
      requestRender();
    }
  }, lowPower);

  const hot = new Map<string, HTMLElement>();
  const hotTexts = new Map<string, [string, string]>();

  /* ---------- parts ---------- */

  type PartPick = { sig: string; m: Measured; scale: number; extra?: { sig: string; build: () => THREE.Object3D }; hide?: RegExp };

  /** GLB parts whose weld is bigger than the tube get their neck drawn down to it (see fitNecks). */
  function withNeck(p: PartPick, R: number): PartPick {
    if (!p.sig.startsWith('glb:')) return p;
    const big = (r: number) => r * p.scale > R + 0.0005;
    const w1 = p.m.weldR;
    const w2 = p.m.weldR2 ?? w1;
    const center = p.m.span !== undefined;
    if (!big(w1) && !(center && big(w2))) return p;
    return { ...p, sig: `${p.sig}:neck${(R * 1000).toFixed(1)}` };
  }

  function endPart(joint: JointType, end: NormalizedShaft['frontEnd'], fit: EndFitting, kit: boolean): PartPick {
    const s = SERIES_SCALE[joint] ?? 1;
    if (joint === 'flex_disc') {
      const g = lib.get('flex_end');
      return g ? { sig: 'glb:flex', m: g, scale: 1 } : { sig: 'p:flex', m: buildFlexEnd(M), scale: 1 };
    }
    if (joint === 'cv') {
      const g = lib.get('cv_end');
      const bolts = fit.cvBolts ?? 6;
      const pcd = fit.cvPcdMm ?? 100;
      if (!g) return { sig: `p:cv:${bolts}:${pcd}`, m: buildCVEnd(M, fit), scale: 1 };
      // the GLB brings the tube adapter and the boot; housing, holes, bolts, can and clamps follow the options
      const x = g.extras ?? {};
      const fresh = x.cv_tip_mm !== undefined;
      const tip = fresh ? -x.cv_tip_mm / 1000 : -g.len;
      const can = -(x.can_at_mm ?? 93.6) / 1000;
      const bootR = (x.boot_r_mm ?? 48.75) / 1000;
      const shaftR = (x.shaft_r_mm ?? 13) / 1000;
      const clampX = -(x.clamp_at_mm ?? 40.35) / 1000;
      return {
        sig: 'glb:cv',
        m: g,
        scale: 1,
        hide: fresh ? undefined : /zinc/,
        extra: { sig: `cv:${bolts}:${pcd}:${kit}`, build: () => buildCVInterface(M, bolts, pcd, kit, tip, can, bootR, shaftR, clampX).g },
      };
    }
    const kind = end === 'slip_yoke' ? 'slip' : end === 'weld_yoke' ? 'weld' : 'flange';
    /** slip parts: the barrel and its splines follow the selected spline count and diameter */
    const slipPick = (file: PartFile, g: Measured, scale: number): PartPick => {
      const n = fit.splines ?? 32;
      const d = fit.splineDiaMm ?? 35;
      const x = g.extras ?? {};
      const fresh = x.barrel_at_mm !== undefined;
      const xs = -(x.barrel_at_mm ?? 116.4) / 1000;
      const rs = (x.barrel_r_mm ?? 29.68) / 1000;
      return {
        sig: `glb:${file}:${scale}`,
        m: g,
        scale,
        hide: fresh ? undefined : /steel_machined/,
        extra: { sig: `slip:${n}:${d}:${scale}`, build: () => buildSlipBarrel(M, n, d, xs, rs, -g.len, scale) },
      };
    };
    if (joint === 'double_cardan') {
      // CV head (sized as a 1350) for every end type: round 4 / 6 bolt, lobed flange, slip yoke, weld-on caps
      const file: PartFile =
        kind === 'slip' ? 'double_cardan_slip' : kind === 'weld' ? 'double_cardan_weld' : fit.flange === 'round_6' ? 'double_cardan_flange6' : fit.flange === 'lobed_4arm' ? 'double_cardan_lobed' : 'double_cardan';
      const g = lib.get(file) ?? (file !== 'double_cardan' && kind === 'flange' ? lib.get('double_cardan') : undefined);
      if (g) return kind === 'slip' ? slipPick(file, g, 1) : { sig: `glb:${file}`, m: g, scale: 1 };
      return { sig: `p:dc:${kind}:${fit.flange}:${fit.splines}:${fit.splineDiaMm}`, m: buildUJEnd(M, kind, fit, 2), scale: 1 };
    }
    const file: PartFile =
      kind === 'slip'
        ? 'ujoint_end_slip'
        : kind === 'weld'
          ? 'ujoint_end_weld'
          : fit.flange === 'round_6'
            ? 'ujoint_end_flange6'
            : fit.flange === 'lobed_4arm'
              ? 'ujoint_end_flange_lobed'
              : 'ujoint_end_flange';
    const g = lib.get(file);
    if (g) return kind === 'slip' ? slipPick(file, g, s) : { sig: `glb:${file}:${s}`, m: g, scale: s };
    return { sig: `p:uj:${kind}:${fit.flange}:${fit.splines}:${fit.splineDiaMm}:${s}`, m: buildUJEnd(M, kind, fit), scale: s };
  }

  function centerPart(n: NormalizedShaft, kit: boolean): PartPick {
    const j = n.centerJoint;
    if (isUJ(j)) {
      const g = lib.get('center_bearing');
      const s = SERIES_SCALE[j] ?? 1;
      if (g) return { sig: `glb:${j}`, m: g, scale: s, hide: /support_bracket|support_bush/ };
    } else if (j === 'cv') {
      const g = lib.get('center_bearing_cv');
      if (g) {
        // the GLB brings the stub, its companion flange, the boot, the shaft and the weld adapter of the next tube;
        // the race bolted to that flange, the can and the clamps are built here (stations run back from that weld)
        const x = g.extras ?? {};
        const span = g.span ?? 0.3276;
        const tip = -(x.cv_tip_mm ?? 145.6) / 1000;
        const can = -(x.can_at_mm ?? 93.6) / 1000;
        const bootR = (x.boot_r_mm ?? 48.75) / 1000;
        const shaftR = (x.shaft_r_mm ?? 13) / 1000;
        const clampX = -(x.clamp_at_mm ?? 40.35) / 1000;
        return {
          sig: 'glb:cv',
          m: g,
          scale: 1,
          extra: {
            sig: `ccv:${kit}`,
            build: () => {
              const o = buildCVInterface(M, 6, 100, kit, tip, can, bootR, shaftR, clampX).g;
              o.position.x = span;
              return o;
            },
          },
        };
      }
    } else {
      const g = lib.get(j === 'double_cardan' ? 'center_bearing_dc' : 'center_bearing_flex');
      if (g) return { sig: `glb:${j}`, m: g, scale: 1 };
    }
    return { sig: `p:${j}`, m: buildCenter(M, j), scale: 1 };
  }

  function disposeObj(o: THREE.Object3D, ownGeometry: boolean) {
    o.parent?.remove(o);
    o.traverse((c) => {
      const m = c as THREE.Mesh;
      if (m.isMesh && (ownGeometry || m.userData.ownGeometry)) {
        m.geometry.dispose();
        if (m.userData.ownMaterial) (m.material as THREE.Material).dispose();
      }
    });
  }

  /** Radial reach of a part in its holder frame (m, unscaled). */
  function reachOf(o: THREE.Object3D) {
    const b = new THREE.Box3().setFromObject(o);
    return Math.max(b.max.y, -b.min.y, b.max.z, -b.min.z, 0.03);
  }

  /** Radius of the circle a part sweeps about the shaft axis (m, unscaled): its farthest vertex from the axis. */
  function sweepOf(o: THREE.Object3D) {
    let r2 = 0;
    const v = new THREE.Vector3();
    o.updateWorldMatrix(true, true);
    o.traverse((c) => {
      const m = c as THREE.Mesh;
      const pos = m.isMesh && m.visible ? (m.geometry.getAttribute('position') as THREE.BufferAttribute | undefined) : undefined;
      if (!pos) return;
      // every third vertex is plenty for a radius
      for (let i = 0; i < pos.count; i += 3) {
        v.fromBufferAttribute(pos, i).applyMatrix4(m.matrixWorld);
        r2 = Math.max(r2, v.y * v.y + v.z * v.z);
      }
    });
    return Math.max(Math.sqrt(r2), 0.03);
  }

  function makeSlot(prev: Slot | null, p: PartPick, mirror: boolean, force: boolean): Slot {
    let slot: Slot;
    if (prev && prev.sig === p.sig && !force) slot = prev;
    else {
      if (prev) {
        disposeObj(prev.obj, !prev.sig.startsWith('glb:'));
        disposeCarrier(prev.carrier);
      }
      const glb = p.sig.startsWith('glb:');
      const obj = glb ? p.m.root.clone(true) : p.m.root;
      const neckR = /:neck([\d.]+)/.exec(p.sig);
      if (glb && neckR) {
        const R = Number(neckR[1]) / 1000 / p.scale;
        const necks: { x: number; dir: 1 | -1; f: number }[] = [];
        if (p.m.span !== undefined) {
          if (p.m.weldR > R) necks.push({ x: 0, dir: 1, f: R / p.m.weldR });
          const w2 = p.m.weldR2 ?? p.m.weldR;
          if (w2 > R) necks.push({ x: p.m.span, dir: -1, f: R / w2 });
        } else if (p.m.weldR > R) necks.push({ x: 0, dir: -1, f: R / p.m.weldR });
        optional('neck fit', () => fitNecks(obj, necks, neckCache));
      }
      if (p.hide)
        obj.traverse((o) => {
          const m = o as THREE.Mesh;
          if (m.isMesh && p.hide!.test(String(m.userData.glbMaterial ?? '').toLowerCase())) m.visible = false;
        });
      // measured once per part, before it goes into its scaled holder (a fitted neck only makes it slimmer)
      const sweep = (p.m.sweep ??= sweepOf(obj)) * p.scale;
      const reach = (p.m.reach ??= reachOf(obj)) * p.scale;
      const holder = new THREE.Group();
      holder.add(obj);
      const baseScale = new THREE.Vector3(mirror ? -p.scale : p.scale, p.scale, p.scale);
      holder.scale.copy(baseScale);
      shaft.add(holder);
      const cap = neckR ? Number(neckR[1]) / 1000 : Infinity;
      slot = {
        sig: p.sig,
        obj: holder,
        m: p.m,
        pop: prev || opts.reducedMotion ? 1 : 0,
        baseScale,
        mirror,
        reach,
        sweep,
        weldR: Math.min(p.m.weldR * p.scale, cap),
        weldR2: Math.min((p.m.weldR2 ?? p.m.weldR) * p.scale, cap),
      };
    }
    const want = p.extra?.sig;
    if (slot.extra && slot.extra.sig !== want) {
      disposeObj(slot.extra.obj, true);
      slot.extra = undefined;
    }
    if (p.extra && !slot.extra) {
      const built = optional('option hardware', p.extra.build);
      if (built) {
        built.traverse((o) => {
          const m = o as THREE.Mesh;
          if (m.isMesh) m.castShadow = m.receiveShadow = true;
        });
        slot.obj.add(built);
        slot.extra = { sig: p.extra.sig, obj: built };
      }
    }
    return slot;
  }

  /** Carriers built from a GLB share its geometry with the library copy: never dispose that. */
  function disposeCarrier(c: Slot['carrier']) {
    if (c) disposeObj(c.obj, !c.shared);
  }

  /**
   * Carrier from its GLB (carrier_oem, carrier_pu, carrier_jxb: modelled round a 34 mm bearing seat, bearing centre
   * at the origin), scaled to the bearing it sits on. The finish follows the options: the pressed-steel OEM bracket
   * gets the e-coat black instead of the forging paint, the billet housings are bare, anodised or powder coated in
   * the accent, the PU insert takes the colour of its hardness. The JXB's laser etching is laid over its front face.
   */
  function glbCarrier(g: Measured, rb: number, support: SupportType | undefined, accent: boolean) {
    const obj = g.root.clone(true);
    const jxb = support === 'jxb';
    obj.traverse((o) => {
      const mm = o as THREE.Mesh;
      if (!mm.isMesh) return;
      const name = String(mm.userData.glbMaterial ?? '').toLowerCase();
      if (name.startsWith('paint')) mm.material = M.bracket;
      else if (name === 'billet_aluminium' || name === 'anodized_black') mm.material = accent ? M.accent : jxb ? M.anodized : M.billetBare;
      else if (name === 'pu_orange') mm.material = supportMat(M, support);
      else if (name === 'insert_black') mm.material = M.insert;
    });
    const w = new THREE.Group();
    w.add(obj);
    if (jxb && etchTex) {
      const mat = M.etch.clone();
      mat.map = etchTex;
      const ring = mesh(new THREE.RingGeometry(49.2 * MM, 56 * MM, 96, 1).rotateY(-Math.PI / 2).translate(-18.06 * MM, 0, 0), mat, false);
      ring.userData.ownGeometry = ring.userData.ownMaterial = true;
      w.add(ring);
    }
    w.scale.setScalar(rb / 34);
    return w;
  }

  function setCarrier(slot: Slot, support: SupportType | undefined, accent: boolean, hideBoot: boolean) {
    const m = slot.m;
    const s = slot.baseScale.y;
    const oem = support !== 'jxb' && support !== 'cardanic_pu' && support !== 'cardanic_pu95';
    const g = lib.get(oem ? 'carrier_oem' : support === 'jxb' ? 'carrier_jxb' : 'carrier_pu');
    const sig = `${support}:${accent}:${(((m.bearingR ?? 0.031) * s) / MM).toFixed(1)}:${g ? 'glb' : 'p'}`;
    if (slot.carrier?.sig === sig) return;
    disposeCarrier(slot.carrier);
    const rb = Math.max(34, ((m.bearingR ?? 0.031) * s) / MM + 0.6);
    const obj = optional('carrier', () => (g ? glbCarrier(g, rb, support, accent) : buildCarrier(M, support, accent, (m.bearingR ?? 0.031) * s, (m.stubR ?? 0.02) * s, etchTex)));
    if (!obj) {
      slot.carrier = undefined;
      return;
    }
    obj.traverse((o) => {
      const mm = o as THREE.Mesh;
      if (!mm.isMesh) return;
      mm.castShadow = mm.receiveShadow = true;
      // the carrier stands still while the shaft turns in it
      if (!mm.userData.ownMaterial && !Array.isArray(mm.material)) mm.material = stillTwin(mm.material);
    });
    stand.add(obj);
    slot.carrier = { sig, obj, shared: !!g };
    // the JXB brings its own stepped boot (hide the GLB bellows) and keeps its centre black: dark races and slingers
    slot.obj.traverse((o) => {
      const mm = o as THREE.Mesh;
      if (!mm.isMesh) return;
      const name = String(mm.userData.glbMaterial ?? '').toLowerCase();
      if (/rubber_boot/.test(name)) mm.visible = !hideBoot;
      if (/zinc_plated|steel_machined/.test(name)) mm.material = hideBoot ? (name.includes('zinc') ? M.blackOxide : M.oxide) : (glbMaterial(M, name) ?? mm.material);
    });
  }

  function rebuildParts(n: NormalizedShaft, force = false) {
    const kit = n.extras.includes('hardware_kit');
    const R = n.odMm / 2000;
    const f = withNeck(endPart(n.frontJoint, n.frontEnd, n.frontFitting, kit), R);
    front = makeSlot(front, f, false, force && f.sig.startsWith('glb:') !== front?.sig.startsWith('glb:'));
    const r = withNeck(endPart(n.rearJoint, n.rearEnd, n.rearFitting, kit), R);
    rear = makeSlot(rear, r, true, force && r.sig.startsWith('glb:') !== rear?.sig.startsWith('glb:'));
    const count = n.construction === 'three_piece' ? 2 : n.construction === 'two_piece' ? 1 : 0;
    while (centers.length > count) {
      const c = centers.pop()!;
      disposeObj(c.obj, !c.sig.startsWith('glb:'));
      disposeCarrier(c.carrier);
    }
    for (let i = 0; i < count; i++) {
      const c = withNeck(centerPart(n, kit), R);
      const support = i === 0 ? n.centerSupport : n.centerSupport2;
      const prev = centers[i] ?? null;
      const slot = makeSlot(prev, { ...c, sig: `${c.sig}:${c.scale}` }, false, false);
      if (!prev) slot.pop = opts.reducedMotion ? 1 : 0;
      setCarrier(slot, support, n.accentSupports, support === 'jxb');
      centers[i] = slot;
    }
    // in-tube slip assembly
    const rS = count === 0 && front ? Math.min(front.weldR, R) : R;
    const want = n.slip === 'in_tube_slip' ? `${n.odMm}:${n.slipTravelMm}:${(rS * 1000).toFixed(1)}` : '';
    if (slip && slip.sig !== want) {
      disposeObj(slip.obj, true);
      slip = null;
    }
    if (want && !slip) {
      const built = optional('in-tube slip', () => buildInlineSlip(M, R, n.slipTravelMm, rS));
      if (built) {
        shaft.add(built.g);
        slip = { sig: want, obj: built.g, span: built.span, pop: opts.reducedMotion ? 1 : 0 };
      }
    }
  }

  /* ---------- layout ---------- */

  function computeLayout(n: NormalizedShaft): Layout {
    const L = n.lengthMm / 1000;
    const splits: number[] = [];
    let acc = 0;
    for (let i = 0; i < n.sectionsMm.length - 1; i++) {
      acc += n.sectionsMm[i] / 1000;
      splits.push(acc);
    }
    const fs = front!.baseScale.y;
    const rs = rear!.baseScale.y;
    const joints = centers.map((c) => (c.m.jointAt ?? (c.m.span ?? 0.15) / 2) * c.baseScale.y);
    const frontLen = front!.m.len * fs;
    let slipAt = 0;
    const slipSpan = slip ? slip.span : 0;
    if (slip) {
      // one-piece: behind the front joint (E36 style); multi-piece: ahead of the first carrier, like the OEM shafts
      slipAt = centers.length ? Math.max(frontLen + 0.05, splits[0] - joints[0] - 0.06 - slipSpan) : frontLen;
    }
    return {
      L,
      R: n.odMm / 2000,
      splits,
      frontLen,
      rearLen: rear!.m.len * rs,
      frontR: front!.weldR,
      rearR: rear!.weldR,
      spans: centers.map((c) => (c.m.span ?? 0.15) * c.baseScale.y),
      joints,
      cR1: centers.map((c) => c.weldR),
      cR2: centers.map((c) => c.weldR2),
      bearings: centers.map((c) => (c.m.bearingAt ?? 0.06) * c.baseScale.y),
      slipAt,
      slipSpan,
    };
  }

  const LAYOUT_SCALARS = ['L', 'R', 'frontLen', 'rearLen', 'frontR', 'rearR', 'slipAt', 'slipSpan'] as const;
  const LAYOUT_ARRAYS = ['splits', 'spans', 'joints', 'cR1', 'cR2', 'bearings'] as const;
  const cloneLayout = (l: Layout): Layout => ({ ...l, splits: l.splits.slice(), spans: l.spans.slice(), joints: l.joints.slice(), cR1: l.cR1.slice(), cR2: l.cR2.slice(), bearings: l.bearings.slice() });

  let settled = false;
  const floorBox = new THREE.Box3();
  /** floor height with the shaft at rest and in the spin test, and where it is now */
  let floorRest = FLOOR_Y;
  let floorSpin = FLOOR_Y;
  let floorNow = FLOOR_Y;
  function setFloor(y: number) {
    floorNow = y;
    floor.position.y = y;
    contact?.setFloor(y);
    if (blob) blob.position.y = y + 0.0006;
  }
  /** tube spans between joints and bearings along x (applyLayout) and their critical speeds in rpm (update) */
  const spanX: [number, number][] = [];
  let spanCritical: number[] = [];

  /** Eases the current layout toward the goal in place (no allocations per frame); false once settled. */
  function stepLayout(k: number): boolean {
    if (!cur || !goal || settled) return false;
    const g = goal;
    let moving = false;
    for (let i = 0; i < LAYOUT_SCALARS.length; i++) {
      const key = LAYOUT_SCALARS[i];
      const d = g[key] - cur[key];
      if (Math.abs(d) < 1e-5) cur[key] = g[key];
      else {
        cur[key] += d * k;
        moving = true;
      }
    }
    for (let j = 0; j < LAYOUT_ARRAYS.length; j++) {
      const key = LAYOUT_ARRAYS[j];
      const a = cur[key];
      const b = g[key];
      if (a.length !== b.length) {
        cur[key] = b.slice();
        moving = true;
        continue;
      }
      for (let i = 0; i < a.length; i++) {
        const d = b[i] - a[i];
        if (Math.abs(d) < 1e-5) a[i] = b[i];
        else {
          a[i] += d * k;
          moving = true;
        }
      }
    }
    if (!moving) settled = true;
    return moving;
  }

  function setGoal(n: NormalizedShaft) {
    goal = computeLayout(n);
    settled = false;
    if (!cur || opts.reducedMotion) cur = cloneLayout(goal);
    else for (const key of LAYOUT_ARRAYS) if (cur[key].length !== goal[key].length) cur[key] = goal[key].slice();
  }

  /** x ranges of the parts for a layout: front, rear, centres (with the bearing station), in-tube slip. */
  function partRanges(l: Layout) {
    const x0 = -l.L / 2;
    const x1 = l.L / 2;
    const centersX = l.spans.map((span, i) => {
      const a = x0 + (l.splits[i] ?? l.L / 2) - (l.joints[i] ?? 0.07);
      return { a, b: a + span, bearing: a + (l.bearings[i] ?? 0.06) };
    });
    return {
      front: { a: x0, b: x0 + l.frontLen },
      rear: { a: x1 - l.rearLen, b: x1 },
      centers: centersX,
      slip: l.slipSpan > 0 ? { a: x0 + l.slipAt, b: x0 + l.slipAt + l.slipSpan } : null,
    };
  }

  function decal(list: THREE.Mesh[], i: number, mat: THREE.Material) {
    while (list.length <= i) {
      const m = new THREE.Mesh(new THREE.BufferGeometry(), mat);
      m.castShadow = false;
      m.receiveShadow = true;
      list.push(m);
      shaft.add(m);
    }
    return list[i];
  }

  /**
   * Places every part for the current layout. While the layout animates it runs on every frame with `exact` false:
   * tubes follow by moving their rings and nothing is measured; the frame that ends the animation runs it exactly.
   */
  function applyLayout(exact = true) {
    if (!cur || !front || !rear) return;
    const x0 = -cur.L / 2;
    const x1 = cur.L / 2;
    const pr = partRanges(cur);
    front.obj.position.x = pr.front.b;
    rear.obj.position.x = pr.rear.a;
    // inline segments split the tube: centre sections and the in-tube slip, front to rear
    const segs: { a: number; span: number; r1: number; r2: number }[] = [];
    centers.forEach((c, i) => {
      if (!pr.centers[i]) return;
      const { a, bearing } = pr.centers[i];
      c.obj.position.x = a;
      if (c.carrier) c.carrier.obj.position.x = bearing;
      segs.push({ a, span: cur!.spans[i] ?? 0.15, r1: cur!.cR1[i] ?? 0.03, r2: cur!.cR2[i] ?? 0.03 });
    });
    if (slip && pr.slip) {
      slip.obj.position.x = pr.slip.a;
      segs.push({ a: pr.slip.a, span: cur.slipSpan, r1: cur.R, r2: cur.R });
    }
    segs.sort((p, q) => p.a - q.a);
    const runs: [number, number, number, number][] = [];
    let start = pr.front.b;
    let rStart = cur.frontR;
    for (const s of segs) {
      runs.push([start, s.a, rStart, s.r1]);
      start = s.a + s.span;
      rStart = s.r2;
    }
    runs.push([start, pr.rear.a, rStart, cur.rearR]);
    while (tubes.length > runs.length) {
      const t = tubes.pop()!;
      t.geometry.dispose();
      shaft.remove(t);
    }
    while (tubes.length < runs.length) {
      const t = new THREE.Mesh(new THREE.BufferGeometry(), M.tube);
      t.castShadow = true;
      t.receiveShadow = true;
      tubes.push(t);
      shaft.add(t);
    }
    while (beads.length > runs.length * 2) {
      const b = beads.pop()!;
      b.geometry.dispose();
      shaft.remove(b);
    }
    while (beads.length < runs.length * 2) {
      const b = new THREE.Mesh(new THREE.BufferGeometry(), M.weld);
      b.castShadow = true;
      b.receiveShadow = true;
      b.userData.r = -1;
      beads.push(b);
      shaft.add(b);
    }
    while (weights.length > runs.length * 2) {
      const w = weights.pop()!;
      w.geometry.dispose();
      shaft.remove(w);
    }
    while (weights.length < runs.length * 2) {
      const w = new THREE.Mesh(new THREE.BufferGeometry(), M.weight);
      w.castShadow = true;
      w.receiveShadow = true;
      w.visible = false;
      weights.push(w);
      shaft.add(w);
    }
    // metal tubes are welded in the style of their material (look.ts); carbon tubes are bonded: a smooth collar
    const style = cfg ? weldStyle(cfg.material) : null;
    const bare = cfg?.finish === 'raw_clear';
    // one stable pattern per tube size: the same build always shows the same welds, and dragging the length keeps them
    const seed = cfg ? Math.round(cfg.odMm * 13 + cfg.wallMm * 101) : 1;
    const setBead = (b: THREE.Mesh, x: number, r: number, mirror: boolean, k: number) => {
      const key = `${style ? cfg!.material : 'bonded'}:${bare}:${(r / MM).toFixed(2)}`;
      if (b.userData.key !== key) {
        b.geometry.dispose();
        b.geometry = style ? weldBeadGeometry(r, style, seed + k * 31, bare, lowPower ? 96 : 144) : collarGeometry(r);
        b.userData.key = key;
      }
      b.position.x = x;
      b.scale.x = mirror ? -1 : 1;
    };
    // balance plates keep clear of the label and the alignment arrows (both sit round DECAL_PHASE)
    const clearOfDecals = (a: number) => DECAL_PHASE + 1.0 + ((((a % TAU) + TAU) % TAU) / TAU) * (TAU - 2.0);
    let longest = 0;
    runs.forEach(([a, b, rA, rB], i) => {
      // a part welded straight to the next (the one-piece in-tube slip on its front fitting): one bead, no tube
      const none = b - a < 0.004;
      const len = Math.max(b - a, 0.03);
      const ra = Math.min(rA, cur!.R * 1.6);
      const rb = Math.min(rB, cur!.R * 1.6);
      tubes[i].visible = !none;
      beads[2 * i + 1].visible = !none;
      weights[2 * i].visible = weights[2 * i + 1].visible = false;
      if (!none) {
        const tint = bare ? style : null;
        const tube = tubes[i];
        // an animation frame moves the rings of the tube in place; the tube is built when its tint changes and,
        // exactly, by the pass that ends the animation
        if (!updateTube(tube.geometry, len, cur!.R, ra, rb, tint) || (exact && !(tube.geometry.userData.tube as TubeInfo).exact)) {
          tube.geometry.dispose();
          tube.geometry = tubeGeometry(len, cur!.R, ra, rb, tint);
        }
        tube.position.x = a;
        const e = tubeEnds(len, cur!.R, ra, rb);
        if (style && e.flatTo - e.flatFrom >= LOOK.balance.minRunMm * MM) {
          // the plates of each end are one mesh that moves with that end: they are built once per tube size
          const key = `${cur!.R.toFixed(5)}:${seed + i * 977}`;
          for (const end of [0, 1] as const) {
            const wt = weights[2 * i + end];
            if (wt.userData.key !== key) {
              const plates = balancePlates(seed + i * 977).filter((p) => p.end === end);
              for (const p of plates) p.angle = clearOfDecals(p.angle);
              wt.geometry.dispose();
              wt.geometry = balanceGeometry(cur!.R, plates);
              wt.userData.key = key;
            }
            wt.position.x = a + (end ? e.flatTo : e.flatFrom);
            wt.visible = true;
          }
        }
      }
      setBead(beads[2 * i], a, ra, false, 2 * i);
      setBead(beads[2 * i + 1], a + len, rb, true, 2 * i + 1);
      if (b - a > runs[longest][1] - runs[longest][0]) longest = i;
    });
    // tube spans between joints and bearings, front to rear: where a span bows near its critical speed
    spanX.length = 0;
    let from = (pr.front.a + pr.front.b) / 2;
    centers.forEach((c, i) => {
      if (!pr.centers[i]) return;
      spanX.push([from, pr.centers[i].bearing]);
      from = pr.centers[i].a + (cur!.joints[i] ?? (cur!.spans[i] ?? 0.15) * 0.8);
    });
    spanX.push([from, (pr.rear.a + pr.rear.b) / 2]);
    contact?.setLength(cur.L);
    renderer.shadowMap.needsUpdate = true;
    // the floor sits just under the lowest hardware, so the shaft rests on its shadow instead of hovering; in the
    // spin test it drops under the circle the yokes and flanges sweep (stepSpin eases between the two).
    // Measuring every mesh is left to the exact pass: the lowest point does not move while a length animates.
    const rx = shaft.rotation.x;
    if (exact) {
      shaft.rotation.x = 0;
      floorBox.setFromObject(shaft);
      shaft.rotation.x = rx;
      floorBox.expandByObject(stand);
    }
    if (exact && Number.isFinite(floorBox.min.y)) {
      floorRest = Math.min(-0.03, floorBox.min.y - 0.003);
      floorSpin = Math.min(floorRest, -Math.max(cur.R, front.sweep, rear.sweep, ...centers.map((c) => c.sweep)) - 0.004);
      setFloor(rpmGoal > 0 ? Math.min(floorNow, floorSpin) : rpmNow > 0 ? floorNow : floorRest);
    }
    floor.scale.set(cur.L + 1.4, 1.5, 1);
    if (blob) blob.scale.x = cur.L + 0.25;
    // workshop label on the longest tube, a third of the way along, turned toward the camera side
    const [a, b] = runs[longest];
    const len = b - a;
    const R = cur.R * 1.003;
    const lw = Math.min(0.12, len * 0.3);
    const labelKey = `${R.toFixed(5)}:${lw.toFixed(4)}`;
    if (label.userData.key !== labelKey) {
      label.geometry.dispose();
      label.geometry = wrapPatch(R, lw, Math.min(Math.PI * 0.7, (lw * 0.4) / R), 1.2);
      label.userData.key = labelKey;
    }
    label.position.x = a + len * (centers.length ? 0.42 : 0.36);
    label.visible = len > 0.2 && !!M.label.map;
    // alignment arrows either side of every joint between sections and of the in-tube slip, pointing at each other
    const marks: [number, boolean][] = [];
    const room = (x: number) => runs.some(([p, q]) => x - 0.04 > p + 0.02 && x + 0.04 < q - 0.02);
    for (let i = 0; i < centers.length; i++) {
      if (!pr.centers[i]) continue;
      const { a: ca, b: cb } = pr.centers[i];
      marks.push([ca - 0.085, false], [cb + 0.07, true]);
    }
    if (pr.slip) marks.push([pr.slip.a - 0.07, false], [pr.slip.b + 0.07, true]);
    let k = 0;
    const aw = Math.min(0.075, Math.max(0.05, cur.R * 1.5));
    for (const [x, flip] of marks) {
      if (!room(x)) continue;
      const m = decal(arrows, k++, M.arrow);
      const arrowKey = `${R.toFixed(5)}:${aw.toFixed(4)}:${flip}`;
      if (m.userData.key !== arrowKey) {
        m.geometry.dispose();
        m.geometry = wrapPatch(R, aw, (aw * 0.45) / R, 1.25, flip);
        m.userData.key = arrowKey;
      }
      m.position.x = x;
      m.visible = !!M.arrow.map;
    }
    for (let i = k; i < arrows.length; i++) arrows[i].visible = false;
  }

  /* ---------- camera ---------- */

  const _v = new THREE.Vector3();
  const _right = new THREE.Vector3();
  const _up = new THREE.Vector3();

  /** Points that outline a part for framing: rings at both ends of an x range at radius r, plus extra points. */
  function ringPts(out: THREE.Vector3[], a: number, b: number, r: number, yMin = -r) {
    for (const x of [a, b])
      for (let i = 0; i < 12; i++) {
        const t = (i / 12) * Math.PI * 2;
        out.push(new THREE.Vector3(x, Math.max(yMin, Math.cos(t) * r), Math.sin(t) * r));
      }
  }

  function framePoints(target: FocusTarget, l: Layout) {
    const pr = partRanges(l);
    const pts: THREE.Vector3[] = [];
    const carrierBox = (i: number) => {
      const c = centers[i];
      if (!c?.carrier || !pr.centers[i]) return;
      const b = new THREE.Box3().setFromObject(c.carrier.obj);
      const x = pr.centers[i].bearing;
      for (const y of [b.min.y, b.max.y]) for (const z of [b.min.z, b.max.z]) for (const dx of [-0.025, 0.025]) pts.push(new THREE.Vector3(x + dx, y, z));
    };
    if (target === 'front') ringPts(pts, pr.front.a, pr.front.b + 0.02, front?.reach ?? 0.06);
    else if (target === 'rear') ringPts(pts, pr.rear.a - 0.02, pr.rear.b, rear?.reach ?? 0.06);
    else if ((target === 'center' || target === 'center2') && centers.length) {
      const i = target === 'center2' && centers.length > 1 ? 1 : 0;
      const c = pr.centers[i] ?? { a: 0, b: 0.2, bearing: 0.06 };
      ringPts(pts, c.bearing - 0.07, c.b - 0.03, centers[i].reach * 0.9);
      carrierBox(i);
    } else {
      ringPts(pts, pr.front.a, pr.front.b, front?.reach ?? 0.06);
      ringPts(pts, pr.rear.a, pr.rear.b, rear?.reach ?? 0.06);
      ringPts(pts, pr.front.b, pr.rear.a, l.R);
      pr.centers.forEach((c, i) => {
        if (!centers[i]) return;
        ringPts(pts, c.a, c.b, centers[i].reach);
        carrierBox(i);
      });
    }
    return pts;
  }

  /** Camera direction for a target: the whole shaft on a 12-18 degree diagonal, close-ups as three-quarter views. */
  function targetDir(target: FocusTarget) {
    const w = cssW;
    const h = cssH;
    const aspect = w / h;
    if (target === 'front') return viewDir(34, 24);
    if (target === 'rear') return viewDir(-36, 22);
    if (target === 'center' || target === 'center2') return viewDir(30, 18);
    const compact = h < 300 || aspect > 2;
    return viewDir(azimuthFor(compact ? 12 : 15, compact ? 11 : 18), compact ? 11 : 18);
  }

  /**
   * Fits points into a box of the canvas (NDC, after the bottom-inset view offset) along a fixed direction: finds the
   * distance where the projected extents fill the box, and pans the target so the extents are centred in it.
   */
  function solveView(pts: THREE.Vector3[], dir: THREE.Vector3, box: { x: number; yB: number; yT: number }) {
    const savedPos = camera.position.clone();
    const savedQuat = camera.quaternion.clone();
    const tgt = new THREE.Vector3();
    for (const p of pts) tgt.add(p);
    tgt.divideScalar(Math.max(1, pts.length));
    const ext = (d: number) => {
      camera.position.copy(tgt).addScaledVector(dir, d);
      camera.lookAt(tgt);
      camera.updateMatrixWorld(true);
      let xa = Infinity;
      let xb = -Infinity;
      let ya = Infinity;
      let yb = -Infinity;
      let behind = false;
      for (const p of pts) {
        _v.copy(p).project(camera);
        if (_v.z >= 1 || _v.z <= -1) behind = true;
        xa = Math.min(xa, _v.x);
        xb = Math.max(xb, _v.x);
        ya = Math.min(ya, _v.y);
        yb = Math.max(yb, _v.y);
      }
      return { xa, xb, ya, yb, behind };
    };
    const bw = 2 * box.x;
    const bh = box.yT - box.yB;
    const yc = (box.yT + box.yB) / 2;
    let d = 1;
    for (let iter = 0; iter < 3; iter++) {
      let lo = 0.08;
      let hi = 20;
      for (let i = 0; i < 26; i++) {
        const mid = (lo + hi) / 2;
        const e = ext(mid);
        if (!e.behind && e.xb - e.xa <= bw && e.yb - e.ya <= bh) hi = mid;
        else lo = mid;
      }
      d = hi;
      const e = ext(d);
      const halfH = d * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
      const halfW = halfH * camera.aspect;
      _right.setFromMatrixColumn(camera.matrixWorld, 0);
      _up.setFromMatrixColumn(camera.matrixWorld, 1);
      tgt.addScaledVector(_right, ((e.xa + e.xb) / 2) * halfW).addScaledVector(_up, ((e.ya + e.yb) / 2 - yc) * halfH);
    }
    const fin = ext(d);
    camera.position.copy(savedPos);
    camera.quaternion.copy(savedQuat);
    camera.updateMatrixWorld(true);
    return { pos: tgt.clone().addScaledVector(dir, d), tgt, fill: (fin.xb - fin.xa) / bw };
  }

  /** Canvas box for a target: 92% of the width for the whole shaft, room above for the labels and the stage HUD. */
  function frameBox(target: FocusTarget) {
    const h = cssH;
    const px = (n: number) => (2 * n) / h;
    const compact = h < 300;
    const yB = -1 + 2 * bottomInset + px(compact ? 8 : 22);
    // compact preview: the HUD covers the top ~56 px whatever the labels do
    const top = compact ? 58 : labelsOn ? 64 : 40;
    if (target === 'all') return { x: 0.92, yB, yT: 1 - px(top) };
    return { x: 0.6, yB: yB + px(16), yT: 1 - px(top + 40) };
  }

  function viewFor(target: FocusTarget, l: Layout) {
    const t: FocusTarget = (target === 'center' || target === 'center2') && !centers.length ? 'all' : target;
    const pts = framePoints(t, l);
    const box = frameBox(t);
    if (t !== 'all') return solveView(pts, targetDir(t), box);
    // the whole shaft: the steepest diagonal (15 degrees, 12 on compact stages) that still fills ~90% of the width;
    // short stages (the phone preview under its HUD) step down to a flatter diagonal from lower down
    const h = cssH;
    const compact = h < 300 || cssW / h > 2;
    const el = compact ? 11 : 18;
    let best: ReturnType<typeof solveView> | null = null;
    for (const diag of compact ? [12, 10, 8, 6, 4.5, 3] : [15, 13.5, 12]) {
      const v = solveView(pts, viewDir(azimuthFor(diag, el), el), box);
      if (v.fill >= 0.97) return v;
      if (!best || v.fill > best.fill) best = v;
    }
    return best!;
  }

  /** Moves the camera to a view: eased along an arc round the target, or at once (reduced motion, resize). */
  function moveTo(v: { pos: THREE.Vector3; tgt: THREE.Vector3 }, instant: boolean) {
    if (instant || opts.reducedMotion || !compiled) {
      tween = null;
      camera.position.copy(v.pos);
      controls.target.copy(v.tgt);
      controls.update();
    } else tween = { p0: camera.position.clone(), t0: controls.target.clone(), p1: v.pos, t1: v.tgt, t: 0, dur: 0.85 };
    updateFog(v.pos.distanceTo(v.tgt));
    requestRender();
  }

  function updateFog(dist: number) {
    fog.near = dist + 1.2;
    fog.far = dist + 9;
  }

  /** Re-applies the current camera mode after a layout or stage change; in free mode only pulls back if needed. */
  function refit(instant: boolean) {
    if (!cfg || !goal) return;
    applyViewOffset();
    if (mode !== 'free') {
      moveTo(viewFor(mode, goal), instant);
      return;
    }
    // free orbit: keep the user's direction, pull back only when the shaft no longer fits
    const pts = framePoints('all', goal);
    camera.updateMatrixWorld(true);
    const outside = pts.some((p) => {
      _v.copy(p).project(camera);
      return Math.abs(_v.x) > 0.98 || _v.y > 0.98 || _v.y < -1 + 2 * bottomInset;
    });
    if (!outside) return;
    const dir = camera.position.clone().sub(controls.target).normalize();
    moveTo(solveView(pts, dir, frameBox('all')), instant);
  }

  function focus(target: FocusTarget) {
    setMode(target);
    if (!cfg || !goal) return;
    applyViewOffset();
    moveTo(viewFor(target, goal), false);
  }

  function applyViewOffset() {
    const w = cssW;
    const h = cssH;
    camera.aspect = w / h;
    camera.setViewOffset(w, h, 0, (h * bottomInset) / 2, w, h);
    camera.updateProjectionMatrix();
  }

  let frameSig = '';
  function resize() {
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    if (!w || !h) return;
    cssW = w;
    cssH = h;
    hotWidth.clear();
    renderer.setSize(w, h, false);
    dropTrail();
    applyViewOffset();
    refit(true);
    // setSize clears the canvas: draw right away so a resize never shows an empty frame
    if (compiled && running && cfg) renderFrame();
    requestRender();
  }

  /* ---------- hotspots ---------- */

  function hotspotText(n: NormalizedShaft) {
    hotTexts.clear();
    hotTexts.set('front', ['Front', LABELS.joint[n.frontJoint]]);
    if (n.construction !== 'one_piece') {
      hotTexts.set('c0', ['Center', `${LABELS.support[n.centerSupport ?? 'cardanic_pu']}`]);
      if (n.construction === 'three_piece') hotTexts.set('c1', ['Center 2', `${LABELS.support[n.centerSupport2 ?? n.centerSupport ?? 'cardanic_pu']}`]);
    }
    hotTexts.set('rear', ['Rear', LABELS.joint[n.rearJoint]]);
    if (!opts.labels) return;
    for (const [id, el] of hot)
      if (!hotTexts.has(id)) {
        el.remove();
        hot.delete(id);
      }
    for (const [id, [cap, val]] of hotTexts) {
      let el = hot.get(id);
      if (!el) {
        el = document.createElement('div');
        el.className = 'cfg-hot';
        el.innerHTML = '<span class="cfg-hot-dot"></span><span class="cfg-hot-body"><span class="cfg-hot-cap"></span><span class="cfg-hot-val"></span></span>';
        opts.labels.appendChild(el);
        hot.set(id, el);
      }
      // written (and measured again) only when it changed: this runs on every option change
      const text = `${cap}|${val}`;
      if (el.dataset.text !== text) {
        el.dataset.text = text;
        el.querySelector('.cfg-hot-cap')!.textContent = cap;
        el.querySelector('.cfg-hot-val')!.textContent = val;
        hotWidth.delete(el);
      }
    }
  }

  const v3 = new THREE.Vector3();
  function placeHotspots() {
    if (!opts.labels || !cur || !front || !rear) return;
    const w = cssW;
    const h = cssH;
    const put = (el: HTMLElement | undefined, x: number, y: number) => {
      if (!el) return;
      // `stand` shares the shaft's place but never turns: the labels stay put in the spin test
      v3.set(x, y, 0).applyMatrix4(stand.matrixWorld).project(camera);
      const sx = Math.round((v3.x * 0.5 + 0.5) * w);
      const sy = Math.round((-v3.y * 0.5 + 0.5) * h);
      const visible = labelsOn && v3.z < 1 && sx > 8 && sx < w - 8 && sy > 8 && sy < h - 8;
      const key = visible ? sx * 100000 + sy : -1;
      if (el.dataset.k === String(key)) return;
      el.dataset.k = String(key);
      el.style.opacity = visible ? '1' : '0';
      // the label's width is read once per text, never per frame (a read while the form is updating forces a layout)
      let ow = hotWidth.get(el) ?? 0;
      if (!ow && visible) {
        ow = el.offsetWidth;
        if (ow) hotWidth.set(el, ow);
        else {
          el.dataset.k = '';
          setTimeout(requestRender, 300);
        }
      }
      const flip = sx + ow > w - 6 && sx - ow > 6;
      el.style.flexDirection = flip ? 'row-reverse' : '';
      el.style.transform = `translate(${flip ? sx - ow + 9 : sx}px, ${sy}px)`;
    };
    // anchored just above each part, so a close-up keeps the label off the hardware
    const pr = partRanges(cur);
    put(hot.get('front'), (pr.front.a + pr.front.b) / 2, front.reach + 0.008);
    put(hot.get('rear'), (pr.rear.a + pr.rear.b) / 2, rear.reach + 0.008);
    for (let i = 0; i < centers.length; i++) if (pr.centers[i]) put(hot.get(i === 0 ? 'c0' : 'c1'), pr.centers[i].bearing, 0.07);
  }

  /* ---------- loop ---------- */

  // Render on demand: a frame is scheduled only when something changed, and the loop keeps going only while the
  // layout animates, the camera eases, the user orbits (damping) or the idle spin is on.
  let raf = 0;
  let last = 0;
  let running = false;
  let scheduled = false;
  let wasMoving = false;
  let compiled = false;
  let compiling = false;
  let firstResolve: () => void = () => {};
  const firstFramePromise = new Promise<void>((r) => (firstResolve = r));
  function schedule() {
    if (!running || scheduled || disposed) return;
    scheduled = true;
    raf = requestAnimationFrame(tick);
  }
  function requestRender() {
    dirty = true;
    schedule();
  }
  const _o0 = new THREE.Vector3();
  const _o1 = new THREE.Vector3();
  function tick(now: number) {
    scheduled = false;
    if (!compiled) {
      // build every shader off the critical path (KHR_parallel_shader_compile when available), then draw
      if (!compiling) {
        compiling = true;
        renderer
          .compileAsync(scene, camera)
          .catch((e) => console.error('3D stage: shader warm-up failed', e))
          .finally(() => {
            compiled = true;
            requestRender();
          });
      }
      return;
    }
    const dt = last ? Math.min((now - last) / 1000, 0.05) : 1 / 60;
    last = now;
    const k = opts.reducedMotion ? 1 : 1 - Math.exp(-dt / 0.07);
    const moving = stepLayout(k);
    if (moving) applyLayout(false);
    else if (wasMoving) applyLayout(true);
    let changed = moving || wasMoving;
    wasMoving = moving;
    let popping = popSlot(front, dt);
    if (popSlot(rear, dt)) popping = true;
    for (let i = 0; i < centers.length; i++) if (popSlot(centers[i], dt)) popping = true;
    if (slip && slip.pop < 1) {
      slip.pop = Math.min(1, slip.pop + dt / 0.28);
      slip.obj.scale.setScalar(0.82 + 0.18 * (1 - Math.pow(1 - slip.pop, 3)));
      popping = true;
    }
    if (popping) {
      changed = true;
      renderer.shadowMap.needsUpdate = true;
    }
    if (tween) {
      tween.t = Math.min(1, tween.t + dt / tween.dur);
      const e = easeInOut(tween.t);
      controls.target.lerpVectors(tween.t0, tween.t1, e);
      // the offset swings round the target (direction and distance eased separately): no cut through the shaft
      _o0.copy(tween.p0).sub(tween.t0);
      _o1.copy(tween.p1).sub(tween.t1);
      const r = THREE.MathUtils.lerp(_o0.length(), _o1.length(), e);
      _o0.normalize().lerp(_o1.normalize(), e).normalize();
      camera.position.copy(controls.target).addScaledVector(_o0, r);
      if (tween.t >= 1) tween = null;
      changed = true;
    }
    const orbiting = controls.update(dt);
    if (orbiting) changed = true;
    // spin test: the blur trail is dropped while the camera or the layout moves (it would smear the whole picture)
    const spun = stepSpin(dt, changed);
    if (spun) changed = true;
    if (changed || dirty) renderFrame();
    if (moving || popping || tween || orbiting || spin || spun) schedule();
    else last = 0;
  }

  /* ---------- spin test ---------- */

  const SPIN = LOOK.spin;
  /** asked and eased shaft speed, rpm */
  let rpmGoal = 0;
  let rpmNow = 0;
  /** picture angle (rad) and picture speed (rad/s) of the shaft */
  let theta = 0;
  let omega = 0;
  /** coasting to rest at the starting angle: speed and angle when the stop began, its duration and clock (s) */
  let coast: { a0: number; a1: number; T: number; t: number } | null = null;
  /** frame count the blur samples by, and the share of the previous picture laid over the new one (0 = no blur) */
  let spinTick = 0;
  let trail = 0;
  let trailGoal = 0;
  const _rot = new THREE.Matrix4();
  const ramp = (a: number, b: number, x: number) => smooth(Math.max(0, Math.min(1, (x - a) / (b - a))));

  /** Turns the shaft to `angle`; a whirling span bows toward `bow` (both in rad about the axis). */
  function poseShaft(angle: number, bow: number) {
    shaft.rotation.x = angle;
    rotorFrame.spin.value.setFromMatrix4(_rot.makeRotationX(-angle));
    rotorFrame.whirl.value.set(Math.cos(bow), Math.sin(bow));
  }

  /** Advances the spin test by dt seconds; true while the picture keeps changing. */
  function stepSpin(dt: number, busy: boolean): boolean {
    const floorGoal = rpmGoal > 0 || omega > 0 ? floorSpin : floorRest;
    if (rpmGoal <= 0 && omega <= 0 && trail <= 0 && floorNow === floorGoal) {
      rpmNow = 0;
      trailGoal = 0;
      return false;
    }
    rpmNow += (rpmGoal - rpmNow) * (1 - Math.exp(-dt / (SPIN.rampSec / 3)));
    if (Math.abs(rpmGoal - rpmNow) < 2) rpmNow = rpmGoal;
    if (rpmGoal > 0) {
      // picture speed: slowed so the eye can follow it, quick to rise at low rpm
      coast = null;
      omega = TAU * SPIN.maxTurns * Math.pow(Math.min(1, rpmNow / SPIN.fullRpm), SPIN.curve);
      theta = (theta + omega * dt) % TAU;
    } else if (omega > 0) {
      if (!coast) {
        // steady braking that ends exactly where the shaft started (label up)
        let d = (TAU - theta) % TAU;
        while (d < (omega * SPIN.rampSec) / 2) d += TAU;
        const T = (2 * d) / omega;
        // a shaft that had barely started would crawl a whole turn home: it eases to the nearer rest angle instead
        coast = T <= 2.5 * SPIN.rampSec ? { a0: theta, a1: theta + d, T, t: 0 } : { a0: theta, a1: theta < Math.PI ? 0 : TAU, T: SPIN.rampSec, t: 0 };
      }
      coast.t += dt;
      if (coast.t >= coast.T) {
        omega = 0;
        theta = 0;
        coast = null;
      } else {
        // constant deceleration from a0 to a1 over T
        const u = coast.t / coast.T;
        omega = Math.max(1e-4, (Math.abs(coast.a1 - coast.a0) * 2 * (1 - u)) / coast.T);
        theta = coast.a0 + (coast.a1 - coast.a0) * (2 * u - u * u);
      }
    }
    // motion blur: each frame is drawn somewhere on the arc the parts cross during an exposure and blended with
    // the frames before it; at speed the arc is the whole turn, so yokes and bolts become an even blur
    const blur = omega > 0 ? ramp(SPIN.blurFrom, SPIN.blurFull, rpmNow) : 0;
    spinTick++;
    // the bow goes round at the picture speed, so a whirling span reads as a skipping rope instead of a haze
    // (while the camera or the layout moves there is no blending, so the shaft is drawn where it is)
    poseShaft(theta + (busy ? 0 : TAU * Math.pow(blur, 1.5) * (((spinTick * 0.6180339887) % 1) - 0.5)), theta);
    const frames = 1 + (SPIN.blurFrames * (lowPower ? 0.6 : 1) - 1) * blur;
    trailGoal = busy ? 0 : 1 - 1 / frames;
    trail = busy ? 0 : trail + (trailGoal - trail) * Math.min(1, dt / 0.12);
    if (trail < 0.004 && trailGoal === 0) trail = 0;
    // whirl: a tube span bows as the speed nears its critical speed (unbalance response, exaggerated; see look.ts)
    for (let i = 0; i < 3; i++) {
      const span = spanX[i];
      const q = span && spanCritical[i] > 0 && omega > 0 ? rpmNow / spanCritical[i] : 0;
      let amp = 0;
      if (q > SPIN.whirlFrom) {
        const grow = (SPIN.eccentricityMm * q * q) / Math.max(1e-3, Math.abs(1 - q * q));
        amp = (q >= 1 ? SPIN.whirlMaxMm : Math.min(SPIN.whirlMaxMm, grow)) * ramp(SPIN.whirlFrom, SPIN.whirlFrom + 0.06, q) * MM;
      }
      rotorFrame.bow.value[i].set(span?.[0] ?? 0, span?.[1] ?? 0, amp, 0);
    }
    if (floorNow !== floorGoal) {
      const y = floorNow + (floorGoal - floorNow) * Math.min(1, dt / 0.16);
      setFloor(Math.abs(y - floorGoal) < 0.0002 ? floorGoal : y);
    }
    // the shadows follow the turning parts
    if (renderer.shadowMap.enabled) renderer.shadowMap.needsUpdate = true;
    if (contact) contact.dirty = true;
    return true;
  }

  // Motion blur of the spin test, in display space: the previous picture is laid over the new one, so the parts
  // that turn smear while everything that stands still stays sharp. One copy and one blend per frame.
  let trailTex: THREE.FramebufferTexture | null = null;
  let trailLive = false;
  const trailMat = new THREE.ShaderMaterial({
    uniforms: { tPrev: { value: null as THREE.Texture | null }, keep: { value: 0 } },
    vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: 'uniform sampler2D tPrev; uniform float keep; varying vec2 vUv; void main() { gl_FragColor = vec4(texture2D(tPrev, vUv).rgb, keep); }',
    transparent: true,
    depthTest: false,
    depthWrite: false,
    toneMapped: false,
  });
  const trailQuad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), trailMat);
  trailQuad.frustumCulled = false;
  const trailCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const _buf = new THREE.Vector2();
  function dropTrail() {
    trailTex?.dispose();
    trailTex = null;
    trailLive = false;
  }
  /** The picture is about to change as a whole (new build, camera cut): the blur starts over. */
  function cutTrail() {
    trail = 0;
    trailLive = false;
  }
  function blendTrail() {
    if (trail > 0 && trailTex && trailLive) {
      trailMat.uniforms.tPrev.value = trailTex;
      trailMat.uniforms.keep.value = trail;
      const auto = renderer.autoClear;
      renderer.autoClear = false;
      renderer.render(trailQuad, trailCam);
      renderer.autoClear = auto;
    }
    // nothing to blend now or next frame (slow speeds, a moving camera): no copy either
    if (trail <= 0 && trailGoal <= 0) {
      trailLive = false;
      return;
    }
    renderer.getDrawingBufferSize(_buf);
    if (!trailTex || trailTex.image.width !== _buf.x || trailTex.image.height !== _buf.y) {
      dropTrail();
      trailTex = new THREE.FramebufferTexture(_buf.x, _buf.y);
    }
    renderer.copyFramebufferToTexture(trailTex);
    trailLive = true;
  }
  function popSlot(s: Slot | null, dt: number) {
    if (!s || s.pop >= 1) return false;
    s.pop = Math.min(1, s.pop + dt / 0.28);
    const e = 0.82 + 0.18 * (1 - Math.pow(1 - s.pop, 3));
    s.obj.scale.set(s.baseScale.x * e, s.baseScale.y * e, s.baseScale.z * e);
    s.carrier?.obj.scale.setScalar(e);
    return true;
  }
  function renderFrame() {
    if (contact?.dirty) {
      try {
        contact.render();
      } catch (e) {
        console.error('3D stage: contact shadow disabled', e);
        optional('contact shadow cleanup', () => contact?.dispose());
        contact = null;
      }
    }
    renderer.render(scene, camera);
    if (trail > 0 || trailLive || omega > 0) {
      try {
        blendTrail();
      } catch (e) {
        console.error('3D stage: motion blur disabled', e);
        dropTrail();
        trail = 0;
      }
    }
    placeHotspots();
    dirty = false;
    firstResolve();
  }
  const start = () => {
    if (running || disposed) return;
    running = true;
    last = 0;
    requestRender();
  };
  const stop = () => {
    running = false;
    scheduled = false;
    cancelAnimationFrame(raf);
  };

  let onScreen = true;
  const io = new IntersectionObserver(([e]) => {
    onScreen = e.isIntersecting;
    if (onScreen && !document.hidden) start();
    else stop();
  });
  io.observe(canvas);
  const onVis = () => (document.hidden || !onScreen ? stop() : start());
  document.addEventListener('visibilitychange', onVis);
  const ro = new ResizeObserver(resize);
  ro.observe(canvas);
  resize();

  const onFonts = () => {
    labelPower = -1;
    if (cfg) api.update(cfg);
  };
  document.fonts?.ready.then(onFonts).catch(() => {});

  const api: ShaftScene = {
    update(n) {
      const firstCfg = !cfg;
      cfg = n;
      cutTrail();
      // first critical speed of every tube span: the estimate is for the longest one and goes with 1 / length²
      const longest = Math.max(...n.sectionsMm, 1);
      const nc = criticalSpeedRpm(n);
      spanCritical = n.sectionsMm.map((mm) => nc * (longest / Math.max(mm, 1)) ** 2);
      applyFinish(M, n, lowPower);
      if (labelPower !== n.powerHp) {
        labelPower = n.powerHp;
        const tex = optional('sticker texture', () => labelTexture(n.powerHp));
        M.label.map?.dispose();
        M.label.map = tex;
        M.label.needsUpdate = true;
        label.visible = !!tex && label.visible;
      }
      rebuildParts(n);
      setGoal(n);
      // a change that sets the layout moving is placed exactly by the frame that ends the animation
      applyLayout(firstCfg || settled);
      hotspotText(n);
      // re-frame when the assembly's outline changes (length, layout, hardware), not on price-only edits
      const sig = [n.lengthMm, n.construction, n.odMm, front?.sig, rear?.sig, centers.map((c) => c.sig + (c.carrier?.sig ?? '')).join(), slip?.sig, n.sectionsMm.join()].join('|');
      if (firstCfg || sig !== frameSig) {
        frameSig = sig;
        refit(firstCfg);
      }
      requestRender();
    },
    setSpin(on) {
      spin = on && !opts.reducedMotion;
      controls.autoRotate = spin && rpmGoal <= 0;
      requestRender();
    },
    setRpm(rpm) {
      rpmGoal = opts.reducedMotion || !Number.isFinite(rpm) ? 0 : Math.max(0, Math.min(20000, rpm));
      // the turntable would smear the motion blur: it waits while the shaft turns
      controls.autoRotate = spin && rpmGoal <= 0;
      requestRender();
    },
    setLabels(on) {
      if (labelsOn === on) return;
      labelsOn = on;
      cutTrail();
      refit(false);
      requestRender();
    },
    setBottomInset(f) {
      const v = Math.max(0, Math.min(0.5, f));
      if (Math.abs(v - bottomInset) < 1e-4) return;
      bottomInset = v;
      cutTrail();
      applyViewOffset();
      refit(true);
      requestRender();
    },
    zoom(factor) {
      const off = camera.position.clone().sub(controls.target);
      const d = Math.max(controls.minDistance, Math.min(controls.maxDistance, off.length() * factor));
      setMode('free');
      moveTo({ pos: controls.target.clone().add(off.setLength(d)), tgt: controls.target.clone() }, false);
    },
    resetView() {
      focus('all');
    },
    focus,
    fitAll() {
      focus('all');
    },
    view: () => mode,
    firstFrame: () => firstFramePromise,
    dispose() {
      disposed = true;
      stop();
      io.disconnect();
      ro.disconnect();
      document.removeEventListener('visibilitychange', onVis);
      canvas.removeEventListener('wheel', onWheel, { capture: true });
      controls.dispose();
      for (const el of hot.values()) el.remove();
      scene.traverse((o) => {
        const m = o as THREE.Mesh;
        if (m.isMesh) {
          m.geometry?.dispose();
          if (m.userData.ownMaterial) (m.material as THREE.Material).dispose();
        }
      });
      for (const v of Object.values(M)) if (v && typeof (v as THREE.Material | THREE.Texture).dispose === 'function') (v as THREE.Material).dispose();
      M.label.map?.dispose();
      M.ripples.forEach((t) => t.dispose());
      neckCache.forEach((g) => g.dispose());
      twins.forEach((t) => t.dispose());
      dropTrail();
      trailMat.dispose();
      trailQuad.geometry.dispose();
      arrowTex?.dispose();
      etchTex?.dispose();
      contact?.dispose();
      if (blob) {
        const bm = blob.material as THREE.MeshBasicMaterial;
        bm.map?.dispose();
        bm.dispose();
      }
      floorMat.dispose();
      floorTex.dispose();
      if (import.meta.env?.DEV) delete (window as Window & { __cfgScene?: unknown }).__cfgScene;
      envTex?.dispose();
      pmrem.dispose();
      renderer.dispose();
    },
  };
  // the ripple relief of each weld style takes a moment to draw: the ones not in use yet are prepared while the page
  // is idle, so the first change of tube material does not stall on it
  const idle = (window as Window & { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number }).requestIdleCallback ?? ((cb: () => void) => setTimeout(cb, 400));
  void firstFramePromise.then(() => {
    const styles = Object.values(LOOK.weld) as WeldStyle[];
    const next = () => {
      const s = styles.shift();
      if (!s || disposed) return;
      optional('weld relief', () => rippleFor(M, s, lowPower));
      idle(next, { timeout: 4000 });
    };
    idle(next, { timeout: 4000 });
  });
  if (import.meta.env?.DEV) {
    // QA hook for screenshots in dev: window.__cfgScene.view([x, y, z], [tx, ty, tz]), .focus('front'), .bench()
    (window as Window & { __cfgScene?: unknown }).__cfgScene = {
      view(pos: [number, number, number], tgt: [number, number, number] = [0, 0, 0]) {
        setMode('free');
        tween = null;
        cutTrail();
        camera.position.set(...pos);
        controls.target.set(...tgt);
        controls.update();
        updateFog(camera.position.distanceTo(controls.target));
        requestRender();
      },
      focus,
      fitAll: () => focus('all'),
      /**
       * The assembly on screen as a binary glTF (base64) with its stations: the hero render in Blender uses the
       * configurator's own shaft (tools/export-hero-shaft.mjs). Materials are named after their key in M; the parts
       * that turn are under "shaft", the carriers under "stand".
       */
      async exportGlb() {
        const { GLTFExporter } = await import('three/addons/exporters/GLTFExporter.js');
        for (const [k, v] of Object.entries(M)) if ((v as THREE.Material | null)?.isMaterial) (v as THREE.Material).name = k;
        twins.forEach((t, src) => (t.name = src.name));
        shaft.name = 'shaft';
        stand.name = 'stand';
        const rx = shaft.rotation.x;
        shaft.rotation.x = 0;
        shaft.updateMatrixWorld(true);
        const buf = (await new GLTFExporter().parseAsync([shaft, stand], { binary: true, onlyVisible: true })) as ArrayBuffer;
        shaft.rotation.x = rx;
        const glb = await new Promise<string>((resolve) => {
          const fr = new FileReader();
          fr.onload = () => resolve(String(fr.result).split(',')[1]);
          fr.readAsDataURL(new Blob([buf]));
        });
        return { glb, layout: cur && { ...cloneLayout(cur), ranges: partRanges(cur), labelX: label.position.x, decalPhase: DECAL_PHASE } };
      },
      /** Probes for performance work: pixel ratio of the canvas, shadow map and contact shadow on or off. */
      tune(o: { pixelRatio?: number; shadows?: boolean; contact?: boolean }) {
        if (o.pixelRatio) {
          renderer.setPixelRatio(o.pixelRatio);
          resize();
        }
        if (o.shadows !== undefined) {
          renderer.shadowMap.enabled = o.shadows;
          key.castShadow = o.shadows;
          scene.traverse((m) => {
            const mat = (m as THREE.Mesh).material as THREE.Material | undefined;
            if (mat && !Array.isArray(mat)) mat.needsUpdate = true;
          });
        }
        if (o.contact === false && contact) contact.dispose(), (contact = null);
        requestRender();
        return { pixelRatio: renderer.getPixelRatio(), size: [canvas.width, canvas.height] };
      },
      /** Spin test at a shaft speed in rpm (0 stops), and its state for self-tests. */
      spin: (rpm: number) => api.setRpm(rpm),
      spinState: () => ({ rpmGoal, rpmNow, theta, omega, trail, floorNow, floorRest, floorSpin, spanX, spanCritical, bow: rotorFrame.bow.value.map((v) => v.z) }),
      /** Applies a config patch over the current build, like the configurator does (self-tests, screenshots). */
      async update(patch: Partial<NormalizedShaft>) {
        const { normalizeShaft } = await import('@cardanic/shared');
        if (!cfg) return;
        api.update(normalizeShaft({ ...cfg, frontSectionMm: undefined, midSectionMm: undefined, ...patch }));
      },
      layout: () => cur && cloneLayout(cur),
      /** Which meshes use a material and what attributes they carry (QA of exported UVs). */
      usage(name: keyof typeof M) {
        const out: string[] = [];
        shaft.traverse((o) => {
          const m = o as THREE.Mesh;
          if (!m.isMesh || m.material !== M[name]) return;
          const uv = m.geometry.getAttribute('uv');
          let r = '';
          if (uv) {
            let a = Infinity;
            let b = -Infinity;
            for (let i = 0; i < uv.count; i++) {
              a = Math.min(a, uv.getX(i), uv.getY(i));
              b = Math.max(b, uv.getX(i), uv.getY(i));
            }
            r = ` uv ${a.toFixed(3)}..${b.toFixed(3)} n${uv.count} norm ${uv.normalized}`;
          }
          out.push(Object.keys(m.geometry.attributes).join('+') + r + (m.visible ? '' : ' (hidden)'));
        });
        return { mat: !!(M[name] as THREE.MeshPhysicalMaterial).normalMap, out };
      },
      /**
       * Orbits the camera once around the shaft, one step per frame; frame deltas and the real cost of a frame.
       * Reading one pixel back waits for the graphics card to finish the frame (gl.finish alone does not on ANGLE).
       */
      bench(frames = 120) {
        return new Promise((resolve) => {
          const gl = renderer.getContext();
          const px = new Uint8Array(4);
          const deltas: number[] = [];
          const cost: number[] = [];
          let lastT = 0;
          let i = 0;
          const tgt = controls.target;
          const rr = Math.hypot(camera.position.x - tgt.x, camera.position.z - tgt.z);
          let a = Math.atan2(camera.position.z - tgt.z, camera.position.x - tgt.x);
          const stats = (xs: number[]) => {
            const s = xs.slice().sort((p, q) => p - q);
            return { avg: +(s.reduce((p, q) => p + q, 0) / s.length).toFixed(2), p95: +s[Math.floor(s.length * 0.95)].toFixed(2), max: +s[s.length - 1].toFixed(2) };
          };
          const step = (t: number) => {
            if (lastT) deltas.push(t - lastT);
            lastT = t;
            a += (Math.PI * 2) / frames;
            camera.position.set(tgt.x + Math.cos(a) * rr, camera.position.y, tgt.z + Math.sin(a) * rr);
            camera.lookAt(tgt);
            const c0 = performance.now();
            renderFrame();
            gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
            cost.push(performance.now() - c0);
            if (++i < frames) requestAnimationFrame(step);
            else resolve({ frameDelta: stats(deltas), renderCost: stats(cost), size: [canvas.width, canvas.height], dpr: renderer.getPixelRatio() });
          };
          requestAnimationFrame(step);
        });
      },
      info: () => ({
        ...renderer.info.render,
        programs: renderer.info.programs?.length,
        cam: camera.position.toArray(),
        target: controls.target.toArray(),
        mode,
        bottomInset,
        labelsOn,
        size: [canvas.width, canvas.height],
        running,
        compiled,
        onScreen,
        meshes: shaft.children.length,
      }),
    };
  }
  start();
  return api;
}
