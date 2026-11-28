// Renders every configurator option drawing and two measuring prints to tools/icon-sheet.html for visual review.
// npx esbuild tools/icon-sheet.tsx --bundle --platform=node --format=esm --jsx=automatic --jsx-import-source=preact --outfile=tools/.icon-sheet.mjs && node tools/.icon-sheet.mjs
import { render } from 'preact-render-to-string';
import { writeFileSync } from 'node:fs';
import { ConstructionIcon, EndIcon, FlangeIcon, JointIcon, MeasureDiagram, SlipIcon, SupportIcon } from '../site/src/components/configurator/diagrams.tsx';

const cell = (label: string, node: preact.JSX.Element) => `<figure>${render(node)}<figcaption>${label}</figcaption></figure>`;
const joints = ['ujoint_1310', 'ujoint_1350', 'ujoint_1480', 'cv', 'flex_disc', 'double_cardan'] as const;
const ends = ['flange', 'slip_yoke', 'weld_yoke', 'cv_flange'] as const;
const flanges = ['round_4', 'round_6', 'flex_3arm', 'lobed_4arm'] as const;
const supports = ['oem_rubber', 'cardanic_pu', 'cardanic_pu95', 'jxb'] as const;
const slips = ['none', 'slip_yoke', 'in_tube_slip', 'cv_plunge'] as const;
const cons = ['one_piece', 'two_piece', 'three_piece'] as const;
const base = {
  construction: 'two_piece', lengthMm: 1700, material: 'chromoly', odMm: 89, wallMm: 3, frontJoint: 'flex_disc', rearJoint: 'ujoint_1350',
  frontEnd: 'flange', rearEnd: 'flange', centerJoint: 'ujoint_1350', centerSupport: 'jxb', frontFitting: { flange: 'flex_3arm' }, rearFitting: { flange: 'lobed_4arm' },
  sectionsMm: [935, 765], position: 'rear', powerHp: 1000, maxRpm: 7000,
} as const;
const three = { ...base, construction: 'three_piece', lengthMm: 2400, sectionsMm: [860, 780, 760], frontJoint: 'ujoint_1410', frontEnd: 'slip_yoke', centerSupport: 'cardanic_pu', rearJoint: 'cv', rearEnd: 'cv_flange' } as const;

const html = `<!doctype html><meta charset="utf-8"><style>
body{background:#0b0b0c;color:#d9d9d4;font:13px system-ui;margin:24px}
h2{font-size:14px;letter-spacing:.1em;color:#888;margin:22px 0 10px}
.row{display:flex;flex-wrap:wrap;gap:14px}
figure{margin:0;padding:10px;border:1px solid #2a2b2f;background:#111214;color:#cfcfca}
figcaption{margin-top:6px;font:11px ui-monospace;color:#888}
.print{max-width:1000px;border:1px solid #2a2b2f;background:#0f1012;padding:12px;margin-bottom:14px;color:#d9d9d4}
</style>
<h2>JOINTS</h2><div class="row">${joints.map((j) => cell(j, <JointIcon j={j} />)).join('')}</div>
<h2>ENDS</h2><div class="row">${ends.map((e) => cell(e, <EndIcon e={e} />)).join('')}</div>
<h2>FLANGES</h2><div class="row">${flanges.map((f) => cell(f, <FlangeIcon f={f} />)).join('')}</div>
<h2>SUPPORTS</h2><div class="row">${supports.map((s) => cell(s, <SupportIcon s={s} />)).join('')}</div>
<h2>SLIP</h2><div class="row">${slips.map((s) => cell(s, <SlipIcon s={s} />)).join('')}</div>
<h2>CONSTRUCTION</h2><div class="row">${cons.map((c) => cell(c, <ConstructionIcon c={c} />)).join('')}</div>
<h2>PRINTS</h2><div class="print">${render(<MeasureDiagram n={base as never} />)}</div><div class="print">${render(<MeasureDiagram n={three as never} />)}</div>`;
writeFileSync(new URL('./icon-sheet.html', import.meta.url), html);
console.log('wrote tools/icon-sheet.html');
