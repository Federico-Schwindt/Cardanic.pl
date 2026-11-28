import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/preact';
import type { ShaftIssue } from '@cardanic/shared';
import {
  CardGrid, Disclosure, IssueList, LinkButton, NumberInput, OptionCard, Segmented, SliderField, Toggle,
  type FixContext,
} from '../src/components/configurator/controls.tsx';

afterEach(cleanup);

const issues: ShaftIssue[] = [
  { code: 'length', level: 'error', message: 'The shaft is too short.' },
  { code: 'balance', level: 'warn', message: 'Check the balance.' },
];
const fixContext: FixContext = {
  fixes: (code) => code === 'length' ? [{ label: 'Increase length', patch: { lengthMm: 600 } }] : [],
  delta: () => 25,
  apply: vi.fn(),
};

it('groups segmented radios under a legend and announces why an option is disabled', () => {
  const onChange = vi.fn();
  render(<Segmented label="Bolt count" options={[4, 6, 8]} value={6} onChange={onChange}
    disabled={(count) => count === 8 && 'Requires a larger flange'} />);

  const group = screen.getByRole('group', { name: 'Bolt count' });
  expect(group.tagName).toBe('FIELDSET');
  expect(group.querySelector('legend')?.textContent).toBe('Bolt count');
  const radios = within(group).getAllByRole<HTMLInputElement>('radio');
  expect(radios).toHaveLength(3);
  expect(radios[0].name).toBeTruthy();
  expect(radios.every((radio) => radio.type === 'radio' && radio.name === radios[0].name)).toBe(true);
  expect(within(group).getAllByRole('radio', { checked: true })).toEqual([within(group).getByRole('radio', { name: '6' })]);
  const disabled = within(group).getByRole<HTMLInputElement>('radio', { name: /8.*Requires a larger flange/ });
  expect(disabled.disabled).toBe(true);
  fireEvent.click(within(group).getByRole('radio', { name: '4' }));
  expect(onChange).toHaveBeenCalledExactlyOnceWith(4);
});

it('names option cards by title, scopes radios to their grid and uses checkboxes for extras', () => {
  render(<>
    <CardGrid label="Material">
      <OptionCard title="Steel" selected onClick={vi.fn()} />
      <OptionCard title="Carbon" selected={false} disabled="Requires a longer shaft" onClick={vi.fn()} />
    </CardGrid>
    <CardGrid label="Finish">
      <OptionCard title="Black" selected onClick={vi.fn()} />
      <OptionCard title="Polish" role="checkbox" selected={false} onClick={vi.fn()} />
    </CardGrid>
  </>);

  const material = within(screen.getByRole('group', { name: 'Material' }));
  const steel = material.getByRole<HTMLInputElement>('radio', { name: /steel/i });
  const carbon = material.getByRole<HTMLInputElement>('radio', { name: /carbon/i });
  expect(steel.name).toBeTruthy();
  expect(carbon.name).toBe(steel.name);
  expect(carbon.disabled).toBe(true);
  const reason = within(carbon.labels![0]).getByText('Requires a longer shaft');
  expect(reason.closest('[hidden], .hidden, .sr-only')).toBeNull();

  const finish = within(screen.getByRole('group', { name: 'Finish' }));
  const black = finish.getByRole<HTMLInputElement>('radio', { name: /black/i });
  expect(black.name).toBeTruthy();
  expect(black.name).not.toBe(steel.name);
  expect(finish.getByRole<HTMLInputElement>('checkbox', { name: 'Polish' }).type).toBe('checkbox');
});

it('keeps the disclosure body and its draft mounted across toggles', () => {
  const onToggle = vi.fn();
  const disclosure = (open: boolean) => (
    <Disclosure id="dimensions" title="Dimensions" open={open} onToggle={onToggle}>
      <input aria-label="Length" />
    </Disclosure>
  );
  const { rerender } = render(disclosure(true));
  const button = screen.getByRole('button', { name: 'Dimensions', expanded: true });
  const input = screen.getByRole<HTMLInputElement>('textbox', { name: 'Length' });
  const body = document.getElementById(button.getAttribute('aria-controls')!);
  expect(body?.contains(input)).toBe(true);
  expect(body?.hidden).toBe(false);
  fireEvent.input(input, { target: { value: '0.' } });
  fireEvent.click(button);
  expect(onToggle).toHaveBeenCalledOnce();

  rerender(disclosure(false));
  expect(button.getAttribute('aria-expanded')).toBe('false');
  expect(body?.hidden).toBe(true);
  expect(input.isConnected).toBe(true);
  rerender(disclosure(true));
  expect(screen.getByRole('textbox', { name: 'Length' })).toBe(input);
  expect(input.value).toBe('0.');
});

it.each([false, true])('exposes the switch state %s and requests its inverse', (checked) => {
  const onChange = vi.fn();
  render(<Toggle label="Add coating" checked={checked} onChange={onChange} />);
  const toggle = screen.getByRole('switch', { name: 'Add coating', checked });
  expect(toggle.getAttribute('aria-checked')).toBe(String(checked));
  fireEvent.click(toggle);
  expect(onChange).toHaveBeenCalledExactlyOnceWith(!checked);
});

it('associates an invalid number input with its plain-language range alert on blur', () => {
  render(<NumberInput label="Length" value={500} min={300} max={900} unit="mm" onCommit={vi.fn()} />);
  const input = screen.getByRole('textbox', { name: 'Length' });
  fireEvent.input(input, { target: { value: '950' } });
  fireEvent.blur(input);
  const alert = screen.getByRole('alert');
  expect(input.getAttribute('aria-invalid')).toBe('true');
  expect(document.getElementById(input.getAttribute('aria-describedby')!)).toBe(alert);
  expect(alert.textContent).toBe('Enter 300 to 900 mm');
  expect(alert.textContent).not.toMatch(/[\u2013\u2014]/);
});

it.each([false, true])('labels issue severity and includes the price on the fix button (compact=%s)', (compact) => {
  render(<IssueList issues={issues} ctx={fixContext} compact={compact} />);
  const [error, note] = screen.getAllByRole('listitem');
  expect(within(error).getByText('Fix')).toBeTruthy();
  expect(within(note).getByText('Note')).toBeTruthy();
  expect(within(error).getByRole('button', { name: /Increase length\s*\+\s*€25/ }).textContent).toContain('+€25');
});

it('provides a target at least 44 px high for every button, input and clickable label', () => {
  const { container } = render(
    <Disclosure id="options" title="Options" open onToggle={vi.fn()}>
      <Segmented label="Bolt count" options={[4, 6]} value={4} onChange={vi.fn()} />
      <CardGrid label="Finish">
        <OptionCard title="Black" selected onClick={vi.fn()} />
        <OptionCard title="Polish" role="checkbox" selected={false} onClick={vi.fn()} />
      </CardGrid>
      <SliderField label="Length" min={300} max={900} value={500} onChange={vi.fn()} />
      <Toggle label="Add coating" checked={false} onChange={vi.fn()} />
      <LinkButton onClick={vi.fn()}>Reset</LinkButton>
      <IssueList issues={issues} ctx={fixContext} />
    </Disclosure>,
  );
  for (const control of container.querySelectorAll('button, label, input')) {
    // Visually hidden native radios and checkboxes use their enclosing label as the hit target.
    const target = control.matches('input.sr-only') ? control.closest('label') : control;
    // cfg-range sets height: 44px on the slider input.
    expect(target?.className, control.outerHTML).toMatch(/(?:^|\s)(?:min-h-11|h-11|min-h-14|min-h-\[5\.25rem\]|cfg-range)(?:\s|$)/);
  }
});
