import { useEffect, useState } from 'preact/hooks';

/** False during SSR and the hydration pass, true right after: render browser-only state (localStorage) behind it. */
export function useHydrated() {
  const [h, setH] = useState(false);
  useEffect(() => setH(true), []);
  return h;
}
