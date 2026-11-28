/**
 * Brings an element into view inside the configurator. Desktop scrolls only the steps panel (the page itself stays
 * put, so the stage and action bar never move); phones scroll the page and keep the element below the sticky header,
 * folded preview and step bar.
 */
export function revealEl(el: Element | null | undefined, where: 'start' | 'center' = 'start') {
  if (!el) return;
  const behavior: ScrollBehavior = window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth';
  const r = el.getBoundingClientRect();
  const body = el.closest('.cfg-body') as HTMLElement | null;
  if (body && window.matchMedia('(min-width: 1024px)').matches) {
    const b = body.getBoundingClientRect();
    const offset = where === 'center' ? Math.max(12, (body.clientHeight - r.height) / 2) : 12;
    body.scrollTo({ top: Math.max(0, body.scrollTop + r.top - b.top - offset), behavior });
    return;
  }
  const top = (window.matchMedia('(min-width: 768px)').matches ? 72 : 64) + 52 + 56 + 12;
  const offset = where === 'center' ? Math.max(top, (window.innerHeight - r.height) / 2) : top;
  window.scrollTo({ top: Math.max(0, window.scrollY + r.top - offset), behavior });
}
