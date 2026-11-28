import { useEffect, useRef, useState } from 'preact/hooks';
import { LABELS, type NormalizedShaft } from '@cardanic/shared';
import { Icon } from '../ui/Icon.tsx';
import type { ShaftScene } from './scene.ts';

/** idle: phones wait for a tap (or the first configurator interaction) before loading three.js. */
type Status = 'idle' | 'poster' | 'loading' | 'ready' | 'failed';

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

export default function Stage({ n, base, bottomInset, onShare }: { n: NormalizedShaft; base: string; bottomInset: number; onShare: () => void }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const labelsRef = useRef<HTMLDivElement>(null);
  const sceneRef = useRef<ShaftScene | null>(null);
  const nRef = useRef(n);
  nRef.current = n;
  const insetRef = useRef(bottomInset);
  insetRef.current = bottomInset;
  const [status, setStatus] = useState<Status>('poster');
  const [spin, setSpin] = useState(false);
  const [labels, setLabels] = useState(true);
  const [reduced, setReduced] = useState(false);
  const startRef = useRef<() => void>(() => {});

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

    // phones: start on the first real interaction with the configurator (or the "View in 3D" button)
    const root = canvasRef.current?.closest('[data-cfg-root]') ?? null;
    const onInteract = (e: Event) => {
      const t = e.target as Element | null;
      if (e.type === 'click' && !t?.closest?.('button, input, select, label, [role="radio"], [role="option"], [role="tab"]')) return;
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

  useEffect(() => {
    sceneRef.current?.update(n);
  }, [n]);
  useEffect(() => sceneRef.current?.setBottomInset(bottomInset), [bottomInset, status]);
  useEffect(() => sceneRef.current?.setSpin(spin), [spin, status]);
  useEffect(() => sceneRef.current?.setLabels(labels), [labels, status]);

  const btn = 'grid h-9 w-9 place-items-center rounded-[2px] text-mute transition-colors hover:bg-bone/10 hover:text-bone disabled:opacity-30';
  const ready = status === 'ready';
  const pieces = LABELS.construction[n.construction];

  return (
    <div class="cfg-stage-bg absolute inset-0 overflow-hidden">
      <canvas ref={canvasRef} class={`absolute inset-0 h-full w-full transition-opacity duration-700 ${ready ? 'opacity-100' : 'opacity-0'}`} aria-label="Interactive 3D model of the configured driveshaft. Drag to orbit." role="img" />
      {!ready && <Poster n={n} loading={status === 'loading' || status === 'poster'} />}
      {status === 'idle' && (
        <div class="absolute inset-0 grid place-items-center" style={{ paddingBottom: `${(bottomInset * 100).toFixed(1)}%` }}>
          <button type="button" class="btn btn-primary h-11 gap-2 px-5 text-sm" onClick={() => startRef.current()}>
            <Icon name="cube" size={18} />
            View in 3D
          </button>
        </div>
      )}
      <div ref={labelsRef} class={`pointer-events-none absolute inset-0 ${ready ? '' : 'hidden'}`} aria-hidden="true" />

      <div class="pointer-events-none absolute left-4 top-4 grid max-w-[calc(100%-12.5rem)] gap-1.5 sm:max-w-[calc(100%-18rem)] md:left-6 md:top-5">
        <p class="hud-label flex items-center gap-2">
          <span class="h-1.5 w-1.5 rounded-full bg-signal" style={reduced ? undefined : { animation: 'pulse-dot 2.4s ease-in-out infinite' }} />
          Live model
        </p>
        <p class="mono text-[0.72rem] text-bone/90 md:text-xs">
          {pieces} · {n.lengthMm} mm · Ø{n.odMm}
          {n.material === 'carbon' ? '' : ` × ${n.wallMm}`} · {LABELS.material[n.material]}
        </p>
        {status === 'failed' && <p class="text-xs text-warn">3D preview unavailable on this device. All options still work.</p>}
        {status === 'loading' && <p class="mono text-[0.68rem] text-dim">Loading 3D...</p>}
      </div>

      <div class="glass absolute right-3 top-3 flex items-center gap-0.5 rounded-[2px] p-1 md:right-5 md:top-4">
        <button type="button" class={btn} disabled={!ready || reduced} onClick={() => setSpin(!spin)} aria-pressed={spin} aria-label={spin ? 'Stop idle spin' : 'Start idle spin'} title={spin ? 'Stop spin' : 'Idle spin'}>
          <Icon name={spin ? 'pause' : 'play'} size={16} />
        </button>
        <button type="button" class={`${btn} ${labels ? 'text-bone' : ''}`} disabled={!ready} onClick={() => setLabels(!labels)} aria-pressed={labels} aria-label="Toggle part labels" title="Part labels">
          <Icon name="tag" size={16} />
        </button>
        <button type="button" class={`${btn} hidden sm:grid`} disabled={!ready} onClick={() => sceneRef.current?.zoom(0.85)} aria-label="Zoom in" title="Zoom in (or Ctrl + scroll)">
          <Icon name="plus" size={16} />
        </button>
        <button type="button" class={`${btn} hidden sm:grid`} disabled={!ready} onClick={() => sceneRef.current?.zoom(1.18)} aria-label="Zoom out" title="Zoom out">
          <Icon name="minus" size={16} />
        </button>
        <button type="button" class={btn} disabled={!ready} onClick={() => sceneRef.current?.resetView()} aria-label="Reset view" title="Reset view">
          <Icon name="arrows-clockwise" size={16} />
        </button>
        <span class="mx-0.5 h-5 w-px bg-line-strong" />
        <button type="button" class={btn} onClick={onShare} aria-label="Copy share link" title="Share this build">
          <Icon name="share" size={16} />
        </button>
      </div>
      {ready && (
        <p class="pointer-events-none absolute right-5 hidden text-[0.68rem] text-dim lg:block" style={{ bottom: `calc(${(bottomInset * 100).toFixed(1)}% + 0.75rem)` }}>
          Drag to orbit · Ctrl + scroll to zoom
        </p>
      )}
    </div>
  );
}
