import { formatInt } from '../../lib/format.ts';
import type { ComponentChildren } from 'preact';
import { useState } from 'preact/hooks';
import { LABELS, fittingLabel, type NormalizedShaft, type PriceResult, type ShaftConfig, type ShaftIssue } from '@cardanic/shared';
import { Money } from '../cart/Money.tsx';
import { Icon } from '../ui/Icon.tsx';
import { IssueList, type FixContext } from './controls.tsx';
import { fieldStatus, issueFields, type HardwareSection } from './steps.tsx';
import { api, ApiError } from '../../lib/api.ts';

type Row = [string, ComponentChildren];
const fmt = formatInt;

function SpecGroup({ title, rows, onEdit, status }: { title: string; rows: Row[]; onEdit: () => void; status?: 'error' | 'warn' }) {
  return (
    <div class="border-t border-line py-3 first:border-t-0 first:pt-0">
      <div class="flex items-center justify-between gap-3">
        <h4 class="hud-label flex items-center gap-2">
          {title}
          {status === 'error' && <span class="text-err normal-case tracking-normal">Needs a fix</span>}
        </h4>
        <button type="button" onClick={onEdit} class="inline-flex min-h-11 items-center gap-1.5 px-1 text-[0.8rem] text-mute transition-colors hover:text-signal" aria-label={`Edit ${title.toLowerCase()}`}>
          <Icon name="pencil" size={14} /> Edit
        </button>
      </div>
      <dl class="grid gap-1.5 text-[0.86rem]">
        {rows.map(([k, v]) => (
          <div class="grid grid-cols-[minmax(7rem,0.8fr)_1.2fr] gap-3">
            <dt class="text-mute">{k}</dt>
            <dd class="text-bone">{v}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

export function ReviewStep({
  cfg,
  n,
  price,
  issues,
  fix,
  goEdit,
  set,
  onAdd,
  added,
  onShare,
  shared,
  lead,
  lengthConfirmed,
  onConfirmLength,
  drivePending,
  onChooseDrive,
  quoteOpen,
  setQuoteOpen,
}: {
  cfg: ShaftConfig;
  n: NormalizedShaft;
  price: PriceResult;
  issues: ShaftIssue[];
  fix: FixContext;
  goEdit: (step: number, section?: HardwareSection) => void;
  set: (p: Partial<ShaftConfig>) => void;
  onAdd: () => void;
  added: boolean;
  onShare: () => void;
  shared: boolean;
  lead: { min: number; max: number };
  lengthConfirmed: boolean;
  onConfirmLength: () => void;
  drivePending: boolean;
  onChooseDrive: () => void;
  quoteOpen: boolean;
  setQuoteOpen: (v: boolean) => void;
}) {
  const errors = issues.filter((i) => i.level === 'error');
  const notes = issues.filter((i) => i.level === 'warn');
  const [quote, setQuote] = useState({ name: '', email: '', phone: '', message: '' });
  const [quoteState, setQuoteState] = useState<'idle' | 'sending' | 'sent' | string>('idle');
  const multi = n.construction !== 'one_piece';

  const sendQuote = async (e: Event) => {
    e.preventDefault();
    setQuoteState('sending');
    try {
      await api('/quotes', { body: { ...quote, phone: quote.phone || undefined, vehicle: (cfg.vehicle || '').slice(0, 160) || undefined, spec: cfg } });
      setQuoteState('sent');
    } catch (err) {
      setQuoteState(err instanceof ApiError ? err.message : 'Could not send. Try WhatsApp instead.');
    }
  };

  const supports = n.construction === 'three_piece' ? `${LABELS.support[n.centerSupport ?? 'cardanic_pu']} + ${LABELS.support[n.centerSupport2 ?? n.centerSupport ?? 'cardanic_pu']}` : LABELS.support[n.centerSupport ?? 'cardanic_pu'];
  const missing: { text: string; action: string; run: () => void }[] = [];
  if (!cfg.vehicle && !cfg.oe) missing.push({ text: 'No car or original part number yet. Add one so we can check the factory drawing. Optional.', action: 'Add your car', run: () => goEdit(0) });
  const canOrder = errors.length === 0 && lengthConfirmed && !drivePending;
  const statusOf = (fields: string[]) => (fields.some((f) => fieldStatus(errors, f) === 'error') ? 'error' : undefined);
  const editFor = (code: string) => {
    const f = issueFields(code)[0];
    if (f === 'length' || f === 'construction' || f === 'split') return () => goEdit(1);
    if (f === 'general') return undefined;
    return () => goEdit(2, f as HardwareSection);
  };

  return (
    <div class="grid gap-7">
      <div class="grid gap-4 rounded-[2px] border border-line bg-ink-2 p-4 md:p-5">
        <dl class="grid grid-cols-2 gap-x-5 gap-y-4">
          <div class="col-span-2 grid gap-1">
            <dt class="hud-label">Vehicle</dt>
            <dd class="text-[0.98rem] font-semibold text-bone">{cfg.vehicle || (cfg.oe ? `OE ${cfg.oe}` : <span class="font-normal text-mute">Not set</span>)}</dd>
          </div>
          <div class="grid gap-1">
            <dt class="hud-label">Length</dt>
            <dd class="text-bone">
              <span class="mono">{n.lengthMm} mm</span>, {LABELS.construction[n.construction].toLowerCase()}, {LABELS.position[n.position].toLowerCase()}
            </dd>
          </div>
          <div class="grid gap-1">
            <dt class="hud-label">Lead time</dt>
            <dd class="text-bone">
              {lead.min} to {lead.max} working days
            </dd>
          </div>
          <div class="col-span-2 grid gap-1">
            <dt class="hud-label">Total</dt>
            <dd class="text-[1.9rem] font-semibold leading-none">
              <Money eur={price.totalEur} />
            </dd>
          </div>
        </dl>
        <p class={`flex items-center gap-2 text-[0.86rem] font-semibold ${errors.length ? 'text-err' : canOrder ? 'text-ok' : 'text-warn'}`} role="status">
          <Icon name={canOrder ? 'check' : 'warning'} size={16} />
          {errors.length ? `${errors.length} ${errors.length === 1 ? 'item' : 'items'} to fix before you can order` : canOrder ? 'Ready to add to the cart' : drivePending ? 'Choose the drivetrain to order' : 'Confirm the length to order'}
        </p>
      </div>

      {(errors.length > 0 || notes.length > 0 || missing.length > 0 || !lengthConfirmed || drivePending) && (
        <section class="grid gap-3" aria-labelledby="cfg-open-items">
          <h3 id="cfg-open-items" class="field-label">
            Before you order
          </h3>
          <IssueList issues={errors} ctx={fix} />
          {drivePending && (
            <div class="grid gap-2.5 rounded-[2px] border-l-2 border-warn bg-ink-2 p-3 text-[0.84rem] leading-snug">
              <p>
                <span class="mr-2 text-[0.76rem] font-semibold text-warn">Choose</span>
                Which drivetrain does the car have? The hardware starting point depends on it.
              </p>
              <button type="button" onClick={onChooseDrive} class="inline-flex min-h-11 items-center justify-self-start rounded-[2px] border border-signal/60 px-3 text-[0.8rem] font-semibold hover:bg-signal/10">
                Choose the drivetrain
              </button>
            </div>
          )}
          {!lengthConfirmed && (
            <div class="grid gap-2.5 rounded-[2px] border-l-2 border-warn bg-ink-2 p-3 text-[0.84rem] leading-snug">
              <p>
                <span class="mr-2 text-[0.76rem] font-semibold text-warn">Confirm</span>
                Is <span class="mono font-semibold">{n.lengthMm} mm</span> the length you measured on the car? We build to this figure.
              </p>
              <span class="flex flex-wrap gap-2">
                <button type="button" data-confirm onClick={onConfirmLength} class="inline-flex min-h-11 items-center gap-2 rounded-[2px] border border-signal/60 px-3 text-[0.8rem] font-semibold hover:bg-signal/10">
                  <Icon name="check" size={15} /> Yes, {n.lengthMm} mm is right
                </button>
                <button type="button" onClick={() => goEdit(1)} class="inline-flex min-h-11 items-center rounded-[2px] border border-line-strong px-3 text-[0.8rem] font-semibold hover:border-bone/60">
                  Change length
                </button>
              </span>
            </div>
          )}
          <IssueList issues={notes} ctx={fix} />
          {missing.length > 0 && (
            <ul class="grid gap-2">
              {missing.map((m) => (
                <li class="flex items-start gap-3 rounded-[2px] border-l-2 border-line-strong bg-ink-2 p-3 text-[0.84rem] leading-snug">
                  <span class="mt-px text-mute">
                    <Icon name="info" size={16} />
                  </span>
                  <span class="grid flex-1 gap-2">
                    <span>{m.text}</span>
                    <button type="button" onClick={m.run} class="inline-flex min-h-11 items-center justify-self-start rounded-[2px] border border-line-strong px-3 text-[0.8rem] font-semibold hover:border-bone/60">
                      {m.action}
                    </button>
                  </span>
                </li>
              ))}
            </ul>
          )}
          {[...errors, ...notes].some((i) => editFor(i.code)) && <p class="text-[0.78rem] text-dim">Each item also shows next to its field in the step it belongs to.</p>}
        </section>
      )}

      <details class="cfg-details rounded-[2px] border border-line bg-ink-2 [&[open]_.cfg-caret]:rotate-180" open={errors.length > 0 ? true : undefined}>
        <summary class="flex min-h-12 cursor-pointer list-none items-center justify-between gap-3 px-4 text-[0.9rem] font-semibold">
          Full specification
          <span class="cfg-caret text-mute transition-transform">
            <Icon name="caret-down" size={18} />
          </span>
        </summary>
        <div class="px-4 pb-4">
          <SpecGroup
            title="Vehicle and targets"
            onEdit={() => goEdit(0)}
            rows={[
              ['Vehicle', cfg.vehicle || <span class="text-mute">Not set</span>],
              ['Original part number', cfg.oe ? <span class="mono">{cfg.oe}</span> : <span class="text-mute">Not set</span>],
              ['Shaft', LABELS.position[n.position]],
              ['Use', LABELS.useCase[n.useCase]],
              ['Targets', `${fmt(n.powerHp)} HP${n.torqueNm ? `, ${fmt(n.torqueNm)} Nm` : ''}, ${fmt(n.maxRpm)} rpm`],
            ]}
          />
          <SpecGroup
            title="Measurements"
            onEdit={() => goEdit(1)}
            status={statusOf(['length', 'construction', 'split'])}
            rows={[
              ['Construction', LABELS.construction[n.construction]],
              ['Overall length', <span class="mono">{n.lengthMm} mm</span>],
              ...(multi ? ([['Sections', <span class="mono">{n.sectionsMm.map((s) => Math.round(s)).join(' + ')} mm</span>]] as Row[]) : []),
            ]}
          />
          <SpecGroup
            title="Tube"
            onEdit={() => goEdit(2, 'tube')}
            status={statusOf(['tube'])}
            rows={[
              ['Material', LABELS.material[n.material]],
              ['Size', <span class="mono">Ø{n.odMm}{n.material === 'carbon' ? ' mm, layup by engineering' : ` × ${n.wallMm} mm`}</span>],
            ]}
          />
          <SpecGroup
            title="Joints and ends"
            onEdit={() => goEdit(2, 'joints')}
            status={statusOf(['joints'])}
            rows={[
              ['Front', `${LABELS.joint[n.frontJoint]}, ${fittingLabel(n.frontEnd, n.frontFitting)}`],
              ...(multi ? ([['Center', `${n.construction === 'three_piece' ? '2 × ' : ''}${LABELS.joint[n.centerJoint]}`]] as Row[]) : []),
              ['Rear', `${LABELS.joint[n.rearJoint]}, ${fittingLabel(n.rearEnd, n.rearFitting)}`],
            ]}
          />
          <SpecGroup
            title="Support and slip"
            onEdit={() => goEdit(2, multi ? 'support' : 'slip')}
            status={statusOf(['support', 'slip'])}
            rows={[...(multi ? ([['Center support', supports]] as Row[]) : []), ['Slip', n.slip === 'none' ? 'None' : `${LABELS.slip[n.slip]}, ${n.slipTravelMm} mm travel`]]}
          />
          <SpecGroup
            title="Finish and balancing"
            onEdit={() => goEdit(2, 'finish')}
            status={statusOf(['finish'])}
            rows={[
              ['Finish', `${LABELS.finish[n.finish]}${n.accentSupports && multi ? ', orange support accent' : ''}`],
              ['Balancing', LABELS.balancing[n.balancing]],
              ['Gear ratio', n.topGearRatio.toFixed(2)],
            ]}
          />
          <SpecGroup title="Extras" onEdit={() => goEdit(2, 'extras')} status={statusOf(['extras'])} rows={[['Added', n.extras.length ? n.extras.map((x) => LABELS.extra[x]).join(', ') : <span class="text-mute">None</span>]]} />
        </div>
      </details>

      <details class="cfg-details rounded-[2px] border border-line bg-ink-2 [&[open]_.cfg-caret]:rotate-180">
        <summary class="flex min-h-12 cursor-pointer list-none items-center justify-between gap-3 px-4 text-[0.9rem] font-semibold">
          Price breakdown
          <span class="flex items-center gap-3">
            <span class="mono text-[0.84rem] font-normal text-mute">
              <Money eur={price.totalEur} />
            </span>
            <span class="cfg-caret text-mute transition-transform">
              <Icon name="caret-down" size={18} />
            </span>
          </span>
        </summary>
        <div class="px-4 pb-4">
          <ul class="grid gap-2 text-[0.85rem]">
            {price.lines.map((l) => (
              <li class="flex justify-between gap-6">
                <span class="text-mute">{l.label}</span>
                <span class={`mono shrink-0 ${l.eur < 0 ? 'text-ok' : ''}`}>{l.eur === 0 ? <span class="text-mute">included</span> : <Money eur={l.eur} />}</span>
              </li>
            ))}
          </ul>
          <p class="mt-3 border-t border-line pt-3 text-xs text-mute">Estimate. Our engineers verify every custom spec before production.</p>
        </div>
      </details>

      <div class="field">
        <label for="cfg-notes">Notes for engineering</label>
        <textarea id="cfg-notes" class="input min-h-24 py-2.5" maxLength={1000} placeholder="Gearbox and diff type, current power, anything unusual about the install" value={cfg.notes ?? ''} onInput={(e) => set({ notes: (e.target as HTMLTextAreaElement).value || undefined })} />
      </div>

      <div class="flex flex-wrap gap-3">
        <button type="button" class="btn btn-primary" disabled={!canOrder} onClick={onAdd}>
          <Icon name={added ? 'check' : 'bag'} size={18} /> {added ? 'Added to cart' : 'Add to cart'}
        </button>
        <button type="button" class="btn btn-ghost" aria-expanded={quoteOpen} onClick={() => setQuoteOpen(!quoteOpen)}>
          <Icon name="envelope" size={18} /> Request a quote
        </button>
        <button type="button" class="btn btn-ghost" onClick={onShare}>
          <Icon name={shared ? 'check' : 'share'} size={18} /> {shared ? 'Link copied' : 'Share link'}
        </button>
      </div>
      {!canOrder && (
        <p class={`-mt-4 text-[0.82rem] ${errors.length ? 'text-err' : 'text-warn'}`}>
          {errors.length ? 'Fix the items above to add this shaft to the cart, or send it to us as a quote request.' : 'Confirm the length above to add this shaft to the cart. A quote request works without it.'}
        </p>
      )}

      {quoteOpen && (
        <form id="cfg-quote" class="grid gap-4 rounded-[2px] border border-line p-4 md:p-5" onSubmit={sendQuote}>
          {quoteState === 'sent' ? (
            <p class="text-ok" role="status">
              Quote request saved for this demo. The full configuration is attached.
            </p>
          ) : (
            <>
              <p class="text-[0.86rem] text-mute">Not sure about a measurement? Send what you have. The full configuration is attached, and we tell you what is missing.</p>
              <div class="grid gap-4 sm:grid-cols-2">
                <div class="field">
                  <label for="q-name">Name</label>
                  <input id="q-name" class="input" required minLength={2} autocomplete="name" value={quote.name} onInput={(e) => setQuote((p) => ({ ...p, name: (e.target as HTMLInputElement).value }))} />
                </div>
                <div class="field">
                  <label for="q-email">Email</label>
                  <input id="q-email" type="email" class="input" required autocomplete="email" value={quote.email} onInput={(e) => setQuote((p) => ({ ...p, email: (e.target as HTMLInputElement).value }))} />
                </div>
              </div>
              <div class="field">
                <label for="q-phone">Phone (optional)</label>
                <input id="q-phone" type="tel" class="input" autocomplete="tel" value={quote.phone} onInput={(e) => setQuote((p) => ({ ...p, phone: (e.target as HTMLInputElement).value }))} />
              </div>
              <div class="field">
                <label for="q-msg">Message</label>
                <textarea id="q-msg" class="input min-h-24 py-2.5" required minLength={5} placeholder="What should we know about the car and how it is used?" value={quote.message} onInput={(e) => setQuote((p) => ({ ...p, message: (e.target as HTMLTextAreaElement).value }))} />
              </div>
              <p class="text-xs text-mute">Concept demo: requests are stored for the demo only, no real personal data needed.</p>
              {quoteState !== 'idle' && quoteState !== 'sending' && <p class="field-error">{quoteState}</p>}
              <button type="submit" class="btn btn-primary justify-self-start" disabled={quoteState === 'sending'}>
                {quoteState === 'sending' ? 'Sending' : 'Send spec'}
              </button>
            </>
          )}
        </form>
      )}
    </div>
  );
}
