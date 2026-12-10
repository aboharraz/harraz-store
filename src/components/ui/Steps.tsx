import "./Steps.css";
// Checkout step structure (presentation only): Cart → Details → Confirm.
// `current` is 1-based. Steps after the current one are shown as upcoming;
// there is deliberately no navigation behaviour attached — it communicates
// where the customer is in the purchase flow, nothing more.
export function Steps({ steps, current, ariaLabel }: { steps: string[]; current: number; ariaLabel: string }) {
  return (
    <ol className="steps" aria-label={ariaLabel}>
      {steps.map((label, i) => {
        const n = i + 1;
        const state = n < current ? "done" : n === current ? "current" : "todo";
        return (
          <li key={label} className={`steps-item steps-${state}`} aria-current={state === "current" ? "step" : undefined}>
            <span className="steps-dot" aria-hidden="true">{state === "done" ? "✓" : n}</span>
            <span className="steps-label">{label}</span>
          </li>
        );
      })}
    </ol>
  );
}
