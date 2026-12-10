import "./Field.css";
import type { ReactNode } from "react";
// Shared labelled field shell: visible label, hint, and error (aria-describedby + aria-invalid wiring).
interface FieldRenderProps { hintId?: string; errorId?: string; describedBy?: string; invalid: boolean }
interface FieldProps { id: string; label: string; required?: boolean; hint?: string; error?: string; children: (props: FieldRenderProps) => ReactNode }
export function Field({ id, label, required = false, hint, error, children }: FieldProps) {
  const hintId = hint ? `${id}-hint` : undefined;
  const errorId = error ? `${id}-error` : undefined;
  return (
    <div className="field">
      <label className="field-label" htmlFor={id}>{label}{required && <span className="field-required" aria-hidden="true"> *</span>}</label>
      {children({ hintId, errorId, describedBy: [hintId, errorId].filter(Boolean).join(" ") || undefined, invalid: Boolean(error) })}
      {hint && !error && <p className="field-hint" id={hintId}>{hint}</p>}
      {error && <p className="field-error" id={errorId} role="alert">{error}</p>}
    </div>
  );
}
