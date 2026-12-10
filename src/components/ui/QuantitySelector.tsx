import type * as React from "react";
import "./QuantitySelector.css";
// Pure UI control: caller owns value/limits. max is a hard cap (stock cap is enforced by callers in later phases).
interface QuantitySelectorProps { value: number; onChange: (value: number) => void; min?: number; max?: number; disabled?: boolean; label: string; decreaseLabel: string; increaseLabel: string; hint?: string }
export function QuantitySelector({ value, onChange, min = 1, max = Infinity, disabled = false, label, decreaseLabel, increaseLabel, hint }: QuantitySelectorProps) {
  const dec = () => onChange(Math.max(min, value - 1));
  const inc = () => onChange(Math.min(max, value + 1));
  const onInput = (e: React.ChangeEvent<HTMLInputElement>) => {
    const n = parseInt(e.target.value, 10);
    if (Number.isNaN(n)) return;
    onChange(Math.min(max, Math.max(min, n)));
  };
  return (
    <div className="qty">
      <div className="qty-controls" role="group" aria-label={label}>
        <button type="button" className="qty-btn" onClick={dec} disabled={disabled || value <= min} aria-label={decreaseLabel}>−</button>
        <input className="qty-input ltr-isolate" type="number" inputMode="numeric" value={value} onChange={onInput} disabled={disabled} min={min} max={max === Infinity ? undefined : max} aria-label={label} />
        <button type="button" className="qty-btn" onClick={inc} disabled={disabled || value >= max} aria-label={increaseLabel}>+</button>
      </div>
      {hint && <p className="qty-hint">{hint}</p>}
    </div>
  );
}
