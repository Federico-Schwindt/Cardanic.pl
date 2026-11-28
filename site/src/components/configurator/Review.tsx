import type { ComponentChildren } from 'preact';
import { useState } from 'preact/hooks';
import { LABELS, fittingLabel, type NormalizedShaft, type PriceResult, type ShaftConfig, type ShaftIssue } from '@cardanic/shared';
import { Money } from '../cart/Money.tsx';
import { Icon } from '../ui/Icon.tsx';
import { IssueList, type QuickFix } from './controls.tsx';
import { api, ApiError } from '../../lib/api.ts';

type Row = [string, ComponentChildren];

function SpecGroup({ title, rows, onEdit }: { title: string; rows: Row[]; onEdit: () => void }) {
  return (
    <div class="border-t border-line py-4 first:border-t-0 first:pt-0">
      <div class="mb-2.5 flex items-center justify-between gap-3">
        <h4 class="hud-label">{title}</h4>
        <button type="button" onClick={onEdit} class="inline-flex items-center gap-1.5 text-[0.76rem] text-mute transition-colors hover:text-signal">
          <Icon name="pencil" size={14} /> Edit
        </button>
      </div>
      <dl class="grid gap-1.5 text-[0.84rem]">
        {rows.map(([k, v]) => (
          <div class="grid grid-cols-[minmax(7rem,0.8fr)_1.2fr] gap-3">
            <dt class="text-dim">{k}</dt>
            <dd class="text-bone">{v}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

const fmt = (v: number) => Math.round(v).toLocaleString('en');

export function ReviewStep({
  cfg,
  n,
  price,
  issues,
  fixes,
  goTo,
  set,
  onAdd,
  added,
  onShare,
  shared,
  lead,
}: {
  cfg: ShaftConfig;
  n: NormalizedShaft;
  price: PriceResult;
  issues: ShaftIssue[];
  fixes: (code: string) => QuickFix | undefined;
  goTo: (step: number) => void;
  set: (p: Partial<ShaftConfig>) => void;
  onAdd: () => void;
  added: boolean;
  onShare: () => void;
  shared: boolean;
  lead: { min: number; max: number };
}) {
  const errors = issues.filter((i) => i.level === 'error');
  const [quoteOpen, setQuoteOpen] = useState(false);
  const [quote, setQuote] = useState({ name: '', email: '', phone: '', message: '' });
  const [quoteState, setQuoteState] = useState<'idle' | 'sending' | 'sent' | string>('idle');
  const multi = n.construction !== 'one_piece';

  const sendQuote = async (e: Event) => {
    e.preventDefault();
    setQuoteState('sending');
    try {
      await api('/quotes', {
        body: { ...quote, phone: quote.phone || undefined, vehicle: (cfg.vehicle || '').slice(0, 160) || undefined, spec: cfg },
      });
      setQuoteState('sent');
    } catch (err) {
      setQuoteState(err instanceof ApiError ? err.message : 'Could not send. Try WhatsApp instead.');
    }
  };

  const supports = n.construction === 'three_piece' ? `${LABELS.support[n.centerSupport ?? 'cardanic_pu']} + ${LABELS.support[n.centerSupport2 ?? n.centerSupport ?? 'cardanic_pu']}` : LABELS.support[n.centerSupport ?? 'cardanic_pu'];

  return (
    <div class="grid gap-8">
      <div class="rounded-[2px] border border-line bg-ink-2 p-4 md:p-5">
        <SpecGroup
          title="Vehicle"
          onEdit={() => goTo(0)}
          rows={[
            ['Vehicle', cfg.vehicle || <span class="text-dim">Not specified</span>],
            ['OE number', cfg.oe ? <span class="mono">{cfg.oe}</span> : <span class="text-dim">Not specified</span>],
            ['Position', LABELS.position[n.position]],
            ['Use', LABELS.useCase[n.useCase]],
            ['Targets', `${fmt(n.powerHp)} HP${n.torqueNm ? `, ${fmt(n.torqueNm)} Nm` : ''}, ${fmt(n.maxRpm)} rpm (ratio ${n.topGearRatio.toFixed(2)})`],
          ]}
        />
        <SpecGroup
          title="Layout"
          onEdit={() => goTo(1)}
          rows={[
            ['Construction', LABELS.construction[n.construction]],
            ['Overall length', <span class="mono">{n.lengthMm} mm</span>],
            ...(multi ? ([['Sections', <span class="mono">{n.sectionsMm.map((s) => Math.round(s)).join(' + ')} mm</span>]] as Row[]) : []),
          ]}
        />
        <SpecGroup
          title="Tube"
          onEdit={() => goTo(2)}
          rows={[
            ['Material', LABELS.material[n.material]],
            ['Size', <span class="mono">Ø{n.odMm}{n.material === 'carbon' ? ' (layup by engineering)' : ` × ${n.wallMm} mm`}</span>],
          ]}
        />
        <SpecGroup
          title="Joints & ends"
          onEdit={() => goTo(3)}
          rows={[
            ['Front', `${LABELS.joint[n.frontJoint]}, ${fittingLabel(n.frontEnd, n.frontFitting)}`],
            ...(multi ? ([['Center', `${n.construction === 'three_piece' ? '2 × ' : ''}${LABELS.joint[n.centerJoint]}`]] as Row[]) : []),
            ['Rear', `${LABELS.joint[n.rearJoint]}, ${fittingLabel(n.rearEnd, n.rearFitting)}`],
          ]}
        />
        <SpecGroup
          title="Support & slip"
          onEdit={() => goTo(4)}
          rows={[
            ...(multi ? ([['Center support', supports]] as Row[]) : []),
            ['Slip', n.slip === 'none' ? 'None' : `${LABELS.slip[n.slip]}, ${n.slipTravelMm} mm travel`],
          ]}
        />
        <SpecGroup
          title="Finish & balancing"
          onEdit={() => goTo(5)}
          rows={[
            ['Finish', `${LABELS.finish[n.finish]}${n.accentSupports && multi ? ', orange support accent' : ''}`],
            ['Balancing', LABELS.balancing[n.balancing]],
          ]}
        />
        <SpecGroup title="Extras" onEdit={() => goTo(6)} rows={[['Added', n.extras.length ? n.extras.map((x) => LABELS.extra[x]).join(', ') : <span class="text-dim">None</span>]]} />
      </div>

      <div class="field">
        <label for="cfg-notes">Notes for engineering</label>
        <textarea id="cfg-notes" class="input" maxLength={1000} placeholder="Gearbox and diff type, current power, anything unusual about the install..." value={cfg.notes ?? ''} onInput={(e) => set({ notes: (e.target as HTMLTextAreaElement).value || undefined })} />
      </div>

      <IssueList issues={issues} fixes={fixes} />

      <div class="rounded-[2px] border border-line p-4 md:p-5">
        <ul class="grid gap-2 text-[0.84rem]">
          {price.lines.map((l) => (
            <li class="flex justify-between gap-6">
              <span class="text-mute">{l.label}</span>
              <span class={`mono shrink-0 ${l.eur < 0 ? 'text-ok' : ''}`}>{l.eur === 0 ? <span class="text-dim">included</span> : <Money eur={l.eur} />}</span>
            </li>
          ))}
        </ul>
        <div class="mt-4 flex items-end justify-between gap-4 border-t border-line pt-4">
          <div>
            <p class="text-sm text-mute">Total</p>
            <p class="mono mt-1 flex items-center gap-1.5 text-[0.72rem] text-dim">
              <Icon name="clock" size={14} /> {lead.min} to {lead.max} working days
            </p>
          </div>
          <span class="text-3xl font-semibold">
            <Money eur={price.totalEur} />
          </span>
        </div>
        <p class="mt-2 text-xs text-dim">Estimate. Our engineers verify every custom spec before production; nothing is charged twice if the spec changes.</p>
        <div class="mt-5 flex flex-wrap gap-3">
          <button type="button" class="btn btn-primary" disabled={errors.length > 0} onClick={onAdd}>
            {added ? (
              <>
                <Icon name="check" size={18} /> Added to cart
              </>
            ) : (
              <>
                <Icon name="bag" size={18} /> Add to cart
              </>
            )}
          </button>
          <button type="button" class="btn btn-ghost" aria-expanded={quoteOpen} onClick={() => setQuoteOpen(!quoteOpen)}>
            <Icon name="envelope" size={18} /> Request a quote
          </button>
          <button type="button" class="btn btn-ghost" onClick={onShare}>
            <Icon name={shared ? 'check' : 'share'} size={18} /> {shared ? 'Link copied' : 'Share link'}
          </button>
        </div>
        {errors.length > 0 && <p class="mt-3 text-[0.8rem] text-err">Fix the marked items to add this shaft to the cart, or send it as a quote request.</p>}
      </div>

      {quoteOpen && (
        <form class="grid gap-4 rounded-[2px] border border-line p-4 md:p-5" onSubmit={sendQuote}>
          {quoteState === 'sent' ? (
            <p class="text-ok">Thanks. Your spec was sent; we reply by email within one working day.</p>
          ) : (
            <>
              <div class="grid gap-4 sm:grid-cols-2">
                <div class="field">
                  <label for="q-name">Name</label>
                  <input id="q-name" class="input" required minLength={2} value={quote.name} onInput={(e) => setQuote((p) => ({ ...p, name: (e.target as HTMLInputElement).value }))} />
                </div>
                <div class="field">
                  <label for="q-email">Email</label>
                  <input id="q-email" type="email" class="input" required value={quote.email} onInput={(e) => setQuote((p) => ({ ...p, email: (e.target as HTMLInputElement).value }))} />
                </div>
              </div>
              <div class="field">
                <label for="q-phone">Phone (optional)</label>
                <input id="q-phone" type="tel" class="input" value={quote.phone} onInput={(e) => setQuote((p) => ({ ...p, phone: (e.target as HTMLInputElement).value }))} />
              </div>
              <div class="field">
                <label for="q-msg">Message</label>
                <textarea id="q-msg" class="input" required minLength={5} placeholder="What should we know about the car and how it is used?" value={quote.message} onInput={(e) => setQuote((p) => ({ ...p, message: (e.target as HTMLTextAreaElement).value }))} />
              </div>
              <p class="text-xs text-dim">The full configuration is attached. Concept demo: requests are stored for the demo only, no real personal data needed.</p>
              {quoteState !== 'idle' && quoteState !== 'sending' && <p class="field-error">{quoteState}</p>}
              <button type="submit" class="btn btn-primary justify-self-start" disabled={quoteState === 'sending'}>
                {quoteState === 'sending' ? 'Sending...' : 'Send spec'}
              </button>
            </>
          )}
        </form>
      )}
    </div>
  );
}
