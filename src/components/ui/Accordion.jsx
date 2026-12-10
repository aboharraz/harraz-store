import { useId, useState } from "react";
import "./Accordion.css";
// Button-headed accordion: Enter/Space native, aria-expanded/controls, chevron flips via .flip-rtl in RTL.
export function Accordion({ items, allowMultiple = false }) {
  const baseId = useId().replace(/[^a-zA-Z0-9]/g, "");
  const [open, setOpen] = useState(() => new Set(items[0] ? [items[0].id] : []));
  const toggle = (id) => setOpen((prev) => {
    const next = new Set(allowMultiple ? prev : []);
    if (prev.has(id) && allowMultiple) next.delete(id); else if (prev.has(id)) next.clear(); else next.add(id);
    return next;
  });
  return (
    <div className="accordion">
      {items.map((item) => {
        const isOpen = open.has(item.id);
        return (
          <div key={item.id} className="accordion-item">
            <h3 className="accordion-heading">
              <button type="button" className="accordion-btn" aria-expanded={isOpen} aria-controls={`${baseId}-${item.id}`} id={`${baseId}-btn-${item.id}`} onClick={() => toggle(item.id)}>
                <span>{item.title}</span>
                <span aria-hidden="true" className={`accordion-chevron${isOpen ? " open" : ""}`}>▾</span>
              </button>
            </h3>
            <div id={`${baseId}-${item.id}`} role="region" aria-labelledby={`${baseId}-btn-${item.id}`} hidden={!isOpen} className="accordion-panel">
              {item.content}
            </div>
          </div>
        );
      })}
    </div>
  );
}
