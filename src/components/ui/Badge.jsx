import "./Badge.css";
// tone: neutral (default, dark), soft (primary-soft bg — selected/primary-tied only), success, warning, error (small status text on white).
export function Badge({ tone = "neutral", children }) {
  return <span className={`badge badge-${tone}`}>{children}</span>;
}
