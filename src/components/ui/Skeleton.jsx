import "./Skeleton.css";
export function Skeleton({ variant = "text", width, height, lines = 3 }) {
  if (variant === "text") {
    return (<div className="skeleton-text" aria-hidden="true">{Array.from({ length: lines }, (_, i) => (<span key={i} className="skeleton-bar" style={{ width: i === lines - 1 ? "62%" : width || "100%" }} />))}</div>);
  }
  return <div className={`skeleton skeleton-${variant}`} style={{ width, height }} aria-hidden="true" />;
}
export function ProductCardSkeleton() {
  return (
    <div className="skeleton-card" aria-hidden="true">
      <div className="skeleton skeleton-image" />
      <span className="skeleton-bar" style={{ width: "82%" }} />
      <span className="skeleton-bar" style={{ width: "54%" }} />
      <span className="skeleton-bar" style={{ width: "38%" }} />
    </div>
  );
}
