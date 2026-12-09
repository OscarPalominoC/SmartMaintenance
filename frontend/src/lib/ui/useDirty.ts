import { useEffect, useRef, useState } from 'react';

/**
 * Whether a form changed since it was opened (C-23): the value is captured each time
 * `active` becomes true and compared by content afterwards.
 */
export function useDirty<T>(value: T, active: boolean): boolean {
  const snapshot = useRef<string | null>(null);
  const [, rerender] = useState(0);

  useEffect(() => {
    snapshot.current = active ? JSON.stringify(value) : null;
    rerender((n) => n + 1);
    // Only the moment the form opens matters, not later edits.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active]);

  return active && snapshot.current !== null && snapshot.current !== JSON.stringify(value);
}
