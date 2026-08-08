/**
 * ProductTour — lightweight, dependency-free guided tour.
 *
 * Highlights target elements via a spotlight overlay and renders a popover
 * with step content. Persists completion in localStorage per tour id.
 *
 * Usage:
 *   const tour = useProductTour("crm-v1", CRM_TOUR_STEPS);
 *   <ProductTour controller={tour} />
 *   <button onClick={tour.start}>Start tour</button>
 */
import React from "react";

export interface TourStep {
  /** CSS selector for the target. If missing, step is shown centered. */
  selector?: string;
  title: string;
  body: string;
  /** Optional route to navigate to before showing the step. */
  route?: string;
  placement?: "top" | "bottom" | "left" | "right" | "center";
}

export interface TourController {
  open: boolean;
  index: number;
  steps: TourStep[];
  start: () => void;
  stop: () => void;
  next: () => void;
  prev: () => void;
  goTo: (i: number) => void;
}

const STORAGE_PREFIX = "op.tour.completed.";

export function useProductTour(
  tourId: string,
  steps: TourStep[],
  options: { autoStart?: boolean } = {},
): TourController {
  const [open, setOpen] = React.useState(false);
  const [index, setIndex] = React.useState(0);

  React.useEffect(() => {
    if (!options.autoStart) return;
    try {
      if (!localStorage.getItem(STORAGE_PREFIX + tourId)) {
        setIndex(0);
        setOpen(true);
      }
    } catch { /* ignore */ }
  }, [tourId, options.autoStart]);

  const stop = React.useCallback(() => {
    setOpen(false);
    try { localStorage.setItem(STORAGE_PREFIX + tourId, "1"); } catch { /* ignore */ }
  }, [tourId]);

  const next = React.useCallback(() => {
    setIndex((i) => {
      if (i >= steps.length - 1) { stop(); return i; }
      return i + 1;
    });
  }, [steps.length, stop]);

  const prev = React.useCallback(() => setIndex((i) => Math.max(0, i - 1)), []);
  const start = React.useCallback(() => { setIndex(0); setOpen(true); }, []);
  const goTo = React.useCallback((i: number) => setIndex(Math.max(0, Math.min(steps.length - 1, i))), [steps.length]);

  return { open, index, steps, start, stop, next, prev, goTo };
}

export function resetTour(tourId: string) {
  try { localStorage.removeItem(STORAGE_PREFIX + tourId); } catch { /* ignore */ }
}

const PAD = 8;

function useRect(selector: string | undefined, deps: unknown[]) {
  const [rect, setRect] = React.useState<DOMRect | null>(null);
  React.useEffect(() => {
    if (!selector) { setRect(null); return; }
    let raf = 0;
    const measure = () => {
      const el = document.querySelector(selector) as HTMLElement | null;
      if (el) {
        el.scrollIntoView({ block: "center", behavior: "smooth" });
        setRect(el.getBoundingClientRect());
      } else {
        setRect(null);
      }
    };
    measure();
    const onChange = () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(measure); };
    window.addEventListener("resize", onChange);
    window.addEventListener("scroll", onChange, true);
    const id = window.setInterval(measure, 400); // re-check while step is open
    return () => {
      window.removeEventListener("resize", onChange);
      window.removeEventListener("scroll", onChange, true);
      window.clearInterval(id);
      cancelAnimationFrame(raf);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selector, ...deps]);
  return rect;
}

export function ProductTour({ controller }: { controller: TourController }) {
  const { open, index, steps, next, prev, stop } = controller;
  const step = steps[index];
  const rect = useRect(step?.selector, [index, open]);

  React.useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") stop();
      else if (e.key === "ArrowRight" || e.key === "Enter") next();
      else if (e.key === "ArrowLeft") prev();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, next, prev, stop]);

  if (!open || !step) return null;

  const centered = !rect || step.placement === "center";
  const spotlight = rect ? {
    top: rect.top - PAD,
    left: rect.left - PAD,
    width: rect.width + PAD * 2,
    height: rect.height + PAD * 2,
  } : null;

  // popover placement
  let popStyle: React.CSSProperties = { top: "50%", left: "50%", transform: "translate(-50%, -50%)" };
  if (rect && !centered) {
    const placement = step.placement || "bottom";
    const w = 340;
    if (placement === "bottom") popStyle = { top: rect.bottom + PAD + 8, left: Math.max(16, Math.min(rect.left, window.innerWidth - w - 16)) };
    else if (placement === "top") popStyle = { top: Math.max(16, rect.top - PAD - 220), left: Math.max(16, Math.min(rect.left, window.innerWidth - w - 16)) };
    else if (placement === "right") popStyle = { top: rect.top, left: rect.right + PAD + 8 };
    else if (placement === "left") popStyle = { top: rect.top, left: Math.max(16, rect.left - PAD - w - 8) };
  }

  return (
    <div className="op-tour" role="dialog" aria-modal="true" aria-label={step.title}>
      <style>{`
        .op-tour { position: fixed; inset: 0; z-index: 9998; pointer-events: none; }
        .op-tour__backdrop { position: absolute; inset: 0; background: rgba(8,15,33,.55); pointer-events: auto; animation: opTourFade .2s ease; }
        .op-tour__spotlight {
          position: absolute; border-radius: 10px;
          box-shadow: 0 0 0 9999px rgba(8,15,33,.55), 0 0 0 3px var(--op-color-brand, var(--op-accent));
          transition: top .25s ease, left .25s ease, width .25s ease, height .25s ease;
          pointer-events: none;
        }
        .op-tour__pop {
          position: absolute; width: 340px; max-width: calc(100vw - 32px);
          background: var(--op-color-surface, #fff);
          color: var(--op-color-text, var(--op-text));
          border: 1px solid var(--op-color-border, var(--op-gray-200));
          border-radius: 10px; box-shadow: 0 16px 40px rgba(0,0,0,.18);
          padding: 16px; pointer-events: auto; z-index: 9999;
        }
        .op-tour__title { font-size: 15px; font-weight: 600; margin: 0 0 6px; }
        .op-tour__body { font-size: 13px; line-height: 1.55; color: var(--op-color-text-muted, #54698d); margin: 0 0 14px; }
        .op-tour__meta { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
        .op-tour__dots { display: inline-flex; gap: 4px; }
        .op-tour__dot { width: 6px; height: 6px; border-radius: 50%; background: var(--op-color-border, var(--op-gray-200)); }
        .op-tour__dot.is-active { background: var(--op-color-brand, var(--op-accent)); }
        .op-tour__btns { display: inline-flex; gap: 6px; }
        .op-tour__btn { font: inherit; font-size: 12px; padding: 6px 12px; border-radius: 6px; cursor: pointer; border: 1px solid var(--op-color-border, var(--op-gray-200)); background: var(--op-color-surface, #fff); color: inherit; }
        .op-tour__btn--primary { background: var(--op-color-brand, var(--op-accent)); border-color: var(--op-color-brand, var(--op-accent)); color: #fff; }
        .op-tour__btn--ghost { border: none; background: transparent; color: var(--op-color-text-muted, #54698d); }
        @keyframes opTourFade { from { opacity: 0 } to { opacity: 1 } }
      `}</style>
      <div className="op-tour__backdrop" onClick={stop} />
      {spotlight && <div className="op-tour__spotlight" style={spotlight} />}
      <div className="op-tour__pop" style={popStyle}>
        <h3 className="op-tour__title">{step.title}</h3>
        <p className="op-tour__body">{step.body}</p>
        <div className="op-tour__meta">
          <span className="op-tour__dots" aria-hidden="true">
            {steps.map((_, i) => (
              <span key={i} className={"op-tour__dot" + (i === index ? " is-active" : "")} />
            ))}
          </span>
          <span className="op-tour__btns">
            <button type="button" className="op-tour__btn op-tour__btn--ghost" onClick={stop}>Skip</button>
            {index > 0 && (
              <button type="button" className="op-tour__btn" onClick={prev}>Back</button>
            )}
            <button type="button" className="op-tour__btn op-tour__btn--primary" onClick={next}>
              {index === steps.length - 1 ? "Finish" : "Next"}
            </button>
          </span>
        </div>
      </div>
    </div>
  );
}

export default ProductTour;