import { useCallback, useRef, useState } from 'react';

/**
 * One request at a time per form or page (C-23). `guard(fn)` returns a handler that ignores
 * calls while another one is still running: a ref blocks the second click before React
 * re-renders, and `busy` drives the button's loading state. A form event passed to an
 * ignored call is still `preventDefault`-ed, so the browser never submits the page.
 */
export function useSubmitGuard() {
  const running = useRef(false);
  const [busy, setBusy] = useState(false);

  const guard = useCallback(
    <A extends unknown[]>(fn: (...args: A) => Promise<unknown> | unknown) =>
      async (...args: A): Promise<void> => {
        const first = args[0] as { preventDefault?: () => void } | undefined;
        if (first && typeof first.preventDefault === 'function') first.preventDefault();
        if (running.current) return;
        running.current = true;
        setBusy(true);
        try {
          await fn(...args);
        } finally {
          running.current = false;
          setBusy(false);
        }
      },
    [],
  );

  return { busy, guard };
}

/**
 * The same, per row (C-23): an action on one item (resolve incident #3) never blocks the
 * same or another action on a different item (#4), but a second click on #3 is ignored.
 * The key comes from the first argument (the item).
 */
export function useRowGuard<K extends string | number = number>() {
  const running = useRef(new Set<K>());
  const [pending, setPending] = useState<ReadonlySet<K>>(new Set());

  const guard = useCallback(
    <A extends [unknown, ...unknown[]]>(keyOf: (first: NoInfer<A>[0]) => K, fn: (...args: A) => Promise<unknown> | unknown) =>
      async (...args: A): Promise<void> => {
        const key = keyOf(args[0]);
        if (running.current.has(key)) return;
        running.current.add(key);
        setPending(new Set(running.current));
        try {
          await fn(...args);
        } finally {
          running.current.delete(key);
          setPending(new Set(running.current));
        }
      },
    [],
  );

  const isBusy = useCallback((key: K) => pending.has(key), [pending]);
  return { guard, isBusy };
}
