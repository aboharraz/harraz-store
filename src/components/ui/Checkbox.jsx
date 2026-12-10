import "./Choice.css";
// Consent-safe: checked state is fully controlled by the caller; never pre-ticked by this component.
export function Checkbox({ id, label, description, error, ...rest }) {
  return (
    <div className="choice-wrap">
      <label className="choice" htmlFor={id}>
        <input id={id} type="checkbox" className="choice-input" aria-invalid={error ? true : undefined} {...rest} />
        <span className="choice-text">{label}{description && <span className="choice-desc">{description}</span>}</span>
      </label>
      {error && <p className="field-error" role="alert">{error}</p>}
    </div>
  );
}
