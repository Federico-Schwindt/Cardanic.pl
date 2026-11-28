import { useState } from 'preact/hooks';
import {
  BALANCING,
  CONSTRUCTIONS,
  EXTRAS,
  FINISHES,
  FLANGE_TYPES,
  JOINTS,
  LABELS,
  LENGTH_MAX_MM,
  LENGTH_MAX_THREE_PIECE_MM,
  MATERIALS,
  ODS,
  POSITIONS,
  POWERS,
  SECTION_MIN_MM,
  SLIPS,
  SUPPORTS,
  USE_CASES,
  WALLS,
  criticalSpeedRpm,
  governingSpanMm,
  jointRatingHp,
  ratedHp,
  shaftRpm,
  type EndFitting,
  type EndType,
  type JointType,
  type NormalizedShaft,
  type ShaftConfig,
  type ShaftIssue,
  type SupportType,
} from '@cardanic/shared';
import { CardGrid, Group, IssueList, NumberInput, OptionCard, Segmented, SliderField, Toggle, type QuickFix } from './controls.tsx';
import { ConstructionIcon, EndIcon, FlangeIcon, JointIcon, PositionIcon, SlipIcon, SupportIcon, finishSwatch, materialSwatch } from './diagrams.tsx';
import { PRESETS, splitValues } from './state.ts';
import { Icon } from '../ui/Icon.tsx';

export type StepProps = {
  cfg: ShaftConfig;
  n: NormalizedShaft;
  set: (patch: Partial<ShaftConfig>) => void;
  delta: (patch: Partial<ShaftConfig>) => number;
  issues: ShaftIssue[];
  fixes: (code: string) => QuickFix | undefined;
};

const fmt = (v: number) => Math.round(v).toLocaleString('en');
const Swatch = ({ bg }: { bg: string }) => <span class="block h-10 w-16 rounded-[2px] border border-bone/10 shadow-[inset_0_1px_0_rgb(255_255_255/0.08)]" style={{ background: bg }} />;

/* ------------------------------------------------------------------ 1 vehicle */

export function VehicleStep({ cfg, n, set, delta, presetKey, applyPreset }: StepProps & { presetKey?: string; applyPreset: (k: string) => void }) {
  const vehicleText = (p: Partial<ShaftConfig>) => {
    const pick = <K extends 'vehicleMake' | 'vehicleModel' | 'vehicleYear'>(k: K) => (k in p ? p[k] : cfg[k]);
    const s = [pick('vehicleMake'), pick('vehicleModel'), pick('vehicleYear')].filter(Boolean).join(' ').trim().slice(0, 120);
    set({ ...p, vehicle: s || undefined });
  };
  const srpm = shaftRpm(n);
  return (
    <div class="grid gap-9">
      <Group title="Start from a preset" help="Presets are starting points. Every value stays editable and our engineers confirm fitment before production.">
        <div class="-mx-1 flex snap-x gap-2 overflow-x-auto px-1 pb-1">
          {Object.entries(PRESETS).map(([k, p]) => (
            <button
              type="button"
              onClick={() => applyPreset(k)}
              aria-pressed={presetKey === k}
              class={`grid min-w-[10.5rem] snap-start gap-0.5 rounded-[2px] border px-3 py-2.5 text-left transition-colors ${presetKey === k ? 'border-signal bg-signal/[0.07]' : 'border-line-strong bg-ink-2 hover:border-bone/50'}`}
            >
              <span class="text-sm font-semibold">{p.label}</span>
              <span class="text-[0.72rem] text-mute">{p.note}</span>
            </button>
          ))}
        </div>
      </Group>

      <Group title="Vehicle" help="Optional. With the OE number of the original shaft we check its drawing before we cut tube.">
        <div class="grid gap-3 sm:grid-cols-[1fr_1.4fr_0.7fr]">
          <div class="field">
            <label for="cfg-make">Make</label>
            <input id="cfg-make" class="input" placeholder="BMW" maxLength={60} value={cfg.vehicleMake ?? ''} onInput={(e) => vehicleText({ vehicleMake: (e.target as HTMLInputElement).value || undefined })} />
          </div>
          <div class="field">
            <label for="cfg-model">Model</label>
            <input id="cfg-model" class="input" placeholder="M3 (G80) xDrive" maxLength={80} value={cfg.vehicleModel ?? ''} onInput={(e) => vehicleText({ vehicleModel: (e.target as HTMLInputElement).value || undefined })} />
          </div>
          <div class="field">
            <label for="cfg-year">Year</label>
            <input id="cfg-year" class="input" placeholder="2022" maxLength={20} inputMode="numeric" value={cfg.vehicleYear ?? ''} onInput={(e) => vehicleText({ vehicleYear: (e.target as HTMLInputElement).value || undefined })} />
          </div>
        </div>
        <div class="field">
          <label for="cfg-oe">OE number</label>
          <input id="cfg-oe" class="input mono" placeholder="26108834586" maxLength={120} value={cfg.oe ?? ''} onInput={(e) => set({ oe: (e.target as HTMLInputElement).value || undefined })} />
        </div>
      </Group>

      <Group title="Shaft position">
        <CardGrid label="Shaft position">
          {POSITIONS.map((p) => (
            <OptionCard
              selected={n.position === p}
              onClick={() => set({ position: p })}
              media={<PositionIcon p={p} />}
              title={LABELS.position[p]}
              sub={p === 'rear' ? 'Gearbox to rear diff. The main shaft on RWD and AWD cars.' : 'Transfer case to front diff on AWD cars.'}
              delta={delta({ position: p })}
            />
          ))}
        </CardGrid>
      </Group>

      <Group title="How the car is used" help="Drag and drift builds get a closer look at launch loads and slip travel.">
        <Segmented label="Use case" value={n.useCase} options={USE_CASES} fmt={(u) => LABELS.useCase[u]} onChange={(u) => set({ useCase: u })} size="sm" />
      </Group>

      <Group title="Power target" help="Peak crank power the shaft must carry. Sets the reinforcement tier.">
        <Segmented label="Power target" value={cfg.powerHp} options={POWERS} fmt={(p) => `${fmt(p)}`} sub={() => 'HP'} onChange={(p) => set({ powerHp: p })} />
      </Group>

      <SliderField
        label="Torque target"
        value={cfg.torqueNm}
        min={200}
        max={3000}
        step={10}
        unit="Nm"
        placeholder="optional"
        onChange={(v) => set({ torqueNm: v })}
        aside={
          cfg.torqueNm !== undefined ? (
            <button type="button" class="text-[0.72rem] text-dim underline underline-offset-4 hover:text-bone" onClick={() => set({ torqueNm: undefined })}>
              clear
            </button>
          ) : undefined
        }
        help="Peak engine torque. Leave empty if you do not know it yet."
      />

      <SliderField
        label="Max engine speed"
        value={cfg.maxRpm}
        min={3000}
        max={12000}
        step={100}
        unit="rpm"
        onChange={(v) => v !== undefined && set({ maxRpm: v })}
        marks={[
          { at: 4000, label: '4k' },
          { at: 6000, label: '6k' },
          { at: 8000, label: '8k' },
          { at: 10000, label: '10k' },
        ]}
      />

      <SliderField
        label="Gear ratio at max rpm"
        value={n.topGearRatio}
        min={0.5}
        max={1.6}
        step={0.01}
        decimals={2}
        onChange={(v) => set({ topGearRatio: v ?? 1 })}
        help={
          <>
            Max shaft speed <span class="mono text-bone">{fmt(srpm)} rpm</span>. Use 1.00 for a direct top gear; enter the overdrive ratio only if the car reaches max rpm in that gear.
          </>
        }
      />
    </div>
  );
}

/* ------------------------------------------------------------------ 2 layout */

const CONSTRUCTION_SUB = {
  one_piece: 'Lightest and simplest. Best for short to medium shafts.',
  two_piece: 'One center support. Keeps long shafts below critical speed.',
  three_piece: 'Two center supports for very long shafts, 1800 mm and up.',
} as const;

function SectionBar({ sections, total }: { sections: number[]; total: number }) {
  return (
    <div class="grid gap-1.5">
      <div class="flex h-9 overflow-hidden rounded-[2px] border border-line-strong">
        {sections.map((s, i) => (
          <div
            class={`cfg-bar relative flex items-center justify-center text-[0.72rem] ${i % 2 ? 'bg-ink-3' : 'bg-ink-4'} ${s < SECTION_MIN_MM ? 'text-err' : 'text-bone'}`}
            style={{ width: `${(Math.max(s, 0) / total) * 100}%` }}
          >
            <span class="mono truncate px-1">{Math.round(s)}</span>
            {i < sections.length - 1 && <span class="absolute inset-y-0 right-0 w-[3px] translate-x-1/2 bg-signal" />}
          </div>
        ))}
      </div>
      <div class="mono flex justify-between text-[0.62rem] text-dim">
        <span>Front flange</span>
        <span>Rear flange</span>
      </div>
    </div>
  );
}

export function LayoutStep({ cfg, n, set, delta }: StepProps) {
  const three = cfg.construction === 'three_piece';
  const multi = cfg.construction !== 'one_piece';
  const max = three ? LENGTH_MAX_THREE_PIECE_MM : LENGTH_MAX_MM;
  const split = splitValues(cfg);
  const pieces = n.sectionsMm.length;
  const span = governingSpanMm(cfg);
  return (
    <div class="grid gap-9">
      <Group title="Construction">
        <CardGrid label="Construction" cols={3}>
          {CONSTRUCTIONS.map((c) => (
            <OptionCard selected={cfg.construction === c} onClick={() => set({ construction: c })} media={<ConstructionIcon c={c} />} title={LABELS.construction[c]} sub={CONSTRUCTION_SUB[c]} delta={delta({ construction: c })} />
          ))}
        </CardGrid>
      </Group>

      <SliderField
        label="Overall length"
        value={cfg.lengthMm}
        min={300}
        max={max}
        step={5}
        unit="mm"
        onChange={(v) => v !== undefined && set({ lengthMm: v })}
        marks={[
          { at: 600, label: '600' },
          { at: 1200, label: '1200' },
          { at: 1800, label: '1800' },
          ...(three ? [{ at: 2400, label: '2400' }] : []),
        ]}
        help="Flange face to flange face (or to the slip yoke seat), measured installed at ride height."
      />

      {multi && (
        <Group
          title={three ? 'Split points' : 'Split point'}
          aside={
            split.auto ? (
              <span class="mono text-[0.66rem] uppercase tracking-[0.14em] text-signal">Auto</span>
            ) : (
              <button type="button" class="mono text-[0.66rem] uppercase tracking-[0.14em] text-mute underline underline-offset-4 hover:text-bone" onClick={() => set({ frontSectionMm: undefined, midSectionMm: undefined })}>
                Reset to auto
              </button>
            )
          }
          help="Front section: front flange face to the first center joint. Auto suggests a split; move it to line up with your support mount."
        >
          <SectionBar sections={n.sectionsMm} total={cfg.lengthMm} />
          <SliderField
            label="Front section"
            value={split.front}
            min={SECTION_MIN_MM}
            max={cfg.lengthMm - SECTION_MIN_MM * (pieces - 1)}
            step={5}
            unit="mm"
            onChange={(v) => v !== undefined && set({ frontSectionMm: v, midSectionMm: three ? split.mid : undefined })}
          />
          {three && (
            <SliderField
              label="Middle section"
              value={split.mid}
              min={SECTION_MIN_MM}
              max={Math.max(SECTION_MIN_MM, cfg.lengthMm - split.front - SECTION_MIN_MM)}
              step={5}
              unit="mm"
              onChange={(v) => v !== undefined && set({ frontSectionMm: split.front, midSectionMm: v })}
            />
          )}
        </Group>
      )}

      <p class="flex items-start gap-2 text-[0.8rem] leading-relaxed text-mute">
        <Icon name="gauge" size={16} class="mt-0.5 text-dim" />
        <span>
          Longest section <span class="mono text-bone">{fmt(span)} mm</span>. Estimated critical speed <span class="mono text-bone">{fmt(criticalSpeedRpm(cfg))} rpm</span> against{' '}
          <span class="mono text-bone">{fmt(shaftRpm(n))} rpm</span> max shaft speed.
        </span>
      </p>
    </div>
  );
}

/* ------------------------------------------------------------------ 3 tube */

const MATERIAL_SUB = {
  steel: 'Tough, forgiving and the best value. Heavier per metre.',
  chromoly: 'Stronger per kilo. The workhorse for 1000HP+ builds.',
  aluminium: 'Light with low rotating mass. Needs a larger OD.',
  carbon: 'Lightest, highest critical speed. Bonded steel ends.',
} as const;

export function TubeStep({ cfg, n, set, delta }: StepProps) {
  const carbon = cfg.material === 'carbon';
  return (
    <div class="grid gap-9">
      <Group title="Tube material">
        <CardGrid label="Tube material">
          {MATERIALS.map((m) => (
            <OptionCard selected={cfg.material === m} onClick={() => set({ material: m })} media={<Swatch bg={materialSwatch(m)} />} title={LABELS.material[m]} sub={MATERIAL_SUB[m]} delta={delta({ material: m })} />
          ))}
        </CardGrid>
      </Group>

      <Group title="Outer diameter" help="Guide power rating per diameter shown under each size. Greyed sizes are not made in this material.">
        <Segmented
          label="Outer diameter"
          value={cfg.odMm}
          options={ODS}
          fmt={(o) => `Ø${o}`}
          sub={(o) => {
            const r = ratedHp(cfg.material, o);
            return r ? `${fmt(r)} HP` : 'n/a';
          }}
          disabled={(o) => (ratedHp(cfg.material, o) === undefined ? `Not available in ${LABELS.material[cfg.material]}` : false)}
          onChange={(o) => set({ odMm: o })}
        />
      </Group>

      {carbon ? (
        <p class="rounded-[2px] border border-line bg-ink-2 p-3 text-[0.8rem] text-mute">Carbon wall thickness is set by the layup for your power and length. We confirm it with the engineering review.</p>
      ) : (
        <Group title="Wall thickness" help="Thicker wall adds torsional strength and weight. 1.65 mm is not approved for 1000HP+.">
          <Segmented label="Wall thickness" value={cfg.wallMm} options={WALLS} fmt={(w) => `${w.toFixed(2)} mm`} onChange={(w) => set({ wallMm: w })} disabled={(w) => (w === 1.65 && cfg.powerHp >= 1000 ? 'Not approved at 1000HP+' : false)} />
        </Group>
      )}

      <div class="grid grid-cols-2 gap-px overflow-hidden rounded-[2px] border border-line bg-line">
        <div class="bg-ink-2 p-3">
          <p class="hud-label">Tube rating</p>
          <p class={`mono mt-1 text-sm ${(ratedHp(n.material, n.odMm) ?? 0) < n.powerHp ? 'text-warn' : 'text-bone'}`}>{ratedHp(n.material, n.odMm) ? `${fmt(ratedHp(n.material, n.odMm)!)} HP` : 'n/a'}</p>
        </div>
        <div class="bg-ink-2 p-3">
          <p class="hud-label">Critical speed</p>
          <p class="mono mt-1 text-sm text-bone">{fmt(criticalSpeedRpm(cfg))} rpm</p>
        </div>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ 4 joints & ends */

const JOINT_SUB: Record<JointType, string> = {
  ujoint_1310: 'Compact, OEM-size',
  ujoint_1330: 'Step up from 1310',
  ujoint_1350: 'Street and strip standard',
  ujoint_1410: 'Heavy duty, 1000HP+',
  ujoint_1480: 'Extreme duty',
  cv: 'Smooth at angle, bolts on',
  flex_disc: 'Rubber coupling, quiet',
  double_cardan: 'Large angles, two crosses',
};

type Pos = 'front' | 'center' | 'rear';

function endAllowed(joint: JointType, end: EndType): boolean | string {
  if (joint === 'cv') return end === 'cv_flange' || end === 'flange' ? false : 'A CV joint bolts on';
  if (joint === 'flex_disc') return end === 'flange' ? false : 'A flex disc bolts between flanges';
  if (end === 'cv_flange') return 'Needs a CV joint';
  return false;
}

function FittingFields({ end, fit, onChange }: { end: EndType; fit: EndFitting; onChange: (f: EndFitting) => void }) {
  if (end === 'flange') {
    return (
      <CardGrid label="Flange type" cols={4}>
        {FLANGE_TYPES.map((f) => (
          <OptionCard selected={fit.flange === f} onClick={() => onChange({ ...fit, flange: f })} media={<FlangeIcon f={f} />} title={<span class="capitalize">{LABELS.flange[f]}</span>} />
        ))}
      </CardGrid>
    );
  }
  if (end === 'slip_yoke') {
    return (
      <div class="flex flex-wrap items-center gap-x-6 gap-y-3 rounded-[2px] border border-line bg-ink-2 p-3">
        <label class="flex items-center gap-2 text-sm text-mute">
          Spline count <NumberInput label="Spline count" value={fit.splines} min={10} max={48} onCommit={(v) => onChange({ ...fit, splines: v })} width="w-16" />
        </label>
        <label class="flex items-center gap-2 text-sm text-mute">
          Spline OD <NumberInput label="Spline outer diameter" value={fit.splineDiaMm} min={15} max={70} decimals={1} onCommit={(v) => onChange({ ...fit, splineDiaMm: v })} unit="mm" width="w-20" />
        </label>
        <p class="w-full text-[0.76rem] text-dim">Count the splines on the gearbox output shaft and measure across the teeth.</p>
      </div>
    );
  }
  if (end === 'cv_flange') {
    return (
      <div class="flex flex-wrap items-center gap-x-6 gap-y-3 rounded-[2px] border border-line bg-ink-2 p-3">
        <div class="flex items-center gap-2 text-sm text-mute">
          Bolts
          <Segmented label="CV bolt count" value={fit.cvBolts} options={[6, 8] as const} onChange={(b) => onChange({ ...fit, cvBolts: b })} size="sm" />
        </div>
        <label class="flex items-center gap-2 text-sm text-mute">
          PCD <NumberInput label="Bolt circle diameter" value={fit.cvPcdMm} min={50} max={200} decimals={1} onCommit={(v) => onChange({ ...fit, cvPcdMm: v })} unit="mm" width="w-20" />
        </label>
        <p class="w-full text-[0.76rem] text-dim">PCD is the bolt circle: measure centre to centre across opposite bolts.</p>
      </div>
    );
  }
  return <p class="rounded-[2px] border border-line bg-ink-2 p-3 text-[0.8rem] text-mute">Weld-on yoke for a pinion or axle that takes a welded yoke. We match it to your companion part.</p>;
}

export function JointsStep({ cfg, n, set, delta }: StepProps) {
  const multi = cfg.construction !== 'one_piece';
  const [pos, setPos] = useState<Pos>('front');
  const active: Pos = !multi && pos === 'center' ? 'front' : pos;
  const jointKey = active === 'front' ? 'frontJoint' : active === 'rear' ? 'rearJoint' : 'centerJoint';
  const joint = active === 'center' ? n.centerJoint : active === 'front' ? n.frontJoint : n.rearJoint;
  const positions: Pos[] = multi ? ['front', 'center', 'rear'] : ['front', 'rear'];
  const side = active === 'center' ? null : active;
  const endKey = side === 'front' ? 'frontEnd' : 'rearEnd';
  const fitKey = side === 'front' ? 'frontFitting' : 'rearFitting';
  const end = side ? cfg[endKey] : undefined;
  const fit = side ? (side === 'front' ? n.frontFitting : n.rearFitting) : {};
  const others = positions.filter((p) => p !== active).map((p) => (p === 'front' ? n.frontJoint : p === 'rear' ? n.rearJoint : n.centerJoint));
  const jointBlocked = (j: JointType): string | false => {
    if (cfg.material === 'carbon' && (j === 'ujoint_1310' || j === 'ujoint_1330')) return 'Carbon tubes need 1350 or larger';
    if (j === 'double_cardan' && others.includes('flex_disc')) return 'Not with a flex disc on the same shaft';
    if (j === 'flex_disc' && others.includes('double_cardan')) return 'Not with a double cardan on the same shaft';
    return false;
  };
  return (
    <div class="grid gap-8">
      <Segmented
        label="Joint position"
        value={active}
        options={positions}
        fmt={(p) => (p === 'front' ? 'Front' : p === 'rear' ? 'Rear' : n.construction === 'three_piece' ? 'Center (x2)' : 'Center')}
        sub={(p) => LABELS.joint[p === 'front' ? n.frontJoint : p === 'rear' ? n.rearJoint : n.centerJoint]}
        onChange={setPos}
      />

      <Group title={`${active === 'front' ? 'Front' : active === 'rear' ? 'Rear' : 'Center'} joint`} help="Guide ratings are for the joint alone. The weakest part of the driveline sets the system rating.">
        <CardGrid label="Joint type" cols={4}>
          {JOINTS.map((j) => (
            <OptionCard
              selected={joint === j}
              disabled={jointBlocked(j)}
              onClick={() => set({ [jointKey]: j } as Partial<ShaftConfig>)}
              media={<JointIcon j={j} />}
              title={LABELS.joint[j].replace(' (guibo)', '')}
              sub={
                <>
                  {JOINT_SUB[j]}
                  <span class={`mono mt-1 block text-[0.64rem] ${jointRatingHp(j) < cfg.powerHp ? 'text-warn' : 'text-dim'}`}>~{fmt(jointRatingHp(j))} HP</span>
                </>
              }
              delta={delta({ [jointKey]: j } as Partial<ShaftConfig>)}
            />
          ))}
        </CardGrid>
      </Group>

      {side && end && (
        <Group title={`${side === 'front' ? 'Front' : 'Rear'} end fitting`}>
          <CardGrid label="End fitting" cols={4}>
            {(['flange', 'slip_yoke', 'weld_yoke', 'cv_flange'] as const).map((e) => (
              <OptionCard selected={end === e} disabled={endAllowed(joint, e)} onClick={() => set({ [endKey]: e } as Partial<ShaftConfig>)} media={<EndIcon e={e} />} title={LABELS.end[e]} delta={delta({ [endKey]: e } as Partial<ShaftConfig>)} />
            ))}
          </CardGrid>
          <FittingFields end={end} fit={fit} onChange={(f) => set({ [fitKey]: f } as Partial<ShaftConfig>)} />
        </Group>
      )}
      {active === 'center' && (
        <p class="text-[0.8rem] text-dim">
          {n.construction === 'three_piece' ? 'Both center joints use this type.' : 'The center joint sits right behind the support bearing.'} Choose the support itself in the next step.
        </p>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ 5 support & slip */

const SUPPORT_SUB: Record<SupportType, string> = {
  oem_rubber: 'Softest and quietest. Stock feel, for stock power.',
  cardanic_pu: 'Firmer PU keeps the shaft centred with little extra noise.',
  cardanic_pu95: 'Stiffest PU for 1000HP+ and hard launches. More NVH.',
  jxb: 'Machined billet housing with a serviceable insert.',
};

const SLIP_SUB = {
  none: 'Gearbox or diff takes all length change.',
  slip_yoke: 'Classic sliding yoke on the gearbox output.',
  in_tube_slip: 'Splined slip inside the tube, sealed and balanced in.',
  cv_plunge: 'The CV joint plunges to take the travel.',
} as const;

export function SupportStep({ cfg, n, set, delta }: StepProps) {
  const multi = cfg.construction !== 'one_piece';
  const three = cfg.construction === 'three_piece';
  const same = !cfg.centerSupport2 || cfg.centerSupport2 === cfg.centerSupport;
  const hasCv = [n.frontJoint, n.rearJoint, n.centerJoint].includes('cv');
  const canSlipYoke = n.frontEnd === 'slip_yoke' || n.rearEnd === 'slip_yoke' || n.rearJoint.startsWith('ujoint_') || n.rearJoint === 'double_cardan';
  const slipPatch = (s: (typeof SLIPS)[number]): Partial<ShaftConfig> => {
    if (s === 'slip_yoke' && n.frontEnd !== 'slip_yoke' && n.rearEnd !== 'slip_yoke') return { slip: s, rearEnd: 'slip_yoke' };
    return { slip: s };
  };
  const supportGrid = (key: 'centerSupport' | 'centerSupport2', value: SupportType | undefined) => (
    <CardGrid label="Center support">
      {SUPPORTS.map((s) => (
        <OptionCard selected={value === s} onClick={() => set({ [key]: s } as Partial<ShaftConfig>)} media={<SupportIcon s={s} />} title={LABELS.support[s]} sub={SUPPORT_SUB[s]} delta={delta({ [key]: s } as Partial<ShaftConfig>)} />
      ))}
    </CardGrid>
  );
  return (
    <div class="grid gap-9">
      {multi ? (
        <>
          <Group title={three ? 'Center support 1' : 'Center support'}>{supportGrid('centerSupport', cfg.centerSupport)}</Group>
          {three && (
            <Group title="Center support 2">
              <Toggle checked={same} onChange={(v) => set({ centerSupport2: v ? undefined : (cfg.centerSupport === 'jxb' ? 'cardanic_pu' : 'jxb') })} label="Same as support 1" sub="Turn off to mix supports, for example PU at the front and billet at the rear." />
              {!same && supportGrid('centerSupport2', cfg.centerSupport2)}
            </Group>
          )}
        </>
      ) : (
        <p class="rounded-[2px] border border-line bg-ink-2 p-4 text-[0.82rem] text-mute">
          One-piece shafts run without a center support. Switch to two-piece in Layout if your shaft needs one.
        </p>
      )}

      <Group title="Slip" help="The shaft must change length as the suspension and drivetrain move. Choose where that happens.">
        <CardGrid label="Slip type">
          {SLIPS.map((s) => (
            <OptionCard
              selected={n.slip === s}
              disabled={s === 'cv_plunge' && !hasCv ? 'Needs a CV joint' : s === 'slip_yoke' && !canSlipYoke ? 'Needs a U-joint end with a slip yoke' : false}
              onClick={() => set(slipPatch(s))}
              media={<SlipIcon s={s} />}
              title={LABELS.slip[s]}
              sub={SLIP_SUB[s]}
              delta={delta(slipPatch(s))}
            />
          ))}
        </CardGrid>
      </Group>

      {n.slip !== 'none' && (
        <SliderField
          label="Required slip travel"
          value={n.slipTravelMm}
          min={0}
          max={80}
          step={1}
          unit="mm"
          onChange={(v) => set({ slipTravelMm: v ?? 0 })}
          marks={[
            { at: 20, label: '20' },
            { at: 50, label: '50' },
            { at: 80, label: '80' },
          ]}
          help="Total length change from full droop to full bump plus engine and diff movement. Above 50 mm needs a longer spline."
        />
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ 6 finish & balancing */

const FINISH_SUB = {
  satin_black: 'Cardanic standard. Hides road grime.',
  gloss_black: 'Deep gloss, show-car look.',
  raw_clear: 'Bare tube under a protective clear coat.',
  carbon_clear: 'UV-stable clear over the weave.',
} as const;

export function FinishStep({ cfg, n, set, delta }: StepProps) {
  const multi = cfg.construction !== 'one_piece';
  const srpm = shaftRpm(n);
  return (
    <div class="grid gap-9">
      <Group title="Finish">
        <CardGrid label="Finish">
          {FINISHES.map((f) => (
            <OptionCard
              selected={n.finish === f}
              disabled={f === 'carbon_clear' && cfg.material !== 'carbon' ? 'Carbon tubes only' : false}
              onClick={() => set({ finish: f })}
              media={<Swatch bg={f === 'raw_clear' && cfg.material === 'carbon' ? finishSwatch('carbon_clear') : finishSwatch(f)} />}
              title={LABELS.finish[f]}
              sub={FINISH_SUB[f]}
              delta={delta({ finish: f })}
            />
          ))}
        </CardGrid>
      </Group>

      {multi && <Toggle checked={n.accentSupports} onChange={(v) => set({ accentSupports: v })} label="Orange accent on supports" sub="Signal orange powder coat on the support brackets." />}

      <Group title="Balancing" help="Every Cardanic shaft is dynamically balanced as a complete assembly.">
        <CardGrid label="Balancing">
          {BALANCING.map((b) => (
            <OptionCard
              selected={n.balancing === b}
              onClick={() => set({ balancing: b })}
              media={<span class="grid h-10 w-10 place-items-center rounded-[2px] border border-line-strong"><Icon name={b === 'high_speed' ? 'shield-check' : 'gauge'} size={20} /></span>}
              title={b === 'standard' ? 'Standard dynamic' : 'High-speed + certificate'}
              sub={b === 'standard' ? 'Balanced as an assembly at road speed.' : 'Balanced at higher speed, with a printed certificate. For 8000+ rpm targets.'}
              badge={b === 'high_speed' && srpm > 7500 ? <span class="mono rounded-[2px] bg-signal px-1.5 py-0.5 text-[0.6rem] uppercase tracking-wider text-ink">Recommended</span> : undefined}
              delta={delta({ balancing: b })}
            />
          ))}
        </CardGrid>
      </Group>
    </div>
  );
}

/* ------------------------------------------------------------------ 7 extras */

const EXTRA_SUB = {
  flex_disc: 'Fresh guibo to bolt in with the new shaft.',
  center_support: 'A second Cardanic PU support to keep on the shelf.',
  cv_boot_kit: 'Boot, clamps and grease for one CV joint.',
  hardware_kit: 'New bolts and locking nuts for both ends.',
  safety_loop: 'Bolt-on loop that catches a failed shaft.',
  exchange_core: 'Send your old shaft back within 30 days.',
  express: 'Jumps the build queue. Lead time drops by about half.',
} as const;

export function ExtrasStep({ n, set, delta }: StepProps) {
  const toggle = (x: (typeof EXTRAS)[number]) => {
    const has = n.extras.includes(x);
    return { extras: has ? n.extras.filter((e) => e !== x) : [...n.extras, x] };
  };
  return (
    <div class="grid gap-6">
      <div role="group" aria-label="Extras" class="grid grid-cols-1 gap-2 min-[420px]:grid-cols-2">
        {EXTRAS.map((x) => (
          <OptionCard
            role="checkbox"
            selected={n.extras.includes(x)}
            onClick={() => set(toggle(x))}
            media={
              <span class={`grid h-5 w-5 place-items-center rounded-[2px] border ${n.extras.includes(x) ? 'border-signal bg-signal text-ink' : 'border-line-strong'}`}>
                {n.extras.includes(x) && <Icon name="check" size={14} />}
              </span>
            }
            title={LABELS.extra[x]}
            sub={EXTRA_SUB[x]}
            delta={n.extras.includes(x) ? -delta(toggle(x)) : delta(toggle(x))}
          />
        ))}
      </div>
    </div>
  );
}

export const STEP_ISSUES: Record<string, number[]> = {
  od_not_allowed: [2],
  support_required: [4],
  wall_too_thin: [2],
  length_range: [1],
  three_piece_length: [1],
  section_too_short: [1],
  carbon_joint: [2, 3],
  carbon_weld_yoke: [2, 3],
  double_cardan_flex: [3],
  slip_travel_needs_slip: [4],
  slip_yoke_end_required: [3, 4],
  cv_plunge_needs_cv: [4],
  cv_end_needs_cv: [3],
  cv_joint_end: [3],
  flex_disc_end: [3],
  finish_carbon_only: [5],
  power_exceeds_rating: [0, 2],
  joint_rating: [3],
  torque_exceeds_rating: [0],
  oem_support_power: [4],
  double_slip: [4],
  slip_no_travel: [4],
  no_slip: [4],
  front_multi_piece: [1],
  high_speed_balancing: [5],
  critical_speed: [1, 2],
  drag_safety_loop: [6],
  extra_cv_boot: [6],
  extra_flex_disc: [6],
  extra_center_support: [6],
};

export const issuesForStep = (issues: ShaftIssue[], step: number) => issues.filter((i) => (STEP_ISSUES[i.code] ?? [7]).includes(step));

export function StepIssues({ issues, step, fixes }: { issues: ShaftIssue[]; step: number; fixes: StepProps['fixes'] }) {
  return <IssueList issues={issuesForStep(issues, step)} fixes={fixes} />;
}
