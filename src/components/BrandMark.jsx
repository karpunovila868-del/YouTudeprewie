// Glossy orb-and-ring mark, tinted in the app's own gold → lavender → teal
// gradient (inspired by a chrome sphere-with-swoosh reference the user
// shared) instead of literal chrome, sitting on the dark app tile with the
// KX monogram embossed low on the sphere so it still reads as a
// logo/abbreviation at a glance.
export default function BrandMark({ size = 42 }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 42 42"
      className="brand-mark-svg"
      role="img"
      aria-label="Kadrix"
    >
      <defs>
        <radialGradient id="brandMarkSphere" cx="35%" cy="28%" r="75%">
          <stop offset="0%" stopColor="#fff6e6" />
          <stop offset="32%" stopColor="var(--accent-gold)" />
          <stop offset="64%" stopColor="var(--accent-lavender)" />
          <stop offset="88%" stopColor="var(--accent-teal)" />
          <stop offset="100%" stopColor="var(--accent-ink)" />
        </radialGradient>
        <linearGradient id="brandMarkRingBack" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stopColor="var(--accent-teal)" stopOpacity="0" />
          <stop offset="50%" stopColor="var(--accent-teal)" stopOpacity="0.55" />
          <stop offset="100%" stopColor="var(--accent-lavender)" stopOpacity="0" />
        </linearGradient>
        <linearGradient id="brandMarkRingFront" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stopColor="var(--accent-gold)" stopOpacity="0" />
          <stop offset="45%" stopColor="#fff6e6" stopOpacity="0.95" />
          <stop offset="100%" stopColor="var(--accent-teal)" stopOpacity="0" />
        </linearGradient>
        <radialGradient id="brandMarkTileBg" cx="30%" cy="20%" r="90%">
          <stop offset="0%" stopColor="#1c1626" />
          <stop offset="100%" stopColor="#0c0a14" />
        </radialGradient>
      </defs>

      <rect x="1" y="1" width="40" height="40" rx="13" fill="url(#brandMarkTileBg)" />

      {/* ring, back half — sits behind the sphere */}
      <path
        d="M8 16.5 C 14 8.5, 28 8.5, 34 16.5"
        fill="none"
        stroke="url(#brandMarkRingBack)"
        strokeWidth="3"
        strokeLinecap="round"
        opacity="0.85"
      />

      <circle cx="21" cy="19" r="12.5" fill="url(#brandMarkSphere)" />

      {/* ring, front half — wraps back over the sphere's lower edge */}
      <path
        d="M7.5 22 C 13 30.5, 29 30.5, 34.5 22"
        fill="none"
        stroke="url(#brandMarkRingFront)"
        strokeWidth="2.6"
        strokeLinecap="round"
      />

      <text
        x="21"
        y="23.5"
        textAnchor="middle"
        fontFamily="Inter, 'Segoe UI', sans-serif"
        fontWeight="800"
        fontSize="9.5"
        letterSpacing="0.3"
        fill="var(--accent-ink)"
        opacity="0.65"
      >
        KX
      </text>

      <rect x="1" y="1" width="40" height="40" rx="13" fill="none" stroke="var(--accent-lavender)" strokeOpacity="0.18" />
    </svg>
  );
}
