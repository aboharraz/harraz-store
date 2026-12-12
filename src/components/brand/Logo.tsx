import "./Logo.css";

/* HARRAZ STORE identity (palette v6 Dark Tech, 2026-12-10):
   geometric H mark — two white pillars joined by a rising cyan
   diagonal inside a rounded slate tile. Works at 24px and 64px. */
export function LogoMark({ size = 40 }: { size?: number }) {
  return (
    <svg className="logo-mark" width={size} height={size} viewBox="0 0 512 512"
      role="img" aria-label="HARRAZ STORE">
      <rect className="logo-tile" x="32" y="32" width="448" height="448" rx="110" />
      <rect className="logo-pillar" x="150" y="140" width="64" height="232" rx="24" />
      <rect className="logo-pillar" x="298" y="140" width="64" height="232" rx="24" />
      <polygon className="logo-link" points="150,306 362,206 362,264 150,364" />
    </svg>
  );
}

export function Logo({ compact = false }: { compact?: boolean }) {
  return (
    <span className="brand-logo" dir="ltr">
      <LogoMark size={compact ? 30 : 36} />
      <span className="brand-word">HARRAZ<em>STORE</em></span>
    </span>
  );
}
