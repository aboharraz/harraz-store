import type * as React from "react";
import { useEffect, useId, useRef, useState } from "react";
import { Search, X } from "lucide-react";
import "./SearchBar.css";
// Presentational search bar with suggestion list (Spec 3.2). Search logic,
// ranking, synonyms and typo tolerance are Phase 1d — this component only
// renders suggestions supplied by its caller and handles keyboard interaction:
// ArrowUp/Down to move, Enter to choose, Escape to close (WAI-ARIA combobox).
export interface SearchSuggestion { id: string; label: string; hint?: string; value: string }
interface SearchBarProps { value: string; onChange: (value: string) => void; onSubmit: (value?: string) => void; suggestions?: SearchSuggestion[]; placeholder?: string; searchLabel: string; suggestionsLabel: string }
export function SearchBar({ value, onChange, onSubmit, suggestions = [], placeholder, searchLabel, suggestionsLabel }: SearchBarProps) {
  const [open, setOpen] = useState(false);
  const [highlight, setHighlight] = useState(-1);
  const listId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  useEffect(() => { setHighlight(-1); }, [suggestions]);
  const choose = (item?: SearchSuggestion) => { onSubmit(item?.value ?? value); setOpen(false); };
  const onKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "ArrowDown") { e.preventDefault(); setOpen(true); setHighlight((h) => Math.min(h + 1, suggestions.length - 1)); }
    else if (e.key === "ArrowUp") { e.preventDefault(); setHighlight((h) => Math.max(h - 1, -1)); }
    else if (e.key === "Enter") { e.preventDefault(); choose(highlight >= 0 ? suggestions[highlight] : undefined); }
    else if (e.key === "Escape") { setOpen(false); }
  };
  return (
    <div className="searchbar">
      <div className="searchbar-row">
        <label className="visually-hidden" htmlFor={`${listId}-input`}>{searchLabel}</label>
        <Search className="searchbar-icon" size={19} aria-hidden="true" />
        <input ref={inputRef} id={`${listId}-input`} type="search" role="combobox" aria-expanded={open && suggestions.length > 0} aria-controls={`${listId}-list`} aria-activedescendant={highlight >= 0 ? `${listId}-opt-${highlight}` : undefined} autoComplete="off"
          value={value} placeholder={placeholder}
          onChange={(e) => { onChange(e.target.value); setOpen(true); }}
          onFocus={() => setOpen(true)} onBlur={() => window.setTimeout(() => setOpen(false), 120)} onKeyDown={onKeyDown} />
        {value && (
          <button type="button" className="searchbar-clear" aria-label={searchLabel}
            onClick={() => { onChange(""); inputRef.current?.focus(); }}>
            <X size={16} aria-hidden="true" />
          </button>
        )}
      </div>
      {open && suggestions.length > 0 && (
        <ul className="searchbar-list" role="listbox" id={`${listId}-list`} aria-label={suggestionsLabel}>
          {suggestions.map((s, i) => (
            <li key={s.id} id={`${listId}-opt-${i}`} role="option" aria-selected={i === highlight}
              className={`searchbar-option${i === highlight ? " highlighted" : ""}`}
              onMouseDown={(e) => { e.preventDefault(); choose(s); }} onMouseEnter={() => setHighlight(i)}>
              <span className="searchbar-option-label">{s.label}</span>
              {s.hint && <span className="searchbar-option-hint">{s.hint}</span>}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
