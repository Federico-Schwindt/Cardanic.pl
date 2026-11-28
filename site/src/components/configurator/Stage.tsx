import { useEffect, useRef, useState } from 'preact/hooks';
import { LABELS, type NormalizedShaft } from '@cardanic/shared';
import { Icon } from '../ui/Icon.tsx';
import type { ShaftScene } from './scene.ts';
import SpinTest, { spinRange } from './SpinTest.tsx';

/** idle: phones wait for a tap (or the first configurator interaction) before loading three.js. */
type Status = 'idle' | 'poster' | 'loading' | 'ready' | 'failed';
type View = 'all' | 'front' | 'center' | 'rear';
/** Camera presets the scene may provide; optional so the stage works with and without them. */
type SceneWithViews = ShaftScene & { focus?: (target: View) => void; fitAll?: () => void };

/** Height of the view button row at the bottom of the stage, px; the shaft is framed above it. */
const CHIP_ROW = 60;

/** Lightweight SVG silhouette shown before three.js loads (and as the fallback without WebGL). */
function Poster({ n, loading }: { n: NormalizedShaft; loading: boolean }) {
  const L = n.lengthMm;
  const W = 1000;
  const len = 360 + ((Math.min(L, 2600) - 300) / 2300) * 520;
  const x0 = (W - len) / 2;
  const h = 16 + (n.odMm - 63.5) * 0.45;
  const cuts: number[] = [];
  let acc = 0;
  for (let i = 0; i < n.sectionsMm.length - 1; i++) {
    acc += n.sectionsMm[i];
    cuts.push(x0 + (acc / L) * len);
  }
  return (
    <svg viewBox="0 0 1000 400" class={`absolute inset-0 h-full w-full ${loading ? 'cfg-shimmer' : ''}`} preserveAspectRatio="xMidYMid meet" aria-hidden="true">
      <defs>
        <linearGradient id="cfg-p-tube" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stop-color="#2a2c30" />
          <stop offset="0.45" stop-color="#141517" />
          <stop offset="1" stop-color="#0a0a0b" />
        </linearGradient>
      </defs>
      <ellipse cx="500" cy="262" rx={len / 2 + 40} ry="10" fill="rgb(0 0 0 / 0.5)" />
      <rect x={x0 + 40} y={200 - h / 2} width={len - 80} height={h} rx={h / 2.5} fill="url(#cfg-p-tube)" stroke="rgb(236 236 232 / 0.16)" />
      {[x0, x0 + len].map((x, i) => (
        <g>
          <rect x={i ? x - 44 : x + 4} y={176} width={40} height={48} rx={6} fill="#3b3e44" stroke="rgb(236 236 232 / 0.2)" />
          <rect x={i ? x - 6 : x} y={160} width={6} height={80} rx={1} fill="#5d6168" />
        </g>
      ))}
      {cuts.map((x) => (
        <g>
          <rect x={x - 18} y={166} width={36} height={68} rx={14} fill={n.centerSupport === 'cardanic_pu' || n.centerSupport === 'cardanic_pu95' ? '#ff5b14' : '#1d1e21'} stroke="rgb(236 236 232 / 0.2)" />
          <rect x={x - 26} y={150} width={52} height={8} rx={1} fill="#26282c" />
        </g>
      ))}
    </svg>
  );
}

export default function Stage({ n, base, onShare, compact = false }: { n: NormalizedShaft; base: string; onShare: () => void; compact?: boolean }) {
  const rootRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const labelsRef = useRef<HTMLDivElement>(null);
  const sceneRef = useRef<SceneWithViews | null>(null);
  const nRef = useRef(n);
  nRef.current = n;
  const [inset, setInset] = useState(0.12);
  const insetRef = useRef(inset);
  insetRef.current = inset;
  const [status, setStatus] = useState<Status>('poster');
  const [spin, setSpin] = useState(false);
  const [labels, setLabels] = useState(true);
  const [reduced, setReduced] = useState(false);
  const [view, setView] = useState<View>('all');
  // spin test: the shaft itself turns at `rpm` while `testing`
  const [testing, setTesting] = useState(false);
  const [rpm, setRpm] = useState(0);
  // a short stage (phones) gets the spin test as one slim row in place of the view buttons
  const [slim, setSlim] = useState(false);
  const panelRef = useRef<HTMLDivElement>(null);
  const startRef = useRef<() => void>(() => {});

  // frame the shaft above the view buttons, and above the spin test panel while it is open
  useEffect(() => {
    const el = rootRef.current;
    if (!el) return;
    const measure = () => {
      if (!el.clientHeight) return;
      const short = el.clientHeight < 360;
      setSlim(short);
      const panel = panelRef.current?.offsetHeight ?? 0;
      // narrow stages stack the panel on the view buttons; from md up it sits beside them
      const stacked = !window.matchMedia('(min-width: 768px)').matches;
      const covered = !panel ? CHIP_ROW : short ? panel + 14 : stacked ? CHIP_ROW + panel + 12 : Math.max(CHIP_ROW, panel + 28);
      setInset(Math.min(0.45, covered / el.clientHeight));
    };
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    if (panelRef.current) ro.observe(panelRef.current);
    measure();
    return () => ro.disconnect();
  }, [testing, status]);

  useEffect(() => {
    const rm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const coarse = window.matchMedia('(max-width: 767px), (pointer: coarse)').matches;
    setReduced(rm);
    // phones and tablets: no idle spin by default (render on demand saves battery)
    setSpin(!rm && !coarse);
    let cancelled = false;
    let started = false;
    let scene: ShaftScene | null = null;

    const go = () => {
      if (cancelled || started || !canvasRef.current) return;
      started = true;
      detach();
      // probing WebGL creates a context (hundreds of ms on a phone), so it only runs when the 3D view starts
      const probe = document.createElement('canvas');
      const gl = probe.getContext('webgl2') ?? probe.getContext('webgl');
      if (!gl) {
        setStatus('failed');
        return;
      }
      (gl as WebGLRenderingContext).getExtension('WEBGL_lose_context')?.loseContext();
      setStatus('loading');
      import('./scene.ts')
        .then((m) => m.createShaftScene(canvasRef.current!, { base, reducedMotion: rm, labels: labelsRef.current, bottomInset: insetRef.current }))
        .then(async (s) => {
          if (cancelled) return s.dispose();
          scene = s;
          sceneRef.current = s;
          s.update(nRef.current);
          s.setSpin(!rm && !coarse);
          await s.firstFrame();
          if (!cancelled) setStatus('ready');
        })
        .catch((e) => {
          console.error('3D stage failed', e);
          if (!cancelled) setStatus('failed');
        });
    };
    startRef.current = go;

    // phones: start on request ("View in 3D", "Show 3D") or once the buyer changes the build with an option control;
    // typing in the car search, moving between steps or opening Help never pulls in three.js
    const root = canvasRef.current?.closest('[data-cfg-root]') ?? null;
    const onInteract = (e: Event) => {
      const t = e.target as Element | null;
      if (e.type === 'click') {
        if (!t?.closest?.('[data-cfg-3d]')) return;
      } else if (!(t instanceof HTMLInputElement) || !['radio', 'checkbox', 'range'].includes(t.type)) return;
      go();
    };
    const detach = () => {
      root?.removeEventListener('click', onInteract, true);
      root?.removeEventListener('input', onInteract, true);
      root?.removeEventListener('change', onInteract, true);
      window.removeEventListener('load', schedule);
    };
    // desktop: three.js and part meshes load after first paint, in idle time
    const ric = (window as Window & { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number }).requestIdleCallback;
    const schedule = () => (ric ? ric(go, { timeout: 1200 }) : setTimeout(go, 150));
    if (coarse) {
      setStatus('idle');
      root?.addEventListener('click', onInteract, true);
      root?.addEventListener('input', onInteract, true);
      root?.addEventListener('change', onInteract, true);
    } else if (document.readyState === 'complete') schedule();
    else window.addEventListener('load', schedule, { once: true });
    return () => {
      cancelled = true;
      detach();
      scene?.dispose();
      sceneRef.current = null;
    };
  }, []);

  // A 3D error must never break the configurator: scene calls are isolated, so the form keeps working (and other
  // effects in the same flush, such as focus moves, still run).
  const safe = (what: string, fn: (s: SceneWithViews) => void) => {
    const s = sceneRef.current;
    if (!s) return;
    try {
      fn(s);
    } catch (e) {
      console.warn(`3D ${what} failed`, e);
    }
  };
  useEffect(() => safe('update', (s) => s.update(n)), [n]);
  useEffect(() => safe('inset', (s) => s.setBottomInset(inset)), [inset, status]);
  useEffect(() => safe('spin', (s) => s.setSpin(spin)), [spin, status]);
  useEffect(() => safe('labels', (s) => s.setLabels(labels)), [labels, status]);
  // a folded stage (phones, scrolled away) hides the test: the shaft stops instead of turning unseen
  useEffect(() => safe('spin test', (s) => s.setRpm(testing && !compact ? rpm : 0)), [rpm, testing, compact, status]);
  // a new build can lower the top of the speed range
  useEffect(() => {
    if (testing && rpm > spinRange(n).max) setRpm(spinRange(n).max);
  }, [n]);
  const toggleTest = () => {
    if (!testing) {
      // run up to the speed the shaft sees in the car
      const r = spinRange(n);
      setRpm(Math.min(r.max, Math.max(800, Math.round(r.shaft / 50) * 50)));
    }
    setTesting(!testing);
  };

  const ready = status === 'ready';
  const canFocus = ready && typeof sceneRef.current?.focus === 'function';
  const multi = n.construction !== 'one_piece';
  const views: View[] = canFocus ? (multi ? ['all', 'front', 'center', 'rear'] : ['all', 'front', 'rear']) : ['all'];
  const showView = (v: View) => {
    setView(v);
    safe('view', (s) => {
      if (v !== 'all') s.focus?.(v);
      else if (s.fitAll) s.fitAll();
      else if (s.focus) s.focus('all');
      else s.resetView();
    });
  };
  useEffect(() => {
    if (view === 'center' && !multi) setView('all');
  }, [multi]);

  const btn = 'grid h-11 w-11 place-items-center rounded-[2px] text-mute transition-colors hover:bg-bone/10 hover:text-bone disabled:opacity-30';
  const pieces = LABELS.construction[n.construction];

  return (
    <div ref={rootRef} class="cfg-stage-bg absolute inset-0 overflow-hidden">
      <canvas ref={canvasRef} class={`absolute inset-0 h-full w-full transition-opacity duration-700 ${ready ? 'opacity-100' : 'opacity-0'}`} aria-label="Interactive 3D model of the configured driveshaft. Drag to orbit." role="img" />
      {!ready && <Poster n={n} loading={status === 'loading' || status === 'poster'} />}
      {status === 'idle' && (
        <div class="absolute inset-0 grid place-items-center pt-6">
          <button type="button" data-cfg-3d class="btn btn-primary h-11 gap-2 px-5 text-sm" onClick={() => startRef.current()}>
            <Icon name="cube" size={18} />
            View in 3D
          </button>
        </div>
      )}
      <div ref={labelsRef} class={`pointer-events-none absolute inset-0 ${ready ? '' : 'hidden'}`} aria-hidden="true" />
      <div class="pointer-events-none absolute inset-x-0 top-0 h-20 bg-gradient-to-b from-[#0c0c0e] via-[#0c0c0e]/70 to-transparent md:h-24" aria-hidden="true" />

      <div class="pointer-events-none absolute left-4 top-3 grid max-w-[calc(100%-13.5rem)] gap-1 sm:max-w-[calc(100%-20.5rem)] md:left-6 md:top-5">
        <p class="hud-label flex items-center gap-2">
          <span class="h-1.5 w-1.5 rounded-full bg-signal" style={reduced ? undefined : { animation: 'pulse-dot 2.4s ease-in-out infinite' }} />
          Live model
        </p>
        <p class="mono text-[0.72rem] leading-snug text-bone/90 md:text-xs">
          {pieces} · {n.lengthMm} mm · Ø{n.odMm}
          {n.material === 'carbon' ? '' : ` × ${n.wallMm}`} · {LABELS.material[n.material]}
        </p>
        {status === 'failed' && <p class="text-xs text-warn">3D preview unavailable on this device. All options still work.</p>}
        {status === 'loading' && <p class="mono text-[0.7rem] text-mute">Loading 3D</p>}
      </div>

      <div class="glass absolute right-2 top-2 flex items-center gap-0.5 rounded-[2px] p-0.5 md:right-5 md:top-4">
        <button type="button" class={btn} disabled={!ready || reduced} onClick={() => setSpin(!spin)} aria-pressed={spin} aria-label={spin ? 'Stop idle spin' : 'Start idle spin'} title={spin ? 'Stop spin' : 'Idle spin'}>
          <Icon name={spin ? 'pause' : 'play'} size={18} />
        </button>
        <button type="button" class={`${btn} ${testing ? 'text-signal' : ''}`} disabled={!ready || reduced} onClick={toggleTest} aria-pressed={testing} aria-label={testing ? 'Stop spin test' : 'Spin test: turn the shaft at speed'} title={testing ? 'Stop spin test' : 'Spin test'}>
          <Icon name="gauge" size={18} />
        </button>
        <button type="button" class={`${btn} hidden sm:grid ${labels ? 'text-bone' : ''}`} disabled={!ready} onClick={() => setLabels(!labels)} aria-pressed={labels} aria-label="Part labels" title="Part labels">
          <Icon name="tag" size={18} />
        </button>
        <button type="button" class={`${btn} hidden lg:grid`} disabled={!ready} onClick={() => sceneRef.current?.zoom(0.85)} aria-label="Zoom in" title="Zoom in (or Ctrl + scroll)">
          <Icon name="plus" size={18} />
        </button>
        <button type="button" class={`${btn} hidden lg:grid`} disabled={!ready} onClick={() => sceneRef.current?.zoom(1.18)} aria-label="Zoom out" title="Zoom out">
          <Icon name="minus" size={18} />
        </button>
        <button
          type="button"
          class={btn}
          disabled={!ready}
          onClick={() => {
            setView('all');
            sceneRef.current?.resetView();
          }}
          aria-label="Reset view"
          title="Reset view"
        >
          <Icon name="arrows-clockwise" size={18} />
        </button>
        <span class="mx-0.5 h-5 w-px bg-line-strong" />
        <button type="button" class={btn} onClick={onShare} aria-label="Copy share link" title="Share this build">
          <Icon name="share" size={18} />
        </button>
      </div>

      {ready && !compact && views.length > 1 && !(testing && slim) && (
        <div role="group" aria-label="Camera view" class="glass absolute bottom-2 left-2 flex gap-0.5 rounded-[2px] p-0.5 md:bottom-4 md:left-5">
          {views.map((v) => (
            <button
              type="button"
              aria-pressed={view === v}
              onClick={() => showView(v)}
              class={`h-11 min-w-11 rounded-[2px] px-3 text-[0.78rem] font-semibold transition-colors ${view === v ? 'bg-bone text-ink' : 'text-mute hover:bg-bone/10 hover:text-bone'}`}
            >
              {v === 'all' ? 'All' : v === 'front' ? 'Front' : v === 'center' ? 'Center' : 'Rear'}
            </button>
          ))}
        </div>
      )}
      {ready && !compact && testing && (
        <div ref={panelRef} class={slim ? 'absolute inset-x-2 bottom-2' : 'absolute inset-x-2 bottom-[4.25rem] md:inset-x-auto md:bottom-4 md:right-5 md:w-[min(34rem,calc(100%-18rem))]'}>
          <SpinTest n={n} rpm={rpm} onRpm={setRpm} onClose={() => setTesting(false)} compact={slim} />
        </div>
      )}
      {ready && !compact && !testing && (
        <p class="pointer-events-none absolute bottom-5 right-5 hidden text-[0.72rem] text-mute lg:block">Drag to orbit · Ctrl + scroll to zoom</p>
      )}
    </div>
  );
}
