import "./Spinner.css";
export function Spinner({ label }) {
  return (<span className="spinner-wrap" role="status"><span className="spinner" aria-hidden="true" />{label && <span className="visually-hidden">{label}</span>}</span>);
}
