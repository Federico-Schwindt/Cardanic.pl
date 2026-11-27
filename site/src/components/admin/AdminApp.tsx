import { useEffect, useState } from 'preact/hooks';
import { useStore } from '@nanostores/preact';
import { ORDER_STATUSES, PRODUCT_CATEGORIES, type PricingRules, type Product } from '@cardanic/shared';
import { $session, signOut, type SessionUser } from '../../stores/session.ts';
import { api, ApiError } from '../../lib/api.ts';
import { formatDate, STATUS_LABEL, CATEGORY_LABEL } from '../../lib/format.ts';
import { Icon } from '../ui/Icon.tsx';

type Tab = 'overview' | 'orders' | 'products' | 'quotes' | 'pricing' | 'demo';
type Stats = { orders: number; revenue: number; in_review: number; new_quotes: number; products: number; customers: number };
type OrderRow = { number: string; email: string; status: string; total: number; created_at: string; item_count: number };
type OrderDetail = OrderRow & { items: { name: string; qty: number; lineTotalEur: number; config?: Record<string, unknown> }[]; shipping_address: Record<string, string>; payment: Record<string, string>; notes: string | null; events: { status: string; note: string | null; created_at: string }[]; subtotal: number; shipping: number };
type Quote = { id: number; name: string; email: string; vehicle: string | null; spec: Record<string, unknown> | null; message: string; status: string; created_at: string };

const eur = (n: number) => new Intl.NumberFormat('en-IE', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 }).format(n);

function useApi<T>(path: string, token: string, deps: unknown[] = []) {
  const [data, setData] = useState<T | null>(null);
  const [err, setErr] = useState('');
  const reload = () =>
    api<T>(path, { token })
      .then((d) => (setData(d), setErr('')))
      .catch((e) => {
        if (e instanceof ApiError && (e.status === 401 || e.status === 403)) signOut();
        setErr(e instanceof ApiError ? e.message : 'Failed to load');
      });
  useEffect(() => void reload(), deps);
  return { data, err, reload, setData };
}

function Login() {
  const [f, setF] = useState({ email: '', password: '' });
  const [err, setErr] = useState('');
  const submit = async (e: Event) => {
    e.preventDefault();
    try {
      const r = await api<{ token: string; user: SessionUser }>('/auth/login', { body: f });
      if (r.user.role === 'customer') return setErr('This account has no admin access.');
      $session.set(r);
    } catch (x) {
      setErr(x instanceof ApiError ? x.message : 'Login failed');
    }
  };
  return (
    <form class="mx-auto mt-16 grid max-w-sm gap-4" onSubmit={submit}>
      <h1 class="display-md text-3xl">Admin</h1>
      <p class="text-sm text-mute">Sign in with the demo admin account you received.</p>
      <div class="field"><label for="ad-e">Email</label><input id="ad-e" type="email" class="input" required value={f.email} onInput={(e) => setF((prev) => ({ ...prev, email: (e.target as HTMLInputElement).value }))} /></div>
      <div class="field"><label for="ad-p">Password</label><input id="ad-p" type="password" class="input" required value={f.password} onInput={(e) => setF((prev) => ({ ...prev, password: (e.target as HTMLInputElement).value }))} /></div>
      {err && <p class="field-error">{err}</p>}
      <button class="btn btn-primary">Sign in</button>
    </form>
  );
}

function Overview({ token, go }: { token: string; go: (t: Tab) => void }) {
  const { data } = useApi<Stats>('/admin/stats', token);
  const cells: [string, string | number, Tab][] = data
    ? [['Orders', data.orders, 'orders'], ['Revenue (demo)', eur(data.revenue), 'orders'], ['In engineering review', data.in_review, 'orders'], ['New quotes', data.new_quotes, 'quotes'], ['Active products', data.products, 'products'], ['Customers', data.customers, 'overview']]
    : [];
  return (
    <div class="grid grid-cols-2 gap-px overflow-hidden border border-line bg-line md:grid-cols-3">
      {(data ? cells : Array.from({ length: 6 }, () => ['', '', 'overview'] as [string, string, Tab])).map(([k, v, t]) => (
        <button type="button" onClick={() => go(t)} class="bg-ink p-6 text-left hover:bg-ink-2">
          <p class="text-xs uppercase tracking-[0.08em] text-dim">{k || ' '}</p>
          <p class="mono mt-3 text-3xl">{data ? v : <span class="inline-block h-8 w-20 animate-pulse bg-ink-3" />}</p>
        </button>
      ))}
    </div>
  );
}

function Orders({ token }: { token: string }) {
  const { data, reload } = useApi<OrderRow[]>('/admin/orders', token);
  const [open, setOpen] = useState<string | null>(null);
  const [detail, setDetail] = useState<OrderDetail | null>(null);
  const [next, setNext] = useState({ status: 'in_production', note: '' });
  useEffect(() => {
    if (open) api<OrderDetail>(`/admin/orders/${open}`, { token }).then(setDetail);
  }, [open]);
  const update = async () => {
    await api(`/admin/orders/${open}`, { token, method: 'PATCH', body: { status: next.status, note: next.note || undefined } });
    setNext({ ...next, note: '' });
    setDetail(await api<OrderDetail>(`/admin/orders/${open}`, { token }));
    reload();
  };
  if (!data) return <div class="h-40 animate-pulse bg-ink-2" />;
  if (!data.length) return <p class="text-mute">No orders yet. Place one through the shop to see it here.</p>;
  return (
    <div class="grid gap-6 lg:grid-cols-[1.2fr_1fr]">
      <table class="w-full text-left text-sm">
        <thead class="text-xs uppercase tracking-[0.06em] text-dim">
          <tr class="border-b border-line"><th class="py-2 font-semibold">Order</th><th class="font-semibold">Customer</th><th class="font-semibold">Status</th><th class="text-right font-semibold">Total</th></tr>
        </thead>
        <tbody class="mono">
          {data.map((o) => (
            <tr class={`cursor-pointer border-b border-line hover:bg-ink-2 ${open === o.number ? 'bg-ink-2' : ''}`} onClick={() => setOpen(o.number)}>
              <td class="py-3">{o.number}<span class="block text-[0.68rem] text-dim">{formatDate(o.created_at)}</span></td>
              <td class="max-w-[180px] truncate">{o.email}</td>
              <td class={o.status === 'engineering_review' ? 'text-warn' : 'text-mute'}>{STATUS_LABEL[o.status]}</td>
              <td class="text-right">{eur(o.total)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {detail && open && (
        <div class="border border-line p-5 lg:sticky lg:top-24 lg:self-start">
          <p class="mono text-lg">{detail.number}</p>
          <p class="text-sm text-mute">{detail.email} · {detail.shipping_address.name}, {detail.shipping_address.city}, {detail.shipping_address.country} · {String(detail.payment.method).toUpperCase()} (simulated)</p>
          <ul class="mt-4 divide-y divide-line border-y border-line text-sm">
            {detail.items.map((i) => (
              <li class="py-2">
                <div class="flex justify-between gap-3"><span>{i.qty} × {i.name}</span><span class="mono">{eur(i.lineTotalEur)}</span></div>
                {i.config && <pre class="mono mt-2 overflow-x-auto bg-ink-2 p-2 text-[0.65rem] text-mute">{JSON.stringify(i.config, null, 0).replace(/,/g, ', ')}</pre>}
              </li>
            ))}
          </ul>
          <ol class="mt-4 grid gap-2 text-sm">
            {detail.events.map((e) => (
              <li class="grid grid-cols-[120px_1fr] gap-3"><span class="mono text-xs text-dim">{formatDate(e.created_at)}</span><span>{STATUS_LABEL[e.status]}{e.note ? ` · ${e.note}` : ''}</span></li>
            ))}
          </ol>
          <div class="mt-5 grid gap-3 border-t border-line pt-5 sm:grid-cols-[1fr_1.4fr_auto] sm:items-end">
            <div class="field"><label for="os">Next status</label><select id="os" class="input" value={next.status} onChange={(e) => setNext({ ...next, status: (e.target as HTMLSelectElement).value })}>{ORDER_STATUSES.map((s) => <option value={s}>{STATUS_LABEL[s]}</option>)}</select></div>
            <div class="field"><label for="on">Note to customer</label><input id="on" class="input" placeholder="DPD tracking 0123..." value={next.note} onInput={(e) => setNext({ ...next, note: (e.target as HTMLInputElement).value })} /></div>
            <button type="button" class="btn btn-primary" onClick={update}>Update</button>
          </div>
        </div>
      )}
    </div>
  );
}

const EMPTY: Product = { slug: '', sku: '', name: '', category: 'driveshaft', short: '', description_md: '', price_eur: 0, price_from: false, pieces: null, tube_material: null, tube_od_mm: null, power_rating_hp: null, torque_nm: null, oe_numbers: [], images: [], fitments: [], configurable: false, lead_time_days: 10, featured: false, active: true, sort: 100 };

function ProductForm({ p, token, onDone }: { p: Product; token: string; onDone: () => void }) {
  const [f, setF] = useState<Product>(p);
  const [err, setErr] = useState('');
  const isNew = !p.slug;
  const set = <K extends keyof Product>(k: K, v: Product[K]) => setF({ ...f, [k]: v });
  const save = async (e: Event) => {
    e.preventDefault();
    try {
      await api(isNew ? '/admin/products' : `/admin/products/${p.slug}`, { token, method: isNew ? 'POST' : 'PUT', body: f });
      onDone();
    } catch (x) {
      setErr(x instanceof ApiError ? x.message : 'Save failed');
    }
  };
  return (
    <form class="grid gap-4 border border-line p-5" onSubmit={save}>
      <div class="grid gap-4 sm:grid-cols-3">
        <div class="field sm:col-span-2"><label>Name</label><input class="input" required value={f.name} onInput={(e) => set('name', (e.target as HTMLInputElement).value)} /></div>
        <div class="field"><label>Category</label><select class="input" value={f.category} onChange={(e) => set('category', (e.target as HTMLSelectElement).value as Product['category'])}>{PRODUCT_CATEGORIES.map((c) => <option value={c}>{CATEGORY_LABEL[c]}</option>)}</select></div>
        <div class="field"><label>Slug</label><input class="input mono" required pattern="[a-z0-9-]+" value={f.slug} onInput={(e) => set('slug', (e.target as HTMLInputElement).value)} /></div>
        <div class="field"><label>SKU</label><input class="input mono" required value={f.sku} onInput={(e) => set('sku', (e.target as HTMLInputElement).value)} /></div>
        <div class="field"><label>Price EUR</label><input class="input mono" type="number" min={0} step="1" required value={f.price_eur} onInput={(e) => set('price_eur', Number((e.target as HTMLInputElement).value))} /></div>
        <div class="field"><label>Power rating HP</label><input class="input mono" type="number" value={f.power_rating_hp ?? ''} onInput={(e) => set('power_rating_hp', (e.target as HTMLInputElement).value ? Number((e.target as HTMLInputElement).value) : null)} /></div>
        <div class="field"><label>Lead time (days)</label><input class="input mono" type="number" min={0} value={f.lead_time_days} onInput={(e) => set('lead_time_days', Number((e.target as HTMLInputElement).value))} /></div>
        <div class="field"><label>Sort</label><input class="input mono" type="number" value={f.sort} onInput={(e) => set('sort', Number((e.target as HTMLInputElement).value))} /></div>
      </div>
      <div class="field"><label>Short description</label><input class="input" value={f.short} onInput={(e) => set('short', (e.target as HTMLInputElement).value)} /></div>
      <div class="field"><label>Description (markdown)</label><textarea class="input mono text-xs" rows={6} value={f.description_md} onInput={(e) => set('description_md', (e.target as HTMLTextAreaElement).value)} /></div>
      <div class="grid gap-4 sm:grid-cols-2">
        <div class="field"><label>OE numbers (comma separated)</label><input class="input mono" value={f.oe_numbers.join(', ')} onInput={(e) => set('oe_numbers', (e.target as HTMLInputElement).value.split(',').map((s) => s.trim()).filter(Boolean))} /></div>
        <div class="field"><label>Fitments (vehicle slugs)</label><input class="input mono" value={f.fitments.join(', ')} onInput={(e) => set('fitments', (e.target as HTMLInputElement).value.split(',').map((s) => s.trim()).filter(Boolean))} /></div>
        <div class="field sm:col-span-2"><label>Images (key | alt | ref, one per line)</label>
          <textarea class="input mono text-xs" rows={3} value={f.images.map((i) => `${i.src} | ${i.alt}${i.reference ? ' | ref' : ''}`).join('\n')}
            onInput={(e) => set('images', (e.target as HTMLTextAreaElement).value.split('\n').filter((l) => l.trim()).map((l) => { const [src, alt = '', ref] = l.split('|').map((s) => s.trim()); return { src: src!, alt, reference: ref === 'ref' }; }))} /></div>
      </div>
      <div class="flex flex-wrap gap-6 text-sm">
        {(['active', 'featured', 'configurable', 'price_from'] as const).map((k) => (
          <label class="flex items-center gap-2"><input type="checkbox" class="accent-[#ff5b14]" checked={f[k] as boolean} onChange={(e) => set(k, (e.target as HTMLInputElement).checked)} /> {k.replace('_', ' ')}</label>
        ))}
      </div>
      {err && <p class="field-error">{err}</p>}
      <div class="flex gap-3"><button class="btn btn-primary">{isNew ? 'Create product' : 'Save changes'}</button><button type="button" class="btn btn-ghost" onClick={onDone}>Cancel</button></div>
      <p class="text-xs text-dim">Changes reach the public catalog after "Publish catalog" (static rebuild, about 2 minutes).</p>
    </form>
  );
}

function Products({ token }: { token: string }) {
  const { data, reload } = useApi<Product[]>('/admin/products', token);
  const [edit, setEdit] = useState<Product | null>(null);
  const [q, setQ] = useState('');
  if (edit) return <ProductForm p={edit} token={token} onDone={() => (setEdit(null), reload())} />;
  if (!data) return <div class="h-40 animate-pulse bg-ink-2" />;
  const rows = data.filter((p) => !q || `${p.name} ${p.sku} ${p.oe_numbers.join(' ')}`.toLowerCase().includes(q.toLowerCase()));
  return (
    <div>
      <div class="flex flex-wrap items-end justify-between gap-3">
        <div class="field w-full max-w-xs"><label for="pq">Filter</label><input id="pq" class="input" value={q} onInput={(e) => setQ((e.target as HTMLInputElement).value)} /></div>
        <button type="button" class="btn btn-primary" onClick={() => setEdit({ ...EMPTY })}><Icon name="plus" size={16} /> New product</button>
      </div>
      <table class="mt-6 w-full text-left text-sm">
        <thead class="text-xs uppercase tracking-[0.06em] text-dim"><tr class="border-b border-line"><th class="py-2 font-semibold">Product</th><th class="font-semibold">Category</th><th class="text-right font-semibold">Price</th><th class="text-right font-semibold">Status</th></tr></thead>
        <tbody>
          {rows.map((p) => (
            <tr class="cursor-pointer border-b border-line hover:bg-ink-2" onClick={() => setEdit(p)}>
              <td class="py-3">{p.name}<span class="mono block text-[0.68rem] text-dim">{p.sku}</span></td>
              <td class="text-mute">{CATEGORY_LABEL[p.category]}</td>
              <td class="mono text-right">{p.price_from ? 'from ' : ''}{eur(p.price_eur)}</td>
              <td class={`text-right text-xs ${p.active ? 'text-ok' : 'text-dim'}`}>{p.active ? 'Active' : 'Hidden'}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Quotes({ token }: { token: string }) {
  const { data, reload } = useApi<Quote[]>('/admin/quotes', token);
  if (!data) return <div class="h-40 animate-pulse bg-ink-2" />;
  if (!data.length) return <p class="text-mute">No quote requests yet. They arrive from the configurator.</p>;
  const setStatus = async (id: number, status: string) => (await api(`/admin/quotes/${id}`, { token, method: 'PATCH', body: { status } }), reload());
  return (
    <ul class="grid gap-4">
      {data.map((q) => (
        <li class="border border-line p-5">
          <div class="flex flex-wrap items-baseline justify-between gap-3">
            <p class="font-semibold">{q.name} <a class="ml-2 text-sm text-mute underline" href={`mailto:${q.email}`}>{q.email}</a></p>
            <p class="mono text-xs text-dim">{formatDate(q.created_at)}</p>
          </div>
          {q.vehicle && <p class="mt-1 text-sm text-signal">{q.vehicle}</p>}
          <p class="mt-3 text-sm text-mute">{q.message}</p>
          {q.spec && <pre class="mono mt-3 overflow-x-auto bg-ink-2 p-3 text-[0.68rem] text-mute">{JSON.stringify(q.spec, null, 0).replace(/,/g, ', ')}</pre>}
          <div class="mt-4 flex gap-2">
            {['new', 'replied', 'closed'].map((s) => (
              <button type="button" onClick={() => setStatus(q.id, s)} class={`h-8 rounded-[2px] border px-3 text-xs uppercase tracking-[0.06em] ${q.status === s ? 'border-signal text-bone' : 'border-line text-mute'}`}>{s}</button>
            ))}
          </div>
        </li>
      ))}
    </ul>
  );
}

function Pricing({ token }: { token: string }) {
  const { data, setData } = useApi<PricingRules>('/admin/pricing', token);
  const [msg, setMsg] = useState('');
  if (!data) return <div class="h-40 animate-pulse bg-ink-2" />;
  const groups: [keyof PricingRules, string, string][] = [['base', 'Base price', '€'], ['tubePerMeter', 'Tube price per metre', '€/m'], ['odMultiplier', 'OD multiplier', '×'], ['wallMultiplier', 'Wall multiplier', '×'], ['joints', 'Joints (each)', '€'], ['ends', 'Ends (each)', '€'], ['supports', 'Center supports', '€'], ['power', 'Power-tier reinforcement', '€']];
  const save = async () => {
    try {
      await api('/admin/pricing', { token, method: 'PUT', body: data });
      setMsg('Saved. The configurator uses the new rules after the next publish; orders use them immediately.');
    } catch (e) {
      setMsg(e instanceof ApiError ? e.message : 'Save failed');
    }
  };
  return (
    <div>
      <div class="grid gap-6 md:grid-cols-2 xl:grid-cols-4">
        {groups.map(([g, title, unit]) => (
          <fieldset class="border border-line p-4">
            <legend class="px-1 text-xs uppercase tracking-[0.08em] text-dim">{title}</legend>
            <div class="grid gap-2">
              {Object.entries(data[g]).map(([k, v]) => (
                <label class="grid grid-cols-[1fr_96px] items-center gap-2 text-sm">
                  <span class="mono text-mute">{k}</span>
                  <span class="relative"><input type="number" step="0.01" min={0} class="input mono h-9 pr-8 text-right" value={v}
                    onInput={(e) => setData({ ...data, [g]: { ...data[g], [k]: Number((e.target as HTMLInputElement).value) } })} /><span class="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 text-xs text-dim">{unit}</span></span>
                </label>
              ))}
            </div>
          </fieldset>
        ))}
      </div>
      <div class="mt-6 flex items-center gap-4"><button type="button" class="btn btn-primary" onClick={save}>Save pricing</button>{msg && <p class="text-sm text-mute">{msg}</p>}</div>
    </div>
  );
}

function Demo({ token }: { token: string }) {
  const [msg, setMsg] = useState('');
  const run = async (path: string, confirmText?: string) => {
    if (confirmText && !confirm(confirmText)) return;
    try {
      const r = await api<Record<string, string>>(path, { token, method: 'POST' });
      setMsg(path.endsWith('reset') ? 'Demo data reset to the seed catalog.' : `Catalog publish started. Next publish allowed ${new Date(r.nextAllowedAt!).toLocaleTimeString()}.`);
    } catch (e) {
      setMsg(e instanceof ApiError ? e.message : 'Failed');
    }
  };
  return (
    <div class="grid gap-6 md:grid-cols-2">
      <div class="border border-line p-6">
        <p class="display-md text-xl">Publish catalog</p>
        <p class="mt-2 text-sm text-mute">Rebuilds the public site from the database (GitHub Pages, about 2 minutes). Limited to once every 10 minutes.</p>
        <button type="button" class="btn btn-primary mt-5" onClick={() => run('/admin/publish')}>Publish now</button>
      </div>
      <div class="border border-line p-6">
        <p class="display-md text-xl">Reset demo data</p>
        <p class="mt-2 text-sm text-mute">Deletes test orders, quotes and customer accounts, and restores the original catalog and prices.</p>
        <button type="button" class="btn btn-ghost mt-5" onClick={() => run('/admin/reset', 'Reset all demo data? Orders, quotes and customers will be deleted.')}>Reset</button>
      </div>
      {msg && <p class="text-sm text-mute md:col-span-2">{msg}</p>}
    </div>
  );
}

export default function AdminApp() {
  const session = useStore($session);
  const [tab, setTab] = useState<Tab>('overview');
  if (!session || session.user.role === 'customer') return <Login />;
  const tabs: [Tab, string][] = [['overview', 'Overview'], ['orders', 'Orders'], ['products', 'Products'], ['quotes', 'Quotes'], ['pricing', 'Pricing'], ['demo', 'Demo tools']];
  return (
    <div>
      <div class="flex flex-wrap items-center justify-between gap-4 border-b border-line pb-4">
        <nav class="flex flex-wrap gap-1">
          {tabs.map(([t, l]) => (
            <button type="button" onClick={() => setTab(t)} class={`h-9 rounded-[2px] px-3 text-sm font-semibold ${tab === t ? 'bg-ink-3 text-bone' : 'text-mute hover:text-bone'}`}>{l}</button>
          ))}
        </nav>
        <p class="text-sm text-mute">{session.user.email} <button type="button" class="ml-3 underline" onClick={signOut}>Sign out</button></p>
      </div>
      <div class="mt-8">
        {tab === 'overview' && <Overview token={session.token} go={setTab} />}
        {tab === 'orders' && <Orders token={session.token} />}
        {tab === 'products' && <Products token={session.token} />}
        {tab === 'quotes' && <Quotes token={session.token} />}
        {tab === 'pricing' && <Pricing token={session.token} />}
        {tab === 'demo' && <Demo token={session.token} />}
      </div>
    </div>
  );
}
