import { useCallback, useEffect, useMemo, useRef, useState } from 'preact/hooks';
import {
  criticalSpeedRpm,
  leadTimeDays,
  normalizeShaft,
  priceShaft,
  ratedTorqueNm,
  shaftRpm,
  systemRatingHp,
  validateShaft,
  type PricingRulesInput,
  type ShaftConfig,
} from '@cardanic/shared';
import { Money } from '../cart/Money.tsx';
import { Icon } from '../ui/Icon.tsx';
import type { IconName } from '../../lib/icons.ts';
import { addLine } from '../../stores/cart.ts';
import { DEFAULT_CFG, PRESETS, applyChange, cartKey, cartMeta, decodeConfig, encodeConfig, pieceName } from './state.ts';
import { ExtrasStep, FinishStep, JointsStep, LayoutStep, StepIssues, SupportStep, TubeStep, VehicleStep, issuesForStep, type StepProps } from './steps.tsx';
import { ReviewStep } from './Review.tsx';
import { SummaryBar, useTween, type Summary } from './SummaryBar.tsx';
import type { QuickFix } from './controls.tsx';
import Stage from './Stage.tsx';
import './configurator.css';

const STEPS: { id: string; label: string; title: string; icon: IconName }[] = [
  { id: 'vehicle', label: 'Vehicle', title: 'Vehicle and targets', icon: 'car-profile' },
  { id: 'layout', label: 'Layout', title: 'Layout and length', icon: 'ruler' },
  { id: 'tube', label: 'Tube', title: 'Tube', icon: 'cube' },
  { id: 'joints', label: 'Joints & ends', title: 'Joints and end fittings', icon: 'wrench' },
  { id: 'support', label: 'Support & slip', title: 'Center support and slip', icon: 'gauge' },
  { id: 'finish', label: 'Finish', title: 'Finish and balancing', icon: 'paint-brush' },
  { id: 'extras', label: 'Extras', title: 'Extras', icon: 'package' },
  { id: 'review', label: 'Review', title: 'Review your build', icon: 'check' },
];
const LAST = STEPS.length - 1;

type Props = { pricing: PricingRulesInput; base: string; preset?: string };

export default function Configurator({ pricing, base, preset }: Props) {
  const [cfg, setCfg] = useState<ShaftConfig>(() => ({ ...(PRESETS[preset ?? '']?.cfg ?? DEFAULT_CFG) }));
  const [presetKey, setPresetKey] = useState<string | undefined>(preset && PRESETS[preset] ? preset : 'custom-one-piece-driveshaft');
  const [step, setStep] = useState(0);
  const [visited, setVisited] = useState<Set<number>>(() => new Set([0]));
  const [added, setAdded] = useState(false);
  const [shared, setShared] = useState(false);
  const [shareUrl, setShareUrl] = useState<string | null>(null);
  const [inset, setInset] = useState(0);
  const touched = useRef(false);
  const restored = useRef(false);
  const panelRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const barRef = useRef<HTMLDivElement>(null);

  // Share links and ?from= presets are applied after hydration so server and client markup match.
  useEffect(() => {
    const q = new URLSearchParams(location.search);
    const c = q.get('cfg');
    const raw = q.get('from') ?? '';
    // catalog products without their own preset start from the closest generic build (two-piece or one-piece)
    const from = PRESETS[raw] ? raw : /two-piece/.test(raw) ? 'custom-two-piece-driveshaft' : /driveshaft|one-piece/.test(raw) ? 'custom-one-piece-driveshaft' : raw;
    if (c) {
      const d = decodeConfig(c);
      if (d) {
        setCfg(d);
        setPresetKey(undefined);
        setVisited(new Set(STEPS.map((_, i) => i)));
        setStep(LAST);
      }
    } else if (!preset && PRESETS[from]) {
      setCfg({ ...PRESETS[from].cfg });
      setPresetKey(from);
    }
    restored.current = true;
  }, []);

  // Keep the address bar in sync once the user starts configuring, so reload and back keep the build.
  useEffect(() => {
    if (!restored.current || !touched.current) return;
    const t = setTimeout(() => {
      const u = new URL(location.href);
      u.searchParams.delete('from');
      u.searchParams.set('cfg', encodeConfig(cfg));
      history.replaceState(history.state, '', u);
    }, 400);
    return () => clearTimeout(t);
  }, [cfg]);

  // Frame the 3D model above the floating summary bar
  useEffect(() => {
    const stage = stageRef.current;
    const bar = barRef.current;
    if (!stage || !bar) return;
    const ro = new ResizeObserver(() => {
      const visible = bar.offsetParent !== null;
      setInset(visible && stage.clientHeight ? (bar.offsetHeight + 24) / stage.clientHeight : 0);
    });
    ro.observe(stage);
    ro.observe(bar);
    return () => ro.disconnect();
  }, []);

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

  const set = useCallback((patch: Partial<ShaftConfig>) => {
    touched.current = true;
    setPresetKey(undefined);
    setCfg((c) => applyChange(c, patch));
  }, []);

  const delta = useCallback((patch: Partial<ShaftConfig>) => priceShaft(applyChange(cfg, patch), pricing).totalEur - price.totalEur, [cfg, pricing, price]);

  const applyPreset = (k: string) => {
    touched.current = true;
    setCfg({ ...PRESETS[k].cfg });
    setPresetKey(k);
  };

  const fixes = useCallback(
    (code: string): QuickFix | undefined => {
      const map: Record<string, QuickFix> = {
        three_piece_length: { label: 'Set 1800 mm', run: () => set({ lengthMm: 1800 }) },
        high_speed_balancing: { label: 'Add high-speed balancing', run: () => set({ balancing: 'high_speed' }) },
        drag_safety_loop: { label: 'Add a safety loop', run: () => set({ extras: [...n.extras, 'safety_loop'] }) },
        finish_carbon_only: { label: 'Use satin black', run: () => set({ finish: 'satin_black' }) },
        slip_travel_needs_slip: { label: 'Set travel to 0 mm', run: () => set({ slipTravelMm: 0 }) },
        slip_no_travel: { label: 'Set 25 mm', run: () => set({ slipTravelMm: 25 }) },
        support_required: { label: 'Use Cardanic PU 85A', run: () => set({ centerSupport: 'cardanic_pu' }) },
        section_too_short: { label: 'Reset split to auto', run: () => set({ frontSectionMm: undefined, midSectionMm: undefined }) },
        wall_too_thin: { label: 'Use 3.0 mm wall', run: () => set({ wallMm: 3.0 }) },
        oem_support_power: { label: 'Use Cardanic PU 95A', run: () => set({ centerSupport: 'cardanic_pu95', centerSupport2: undefined }) },
        extra_cv_boot: { label: 'Remove CV boot kit', run: () => set({ extras: n.extras.filter((x) => x !== 'cv_boot_kit') }) },
        extra_flex_disc: { label: 'Remove spare flex disc', run: () => set({ extras: n.extras.filter((x) => x !== 'flex_disc') }) },
        extra_center_support: { label: 'Remove spare support', run: () => set({ extras: n.extras.filter((x) => x !== 'center_support') }) },
        finish_mismatch: { label: 'Use satin black', run: () => set({ finish: 'satin_black' }) },
      };
      if (code === 'critical_speed' && cfg.construction === 'one_piece') return { label: 'Try a two-piece layout', run: () => set({ construction: 'two_piece' }) };
      if (code === 'critical_speed' && cfg.construction === 'two_piece' && cfg.lengthMm >= 1800) return { label: 'Try a three-piece layout', run: () => set({ construction: 'three_piece' }) };
      if (code === 'cv_plunge_needs_cv') return { label: 'Use a slip yoke instead', run: () => set({ slip: 'slip_yoke', rearEnd: 'slip_yoke' }) };
      return map[code];
    },
    [cfg, n, set],
  );

  const goTo = (i: number) => {
    const next = Math.max(0, Math.min(LAST, i));
    setStep(next);
    setVisited((v) => new Set(v).add(next));
    const el = panelRef.current;
    if (el && el.getBoundingClientRect().top < 0) {
      const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      el.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' });
    }
  };

  const firstErrorStep = () => {
    for (let s = 0; s < LAST; s++) if (issuesForStep(errors, s).length) return s;
    return LAST;
  };

  const add = () => {
    if (errors.length) return goTo(firstErrorStep());
    addLine({ key: cartKey(cfg), config: cfg, name: `Custom ${pieceName(cfg)} driveshaft`, meta: cartMeta(cfg), unitPriceEur: price.totalEur });
    setAdded(true);
    setTimeout(() => setAdded(false), 2200);
  };

  const share = async () => {
    const u = new URL(location.href);
    u.searchParams.delete('from');
    u.searchParams.set('cfg', encodeConfig(cfg));
    const link = u.toString();
    try {
      await navigator.clipboard.writeText(link);
      setShareUrl(null);
      setShared(true);
      setTimeout(() => setShared(false), 2200);
    } catch {
      setShareUrl(link);
    }
  };

  const status = (i: number): 'error' | 'warn' | 'done' | 'todo' => {
    if (i === LAST) return visited.has(i) ? 'done' : 'todo';
    const own = issuesForStep(issues, i);
    if (own.some((x) => x.level === 'error')) return 'error';
    if (!visited.has(i)) return 'todo';
    if (own.length) return 'warn';
    return 'done';
  };

  const stepProps: StepProps = { cfg, n, set, delta, issues, fixes };
  const mobileTotal = useTween(price.totalEur);

  return (
    <div data-cfg-root class="relative grid border-t border-line lg:grid-cols-[minmax(0,1.55fr)_minmax(420px,1fr)]">
      {/* Stage: sticky 3D view with the floating summary bar */}
      <div ref={stageRef} class="sticky top-16 z-20 h-[40vh] min-h-[250px] border-b border-line md:top-[72px] lg:h-[calc(100dvh-72px)] lg:border-b-0 lg:border-r">
        <Stage n={n} base={base} bottomInset={inset} onShare={share} />
        <div ref={barRef} class="absolute inset-x-4 bottom-4 hidden lg:block xl:inset-x-6 xl:bottom-6">
          <SummaryBar s={summary} added={added} onAdd={add} onReview={() => (errors.length ? goTo(firstErrorStep()) : goTo(LAST))} onReviewStep={step === LAST} />
        </div>
        {(shared || shareUrl) && (
          <div role="status" class="glass absolute left-1/2 top-16 z-10 w-[min(92%,26rem)] -translate-x-1/2 rounded-[2px] px-4 py-3 text-sm">
            {shared ? (
              <p class="flex items-center gap-2">
                <Icon name="check" size={16} class="text-signal" /> Share link copied. It opens this exact build.
              </p>
            ) : (
              <div class="grid gap-2">
                <p class="text-mute">Copy this link to share the build:</p>
                <input class="input mono h-9 text-xs" readOnly value={shareUrl ?? ''} onFocus={(e) => (e.target as HTMLInputElement).select()} />
                <button type="button" class="justify-self-end text-xs text-mute underline underline-offset-4" onClick={() => setShareUrl(null)}>
                  Close
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Steps panel */}
      <div ref={panelRef} class="cfg-panel min-w-0 pb-28 lg:pb-0">
        <nav aria-label="Configurator steps" class="sticky top-[calc(4rem+40vh)] z-10 border-b border-line bg-ink/95 backdrop-blur md:top-[calc(72px+40vh)] lg:top-[72px]">
          <ol class="cfg-tabs flex overflow-x-auto px-3 lg:px-5">
            {STEPS.map((s, i) => {
              const st = status(i);
              const on = i === step;
              return (
                <li class="shrink-0">
                  <button
                    type="button"
                    onClick={() => goTo(i)}
                    aria-current={on ? 'step' : undefined}
                    class={`relative flex h-12 items-center gap-2 px-2.5 text-[0.78rem] font-semibold transition-colors ${on ? 'text-bone' : 'text-dim hover:text-bone'}`}
                  >
                    <span
                      class={`mono grid h-5 w-5 place-items-center rounded-[2px] text-[0.62rem] ${
                        st === 'error' ? 'bg-err text-ink' : st === 'warn' ? 'bg-warn text-ink' : st === 'done' ? 'bg-bone/15 text-bone' : on ? 'bg-signal text-ink' : 'border border-line-strong'
                      }`}
                      aria-hidden="true"
                    >
                      {st === 'done' && !on ? <Icon name="check" size={12} /> : st === 'error' ? '!' : i + 1}
                    </span>
                    <span class={on ? '' : 'hidden 2xl:inline'}>{s.label}</span>
                    <span class="sr-only">{st === 'error' ? ', needs attention' : st === 'warn' ? ', has notes' : st === 'done' ? ', done' : ''}</span>
                    {on && <span class="absolute inset-x-2 bottom-0 h-[2px] bg-signal" />}
                  </button>
                </li>
              );
            })}
          </ol>
        </nav>

        <div class="px-5 py-7 md:px-8 lg:px-8 lg:py-9 xl:px-10">
          <div key={step} class="cfg-step-in grid gap-8">
            <header class="flex items-end justify-between gap-4">
              <div>
                <p class="hud-label">
                  Step {step + 1} of {STEPS.length}
                </p>
                <h2 class="display-md mt-2 text-[clamp(1.35rem,2.4vw,1.85rem)]">{STEPS[step].title}</h2>
              </div>
              <span class="hidden text-dim sm:block">
                <Icon name={STEPS[step].icon} size={28} />
              </span>
            </header>

            {step === 0 && <VehicleStep {...stepProps} presetKey={presetKey} applyPreset={applyPreset} />}
            {step === 1 && <LayoutStep {...stepProps} />}
            {step === 2 && <TubeStep {...stepProps} />}
            {step === 3 && <JointsStep {...stepProps} />}
            {step === 4 && <SupportStep {...stepProps} />}
            {step === 5 && <FinishStep {...stepProps} />}
            {step === 6 && <ExtrasStep {...stepProps} />}
            {step === LAST && (
              <ReviewStep cfg={cfg} n={n} price={price} issues={issues} fixes={fixes} goTo={goTo} set={set} onAdd={add} added={added} onShare={share} shared={shared} lead={lead} />
            )}

            {step !== LAST && <StepIssues issues={issues} step={step} fixes={fixes} />}

            {step !== LAST && (
              <div class="flex items-center justify-between gap-3 border-t border-line pt-6">
                <button type="button" class="btn btn-ghost" disabled={step === 0} onClick={() => goTo(step - 1)}>
                  <Icon name="arrow-left" size={18} /> Back
                </button>
                <button type="button" class="btn btn-primary" onClick={() => goTo(step + 1)}>
                  {step === LAST - 1 ? 'Review build' : `Next: ${STEPS[step + 1].label}`} <Icon name="arrow-right" size={18} />
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Mobile summary bar */}
      <div class="fixed inset-x-0 bottom-0 z-30 flex items-center justify-between gap-3 border-t border-line bg-ink-2 pb-[max(0.75rem,env(safe-area-inset-bottom))] pl-4 pr-[5.5rem] pt-3 backdrop-blur-md lg:hidden">
        <div class="min-w-0">
          <p class="text-xl font-semibold leading-tight">
            <Money eur={mobileTotal} />
          </p>
          <p class="mono truncate text-[0.66rem] text-mute">
            {lead.min} to {lead.max} working days · {Math.round(summary.nc).toLocaleString('en')} rpm critical
          </p>
        </div>
        {step === LAST ? (
          <button type="button" class="btn btn-primary h-11 shrink-0 px-4" onClick={add}>
            {errors.length ? `${errors.length} to fix` : added ? 'Added' : 'Add to cart'}
          </button>
        ) : (
          <button type="button" class="btn btn-primary h-11 shrink-0 px-4" onClick={() => goTo(step + 1)}>
            Next <Icon name="arrow-right" size={16} />
          </button>
        )}
      </div>
    </div>
  );
}
