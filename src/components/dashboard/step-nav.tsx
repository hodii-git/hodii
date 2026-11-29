import { useEffect, useRef } from "react";
import { ChevronLeft } from "lucide-react";

/**
 * The numbered steps of a form. Every step is a button with the same outline and height, active or not.
 * The row scrolls sideways when it does not fit, and the current step is moved to the start of the row
 * so the person can always see what is still ahead.
 */
export function StepNav({ steps, step, onSelect }: { steps: readonly string[]; step: number; onSelect: (i: number) => void }) {
  const row = useRef<HTMLElement>(null);
  useEffect(() => {
    const nav = row.current;
    const btn = nav?.children[step] as HTMLElement | undefined;
    if (!nav || !btn) return;
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    nav.scrollTo({ left: Math.max(0, btn.offsetLeft - nav.offsetLeft - 4), behavior: calm ? "auto" : "smooth" });
  }, [step]);
  return (
    <nav ref={row} aria-label="Steps" className="step-nav">
      {steps.map((t, i) => (
        <button key={t} type="button" aria-current={step === i ? "step" : undefined} data-done={i < step ? "true" : undefined} onClick={() => onSelect(i)} className="step-pill">
          {i + 1}. {t}
        </button>
      ))}
    </nav>
  );
}

/** "Back to ..." as an outlined button with a chevron. Pass `children` for the label; wrap it in a Link or give it onClick. */
export const backButtonClass = "back-btn";
export function BackChevron() {
  return <ChevronLeft className="size-4" aria-hidden />;
}
