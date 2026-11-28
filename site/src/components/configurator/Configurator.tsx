import { useCallback, useEffect, useMemo, useRef, useState } from 'preact/hooks';
import {
  LABELS,
  LENGTH_MAX_THREE_PIECE_MM,
  LENGTH_MIN_MM,
  criticalSpeedRpm,
  leadTimeDays,
  recommendHardware,
  normalizeShaft,
  priceShaft,
  ratedTorqueNm,
  shaftRpm,
  systemRatingHp,
  validateShaft,
  type PricingRulesInput,
  type ShaftConfig,
} from '@cardanic/shared';
import { Icon } from '../ui/Icon.tsx';
import { addLine } from '../../stores/cart.ts';
import { saveVehicle } from '../../stores/prefs.ts';
import { vehicleText } from '../../lib/delivery.ts';
import { DEFAULT_CFG, PRESETS, applyChange, canonical, cartKey, cartMeta, decodeConfig, encodeConfig, pieceName, presetForVehicle, withPreset, type ProductOpt, type VehicleOpt } from './state.ts';
import { HardwareStep, MeasureStep, VehicleStep, issueFields, issuesForStep, type CarState, type HardwareSection, type StepProps } from './steps.tsx';
import { ReviewStep } from './Review.tsx';
import { ActionBar, type PrimaryAction, type Summary } from './SummaryBar.tsx';
import { DraftContext, LinkButton, firstDraft, newDraftRegistry, type FixContext } from './controls.tsx';
import type { PickResult } from './VehiclePicker.tsx';
import { fixesFor } from './fixes.ts';
import { revealEl } from './scroll.ts';
import Stage from './Stage.tsx';
import './configurator.css';

const STEPS = [
  { id: 'vehicle', label: 'Vehicle', title: 'Your car and targets' },
  { id: 'measure', label: 'Measurements', title: 'Length and layout' },
  { id: 'hardware', label: 'Hardware', title: 'Hardware' },
  { id: 'review', label: 'Review', title: 'Review your build' },
] as const;
const REVIEW = STEPS.length - 1;
/**
 * Draft progress for this tab: reloads restore the step, the confirmed length and the fields the buyer edited.
 * Share links never mark anything confirmed.
 */
const DRAFT_KEY = 'cdn-cfg-draft';
/** A confirmed length belongs to one car and one shaft: changing either asks for confirmation again. */
type Confirmed = { len: number; pos: string; car: string };
/** The catalog car picked in this tab, kept apart from the editable vehicle text so the drivetrain answer survives edits and reloads. */
type SavedCar = { slug: string; drive?: string; oe?: string; product?: string; note?: string };
type Draft = { c: string; u?: string; step: number; visited: number[]; ret?: boolean; cl?: Confirmed | null; t?: string[]; car?: SavedCar | null };
const confirmFor = (c: ShaftConfig, len = c.lengthMm): Confirmed => ({ len, pos: c.position ?? 'rear', car: `${c.vehicle ?? ''}|${c.oe ?? ''}` });
const sameConfirm = (a: Confirmed | null, b: Confirmed) => Boolean(a && a.len === b.len && a.pos === b.pos && a.car === b.car);
const HW_FIELDS = ['tube', 'joints', 'support', 'slip', 'finish', 'extras'];
/** Hardware sections shown open: every choice (tube, joints, support, slip, finish, extras, targets) is in plain sight. */
const HW_OPEN: HardwareSection[] = ['tube', 'joints', 'support', 'slip', 'finish', 'extras', 'specs'];
type FocusTarget = false | 'heading' | 'measure' | 'quote' | `sec:${HardwareSection}`;

type Contact = { whatsapp: string; phone: string; email: string };
type Props = { pricing: PricingRulesInput; base: string; preset?: string; vehicles?: VehicleOpt[]; products?: ProductOpt[]; contact?: Contact };

const validStep = (s: unknown): s is number => typeof s === 'number' && Number.isInteger(s) && s >= 0 && s <= REVIEW;
const isDesktop = () => window.matchMedia('(min-width: 1024px)').matches;
const headerPx = () => (window.matchMedia('(min-width: 768px)').matches ? 72 : 64);
const clampLength = (v: number) => Math.min(LENGTH_MAX_THREE_PIECE_MM, Math.max(LENGTH_MIN_MM, Math.round(v)));

function HelpMenu({ open, setOpen, waHref, contact, onMeasure, onQuote, onReset }: { open: boolean; setOpen: (v: boolean) => void; waHref: string; contact?: Contact; onMeasure: () => void; onQuote: () => void; onReset: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const [confirmReset, setConfirmReset] = useState(false);
  useEffect(() => {
    if (!open) return setConfirmReset(false);
    const onDoc = (e: Event) => !ref.current?.contains(e.target as Node) && setOpen(false);
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('click', onDoc);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('click', onDoc);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);
  const item = 'flex min-h-11 w-full items-center gap-3 rounded-[2px] px-3 py-2 text-left text-[0.86rem] transition-colors hover:bg-ink-4';
  return (
    <div ref={ref} class="relative shrink-0">
      <button type="button" aria-expanded={open} aria-controls="cfg-help" onClick={() => setOpen(!open)} class="inline-flex h-11 items-center gap-1.5 rounded-[2px] border border-line-strong px-3 text-[0.84rem] font-semibold transition-colors hover:border-bone/60">
        <Icon name="question" size={18} /> Help
      </button>
      {open && (
        <div id="cfg-help" class="absolute right-0 top-full z-40 mt-2 grid w-[min(18rem,calc(100vw-2rem))] gap-0.5 rounded-[2px] border border-line-strong bg-ink-2 p-1.5 shadow-[0_18px_40px_-12px_rgb(0_0_0/0.85)]">
          <a href={waHref} target="_blank" rel="noopener" class={item}>
            <Icon name="whatsapp" size={18} class="text-ok" />
            <span class="grid">
              <span class="font-semibold">Chat on WhatsApp</span>
              <span class="text-[0.76rem] text-mute">Sends us a link to this build</span>
            </span>
          </a>
          {contact?.phone && (
            <a href={`tel:${contact.phone.replace(/\s+/g, '')}`} class={item}>
              <Icon name="phone" size={18} />
              <span>Call {contact.phone}</span>
            </a>
          )}
          <button type="button" class={item} onClick={onMeasure}>
            <Icon name="ruler" size={18} />
            <span>How to measure</span>
          </button>
          <button type="button" class={item} onClick={onQuote}>
            <Icon name="envelope" size={18} />
            <span class="grid">
              <span>Request a quote</span>
              <span class="text-[0.76rem] text-mute">Send what you have, we tell you what is missing</span>
            </span>
          </button>
          <button type="button" class={item} onClick={() => (confirmReset ? onReset() : setConfirmReset(true))}>
            <Icon name="arrows-clockwise" size={18} class={confirmReset ? 'text-err' : ''} />
            <span>{confirmReset ? 'Tap again to clear this build' : 'Start over'}</span>
          </button>
        </div>
      )}
    </div>
  );
}

export default function Configurator({ pricing, base, preset, vehicles = [], products = [], contact }: Props) {
  const [cfg, setCfg] = useState<ShaftConfig>(() => ({ ...(PRESETS[preset ?? '']?.cfg ?? DEFAULT_CFG) }));
  const [presetKey, setPresetKey] = useState<string | undefined>(preset && PRESETS[preset] ? preset : 'custom-one-piece-driveshaft');
  const [step, setStep] = useState(0);
  const [visited, setVisited] = useState<Set<number>>(() => new Set([0]));
  const [ret, setRet] = useState(false);
  /** The length the buyer confirmed as measured. Ordering needs it to match the current length. */
  const [confirmed, setConfirmed] = useState<Confirmed | null>(null);
  const [driveAsk, setDriveAsk] = useState(0);
  const [car, setCar] = useState<CarState>(null);
  const [carFocus, setCarFocus] = useState(0);
  const [savedCar, setSavedCar] = useState<VehicleOpt>();
  const [open, setOpen] = useState<Set<HardwareSection>>(() => new Set(HW_OPEN));
  const [quoteOpen, setQuoteOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [added, setAdded] = useState(false);
  const [shared, setShared] = useState(false);
  const [shareUrl, setShareUrl] = useState<string | null>(null);
  const [scrolled, setScrolled] = useState(false);
  const [pinned, setPinned] = useState(false);
  const [, setDraftTick] = useState(0);
  const touched = useRef(new Set<string>());
  const dirty = useRef(false);
  const restored = useRef(false);
  const lastUrlC = useRef<string | undefined>(undefined);
  const pinY = useRef(0);
  const focusNext = useRef<FocusTarget>(false);
  const drafts = useRef(newDraftRegistry(() => setDraftTick((t) => t + 1))).current;
  const rootRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const headRef = useRef<HTMLElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const cfgRef = useRef(cfg);
  cfgRef.current = cfg;

  // Share links, saved drafts and ?from= presets are applied after hydration so server and client markup match.
  useEffect(() => {
    const q = new URLSearchParams(location.search);
    const c = q.get('cfg');
    const raw = q.get('from') ?? '';
    // catalog products without their own preset start from the closest generic build (two-piece or one-piece)
    const from = PRESETS[raw] ? raw : /two-piece/.test(raw) ? 'custom-two-piece-driveshaft' : /driveshaft|one-piece/.test(raw) ? 'custom-one-piece-driveshaft' : raw;
    let saved: Draft | null = null;
    try {
      saved = JSON.parse(sessionStorage.getItem(DRAFT_KEY) || 'null') as Draft | null;
    } catch {
      saved = null;
    }
    const restore = (d: Draft) => {
      const dc = decodeConfig(d.c);
      if (!dc) return false;
      setCfg(dc);
      setPresetKey(undefined);
      setStep(validStep(d.step) ? d.step : 0);
      setVisited(new Set((Array.isArray(d.visited) ? d.visited : [0]).filter(validStep)));
      setRet(Boolean(d.ret));
      setConfirmed(d.cl && typeof d.cl === 'object' && typeof d.cl.len === 'number' ? d.cl : null);
      touched.current = new Set(Array.isArray(d.t) ? d.t.filter((x) => typeof x === 'string') : []);
      const v = d.car?.slug ? vehicles.find((x) => x.slug === d.car!.slug) : undefined;
      if (v) {
        const drives = v.drivetrain.includes(' / ') ? v.drivetrain.split(' / ').map((x) => x.trim()) : undefined;
        setCar({ vehicle: v, drives, drive: d.car!.drive, oe: d.car!.oe, product: products.find((p) => p.slug === d.car!.product), note: d.car!.note });
      }
      lastUrlC.current = d.u;
      dirty.current = true;
      return true;
    };
    if (c) {
      // a reload of this tab's own draft restores its progress; anything else is a shared build: open it on Review, nothing confirmed
      const own = saved && (saved.c === c || saved.u === c) && restore(saved);
      if (!own) {
        const d = decodeConfig(c);
        if (d) {
          setCfg(d);
          setPresetKey(undefined);
          setStep(REVIEW);
          setVisited(new Set([REVIEW]));
          lastUrlC.current = c;
          dirty.current = true;
        }
      }
    } else if (!preset && PRESETS[from]) {
      setCfg({ ...PRESETS[from].cfg });
      setPresetKey(from);
    } else if (!preset && saved) restore(saved);
    try {
      const sv = JSON.parse(localStorage.getItem('cdn-vehicle') || 'null') as { slug?: string } | null;
      const v = sv?.slug ? vehicles.find((x) => x.slug === sv.slug) : undefined;
      if (v) setSavedCar(v);
    } catch {
      /* blocked storage */
    }
    restored.current = true;
  }, []);

  // Recognise a catalog car from its label (share links carry the text only). An inferred car never asks the drivetrain
  // question: answering it would replace the shared hardware with a starting point.
  useEffect(() => {
    if (!cfg.vehicle || car?.vehicle) return;
    const v = vehicles.find((x) => cfg.vehicle === vehicleText(x) || cfg.vehicle!.startsWith(`${vehicleText(x)} `));
    if (!v) return;
    const drives = v.drivetrain.includes(' / ') ? v.drivetrain.split(' / ').map((d) => d.trim()) : undefined;
    setCar({ vehicle: v, drive: drives?.find((d) => cfg.vehicle!.endsWith(` ${d}`)) });
  }, [cfg.vehicle]);

  // Draft progress goes to sessionStorage at once; the address bar follows (debounced) so share links and back keep the build.
  useEffect(() => {
    if (!restored.current || !dirty.current) return;
    const c = encodeConfig(canonical(cfg));
    const write = () => {
      try {
        const savedCarState: SavedCar | null = car?.vehicle ? { slug: car.vehicle.slug, drive: car.drive, oe: car.oe, product: car.product?.slug, note: car.note } : null;
        const d: Draft = { c, u: lastUrlC.current, step, visited: [...visited], ret, cl: confirmed, t: [...touched.current], car: savedCarState };
        sessionStorage.setItem(DRAFT_KEY, JSON.stringify(d));
      } catch {
        /* private mode */
      }
    };
    write();
    const t = setTimeout(() => {
      const u = new URL(location.href);
      u.searchParams.delete('from');
      u.searchParams.set('cfg', c);
      history.replaceState(history.state, '', u);
      lastUrlC.current = c;
      write();
    }, 400);
    return () => clearTimeout(t);
  }, [cfg, step, visited, ret, confirmed, car]);

  // Desktop: the stage and panel fill the space between the header and the bottom of the first screen.
  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const measure = () => root.style.setProperty('--cfg-top', `${Math.max(0, Math.round(root.getBoundingClientRect().top + window.scrollY))}px`);
    measure();
    window.addEventListener('resize', measure);
    const mo = new MutationObserver(measure);
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ['data-demo-hidden'] });
    return () => {
      window.removeEventListener('resize', measure);
      mo.disconnect();
    };
  }, []);

  // Phones and tablets: the 3D preview folds into a slim bar once the form scrolls under it, and opens again on demand.
  useEffect(() => {
    const onScroll = () => {
      const root = rootRef.current;
      if (!root || isDesktop()) return setScrolled(false);
      setScrolled(root.getBoundingClientRect().top < headerPx() - 40);
      if (Math.abs(window.scrollY - pinY.current) > 260) setPinned(false);
    };
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll);
    return () => {
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
    };
  }, []);
  const collapsed = scrolled && !pinned;

  const n = useMemo(() => normalizeShaft(cfg), [cfg]);
  const price = useMemo(() => priceShaft(cfg, pricing), [cfg, pricing]);
  const issues = useMemo(() => validateShaft(cfg), [cfg]);
  const errors = issues.filter((i) => i.level === 'error');
  const lead = useMemo(() => leadTimeDays(cfg), [cfg]);
  const summary: Summary = {
    totalEur: price.totalEur,
    lead,
    nc: criticalSpeedRpm(cfg),
    shaftRpm: shaftRpm(cfg),
    ratingHp: systemRatingHp(cfg),
    powerHp: cfg.powerHp,
    torqueNm: cfg.torqueNm,
    ratingNm: ratedTorqueNm(cfg),
    errors: errors.length,
    warnings: issues.length - errors.length,
  };
  const lengthConfirmed = sameConfirm(confirmed, confirmFor(cfg));
  const drivePending = Boolean(car?.drives && !car.drive);

  /** Applies a change. Entering a length (slider or typing) is the buyer stating it, so it counts as confirmed; a suggested fix does not. */
  const update = useCallback((patch: Partial<ShaftConfig>, confirmsLength: boolean) => {
    if (confirmsLength && typeof patch.lengthMm === 'number') setConfirmed(confirmFor({ ...cfgRef.current, ...patch }, clampLength(patch.lengthMm)));
    // a finished entry that repeats the current value (blur after live typing) changes nothing else
    const cur = cfgRef.current as Record<string, unknown>;
    if (Object.entries(patch).every(([k, v]) => JSON.stringify(cur[k]) === JSON.stringify(v))) return;
    for (const k of Object.keys(patch)) touched.current.add(k);
    dirty.current = true;
    setPresetKey(undefined);
    setCfg((c) => applyChange(c, patch));
  }, []);
  const set = useCallback((patch: Partial<ShaftConfig>) => update(patch, true), [update]);
  const applyFix = useCallback((patch: Partial<ShaftConfig>) => update(patch, false), [update]);

  const delta = useCallback((patch: Partial<ShaftConfig>) => priceShaft(applyChange(cfg, patch), pricing).totalEur - price.totalEur, [cfg, pricing, price]);
  const fix: FixContext = useMemo(() => ({ fixes: (code: string) => fixesFor(code, cfg), apply: applyFix, delta }), [cfg, applyFix, delta]);
  /** Nothing to change in Hardware: confirming the length can go straight to Review. */
  const hwClear = useMemo(() => !issues.some((i) => issueFields(i.code).some((f) => HW_FIELDS.includes(f))) && !recommendHardware(cfg).changes.length, [cfg, issues]);

  const applyPreset = (k: string) => {
    dirty.current = true;
    setCfg((c) => withPreset(c, PRESETS[k].cfg, touched.current));
    setPresetKey(k);
  };

  const pickVehicle = (r: PickResult) => {
    dirty.current = true;
    if (!r.drive) setCarFocus((x) => x + 1); // a new pick moves focus to the car card; answering the drivetrain keeps it in place
    if (!r.vehicle) {
      touched.current.add('oe');
      setCfg((c) => ({ ...c, oe: r.oe }));
      setCar({ oe: r.oe, note: 'No catalog match for this number. We check its drawing before production. Add the car with Edit car details if you like.' });
      return;
    }
    const v = r.vehicle;
    const drives = v.drivetrain.includes(' / ') ? v.drivetrain.split(' / ').map((d) => d.trim()) : undefined;
    const label = (drives && r.drive ? `${vehicleText(v)} ${r.drive}` : vehicleText(v)).slice(0, 120);
    const fields: Partial<ShaftConfig> = {
      vehicleMake: v.make,
      vehicleModel: `${v.model}${v.generation ? ` ${v.generation}` : ''}${drives && r.drive ? ` ${r.drive}` : ''}`.slice(0, 80),
      vehicleYear: v.years ? v.years.slice(0, 20) : undefined,
      vehicle: label,
    };
    const keepOe = (c: ShaftConfig) => r.oe ?? (touched.current.has('oe') ? c.oe : undefined);
    saveVehicle({ slug: v.slug, label: vehicleText(v) });
    if (drives && !r.drive) {
      // one catalog entry, several drivetrains: ask before choosing a starting point
      setCfg((c) => ({ ...c, ...fields, oe: keepOe(c) }));
      setCar({ vehicle: v, drives, product: r.product, oe: r.oe, note: 'Which drivetrain does your car have? The starting point depends on it.' });
      return;
    }
    const { key, product, otherDrive } = presetForVehicle(v.slug, products, { drive: r.drive, drives, product: r.product });
    setCfg((c) => {
      const base0: ShaftConfig = key ? withPreset({ ...c, vehicle: undefined, oe: undefined }, PRESETS[key].cfg, touched.current) : { ...c };
      const next: ShaftConfig = { ...base0, ...fields, oe: keepOe(c) };
      if (product && /\bfront\b/i.test(product.name) && !touched.current.has('position')) next.position = 'front';
      if (/^RWD$/i.test((r.drive ?? v.drivetrain).trim())) next.position = 'rear'; // no front shaft on a RWD car
      return next;
    });
    setPresetKey(key);
    const p = key ? PRESETS[key] : undefined;
    const start = p ? `Starting point: ${p.label} (${p.note.charAt(0).toLowerCase()}${p.note.slice(1)})` : '';
    setCar({
      vehicle: v,
      drives,
      drive: r.drive,
      product: r.product,
      oe: r.oe,
      note: !p
        ? 'We have no catalog shaft for this car yet, so your build stays as it is. Enter your measurements in the next step.'
        : otherDrive
          ? `${start}. Our catalog shaft for this car is the ${otherDrive} version, so we start from a generic build. Everything stays editable. Confirm the length in the next step.`
          : `${start}${product ? ', based on our catalog shaft for this car' : ''}. Everything stays editable. Confirm the length in the next step.`,
    });
  };

  const chooseDrive = (drive: string) => car?.vehicle && pickVehicle({ vehicle: car.vehicle, oe: car.oe, product: car.product, drive });

  const clearCar = () => {
    dirty.current = true;
    setCfg((c) => ({ ...c, vehicle: undefined, vehicleMake: undefined, vehicleModel: undefined, vehicleYear: undefined, oe: undefined }));
    setCar(null);
  };

  /** Moves between steps. An invalid number draft blocks it: the field gets focus and shows the allowed range. */
  const goTo = (i: number, opts: { ret?: boolean; section?: HardwareSection; focus?: FocusTarget } = {}) => {
    const next = Math.max(0, Math.min(REVIEW, i));
    if (next !== step) {
      const bad = firstDraft(drafts);
      if (bad) return bad.focus();
    }
    if (drivePending && next > 0) {
      // the starting point depends on the drivetrain: answer it before moving on
      if (step !== 0) {
        setStep(0);
        focusNext.current = false;
      }
      setDriveAsk((x) => x + 1);
      return;
    }
    if (opts.section) setOpen((o) => new Set(o).add(opts.section!));
    setRet(next === REVIEW ? false : (opts.ret ?? ret));
    dirty.current = true;
    setStep(next);
    setVisited((v) => new Set(v).add(next));
    focusNext.current = opts.focus ?? (opts.section ? `sec:${opts.section}` : 'heading');
    if (next === step) runFocus();
  };

  const goEdit = (s: number, section?: HardwareSection) => goTo(s, { ret: true, section });

  // After a step change: focus the new heading (or the requested field or section) below the sticky stage and step bar.
  const runFocus = () => {
    const what = focusNext.current;
    if (!what) return;
    const target =
      what === 'measure' ? document.getElementById('cfg-f-length') : what === 'quote' ? document.getElementById('cfg-quote') : what.startsWith('sec:') ? document.getElementById(`cfg-sec-${what.slice(4)}`) : headRef.current;
    if (!target) return; // not rendered yet: the next render retries
    focusNext.current = false;
    if (what === 'heading') headingRef.current?.focus({ preventScroll: true });
    else (target.querySelector('input, textarea, button') as HTMLElement | null)?.focus({ preventScroll: true });
    if (isDesktop()) {
      // the page itself may have been scrolled: bring the whole configurator back between header and viewport bottom
      if ((rootRef.current?.getBoundingClientRect().top ?? 0) < 72) window.scrollTo({ top: 0, behavior: 'auto' });
      if (what === 'heading') bodyRef.current?.scrollTo({ top: 0, behavior: 'auto' });
      else revealEl(target);
      return;
    }
    const limit = headerPx() + 52 + 56 + 12; // header + folded preview + step bar
    const r = target.getBoundingClientRect();
    if (r.top < limit || r.top > window.innerHeight * 0.45) revealEl(target);
  };
  useEffect(runFocus, [step, quoteOpen]);

  const focusIn = (sel: string) => {
    const b = bodyRef.current?.querySelector(sel) as HTMLElement | null;
    b?.focus({ preventScroll: true });
    revealEl(b, 'center');
  };
  const focusFirstFix = () => (step !== REVIEW ? goTo(REVIEW) : focusIn('[data-issue] [data-fix]'));

  const confirmLength = () => setConfirmed(confirmFor(cfg));

  const add = () => {
    if (errors.length) return focusFirstFix();
    if (drivePending) return goTo(REVIEW);
    if (!lengthConfirmed) return step === REVIEW ? focusIn('[data-confirm]') : goTo(REVIEW);
    const c = canonical(cfg);
    addLine({ key: cartKey(c), config: c, name: `Custom ${pieceName(c)} driveshaft`, meta: cartMeta(c), unitPriceEur: price.totalEur });
    setAdded(true);
    setTimeout(() => setAdded(false), 2200);
  };

  const buildLink = () => {
    const u = new URL(location.href);
    u.searchParams.delete('from');
    u.searchParams.set('cfg', encodeConfig(canonical(cfg)));
    return u.toString();
  };

  const share = async () => {
    const link = buildLink();
    try {
      await navigator.clipboard.writeText(link);
      setShareUrl(null);
      setShared(true);
      setTimeout(() => setShared(false), 2200);
    } catch {
      setShareUrl(link);
    }
  };

  const reset = () => {
    touched.current.clear();
    setCfg({ ...DEFAULT_CFG });
    setPresetKey('custom-one-piece-driveshaft');
    setCar(null);
    setConfirmed(null);
    setVisited(new Set([0]));
    setOpen(new Set(HW_OPEN));
    setHelpOpen(false);
    setRet(false);
    try {
      sessionStorage.removeItem(DRAFT_KEY);
    } catch {
      /* ignore */
    }
    const u = new URL(location.href);
    u.searchParams.delete('cfg');
    history.replaceState(history.state, '', u);
    dirty.current = false;
    focusNext.current = 'heading';
    setStep(0);
  };

  /** Show 3D on a phone: the preview opens over the top of the form, so the page moves down by the same amount. */
  const pinPreview = () => {
    const grow = (stageRef.current?.offsetHeight ?? 176) - 52;
    window.scrollBy({ top: -grow, behavior: 'auto' });
    pinY.current = window.scrollY;
    setPinned(true);
  };

  const status = (i: number): 'error' | 'warn' | 'done' | 'todo' => {
    if (i === REVIEW) return visited.has(i) ? 'done' : 'todo';
    const own = issuesForStep(issues, i);
    if (own.some((x) => x.level === 'error')) return 'error';
    if (!visited.has(i)) return 'todo';
    if (own.length || (i === 1 && !lengthConfirmed)) return 'warn';
    return 'done';
  };

  const stepProps: StepProps = { cfg, n, set, setQuiet: applyFix, delta, issues, fix };
  const draft = firstDraft(drafts);
  const primary: PrimaryAction = draft
    ? { label: `Fix ${draft.label.toLowerCase()}`, short: 'Fix', sub: draft.label.toLowerCase(), onClick: draft.focus, icon: 'warning', tone: 'fix' }
    : drivePending
      ? { label: 'Choose the drivetrain', short: 'Choose', sub: 'drivetrain', onClick: () => goTo(1), icon: 'arrow-right' }
    : step === REVIEW
      ? errors.length
        ? { label: `Fix ${errors.length} ${errors.length === 1 ? 'item' : 'items'}`, onClick: focusFirstFix, icon: 'warning', tone: 'fix' }
        : !lengthConfirmed
          ? { label: `Confirm ${cfg.lengthMm} mm`, short: 'Confirm', sub: `${cfg.lengthMm} mm`, onClick: () => focusIn('[data-confirm]'), icon: 'check' }
          : { label: added ? 'Added' : 'Add to cart', onClick: add, icon: added ? 'check' : 'bag' }
      : step === 1
        ? {
            // the hardware step always comes before the review: joints, tube, support and finish are never skipped.
            // Only a visit that started from the review (to fix the length) goes straight back to it.
            label: ret ? `Confirm ${cfg.lengthMm} mm and review` : `Confirm ${cfg.lengthMm} mm`,
            short: 'Confirm',
            sub: ret ? `${cfg.lengthMm} mm, review` : `${cfg.lengthMm} mm, hardware`,
            onClick: () => {
              if (firstDraft(drafts)) return firstDraft(drafts)!.focus();
              confirmLength();
              goTo(ret ? REVIEW : 2);
            },
            icon: 'arrow-right',
          }
        : ret
          ? { label: 'Back to review', onClick: () => goTo(REVIEW), icon: 'arrow-right' }
          : { label: `Next: ${STEPS[step + 1].label}`, short: 'Next', sub: STEPS[step + 1].label, onClick: () => goTo(step + 1), icon: 'arrow-right' };
  const waHref = helpOpen ? `${contact?.whatsapp ?? 'https://wa.me/48669111317'}?text=${encodeURIComponent(`Hi Cardanic, I have a question about this custom driveshaft build: ${buildLink()}`)}` : '#';
  const spec = `${LABELS.construction[n.construction]} · ${n.lengthMm} mm · Ø${n.odMm}${n.material === 'carbon' ? '' : ` × ${n.wallMm}`} · ${LABELS.material[n.material]}`;

  return (
    <DraftContext.Provider value={drafts}>
      <div ref={rootRef} data-cfg-root data-collapsed={collapsed ? '' : undefined} class="cfg-root relative border-t border-line">
        {/* 3D stage: compact and sticky on phones, full height on desktop */}
        <div ref={stageRef} class="cfg-stage-wrap z-20 overflow-hidden border-b border-line lg:border-b-0 lg:border-r">
          {/* folded: the stage sits under the header, so it leaves the tab order */}
          <div class="absolute inset-0" {...(collapsed ? { inert: true, 'aria-hidden': 'true' } : {})}>
            <Stage n={n} base={base} onShare={share} compact={collapsed} />
          </div>
          <div class="cfg-peek flex items-center gap-3 border-t border-line bg-ink-2 px-4 lg:hidden" aria-hidden={collapsed ? undefined : 'true'}>
            <p class="mono min-w-0 flex-1 truncate text-[0.72rem] text-mute">{spec}</p>
            <button type="button" data-cfg-3d tabIndex={collapsed ? 0 : -1} onClick={pinPreview} class="inline-flex h-11 shrink-0 items-center gap-2 rounded-[2px] border border-line-strong px-3 text-[0.8rem] font-semibold">
              <Icon name="cube" size={16} /> Show 3D
            </button>
          </div>
          {pinned && scrolled && (
            <button type="button" onClick={() => setPinned(false)} class="glass absolute bottom-2 right-2 z-10 inline-flex h-11 items-center gap-1.5 rounded-[2px] px-3 text-[0.8rem] font-semibold lg:hidden">
              Hide 3D
            </button>
          )}
        </div>

        {(shared || shareUrl) && (
          <div role="status" class="glass fixed left-1/2 top-20 z-50 w-[min(92%,26rem)] -translate-x-1/2 rounded-[2px] px-4 py-3 text-sm">
            {shared ? (
              <p class="flex items-center gap-2">
                <Icon name="check" size={16} class="text-signal" /> Share link copied. It opens this exact build.
              </p>
            ) : (
              <div class="grid gap-2">
                <label for="cfg-share-link" class="text-mute">
                  Build link. Copy it to share this build:
                </label>
                <input id="cfg-share-link" class="input mono h-11 text-xs" readOnly value={shareUrl ?? ''} onFocus={(e) => (e.target as HTMLInputElement).select()} />
                <button type="button" class="min-h-11 justify-self-end text-xs text-mute underline underline-offset-4" onClick={() => setShareUrl(null)}>
                  Close
                </button>
              </div>
            )}
          </div>
        )}

        <nav aria-label="Configurator steps" class="cfg-nav z-[19] border-b border-line bg-ink/95 backdrop-blur">
          <ol class="grid grid-cols-4 px-1 lg:px-3">
            {STEPS.map((s, i) => {
              const st = status(i);
              const on = i === step;
              return (
                <li class="min-w-0">
                  <button
                    type="button"
                    onClick={() => goTo(i)}
                    aria-current={on ? 'step' : undefined}
                    class={`relative flex h-14 w-full flex-col items-center justify-center gap-1 px-1 text-[0.74rem] font-semibold transition-colors sm:flex-row sm:gap-2 sm:text-[0.84rem] lg:h-12 ${on ? 'text-bone' : 'text-mute hover:text-bone'}`}
                  >
                    <span
                      class={`mono grid h-5 w-5 shrink-0 place-items-center rounded-[2px] text-[0.64rem] ${
                        st === 'error' ? 'bg-err text-ink' : st === 'warn' ? 'bg-warn text-ink' : st === 'done' && !on ? 'bg-bone/15 text-bone' : on ? 'bg-signal text-ink' : 'border border-line-strong'
                      }`}
                      aria-hidden="true"
                    >
                      {st === 'done' && !on ? <Icon name="check" size={12} /> : st === 'error' ? '!' : i + 1}
                    </span>
                    <span class="max-w-full truncate">{s.label}</span>
                    <span class="sr-only">{st === 'error' ? ', needs a fix' : st === 'warn' ? ', needs a look' : st === 'done' ? ', done' : ''}</span>
                    {on && <span class="absolute inset-x-2 bottom-0 h-[2px] bg-signal" />}
                  </button>
                </li>
              );
            })}
          </ol>
        </nav>

        <div ref={bodyRef} class="cfg-body min-w-0">
          <div class="px-4 pb-8 pt-6 sm:px-6 lg:px-8 lg:pb-10 lg:pt-7 xl:px-10">
            <div key={step} class="cfg-step-in grid gap-7">
              <header ref={headRef} class="flex items-start justify-between gap-4">
                <div class="min-w-0">
                  <p class="hud-label">
                    Step {step + 1} of {STEPS.length}
                    {ret && step !== REVIEW ? ' · editing from review' : ''}
                  </p>
                  <h2 ref={headingRef} tabIndex={-1} class="display-md mt-1.5 text-[clamp(1.35rem,2.4vw,1.75rem)] outline-none">
                    {STEPS[step].title}
                  </h2>
                </div>
                <HelpMenu
                  open={helpOpen}
                  setOpen={setHelpOpen}
                  waHref={waHref}
                  contact={contact}
                  onMeasure={() => {
                    setHelpOpen(false);
                    goTo(1, { focus: 'measure' });
                  }}
                  onQuote={() => {
                    setHelpOpen(false);
                    setQuoteOpen(true);
                    goTo(REVIEW, { focus: 'quote' });
                  }}
                  onReset={reset}
                />
              </header>

              {step === 0 && (
                <VehicleStep
                  {...stepProps}
                  vehicles={vehicles}
                  products={products}
                  car={car}
                  savedCar={savedCar}
                  onPick={pickVehicle}
                  onDrive={chooseDrive}
                  onClearCar={clearCar}
                  presetKey={presetKey}
                  applyPreset={applyPreset}
                  focusKey={carFocus}
                  driveAsk={driveAsk}
                />
              )}
              {step === 1 && <MeasureStep {...stepProps} hwClear={hwClear && !ret} />}
              {step === 2 && (
                <HardwareStep
                  {...stepProps}
                  open={open}
                  toggle={(s, on) =>
                    setOpen((o) => {
                      const x = new Set(o);
                      if (on ?? !x.has(s)) x.add(s);
                      else x.delete(s);
                      return x;
                    })
                  }
                />
              )}
              {step === REVIEW && (
                <ReviewStep
                  cfg={cfg}
                  n={n}
                  price={price}
                  issues={issues}
                  fix={fix}
                  goEdit={goEdit}
                  set={set}
                  onAdd={add}
                  added={added}
                  onShare={share}
                  shared={shared}
                  lead={lead}
                  lengthConfirmed={lengthConfirmed}
                  onConfirmLength={confirmLength}
                  drivePending={drivePending}
                  onChooseDrive={() => goTo(1)}
                  quoteOpen={quoteOpen}
                  setQuoteOpen={setQuoteOpen}
                />
              )}

              {step > 0 && (
                <div class="border-t border-line pt-4">
                  <LinkButton onClick={() => goTo(step - 1)}>
                    <Icon name="arrow-left" size={16} /> Back to {STEPS[step - 1].label.toLowerCase()}
                  </LinkButton>
                </div>
              )}
            </div>
          </div>
        </div>

        <div class="cfg-barwrap">
          <ActionBar s={{ ...summary, draft: draft?.label.toLowerCase() }} primary={primary} issues={issues} />
        </div>
      </div>
    </DraftContext.Provider>
  );
}
