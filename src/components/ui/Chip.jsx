import "./Chip.css";
// Selectable filter-style chip. aria-pressed conveys state; removable variant renders a real button for removal.
export function Chip({ selected = false, onClick, onRemove, removeLabel, children }) {
  return (
    <span className={`chip${selected ? " chip-selected" : ""}`}>
      <button type="button" className="chip-main" aria-pressed={selected} onClick={onClick}>{children}</button>
      {onRemove && (<button type="button" className="chip-remove" onClick={onRemove} aria-label={removeLabel}>×</button>)}
    </span>
  );
}
