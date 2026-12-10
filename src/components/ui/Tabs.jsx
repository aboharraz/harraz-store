import { useId, useRef, useState } from "react";
import "./Tabs.css";
// WAI-ARIA tabs pattern: arrow keys move between tabs (direction-aware via dir), Home/End supported, activation on focus.
export function Tabs({ tabs, defaultIndex = 0, ariaLabel }) {
  const [active, setActive] = useState(defaultIndex);
  const baseId = useId().replace(/[^a-zA-Z0-9]/g, "");
  const tabRefs = useRef([]);
  const rtl = typeof document !== "undefined" && document.documentElement.dir === "rtl";
  const onKeyDown = (e) => {
    let next = null;
    const forward = rtl ? "ArrowLeft" : "ArrowRight";
    const backward = rtl ? "ArrowRight" : "ArrowLeft";
    if (e.key === forward) next = (active + 1) % tabs.length;
    else if (e.key === backward) next = (active - 1 + tabs.length) % tabs.length;
    else if (e.key === "Home") next = 0;
    else if (e.key === "End") next = tabs.length - 1;
    if (next !== null) { e.preventDefault(); setActive(next); tabRefs.current[next]?.focus(); }
  };
  return (
    <div className="tabs">
      <div role="tablist" aria-label={ariaLabel} className="tab-list" onKeyDown={onKeyDown}>
        {tabs.map((tab, i) => (
          <button key={tab.id} role="tab" id={`${baseId}-tab-${tab.id}`} aria-selected={i === active} aria-controls={`${baseId}-panel-${tab.id}`} tabIndex={i === active ? 0 : -1} ref={(el) => { tabRefs.current[i] = el; }} className={`tab${i === active ? " tab-active" : ""}`} onClick={() => setActive(i)}>
            {tab.label}
          </button>
        ))}
      </div>
      {tabs.map((tab, i) => (
        <div key={tab.id} role="tabpanel" id={`${baseId}-panel-${tab.id}`} aria-labelledby={`${baseId}-tab-${tab.id}`} hidden={i !== active} className="tab-panel">
          {i === active && tab.content}
        </div>
      ))}
    </div>
  );
}
