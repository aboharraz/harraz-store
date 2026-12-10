import { Button } from "./Button.jsx";
import "./States.css";
// Universal state standard (Spec 10.4): Empty / Error / Success shared components.
interface StateProps { title: string; body?: string; actionLabel?: string; onAction?: () => void; retryLabel?: string; onRetry?: () => void }
export function EmptyState({ title, body, actionLabel, onAction }: StateProps) {
  return (
    <div className="state state-empty">
      <span className="state-icon" aria-hidden="true">◎</span>
      <h3>{title}</h3>
      {body && <p className="text-muted">{body}</p>}
      {actionLabel && <Button variant="primary" onClick={onAction}>{actionLabel}</Button>}
    </div>
  );
}
export function ErrorState({ title, body, retryLabel, onRetry }: StateProps) {
  return (
    <div className="state state-error" role="alert">
      <span className="state-icon" aria-hidden="true">!</span>
      <h3>{title}</h3>
      {body && <p className="text-muted">{body}</p>}
      {retryLabel && <Button variant="secondary" onClick={onRetry}>{retryLabel}</Button>}
    </div>
  );
}
export function SuccessState({ title, body, actionLabel, onAction }: StateProps) {
  return (
    <div className="state state-success" role="status">
      <span className="state-icon" aria-hidden="true">✓</span>
      <h3>{title}</h3>
      {body && <p className="text-muted">{body}</p>}
      {actionLabel && <Button variant="primary" onClick={onAction}>{actionLabel}</Button>}
    </div>
  );
}
