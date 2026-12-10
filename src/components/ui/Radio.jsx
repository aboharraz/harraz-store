import "./Choice.css";
export function Radio({ id, label, description, ...rest }) {
  return (
    <label className="choice" htmlFor={id}>
      <input id={id} type="radio" className="choice-input" {...rest} />
      <span className="choice-text">{label}{description && <span className="choice-desc">{description}</span>}</span>
    </label>
  );
}
