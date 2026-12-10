import { useId } from "react";
import { useOverlay } from "../../hooks/useOverlay.js";
import "./Overlay.css";
export function BottomSheet({ open, onClose, title, closeLabel, children }) {
  const panelRef = useOverlay(open, onClose);
  const titleId = useId();
  if (!open) return null;
  return (
    <div className="overlay-backdrop sheet-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div ref={panelRef} className="sheet-panel" role="dialog" aria-modal="true" aria-labelledby={titleId} tabIndex={-1}>
        <div className="sheet-handle" aria-hidden="true" />
        <div className="modal-header">
          <h2 id={titleId}>{title}</h2>
          <button type="button" className="overlay-close" onClick={onClose} aria-label={closeLabel}>×</button>
        </div>
        {children}
      </div>
    </div>
  );
}
