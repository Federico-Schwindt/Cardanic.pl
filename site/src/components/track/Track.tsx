import { useEffect, useState } from 'preact/hooks';
import { api, ApiError } from '../../lib/api.ts';
import { formatDate, STATUS_LABEL } from '../../lib/format.ts';
import { Money } from '../cart/Money.tsx';
import { Icon } from '../ui/Icon.tsx';

type Item = { name: string; qty: number; lineTotalEur: number };
type Tracked = { number: string; status: string; total: number; shipping: number; created_at: string; items: Item[]; events: { status: string; note: string | null; created_at: string }[] };
const FLOW = ['paid', 'engineering_review', 'in_production', 'balancing', 'shipped', 'delivered'];

export default function Track({ confirmation = false }: { confirmation?: boolean }) {
  const [number, setNumber] = useState('');
  const [email, setEmail] = useState('');
  const [data, setData] = useState<Tracked | null>(null);
  const [state, setState] = useState<'idle' | 'loading' | 'error'>('idle');
  const [msg, setMsg] = useState('');

  const load = async (n: string, e: string) => {
    setState('loading');
    try {
      setData(await api<Tracked>(`/orders/track?number=${encodeURIComponent(n)}&email=${encodeURIComponent(e)}`));
      setState('idle');
    } catch (err) {
      setState('error');
      setMsg(err instanceof ApiError ? err.message : 'Could not load the order.');
    }
  };

  useEffect(() => {
    const q = new URLSearchParams(location.search);
    const n = q.get('n') ?? '';
    const e = q.get('e') ?? '';
    if (n && e) {
      setNumber(n);
      setEmail(e);
      void load(n, e);
    }
  }, []);

  const reached = new Set(data?.events.map((e) => e.status));
  return (
    <div class="grid gap-12 lg:grid-cols-[1fr_1.3fr]">
      {!confirmation && (
        <form class="grid content-start gap-4" onSubmit={(ev) => (ev.preventDefault(), load(number.trim(), email.trim()))}>
          <div class="field"><label for="t-n">Order number</label><input id="t-n" class="input mono" placeholder="CDN-2026-00001" required value={number} onInput={(e) => setNumber((e.target as HTMLInputElement).value)} /></div>
          <div class="field"><label for="t-e">Email used for the order</label><input id="t-e" type="email" class="input" required value={email} onInput={(e) => setEmail((e.target as HTMLInputElement).value)} /></div>
          {state === 'error' && <p class="field-error">{msg}</p>}
          <button class="btn btn-primary justify-self-start" disabled={state === 'loading'}>{state === 'loading' ? 'Looking up...' : 'Track order'}</button>
        </form>
      )}
      {state === 'loading' && !data && <div class="h-64 animate-pulse rounded-[2px] bg-ink-2" />}
      {confirmation && state === 'error' && <p class="field-error">{msg}</p>}
      {data && (
        <div class={confirmation ? 'lg:col-span-2' : ''}>
          <div class="rounded-[2px] border border-line p-6">
            <div class="flex flex-wrap items-baseline justify-between gap-4">
              <p class="mono text-lg">{data.number}</p>
              <p class="text-sm text-mute">Placed {formatDate(data.created_at)}</p>
            </div>
            <ol class="mt-8 grid gap-0">
              {FLOW.map((s) => {
                const done = reached.has(s);
                const ev = data.events.filter((e) => e.status === s).at(-1);
                const current = data.status === s;
                return (
                  <li class="relative grid grid-cols-[28px_1fr] gap-4 pb-6 last:pb-0">
                    <span class={`relative z-10 mt-0.5 flex h-6 w-6 items-center justify-center rounded-full border ${done ? 'border-signal bg-signal text-ink' : 'border-line-strong text-dim'}`}>
                      {done ? <Icon name="check" size={14} /> : null}
                    </span>
                    <div>
                      <p class={`font-semibold ${current ? 'text-bone' : done ? 'text-mute' : 'text-dim'}`}>{STATUS_LABEL[s]}</p>
                      {ev && <p class="mt-0.5 text-sm text-mute">{ev.note ?? ''} <span class="text-dim">· {formatDate(ev.created_at)}</span></p>}
                    </div>
                  </li>
                );
              })}
            </ol>
          </div>
          <ul class="mt-6 divide-y divide-line border-y border-line text-sm">
            {data.items.map((i) => (
              <li class="flex justify-between gap-4 py-3"><span>{i.qty} × {i.name}</span><span class="mono"><Money eur={i.lineTotalEur} /></span></li>
            ))}
            <li class="flex justify-between gap-4 py-3"><span class="text-mute">Shipping</span><span class="mono"><Money eur={data.shipping} /></span></li>
            <li class="flex justify-between gap-4 py-3 font-semibold"><span>Total</span><span class="mono"><Money eur={data.total} /></span></li>
          </ul>
        </div>
      )}
    </div>
  );
}
