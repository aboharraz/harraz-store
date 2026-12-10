import "./Pagination.css";
// Renders prev/next + a window of page numbers. Labels come from props (bilingual via caller).
export function Pagination({ page, totalPages, onChange, labels }) {
  if (totalPages <= 1) return null;
  const windowPages = [];
  const start = Math.max(1, Math.min(page - 2, totalPages - 4));
  for (let p = start; p <= Math.min(totalPages, start + 4); p += 1) windowPages.push(p);
  return (
    <nav className="pagination" aria-label={labels.nav}>
      <button type="button" className="page-btn" disabled={page <= 1} onClick={() => onChange(page - 1)}>
        <span aria-hidden="true" className="flip-rtl">‹</span> {labels.previous}
      </button>
      {windowPages.map((p) => (
        <button key={p} type="button" className={`page-btn page-num${p === page ? " current" : ""}`} aria-current={p === page ? "page" : undefined} aria-label={`${labels.page} ${p}`} onClick={() => onChange(p)}>
          <span className="ltr-isolate">{p}</span>
        </button>
      ))}
      <button type="button" className="page-btn" disabled={page >= totalPages} onClick={() => onChange(page + 1)}>
        {labels.next} <span aria-hidden="true" className="flip-rtl">›</span>
      </button>
    </nav>
  );
}
