import { atom, type WritableAtom } from 'nanostores';

/** A nanostores atom mirrored to localStorage (and kept in sync across tabs). SSR-safe. */
export function persistentAtom<T>(key: string, initial: T): WritableAtom<T> {
  const store = atom<T>(initial);
  if (typeof window === 'undefined') return store;
  try {
    const raw = localStorage.getItem(key);
    if (raw) store.set(JSON.parse(raw) as T);
  } catch {
    /* corrupt or blocked storage: keep initial */
  }
  store.listen((value) => {
    window.dispatchEvent(new CustomEvent('cdn-store', { detail: { key, value } }));
    try {
      if (value === null || value === undefined) localStorage.removeItem(key);
      else localStorage.setItem(key, JSON.stringify(value));
    } catch {
      /* quota / private mode */
    }
  });
  window.addEventListener('storage', (e) => {
    if (e.key !== key) return;
    try {
      store.set(e.newValue ? (JSON.parse(e.newValue) as T) : initial);
    } catch {
      store.set(initial);
    }
  });
  return store;
}
