import { useEffect, useState } from 'preact/hooks';
import { useStore } from '@nanostores/preact';
import { $session, signOut, type SessionUser } from '../../stores/session.ts';
import { api, ApiError } from '../../lib/api.ts';
import { formatDate, STATUS_LABEL } from '../../lib/format.ts';
import { Money } from '../cart/Money.tsx';
import { Icon } from '../ui/Icon.tsx';

type Vehicle = { slug: string; make: string; model: string; generation: string };
type Order = { number: string; status: string; total: number; created_at: string; items: { name: string; qty: number }[] };
type Car = { id: number; label: string; vehicle_slug: string | null; notes: string | null };

function AuthForm({ base }: { base: string }) {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [f, setF] = useState({ name: '', email: '', password: '' });
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async (e: Event) => {
    e.preventDefault();
    setBusy(true);
    setErr('');
    try {
      const body = mode === 'login' ? { email: f.email, password: f.password } : f;
      const r = await api<{ token: string; user: SessionUser }>(`/auth/${mode}`, { body });
      $session.set(r);
    } catch (x) {
      setErr(x instanceof ApiError ? x.message : 'Something went wrong.');
    } finally {
      setBusy(false);
    }
  };
  return (
    <div class="grid gap-14 lg:grid-cols-[minmax(0,28rem)_minmax(0,1fr)] lg:gap-24">
    <div>
      <div class="flex gap-6 border-b border-line">
        {(['login', 'register'] as const).map((m) => (
          <button type="button" onClick={() => setMode(m)} class={`-mb-px border-b-2 pb-3 text-sm font-semibold uppercase tracking-[0.06em] ${mode === m ? 'border-signal text-bone' : 'border-transparent text-mute'}`}>
            {m === 'login' ? 'Sign in' : 'Create account'}
          </button>
        ))}
      </div>
      <form class="mt-8 grid gap-4" onSubmit={submit}>
        {mode === 'register' && <div class="field"><label for="a-name">Name</label><input id="a-name" class="input" required minLength={2} value={f.name} onInput={(e) => setF((prev) => ({ ...prev, name: (e.target as HTMLInputElement).value }))} autocomplete="name" /></div>}
        <div class="field"><label for="a-email">Email</label><input id="a-email" type="email" class="input" required value={f.email} onInput={(e) => setF((prev) => ({ ...prev, email: (e.target as HTMLInputElement).value }))} autocomplete="email" /></div>
        <div class="field"><label for="a-pass">Password</label><input id="a-pass" type="password" class="input" required minLength={mode === 'register' ? 8 : 1} value={f.password} onInput={(e) => setF((prev) => ({ ...prev, password: (e.target as HTMLInputElement).value }))} autocomplete={mode === 'login' ? 'current-password' : 'new-password'} />
          {mode === 'register' && <p class="text-xs text-dim">At least 8 characters. Concept demo: use a test address.</p>}</div>
        {err && <p class="field-error">{err}</p>}
        <button class="btn btn-primary justify-self-start" disabled={busy}>{busy ? 'Please wait...' : mode === 'login' ? 'Sign in' : 'Create account'}</button>
      </form>
    </div>
    <aside class="self-start border-t border-line pt-10 lg:border-l lg:border-t-0 lg:pl-12 lg:pt-1">
      <p class="eyebrow">What the account keeps</p>
      <ul class="mt-6 grid max-w-[44ch] gap-7">
        {(
          [
            ['package', 'Your orders', 'Every order with its status, from engineering check to dispatch.'],
            ['car-profile', 'Your garage', 'Save your cars and jump straight to the parts that fit them.'],
          ] as const
        ).map(([icon, t, d]) => (
          <li class="flex gap-4">
            <span class="mt-0.5 text-signal"><Icon name={icon} size={22} /></span>
            <div>
              <p class="font-semibold leading-snug">{t}</p>
              <p class="mt-1 text-sm leading-relaxed text-mute">{d}</p>
            </div>
          </li>
        ))}
      </ul>
      <p class="mt-9 max-w-[44ch] border-t border-line pt-6 text-sm leading-relaxed text-dim">
        You can order without an account. <a class="text-mute underline decoration-line-strong underline-offset-4 hover:text-bone" href={`${base}/track`}>Track an order</a> with its number and email.
      </p>
    </aside>
    </div>
  );
}

export default function Account({ vehicles, base }: { vehicles: Vehicle[]; base: string }) {
  const session = useStore($session);
  const [orders, setOrders] = useState<Order[] | null>(null);
  const [garage, setGarage] = useState<Car[]>([]);
  const [newCar, setNewCar] = useState({ vehicle_slug: '', notes: '' });

  useEffect(() => {
    if (!session) return;
    api<Order[]>('/me/orders', { token: session.token }).then(setOrders).catch((e) => {
      if (e instanceof ApiError && e.status === 401) signOut();
      setOrders([]);
    });
    api<Car[]>('/me/garage', { token: session.token }).then(setGarage).catch(() => {});
  }, [session?.token]);

  if (!session) return <AuthForm base={base} />;
  const staff = session.user.role !== 'customer';
  const addCar = async (e: Event) => {
    e.preventDefault();
    const v = vehicles.find((x) => x.slug === newCar.vehicle_slug);
    if (!v) return;
    const car = await api<Car>('/me/garage', { token: session.token, body: { label: `${v.make} ${v.model} ${v.generation}`.trim(), vehicle_slug: v.slug, notes: newCar.notes || undefined } });
    setGarage([...garage, car]);
    setNewCar({ vehicle_slug: '', notes: '' });
  };
  const removeCar = async (id: number) => {
    await api(`/me/garage/${id}`, { token: session.token, method: 'DELETE' });
    setGarage(garage.filter((c) => c.id !== id));
  };

  return (
    <div class="grid gap-14">
      <div class="flex flex-wrap items-center justify-between gap-4">
        <p class="text-lg">Signed in as <span class="font-semibold">{session.user.name}</span> <span class="text-mute">({session.user.email})</span></p>
        <div class="flex gap-3">
          {staff && <a href={`${base}/admin`} class="btn btn-ghost">Admin panel</a>}
          <button type="button" class="btn btn-ghost" onClick={signOut}><Icon name="sign-out" size={18} /> Sign out</button>
        </div>
      </div>

      <section>
        <h2 class="display-md text-2xl">Orders</h2>
        {orders === null ? (
          <div class="mt-6 h-24 animate-pulse rounded-[2px] bg-ink-2" />
        ) : orders.length === 0 ? (
          <p class="mt-6 text-mute">No orders yet. <a class="text-bone underline underline-offset-4" href={`${base}/shop`}>Find your shaft</a>.</p>
        ) : (
          <ul class="mt-6 divide-y divide-line border-y border-line">
            {orders.map((o) => (
              <li>
                <a href={`${base}/order?n=${o.number}&e=${encodeURIComponent(session.user.email)}`} class="grid gap-1 py-4 hover:bg-ink-2 sm:grid-cols-[1fr_auto_auto] sm:items-center sm:gap-8 sm:px-3">
                  <span><span class="mono">{o.number}</span><span class="ml-3 text-sm text-mute">{o.items.map((i) => `${i.qty}× ${i.name}`).join(', ')}</span></span>
                  <span class="text-sm text-signal">{STATUS_LABEL[o.status]}</span>
                  <span class="mono text-sm"><Money eur={o.total} /> <span class="ml-3 text-dim">{formatDate(o.created_at)}</span></span>
                </a>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section>
        <h2 class="display-md text-2xl">Garage</h2>
        <p class="mt-2 text-sm text-mute">Save your cars to jump straight to the parts that fit.</p>
        <ul class="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {garage.map((c) => (
            <li class="flex items-start justify-between gap-3 rounded-[2px] border border-line p-4">
              <div>
                <p class="flex items-center gap-2 font-semibold"><Icon name="car-profile" size={18} /> {c.label}</p>
                {c.notes && <p class="mt-1 text-sm text-mute">{c.notes}</p>}
                {c.vehicle_slug && <a href={`${base}/shop?vehicle=${c.vehicle_slug}`} class="mt-3 inline-block text-sm text-signal">Parts for this car</a>}
              </div>
              <button type="button" onClick={() => removeCar(c.id)} class="text-dim hover:text-err" aria-label={`Remove ${c.label}`}><Icon name="trash" size={17} /></button>
            </li>
          ))}
        </ul>
        <form class="mt-6 grid gap-3 sm:grid-cols-[1.4fr_1fr_auto] sm:items-end" onSubmit={addCar}>
          <div class="field"><label for="g-v">Add a car</label>
            <select id="g-v" class="input" required value={newCar.vehicle_slug} onChange={(e) => setNewCar((prev) => ({ ...prev, vehicle_slug: (e.target as HTMLSelectElement).value }))}>
              <option value="">Choose a vehicle</option>
              {vehicles.map((v) => <option value={v.slug}>{v.make} {v.model} {v.generation}</option>)}
            </select></div>
          <div class="field"><label for="g-n">Notes (optional)</label><input id="g-n" class="input" placeholder="Stage 2, 600 HP" value={newCar.notes} onInput={(e) => setNewCar((prev) => ({ ...prev, notes: (e.target as HTMLInputElement).value }))} /></div>
          <button class="btn btn-ghost"><Icon name="plus" size={16} /> Add</button>
        </form>
      </section>
    </div>
  );
}
