import { formatInt } from '../../lib/format.ts';
import { useEffect, useRef, useState } from 'preact/hooks';
import type { ComponentChildren } from 'preact';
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
  THREE_PIECE_MIN_MM,
  USE_CASES,
  WALLS,
  criticalSpeedRpm,
  fittingLabel,
  governingSpanMm,
  jointRatingHp,
  ratedHp,
  recommendConstruction,
  recommendHardware,
  shaftRpm,
  splitFits,
  splitLimits,
  type EndFitting,
  type EndType,
  type JointType,
  type NormalizedShaft,
  type ShaftConfig,
  type ShaftIssue,
  type SupportType,
} from '@cardanic/shared';
import { CardGrid, Delta, Disclosure, Group, IssueList, LinkButton, NumberInput, OptionCard, Segmented, SliderField, Toggle, type FixContext } from './controls.tsx';
import { ConstructionIcon, EndIcon, FlangeIcon, JointIcon, MeasureDiagram, SlipIcon, SupportIcon, finishSwatch, materialSwatch, refLabel } from './diagrams.tsx';
import { PRESETS, splitValues, type ProductOpt, type VehicleOpt } from './state.ts';
import { VehiclePicker, type PickResult } from './VehiclePicker.tsx';
import { revealEl } from './scroll.ts';
import { Icon } from '../ui/Icon.tsx';

export type StepProps = {
  cfg: ShaftConfig;
  n: NormalizedShaft;
  set: (patch: Partial<ShaftConfig>) => void;
  /** Applies a change without counting it as the buyer stating a length (live typing, suggested fixes). */
  setQuiet: (patch: Partial<ShaftConfig>) => void;
  delta: (patch: Partial<ShaftConfig>) => number;
  issues: ShaftIssue[];
  fix: FixContext;
};

const fmt = formatInt;
const Swatch = ({ bg }: { bg: string }) => <span class="block h-10 w-16 rounded-[2px] border border-bone/10 shadow-[inset_0_1px_0_rgb(255_255_255/0.08)]" style={{ background: bg }} />;
const Badge = ({ children }: { children: ComponentChildren }) => <span class="rounded-[2px] bg-signal px-1.5 py-0.5 text-[0.72rem] font-semibold leading-tight text-ink">{children}</span>;

/* ------------------------------------------------------------------ where issues show up */

/** Each validation code is shown next to the field that causes it (and fixes it). */
export const ISSUE_FIELDS: Record<string, string[]> = {
  length_range: ['length'],
  three_piece_length: ['construction'],
  front_multi_piece: ['construction'],
  critical_speed: ['construction', 'tube'],
  section_too_short: ['split'],
  od_not_allowed: ['tube'],
  wall_too_thin: ['tube'],
  power_exceeds_rating: ['tube'],
  carbon_joint: ['joints'],
  carbon_weld_yoke: ['joints'],
  double_cardan_flex: ['joints'],
  cv_end_needs_cv: ['joints'],
  cv_joint_end: ['joints'],
  flex_disc_end: ['joints'],
  joint_rating: ['joints'],
  torque_exceeds_rating: ['joints'],
  support_required: ['support'],
  oem_support_power: ['support'],
  oem_support2_power: ['support'],
  slip_travel_needs_slip: ['slip'],
  slip_yoke_end_required: ['slip'],
  cv_plunge_needs_cv: ['slip'],
  double_slip: ['slip'],
  slip_no_travel: ['slip'],
  no_slip: ['slip'],
  finish_carbon_only: ['finish'],
  high_speed_balancing: ['finish'],
  drag_safety_loop: ['extras'],
  extra_cv_boot: ['extras'],
  extra_flex_disc: ['extras'],
  extra_center_support: ['extras'],
};
export const FIELD_STEP: Record<string, number> = { length: 1, construction: 1, split: 1, tube: 2, joints: 2, support: 2, slip: 2, finish: 2, extras: 2, specs: 2 };
export const issueFields = (code: string) => ISSUE_FIELDS[code] ?? ['general'];
export const issuesAt = (issues: ShaftIssue[], field: string) => issues.filter((i) => issueFields(i.code).includes(field));
export const issuesForStep = (issues: ShaftIssue[], step: number) => issues.filter((i) => issueFields(i.code).some((f) => (FIELD_STEP[f] ?? 3) === step));
export const fieldStatus = (issues: ShaftIssue[], field: string): 'error' | 'warn' | undefined => {
  const own = issuesAt(issues, field);
  return own.some((i) => i.level === 'error') ? 'error' : own.length ? 'warn' : undefined;
};

function FieldIssues({ issues, at, fix }: { issues: ShaftIssue[]; at: string; fix: FixContext }) {
  return <IssueList issues={issuesAt(issues, at)} ctx={fix} />;
}

/* ------------------------------------------------------------------ 1 vehicle */

/** The car picked in the search. `drives` lists the drivetrains when the catalog entry covers several (RWD / xDrive). */
export type CarState = { vehicle?: VehicleOpt; note?: string; drives?: string[]; drive?: string; product?: ProductOpt; oe?: string } | null;

export function VehicleStep({
  cfg,
  n,
  set,
  vehicles,
  products,
  car,
  savedCar,
  onPick,
  onDrive,
  onClearCar,
  presetKey,
  applyPreset,
  focusKey,
  driveAsk,
}: StepProps & {
  vehicles: VehicleOpt[];
  products: ProductOpt[];
  car: CarState;
  savedCar?: VehicleOpt;
  onPick: (r: PickResult) => void;
  onDrive: (drive: string) => void;
  onClearCar: () => void;
  presetKey?: string;
  applyPreset: (k: string) => void;
  /** Changes after a car pick: focus moves to the car card (the search box it replaced is gone). */
  focusKey: number;
  /** Changes when navigation was stopped by an unanswered drivetrain question. */
  driveAsk: number;
}) {
  const [manual, setManual] = useState(false);
  const cardRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!focusKey) return;
    const card = cardRef.current;
    // an open drivetrain question comes first, otherwise the Change button
    const target = (card?.querySelector('[data-drive-open] input') ?? card?.querySelector('button')) as HTMLElement | null;
    target?.focus();
  }, [focusKey]);
  // asked from outside (Next or Review while the drivetrain is unanswered): show and focus the question
  useEffect(() => {
    if (!driveAsk) return;
    setChanging(false); // the question lives on the car card, so close the search first
    const t = setTimeout(() => {
      const input = cardRef.current?.querySelector('[data-drive-open] input') as HTMLElement | null;
      input?.focus({ preventScroll: true });
      revealEl(input?.closest('[data-drive-open]'), 'center');
    }, 30);
    return () => clearTimeout(t);
  }, [driveAsk]);
  const [presets, setPresets] = useState(false);
  const [changing, setChanging] = useState(false);
  const vehicleText = (p: Partial<ShaftConfig>) => {
    const pick = <K extends 'vehicleMake' | 'vehicleModel' | 'vehicleYear'>(k: K) => (k in p ? p[k] : cfg[k]);
    const s = [pick('vehicleMake'), pick('vehicleModel'), pick('vehicleYear')].filter(Boolean).join(' ').trim().slice(0, 120);
    set({ ...p, vehicle: s || undefined });
  };
  const hasCar = Boolean(cfg.vehicle || cfg.oe);
  // a rear-wheel-drive car has no front shaft, so the question goes away
  const drive = car?.drive ?? (car?.drives ? undefined : car?.vehicle?.drivetrain);
  const rearOnly = Boolean(drive && /^RWD$/i.test(drive.trim()));
  const showPicker = !hasCar || changing;

  return (
    <div class="grid gap-8">
      <section class="grid gap-3" aria-label="Car">
        {showPicker ? (
          <VehiclePicker
            vehicles={vehicles}
            products={products}
            saved={savedCar}
            onPick={(r) => {
              setChanging(false);
              onPick(r);
            }}
            onManual={() => setManual(true)}
          />
        ) : (
          <div ref={cardRef} class="grid gap-3 rounded-[2px] border border-signal/40 bg-signal/[0.05] p-4">
            <div class="flex items-start justify-between gap-3">
              <div class="grid gap-1">
                <p class="field-label">Your car</p>
                <p class="text-[1.05rem] font-semibold text-bone">{cfg.vehicle || 'Car not set'}</p>
                <p class="text-[0.8rem] text-mute">
                  {car?.vehicle ? (car.drive ? `Drivetrain: ${car.drive}` : car.drives ? 'Choose the drivetrain below' : `Drivetrain: ${car.vehicle.drivetrain}`) : 'Entered by you'}
                  {cfg.oe ? (
                    <>
                      {' · '}original part number <span class="mono">{cfg.oe}</span>
                    </>
                  ) : null}
                </p>
              </div>
              <span class="flex shrink-0 gap-1">
                <LinkButton onClick={() => setChanging(true)}>Change</LinkButton>
              </span>
            </div>
            {car?.drives && (
              <div {...(car.drive ? {} : { 'data-drive-open': '' })} class="grid gap-2">
                <Group title="Drivetrain">
                  <Segmented label="Drivetrain" value={car.drive} options={car.drives} onChange={onDrive} />
                </Group>
                {!car.drive && driveAsk > 0 && (
                  <p role="alert" class="text-[0.8rem] font-medium text-warn">
                    Choose the drivetrain first. It sets the starting point for the hardware.
                  </p>
                )}
              </div>
            )}
            {rearOnly ? (
              <p class="text-[0.84rem] text-mute">Rear shaft: gearbox to rear diff.</p>
            ) : (
              <Group title="Which shaft">
                <Segmented label="Which shaft" value={n.position} options={POSITIONS} fmt={(p) => LABELS.position[p]} sub={(p) => (p === 'rear' ? 'Gearbox to rear diff' : 'Transfer case to front diff')} onChange={(p) => set({ position: p })} />
              </Group>
            )}
            {car?.note && !(car.drives && !car.drive && driveAsk > 0) && <p class="text-[0.82rem] leading-relaxed text-mute">{car.note}</p>}
            <button type="button" class="min-h-11 justify-self-start text-[0.8rem] text-mute underline underline-offset-4 hover:text-bone" onClick={onClearCar}>
              Remove car
            </button>
          </div>
        )}

        <button type="button" aria-expanded={manual} onClick={() => setManual(!manual)} class="inline-flex min-h-11 items-center gap-1.5 justify-self-start text-[0.82rem] font-semibold text-mute hover:text-bone">
          <span class={`transition-transform ${manual ? 'rotate-180' : ''}`}>
            <Icon name="caret-down" size={16} />
          </span>
          {manual ? 'Hide car details' : hasCar ? 'Edit car details or OE number' : 'Car not listed? Enter it yourself'}
        </button>
        {manual && (
          <div class="grid gap-3">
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
              <label for="cfg-oe">Original part number (OE) of the shaft</label>
              <input id="cfg-oe" class="input mono" placeholder="26108834586" maxLength={120} value={cfg.oe ?? ''} onInput={(e) => set({ oe: (e.target as HTMLInputElement).value || undefined })} />
            </div>
            <p class="text-[0.8rem] text-dim">Optional. With the original part number we check the factory drawing before we cut tube.</p>
          </div>
        )}
      </section>

      {showPicker && !rearOnly && (
        <Group title="Which shaft">
          <Segmented label="Which shaft" value={n.position} options={POSITIONS} fmt={(p) => LABELS.position[p]} sub={(p) => (p === 'rear' ? 'Gearbox to rear diff' : 'Transfer case to front diff')} onChange={(p) => set({ position: p })} />
        </Group>
      )}

      <Group title="How the car is used" help="Drag and drift builds get a closer look at launch loads and slip travel.">
        <Segmented label="How the car is used" value={n.useCase} options={USE_CASES} fmt={(u) => LABELS.useCase[u]} onChange={(u) => set({ useCase: u })} size="sm" />
      </Group>

      <Group title="Power target" help="Peak crank power the shaft must carry. The HP figures on parts are guide ratings.">
        <Segmented label="Power target" value={cfg.powerHp} options={POWERS} fmt={(p) => fmt(p)} sub={() => 'HP'} onChange={(p) => set({ powerHp: p })} />
      </Group>

      <SliderField
        label="Max engine speed"
        value={cfg.maxRpm}
        min={3000}
        max={12000}
        step={100}
        inputStep={50}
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
        label="Torque target"
        value={cfg.torqueNm}
        min={200}
        max={3000}
        step={10}
        unit="Nm"
        placeholder="optional"
        onChange={(v) => set({ torqueNm: v })}
        aside={cfg.torqueNm !== undefined ? <LinkButton onClick={() => set({ torqueNm: undefined })}>Clear</LinkButton> : undefined}
        help="Peak engine torque. Leave it empty if you do not know it yet."
      />

      <section class="grid gap-3 border-t border-line pt-6">
        <button type="button" aria-expanded={presets} onClick={() => setPresets(!presets)} class="inline-flex min-h-11 items-center gap-1.5 justify-self-start text-[0.82rem] font-semibold text-mute hover:text-bone">
          <span class={`transition-transform ${presets ? 'rotate-180' : ''}`}>
            <Icon name="caret-down" size={16} />
          </span>
          Start from a preset instead
        </button>
        {presets && (
          <>
            <div class="grid grid-cols-1 gap-2 min-[420px]:grid-cols-2">
              {Object.entries(PRESETS).map(([k, p]) => (
                <button
                  type="button"
                  onClick={() => applyPreset(k)}
                  aria-pressed={presetKey === k}
                  class={`grid min-h-14 gap-0.5 rounded-[2px] border px-3 py-2.5 text-left transition-colors ${presetKey === k ? 'border-signal bg-signal/[0.07]' : 'border-line-strong bg-ink-2 hover:border-bone/50'}`}
                >
                  <span class="text-sm font-semibold">{p.label}</span>
                  <span class="text-[0.76rem] text-mute">{p.note}</span>
                </button>
              ))}
            </div>
            <p class="text-[0.8rem] text-dim">Presets are starting points, not fitment claims. Your length and targets stay as you set them, and our engineers confirm fitment before production.</p>
          </>
        )}
      </section>
    </div>
  );
}

/* ------------------------------------------------------------------ 2 measurements */

const CONSTRUCTION_SUB = {
  one_piece: 'Lightest and simplest. Short to medium shafts.',
  two_piece: 'One center support. Keeps long shafts below critical speed.',
  three_piece: 'Two center supports for very long shafts, 1800 mm and up.',
} as const;

function SectionBar({ sections, total }: { sections: number[]; total: number }) {
  return (
    <div class="grid gap-1.5" aria-hidden="true">
      <div class="flex h-9 overflow-hidden rounded-[2px] border border-line-strong">
        {sections.map((s, i) => (
          <div class={`cfg-bar relative flex items-center justify-center text-[0.74rem] ${i % 2 ? 'bg-ink-3' : 'bg-ink-4'} ${s < SECTION_MIN_MM ? 'text-err' : 'text-bone'}`} style={{ width: `${(Math.max(s, 0) / total) * 100}%` }}>
            <span class="mono truncate px-1">{Math.round(s)}</span>
            {i < sections.length - 1 && <span class="absolute inset-y-0 right-0 w-[3px] translate-x-1/2 bg-signal" />}
          </div>
        ))}
      </div>
      <div class="mono flex justify-between text-[0.66rem] text-dim">
        <span>Front flange</span>
        <span>Rear flange</span>
      </div>
    </div>
  );
}

export function MeasureStep({ cfg, n, set, setQuiet, delta, issues, fix, hwClear, onHardware }: StepProps & { hwClear: boolean; onHardware: () => void }) {
  const front = n.position === 'front';
  const three = cfg.construction === 'three_piece';
  const multi = cfg.construction !== 'one_piece';
  // every construction accepts a typed length up to the three-piece maximum, so a long measurement is kept and the
  // length check offers the three-piece instead of rejecting the number
  const max = LENGTH_MAX_THREE_PIECE_MM;
  const split = splitValues(cfg);
  const lim = splitLimits(cfg.construction, cfg.lengthMm, split.front);
  const rec = recommendConstruction(cfg);
  const nc = criticalSpeedRpm(cfg);
  const srpm = shaftRpm(n);
  const blocked = (c: (typeof CONSTRUCTIONS)[number]): string | false => {
    if (c === 'three_piece' && cfg.lengthMm < THREE_PIECE_MIN_MM) return `From ${THREE_PIECE_MIN_MM} mm`;
    if (c !== 'three_piece' && cfg.lengthMm > LENGTH_MAX_MM) return `Up to ${LENGTH_MAX_MM} mm`;
    if (c === 'two_piece' && !splitFits('two_piece', cfg.lengthMm)) return 'From 500 mm';
    return false;
  };
  return (
    <div class="grid gap-9">
      <section class="grid gap-4" id="cfg-f-length">
        <SliderField
          label="Overall length"
          value={cfg.lengthMm}
          min={300}
          max={max}
          step={5}
          inputStep={1}
          unit="mm"
          onChange={(v, final) => v !== undefined && (final === false ? setQuiet : set)({ lengthMm: v })}
          marks={[
            { at: 600, label: '600' },
            { at: 1200, label: '1200' },
            { at: 1800, label: '1800' },
            { at: 2400, label: '2400' },
          ]}
        />
        <FieldIssues issues={issues} at="length" fix={fix} />
        <figure class="overflow-hidden rounded-[2px] border border-line bg-[#0f1012] text-bone/85">
          <div class="px-2 pt-3 sm:px-4">
            <MeasureDiagram n={n} />
          </div>
          <figcaption class="grid gap-3 border-t border-line p-4 text-[0.82rem] leading-relaxed text-mute sm:p-5">
            {(() => {
              const tag = (t: string) => (
                <span class="mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full bg-signal text-[0.7rem] font-extrabold text-ink" aria-hidden="true">
                  {t}
                </span>
              );
              const rows = [
                ['A', 'Overall length', `From the front ${refLabel(n.frontJoint, n.frontEnd)} to the rear ${refLabel(n.rearJoint, n.rearEnd)}.`],
                ...(n.sectionsMm.length > 1 ? [['B', 'Front section', 'From the front reference to the centre of the center bearing.']] : []),
                ...(n.sectionsMm.length > 2 ? [['C', 'Middle section', 'From the first center bearing centre to the second.']] : []),
              ];
              return (
                <div class={`grid gap-3 ${rows.length > 1 ? 'sm:grid-cols-2' : ''}`}>
                  {rows.map(([t, h, d]) => (
                    <p class="flex gap-3">
                      {tag(t!)}
                      <span>
                        <span class="font-semibold text-bone">{h}</span>
                        <br />
                        {d}
                      </span>
                    </p>
                  ))}
                </div>
              );
            })()}
            <p>
              {front ? 'Front shaft: transfer case to front diff. ' : ''}Measure with the car on its wheels at ride height, not on a lift, slip yokes pushed fully home. Type the figure in millimetres; over 2200 mm needs a three-piece.
            </p>
          </figcaption>
        </figure>
      </section>

      <Group title="Construction" id="cfg-f-construction" help={`Recommended is the simplest layout that keeps critical speed clear of your ${fmt(srpm)} rpm max shaft speed with the current tube.`}>
        <CardGrid label="Construction" cols={3}>
          {CONSTRUCTIONS.map((c) => (
            <OptionCard
              selected={cfg.construction === c}
              disabled={cfg.construction === c ? false : blocked(c)}
              onClick={() => set({ construction: c })}
              media={<ConstructionIcon c={c} />}
              title={LABELS.construction[c]}
              sub={CONSTRUCTION_SUB[c]}
              badge={rec === c ? <Badge>Recommended</Badge> : undefined}
              delta={delta({ construction: c })}
            />
          ))}
        </CardGrid>
        <FieldIssues issues={issues} at="construction" fix={fix} />
      </Group>

      {multi && (
        <Group
          title={three ? 'Split points' : 'Split point'}
          id="cfg-f-split"
          aside={
            split.auto ? (
              <span class="text-[0.8rem] font-semibold text-signal">Auto</span>
            ) : splitFits(cfg.construction, cfg.lengthMm) ? (
              <LinkButton onClick={() => set({ frontSectionMm: undefined, midSectionMm: undefined })}>Reset to auto</LinkButton>
            ) : undefined
          }
          help="Front section: front flange face to the first center joint. Move it to line up with your support mount."
        >
          <SectionBar sections={n.sectionsMm} total={cfg.lengthMm} />
          <SliderField label="Front section" value={split.front} min={lim.front.min} max={lim.front.max} step={5} inputStep={1} unit="mm" onChange={(v) => v !== undefined && set({ frontSectionMm: v, midSectionMm: three ? split.mid : undefined })} />
          {three && <SliderField label="Middle section" value={split.mid} min={lim.mid.min} max={lim.mid.max} step={5} inputStep={1} unit="mm" onChange={(v) => v !== undefined && set({ frontSectionMm: split.front, midSectionMm: v })} />}
          <FieldIssues issues={issues} at="split" fix={fix} />
        </Group>
      )}

      <p class="flex items-start gap-2 rounded-[2px] border border-line bg-ink-2 p-3 text-[0.82rem] leading-relaxed text-mute">
        <Icon name="gauge" size={16} class="mt-0.5 text-mute" />
        <span>
          Longest section <span class="mono text-bone">{fmt(governingSpanMm(cfg))} mm</span>. Estimated critical speed <span class={`mono ${nc >= 1.15 * srpm ? 'text-bone' : 'text-warn'}`}>{fmt(nc)} rpm</span>, max shaft speed{' '}
          <span class="mono text-bone">{fmt(srpm)} rpm</span>.
        </span>
      </p>

      {hwClear && (
        <p class="flex flex-wrap items-center gap-x-2 text-[0.84rem] text-mute">
          <span class="text-ok">
            <Icon name="check" size={16} />
          </span>
          The hardware already passes our checks, so Confirm takes you straight to Review.
          <LinkButton onClick={onHardware}>Check the hardware first</LinkButton>
        </p>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ 3 hardware */

const MATERIAL_SUB = {
  steel: 'Tough, forgiving and the lowest price. Heavier per metre.',
  chromoly: 'Higher strength than plain steel at the same weight.',
  aluminium: 'Light with low rotating mass. Needs a larger OD.',
  carbon: 'Lightest, highest critical speed. Bonded steel ends.',
} as const;

const JOINT_SUB: Record<JointType, string> = {
  ujoint_1310: 'Compact, OEM size',
  ujoint_1330: 'Step up from 1310',
  ujoint_1350: 'Street and strip standard',
  ujoint_1410: 'Heavy duty, 1000HP+',
  ujoint_1480: 'Extreme duty',
  cv: 'Smooth at angle, bolts on',
  flex_disc: 'Rubber coupling, quiet',
  double_cardan: 'Large angles, two crosses',
};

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

const FINISH_SUB = {
  satin_black: 'Cardanic standard. Hides road grime.',
  gloss_black: 'Deep gloss, show-car look.',
  raw_clear: 'Bare tube under a protective clear coat.',
  carbon_clear: 'UV-stable clear over the weave.',
} as const;

const EXTRA_SUB = {
  flex_disc: 'Fresh guibo to bolt in with the new shaft.',
  center_support: 'A second Cardanic PU support to keep on the shelf.',
  cv_boot_kit: 'Boot, clamps and grease for one CV joint.',
  hardware_kit: 'New bolts and locking nuts for both ends.',
  safety_loop: 'Bolt-on loop that catches a failed shaft.',
  exchange_core: 'Send your old shaft back within 30 days.',
  express: 'Jumps the build queue. Lead time drops by about half.',
} as const;

type Pos = 'front' | 'center' | 'rear';

function endAllowed(joint: JointType, end: EndType): false | string {
  if (joint === 'cv') return end === 'cv_flange' || end === 'flange' ? false : 'A CV joint bolts on';
  if (joint === 'flex_disc') return end === 'flange' ? false : 'A flex disc bolts between flanges';
  if (end === 'cv_flange') return 'Needs a CV joint';
  return false;
}

function FittingFields({ side, end, fit, onChange }: { side: 'Front' | 'Rear'; end: EndType; fit: EndFitting; onChange: (f: EndFitting) => void }) {
  if (end === 'slip_yoke') {
    return (
      <div class="grid gap-2 rounded-[2px] border border-line bg-ink-2 p-3">
        <p class="field-label">{side} slip yoke</p>
        <div class="flex flex-wrap items-start gap-x-6 gap-y-3">
          <label class="flex items-center gap-2 text-sm text-mute">
            Spline count <NumberInput label={`${side} spline count`} value={fit.splines} min={10} max={48} onCommit={(v) => onChange({ ...fit, splines: v })} width="w-16" />
          </label>
          <label class="flex items-center gap-2 text-sm text-mute">
            Spline OD <NumberInput label={`${side} spline outer diameter`} value={fit.splineDiaMm} min={15} max={70} decimals={1} onCommit={(v) => onChange({ ...fit, splineDiaMm: v })} unit="mm" width="w-20" />
          </label>
        </div>
        <p class="text-[0.78rem] text-dim">Count the splines on the gearbox output shaft and measure across the teeth.</p>
      </div>
    );
  }
  if (end === 'cv_flange') {
    return (
      <div class="grid gap-2 rounded-[2px] border border-line bg-ink-2 p-3">
        <p class="field-label">{side} CV bolt pattern</p>
        <div class="flex flex-wrap items-start gap-x-6 gap-y-3">
          <div class="flex items-center gap-2 text-sm text-mute">
            Bolts
            <Segmented label={`${side} CV bolt count`} value={fit.cvBolts} options={[6, 8] as const} onChange={(b) => onChange({ ...fit, cvBolts: b })} size="sm" />
          </div>
          <label class="flex items-center gap-2 text-sm text-mute">
            Bolt circle <NumberInput label={`${side} bolt circle diameter`} value={fit.cvPcdMm} min={50} max={200} decimals={1} onCommit={(v) => onChange({ ...fit, cvPcdMm: v })} unit="mm" width="w-20" />
          </label>
        </div>
        <p class="text-[0.78rem] text-dim">The bolt circle (PCD): measure centre to centre across opposite bolts.</p>
      </div>
    );
  }
  return null;
}

const endShort = (end: EndType, fit: EndFitting) => fittingLabel(end, fit);

export type HardwareSection = 'tube' | 'joints' | 'support' | 'slip' | 'finish' | 'extras' | 'specs';
const SECTIONS: HardwareSection[] = ['tube', 'joints', 'support', 'slip', 'finish', 'extras', 'specs'];

export function HardwareStep({ cfg, n, set, delta, issues, fix, open, toggle }: StepProps & { open: ReadonlySet<HardwareSection>; toggle: (s: HardwareSection, on?: boolean) => void }) {
  const multi = cfg.construction !== 'one_piece';
  const three = cfg.construction === 'three_piece';
  const carbon = cfg.material === 'carbon';
  const srpm = shaftRpm(n);
  const rec = recommendHardware(cfg);
  const hwIssues = issues.filter((i) => issueFields(i.code).some((f) => SECTIONS.includes(f as HardwareSection)));
  const reveal = (s: HardwareSection) => {
    toggle(s, true);
    requestAnimationFrame(() => {
      const el = document.getElementById(`cfg-sec-${s}`);
      revealEl(el);
      (el?.querySelector('button') as HTMLElement | null)?.focus({ preventScroll: true });
    });
  };
  const isOpen = (s: HardwareSection) => open.has(s) || fieldStatus(issues, s) === 'error';
  const sec = (s: HardwareSection, title: string, summary: ComponentChildren, body: () => ComponentChildren) => (
    <Disclosure id={s} title={title} summary={summary} open={isOpen(s)} onToggle={() => toggle(s)} status={fieldStatus(issues, s)}>
      {body()}
    </Disclosure>
  );

  /* joints */
  const [pos, setPos] = useState<Pos>('front');
  const active: Pos = !multi && pos === 'center' ? 'front' : pos;
  const jointKey = active === 'front' ? 'frontJoint' : active === 'rear' ? 'rearJoint' : 'centerJoint';
  const joint = active === 'center' ? n.centerJoint : active === 'front' ? n.frontJoint : n.rearJoint;
  const positions: Pos[] = multi ? ['front', 'center', 'rear'] : ['front', 'rear'];
  const side = active === 'center' ? null : active;
  const endKey = side === 'front' ? 'frontEnd' : 'rearEnd';
  const fitKey = side === 'front' ? 'frontFitting' : 'rearFitting';
  const end = side ? cfg[endKey] : undefined;
  const fitOf = (s: 'front' | 'rear') => (s === 'front' ? n.frontFitting : n.rearFitting);
  const others = positions.filter((p) => p !== active).map((p) => (p === 'front' ? n.frontJoint : p === 'rear' ? n.rearJoint : n.centerJoint));
  const jointBlocked = (j: JointType): string | false => {
    if (carbon && (j === 'ujoint_1310' || j === 'ujoint_1330')) return 'Carbon tubes need 1350 or larger';
    if (j === 'double_cardan' && others.includes('flex_disc')) return 'Not with a flex disc on the same shaft';
    if (j === 'flex_disc' && others.includes('double_cardan')) return 'Not with a double cardan on the same shaft';
    return false;
  };

  /* support and slip */
  const same = !cfg.centerSupport2 || cfg.centerSupport2 === cfg.centerSupport;
  const hasCv = [n.frontJoint, n.rearJoint, n.centerJoint].includes('cv');
  const canSlipYoke = n.frontEnd === 'slip_yoke' || n.rearEnd === 'slip_yoke' || n.rearJoint.startsWith('ujoint_') || n.rearJoint === 'double_cardan';
  const slipPatch = (s: (typeof SLIPS)[number]): Partial<ShaftConfig> => (s === 'slip_yoke' && n.frontEnd !== 'slip_yoke' && n.rearEnd !== 'slip_yoke' ? { slip: s, rearEnd: 'slip_yoke' } : { slip: s });
  const supportGrid = (key: 'centerSupport' | 'centerSupport2', value: SupportType | undefined, label: string) => (
    <CardGrid label={label}>
      {SUPPORTS.map((s) => (
        <OptionCard selected={value === s} onClick={() => set({ [key]: s } as Partial<ShaftConfig>)} media={<SupportIcon s={s} />} title={LABELS.support[s]} sub={SUPPORT_SUB[s]} delta={delta({ [key]: s } as Partial<ShaftConfig>)} />
      ))}
    </CardGrid>
  );
  const toggleExtra = (x: (typeof EXTRAS)[number]) => ({ extras: n.extras.includes(x) ? n.extras.filter((e) => e !== x) : [...n.extras, x] });
  const supports = three ? `${LABELS.support[n.centerSupport ?? 'cardanic_pu']} + ${LABELS.support[n.centerSupport2 ?? n.centerSupport ?? 'cardanic_pu']}` : LABELS.support[n.centerSupport ?? 'cardanic_pu'];
  const tubeRating = ratedHp(n.material, n.odMm);

  return (
    <div class="grid gap-6">
      {rec.changes.length ? (
        <div class="grid gap-3 rounded-[2px] border border-signal/40 bg-signal/[0.05] p-4">
          <p class="text-[0.92rem] font-semibold text-bone">
            Recommended for {fmt(cfg.powerHp)} HP at {fmt(srpm)} rpm shaft speed
          </p>
          <ul class="grid gap-1 text-[0.84rem] text-mute">
            {rec.changes.map((c) => (
              <li class="flex gap-2">
                <span class="text-signal">+</span>
                {c}
              </li>
            ))}
          </ul>
          <div class="flex flex-wrap items-center gap-3">
            <button type="button" class="btn btn-primary h-11 px-4 text-sm" onClick={() => set(rec.patch)}>
              Use recommended hardware
            </button>
            <Delta eur={delta(rec.patch)} />
          </div>
          <p class="text-[0.76rem] text-dim">Based on our guide ratings. Engineering confirms every spec before production.</p>
        </div>
      ) : hwIssues.length ? (
        <div class="grid gap-2 rounded-[2px] border border-warn/40 bg-warn/[0.05] p-4">
          <p class="text-[0.92rem] font-semibold text-bone">Not every check passes yet</p>
          <ul class="grid gap-1">
            {hwIssues.map((i) => {
              const s = issueFields(i.code).find((f) => SECTIONS.includes(f as HardwareSection)) as HardwareSection | undefined;
              return (
                <li class="flex items-start justify-between gap-3 text-[0.84rem] text-mute">
                  <span class="flex gap-2">
                    <span class={`mt-0.5 ${i.level === 'error' ? 'text-err' : 'text-warn'}`}>
                      <Icon name={i.level === 'error' ? 'warning' : 'info'} size={15} />
                    </span>
                    {i.message}
                  </span>
                  {s && (
                    <button type="button" class="min-h-11 shrink-0 text-[0.8rem] font-semibold text-bone underline underline-offset-4" onClick={() => reveal(s)}>
                      Show
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      ) : (
        <p class="flex items-start gap-2 rounded-[2px] border border-line bg-ink-2 p-3 text-[0.84rem] leading-relaxed text-mute">
          <span class="mt-0.5 text-ok">
            <Icon name="check" size={16} />
          </span>
          <span>
            This hardware passes our checks for {fmt(cfg.powerHp)} HP at {fmt(srpm)} rpm shaft speed, on guide ratings. Change anything below, or continue to Review.
          </span>
        </p>
      )}

      <div>
        {sec('tube', 'Tube', `${LABELS.material[n.material]} Ø${n.odMm} mm${carbon ? '' : ` × ${n.wallMm}`} · ${tubeRating ? `${fmt(tubeRating)} HP guide` : 'size not offered'}`, () => (
          <>
            <CardGrid label="Tube material">
              {MATERIALS.map((m) => (
                <OptionCard selected={cfg.material === m} onClick={() => set({ material: m })} media={<Swatch bg={materialSwatch(m)} />} title={LABELS.material[m]} sub={MATERIAL_SUB[m]} delta={delta({ material: m })} />
              ))}
            </CardGrid>
            <Group title="Outer diameter" help="Guide power rating per size under each diameter. Greyed sizes are not made in this material.">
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
            <p class="text-[0.8rem] text-dim">
              {carbon ? 'Carbon layup is set by engineering for your power and length.' : `Wall ${n.wallMm} mm. Change it under Edit specifications.`} Critical speed <span class="mono text-bone">{fmt(criticalSpeedRpm(cfg))} rpm</span>.
            </p>
            <FieldIssues issues={issues} at="tube" fix={fix} />
          </>
        ))}

        {sec('joints', 'Joints and ends', `Front ${LABELS.joint[n.frontJoint]}, ${endShort(n.frontEnd, n.frontFitting)} · Rear ${LABELS.joint[n.rearJoint]}, ${endShort(n.rearEnd, n.rearFitting)}`, () => (
          <>
            <Segmented
              label="Joint position"
              value={active}
              options={positions}
              fmt={(p) => (p === 'front' ? 'Front' : p === 'rear' ? 'Rear' : three ? 'Center (x2)' : 'Center')}
              sub={(p) => LABELS.joint[p === 'front' ? n.frontJoint : p === 'rear' ? n.rearJoint : n.centerJoint]}
              onChange={setPos}
            />
            <Group title={`${active === 'front' ? 'Front' : active === 'rear' ? 'Rear' : 'Center'} joint`} help="Guide ratings are for the joint alone. The weakest part of the driveline sets the system rating.">
              <CardGrid label={`${active} joint type`} cols={4}>
                {JOINTS.map((j) => (
                  <OptionCard
                    selected={joint === j}
                    disabled={joint === j ? false : jointBlocked(j)}
                    onClick={() => set({ [jointKey]: j } as Partial<ShaftConfig>)}
                    media={<JointIcon j={j} />}
                    title={LABELS.joint[j].replace(' (guibo)', '')}
                    sub={
                      <>
                        {JOINT_SUB[j]}
                        <span class={`mono mt-1 block text-[0.66rem] ${jointRatingHp(j) < cfg.powerHp ? 'text-warn' : 'text-dim'}`}>~{fmt(jointRatingHp(j))} HP guide</span>
                      </>
                    }
                    delta={delta({ [jointKey]: j } as Partial<ShaftConfig>)}
                  />
                ))}
              </CardGrid>
            </Group>
            {side && end && (
              <Group title={`${side === 'front' ? 'Front' : 'Rear'} end fitting`}>
                <CardGrid label={`${side} end fitting`} cols={4}>
                  {(['flange', 'slip_yoke', 'weld_yoke', 'cv_flange'] as const).map((e) => (
                    <OptionCard selected={end === e} disabled={end === e ? false : endAllowed(joint, e)} onClick={() => set({ [endKey]: e } as Partial<ShaftConfig>)} media={<EndIcon e={e} />} title={LABELS.end[e]} delta={delta({ [endKey]: e } as Partial<ShaftConfig>)} />
                  ))}
                </CardGrid>
                {end === 'flange' && (
                  <CardGrid label={`${side} flange type`} cols={4}>
                    {FLANGE_TYPES.map((f) => (
                      <OptionCard
                        selected={fitOf(side).flange === f}
                        onClick={() => set({ [fitKey]: { ...fitOf(side), flange: f } } as Partial<ShaftConfig>)}
                        media={<FlangeIcon f={f} />}
                        title={<span class="capitalize">{LABELS.flange[f]}</span>}
                        delta={delta({ [fitKey]: { ...fitOf(side), flange: f } } as Partial<ShaftConfig>)}
                      />
                    ))}
                  </CardGrid>
                )}
                {(end === 'slip_yoke' || end === 'cv_flange') && (
                  <p class="text-[0.8rem] text-dim">
                    {end === 'slip_yoke' ? 'Spline count and diameter' : 'Bolt count and bolt circle'} are under{' '}
                    <button type="button" class="min-h-11 font-semibold text-bone underline underline-offset-4" onClick={() => toggle('specs', true)}>
                      Edit specifications
                    </button>
                    .
                  </p>
                )}
                {end === 'weld_yoke' && <p class="text-[0.8rem] text-dim">Weld-on yoke for a pinion or axle that takes a welded yoke. We match it to your companion part.</p>}
              </Group>
            )}
            {active === 'center' && <p class="text-[0.8rem] text-dim">{three ? 'Both center joints use this type.' : 'The center joint sits right behind the support bearing.'}</p>}
            <FieldIssues issues={issues} at="joints" fix={fix} />
          </>
        ))}

        {multi &&
          sec('support', three ? 'Center supports' : 'Center support', supports, () => (
            <>
              <Group title={three ? 'Center support 1' : 'Center support'}>{supportGrid('centerSupport', cfg.centerSupport, three ? 'Center support 1' : 'Center support')}</Group>
              {three && (
                <Group title="Center support 2">
                  <Toggle checked={same} onChange={(v) => set({ centerSupport2: v ? undefined : cfg.centerSupport === 'jxb' ? 'cardanic_pu' : 'jxb' })} label="Same as support 1" sub="Turn off to mix supports, for example PU at the front and billet at the rear." />
                  {!same && supportGrid('centerSupport2', cfg.centerSupport2, 'Center support 2')}
                </Group>
              )}
              <FieldIssues issues={issues} at="support" fix={fix} />
            </>
          ))}

        {sec('slip', 'Slip', `${LABELS.slip[n.slip]}${n.slip !== 'none' ? `, ${n.slipTravelMm} mm travel` : ''}`, () => (
          <>
            <p class="text-[0.8rem] text-dim">The shaft must change length as the suspension and drivetrain move. Choose where that happens.</p>
            <CardGrid label="Slip type">
              {SLIPS.map((s) => (
                <OptionCard
                  selected={n.slip === s}
                  disabled={n.slip === s ? false : s === 'cv_plunge' && !hasCv ? 'Needs a CV joint' : s === 'slip_yoke' && !canSlipYoke ? 'Needs a U-joint end with a slip yoke' : false}
                  onClick={() => set(slipPatch(s))}
                  media={<SlipIcon s={s} />}
                  title={LABELS.slip[s]}
                  sub={SLIP_SUB[s]}
                  delta={delta(slipPatch(s))}
                />
              ))}
            </CardGrid>
            <FieldIssues issues={issues} at="slip" fix={fix} />
          </>
        ))}

        {sec('finish', 'Finish and balancing', `${LABELS.finish[n.finish]} · ${n.balancing === 'high_speed' ? 'high-speed balancing' : 'dynamic balancing'}`, () => (
          <>
            {carbon ? (
              <p class="flex items-center gap-3 rounded-[2px] border border-line bg-ink-2 p-3 text-[0.84rem] text-mute">
                <Swatch bg={finishSwatch('carbon_clear')} />
                Carbon tubes come with a UV-stable clear coat over the weave, included in the price.
              </p>
            ) : (
              <CardGrid label="Finish">
                {FINISHES.filter((f) => f !== 'carbon_clear').map((f) => (
                  <OptionCard selected={n.finish === f} onClick={() => set({ finish: f })} media={<Swatch bg={finishSwatch(f)} />} title={LABELS.finish[f]} sub={FINISH_SUB[f]} delta={delta({ finish: f })} />
                ))}
              </CardGrid>
            )}
            {multi && <Toggle checked={n.accentSupports} onChange={(v) => set({ accentSupports: v })} label="Orange accent on supports" sub="Signal orange powder coat on the support brackets." />}
            <Group title="Balancing" help="Every Cardanic shaft is dynamically balanced as a complete assembly.">
              <CardGrid label="Balancing">
                {BALANCING.map((b) => (
                  <OptionCard
                    selected={n.balancing === b}
                    onClick={() => set({ balancing: b })}
                    media={
                      <span class="grid h-10 w-10 place-items-center rounded-[2px] border border-line-strong">
                        <Icon name={b === 'high_speed' ? 'shield-check' : 'gauge'} size={20} />
                      </span>
                    }
                    title={b === 'standard' ? 'Standard dynamic' : 'High-speed with certificate'}
                    sub={b === 'standard' ? 'Balanced as an assembly at road speed.' : 'Balanced at higher speed, with a printed certificate. For shaft speeds above 7500 rpm.'}
                    badge={b === 'high_speed' && srpm > 7500 ? <Badge>Recommended</Badge> : undefined}
                    delta={delta({ balancing: b })}
                  />
                ))}
              </CardGrid>
            </Group>
            <FieldIssues issues={issues} at="finish" fix={fix} />
          </>
        ))}

        {sec('extras', 'Extras', n.extras.length ? n.extras.map((x) => LABELS.extra[x]).join(', ') : 'None added', () => (
          <>
            <fieldset class="grid grid-cols-1 gap-2 min-[420px]:grid-cols-2">
              <legend class="sr-only">Extras</legend>
              {EXTRAS.map((x) => (
                <OptionCard
                  role="checkbox"
                  selected={n.extras.includes(x)}
                  onClick={() => set(toggleExtra(x))}
                  media={
                    <span class={`grid h-5 w-5 place-items-center rounded-[2px] border ${n.extras.includes(x) ? 'border-signal bg-signal text-ink' : 'border-line-strong'}`}>
                      {n.extras.includes(x) && <Icon name="check" size={14} />}
                    </span>
                  }
                  title={LABELS.extra[x]}
                  sub={EXTRA_SUB[x]}
                  delta={n.extras.includes(x) ? -delta(toggleExtra(x)) : delta(toggleExtra(x))}
                />
              ))}
            </fieldset>
            <FieldIssues issues={issues} at="extras" fix={fix} />
          </>
        ))}

        {sec('specs', 'Edit specifications', `Wall ${carbon ? 'by layup' : `${n.wallMm} mm`} · gear ratio ${n.topGearRatio.toFixed(2)}${n.slip !== 'none' ? ` · ${n.slipTravelMm} mm slip travel` : ''}`, () => (
          <>
            {carbon ? (
              <p class="text-[0.82rem] text-mute">Carbon wall thickness is set by the layup for your power and length. The estimate uses a 3.0 mm equivalent wall; engineering confirms it.</p>
            ) : (
              <Group title="Wall thickness" help="Thicker wall adds torsional strength and weight. 1.65 mm is not approved for 1000HP+.">
                <Segmented label="Wall thickness" value={cfg.wallMm} options={WALLS} fmt={(w) => `${w.toFixed(2)} mm`} onChange={(w) => set({ wallMm: w })} disabled={(w) => (w === 1.65 && cfg.powerHp >= 1000 ? 'Not approved at 1000HP+' : false)} />
              </Group>
            )}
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
                  Max shaft speed <span class="mono text-bone">{fmt(srpm)} rpm</span>. Use 1.00 for a direct top gear. Enter the overdrive ratio only if the car reaches max rpm in that gear.
                </>
              }
            />
            <FittingFields side="Front" end={n.frontEnd} fit={n.frontFitting} onChange={(f) => set({ frontFitting: f })} />
            <FittingFields side="Rear" end={n.rearEnd} fit={n.rearFitting} onChange={(f) => set({ rearFitting: f })} />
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
          </>
        ))}
      </div>
    </div>
  );
}
