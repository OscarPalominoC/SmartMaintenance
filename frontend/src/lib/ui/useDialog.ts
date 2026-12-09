import { useEffect, useRef } from 'react';

/**
 * Shared dialog behaviour (C-23, WCAG 2.2 AA):
 * - focus moves inside on open (a `data-autofocus` element, else the first field, else the
 *   first control), Tab and Shift+Tab stay inside, and focus returns to the opener on close;
 * - Escape reaches only the topmost dialog: the most recently opened one that has no other
 *   open dialog inside it, so a nested dialog closes before its parent;
 * - the page behind does not scroll while any dialog is open.
 */
interface OpenDialog {
  node: () => HTMLElement | null;
  openedAt: number;
}

const openDialogs = new Set<OpenDialog>();
let openCounter = 0;
let scrollLocks = 0;

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';
const FIELDS = 'input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled])';

const focusables = (root: HTMLElement) => Array.from(root.querySelectorAll<HTMLElement>(FOCUSABLE));

function topmost(): OpenDialog | undefined {
  let top: OpenDialog | undefined;
  for (const dialog of openDialogs) {
    const node = dialog.node();
    if (!node) continue;
    const hasNestedDialog = [...openDialogs].some((other) => {
      const otherNode = other.node();
      return other !== dialog && otherNode !== null && node.contains(otherNode);
    });
    if (hasNestedDialog) continue;
    if (!top || dialog.openedAt > top.openedAt) top = dialog;
  }
  return top;
}

export function useDialog<T extends HTMLElement = HTMLDivElement>(isOpen: boolean, onEscape: () => void) {
  const ref = useRef<T>(null);
  const escapeRef = useRef(onEscape);
  escapeRef.current = onEscape;

  useEffect(() => {
    if (!isOpen) return;
    const opener = document.activeElement as HTMLElement | null;
    const entry: OpenDialog = { node: () => ref.current, openedAt: ++openCounter };
    openDialogs.add(entry);
    if (scrollLocks++ === 0) document.body.style.overflow = 'hidden';

    const root = ref.current;
    if (root && !root.contains(document.activeElement)) {
      const first =
        root.querySelector<HTMLElement>('[data-autofocus]') ?? root.querySelector<HTMLElement>(FIELDS) ?? focusables(root)[0];
      if (first) first.focus();
      else {
        root.tabIndex = -1;
        root.focus();
      }
    }

    const onKeyDown = (event: KeyboardEvent) => {
      if (topmost() !== entry) return;
      const node = ref.current;
      if (event.key === 'Escape') {
        event.preventDefault();
        escapeRef.current();
        return;
      }
      if (event.key !== 'Tab' || !node) return;
      const items = focusables(node);
      if (items.length === 0) {
        event.preventDefault();
        return;
      }
      const first = items[0];
      const last = items[items.length - 1];
      const active = document.activeElement;
      if (event.shiftKey && (active === first || !node.contains(active))) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && (active === last || !node.contains(active))) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener('keydown', onKeyDown);

    return () => {
      document.removeEventListener('keydown', onKeyDown);
      openDialogs.delete(entry);
      if (--scrollLocks === 0) document.body.style.overflow = '';
      if (opener && opener.isConnected && typeof opener.focus === 'function') opener.focus();
    };
  }, [isOpen]);

  return ref;
}
