import { Link } from "react-router-dom";
import "./Breadcrumb.css";
export function Breadcrumb({ items, ariaLabel }) {
  return (
    <nav aria-label={ariaLabel} className="breadcrumb">
      <ol>
        {items.map((item, i) => {
          const last = i === items.length - 1;
          return (
            <li key={`${item.label}-${i}`} className="breadcrumb-item">
              {last || !item.to ? (<span aria-current={last ? "page" : undefined}>{item.label}</span>) : (<Link to={item.to}>{item.label}</Link>)}
              {!last && <span aria-hidden="true" className="breadcrumb-sep flip-rtl">›</span>}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
