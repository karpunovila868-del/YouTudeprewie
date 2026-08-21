export default function BackButton({ onClick, label, className = '' }) {
  return (
    <button type="button" className={`back-btn ${className}`.trim()} onClick={onClick}>
      <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
        <path d="M10 3L5 8l5 5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
      {label && <span>{label}</span>}
    </button>
  );
}
