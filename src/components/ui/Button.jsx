import "./Button.css";
// Variants: primary (accessible CTA shade, Spec 4.1 v1.1), secondary, ghost.
// States: disabled, loading (aria-busy, spinner, disabled). Sizes: md (44px), lg (52px), sm (36px, desktop pointers only — never below 44px on touch layouts per usage guidance).
export function Button({ variant = "primary", size = "md", loading = false, disabled = false, type = "button", className = "", children, ...rest }) {
  return (
    <button type={type} className={`btn btn-${variant} btn-${size} ${className}`.trim()} disabled={disabled || loading} aria-busy={loading || undefined} {...rest}>
      {loading && <span className="btn-spinner" aria-hidden="true" />}
      <span className={loading ? "btn-label-loading" : undefined}>{children}</span>
    </button>
  );
}
