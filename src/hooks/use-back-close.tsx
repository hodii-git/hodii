import * as React from "react";

/**
 * Back closes the top-most open popup, menu, sheet or dropdown before it leaves the page.
 * Opening adds a history step; Back removes it and closes the overlay. Several overlays stack:
 * only the one opened last closes on each Back.
 */
const active: string[] = [];
let seq = 0;
let wired = false;
type Mark = { hodiiBack?: string };
const mark = (): Mark | null => (typeof window === "undefined" ? null : (window.history.state as Mark | null));

function wire() {
  if (wired || typeof window === "undefined") return;
  wired = true;
  window.addEventListener("popstate", (e) => {
    const id = (e.state as Mark | null)?.hodiiBack;
    // Landed on a step whose overlay is already gone (it closed some other way): skip over it.
    if (id && !active.includes(id)) window.history.back();
  });
}

const closers = new Map<string, () => void>();

/** Call with the overlay's open state and a function that closes it. */
export function useBackClose(open: boolean, close: () => void) {
  const closeRef = React.useRef(close);
  closeRef.current = close;
  React.useEffect(() => {
    if (!open || typeof window === "undefined") return;
    wire();
    const id = `b${++seq}`;
    active.push(id);
    closers.set(id, () => closeRef.current());
    window.history.pushState({ ...(window.history.state ?? {}), hodiiBack: id }, "");
    const onPop = () => {
      // The step we added is gone: Back was pressed. Only the top-most overlay answers.
      if (mark()?.hodiiBack === id) return;
      if (active[active.length - 1] !== id) return;
      active.pop();
      closers.delete(id);
      closeRef.current();
    };
    window.addEventListener("popstate", onPop);
    return () => {
      window.removeEventListener("popstate", onPop);
      const i = active.indexOf(id);
      const stillOurs = i !== -1;
      if (stillOurs) active.splice(i, 1);
      closers.delete(id);
      // Closed some other way while our step is still the current one: take it back out so Back stays normal.
      // Wait a moment first: a link inside the overlay closes it and navigates in the same tap, and the navigation lands just after this cleanup.
      // Only if the page has not moved on do we take our step back out; otherwise the leftover step is skipped when Back reaches it.
      if (stillOurs) setTimeout(() => { if (mark()?.hodiiBack === id && !active.includes(id)) window.history.back(); }, 80);
    };
  }, [open]);
}

/** Wraps a Radix-style Root so it closes on Back, whether it is controlled or not. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function withBackClose<R extends React.ComponentType<any>>(Root: R): R {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const Inner = Root as React.ComponentType<any>;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  function BackRoot(props: any) {
    const [inner, setInner] = React.useState<boolean>(props.defaultOpen ?? false);
    const controlled = props.open !== undefined;
    const open = controlled ? !!props.open : inner;
    const onOpenChange: ((o: boolean) => void) | undefined = props.onOpenChange;
    const set = React.useCallback((o: boolean) => { if (!controlled) setInner(o); onOpenChange?.(o); }, [controlled, onOpenChange]);
    useBackClose(open, () => set(false));
    return <Inner {...props} open={open} onOpenChange={set} />;
  }
  return BackRoot as unknown as R;
}
