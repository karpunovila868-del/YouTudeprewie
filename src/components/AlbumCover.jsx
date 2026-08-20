import { getAlbumTheme } from '../lib/albumCover';

function Scene({ icon, colors }) {
  const [, mid, light] = colors;

  switch (icon) {
    case 'forest':
      return (
        <>
          <circle cx="272" cy="26" r="15" fill={light} opacity="0.55" />
          {[0, 1, 2].map((row) => (
            <g key={row} opacity={0.6 + row * 0.13}>
              {[14, 66, 118, 170, 222, 274].map((x, i) => {
                const offset = (i % 2) * 14 - row * 4;
                const topY = 96 - row * 14 - offset * 0.2;
                return (
                  <polygon
                    key={x}
                    points={`${x + 22},${topY - 34} ${x},${topY} ${x + 44},${topY}`}
                    fill={row === 2 ? light : row === 1 ? mid : colors[0]}
                  />
                );
              })}
            </g>
          ))}
        </>
      );
    case 'city':
      return (
        <>
          <circle cx="266" cy="24" r="13" fill={light} opacity="0.5" />
          {[
            [4, 58, 30, 62],
            [40, 34, 26, 86],
            [72, 62, 24, 58],
            [102, 18, 30, 102],
            [138, 46, 26, 74],
            [170, 30, 28, 90],
            [204, 60, 24, 60],
            [234, 40, 28, 80],
            [268, 54, 30, 66],
          ].map(([x, y, w, h], i) => (
            <rect key={x} x={x} y={y} width={w} height={h} rx="2" fill={i % 2 ? mid : light} opacity={i % 2 ? 0.9 : 0.55} />
          ))}
        </>
      );
    case 'office':
      return (
        <>
          <rect x="16" y="78" width="288" height="8" rx="3" fill={mid} opacity="0.6" />
          <rect x="50" y="34" width="110" height="46" rx="4" fill={light} opacity="0.5" />
          <rect x="58" y="42" width="94" height="30" rx="2" fill={colors[0]} />
          <rect x="94" y="80" width="22" height="10" fill={mid} opacity="0.7" />
          <path d="M210 80 L210 40 L236 40" stroke={light} strokeWidth="4" fill="none" opacity="0.6" />
          <circle cx="236" cy="34" r="12" fill={light} opacity="0.65" />
          <rect x="182" y="78" width="90" height="6" rx="3" fill={mid} opacity="0.5" />
        </>
      );
    case 'ocean':
      return (
        <>
          <circle cx="252" cy="30" r="16" fill={light} opacity="0.6" />
          {[36, 56, 76, 96].map((y, row) => (
            <path
              key={y}
              d={`M0 ${y} Q 20 ${y - 10} 40 ${y} T 80 ${y} T 120 ${y} T 160 ${y} T 200 ${y} T 240 ${y} T 280 ${y} T 320 ${y}`}
              stroke={row % 2 ? light : mid}
              strokeWidth="4"
              fill="none"
              opacity={0.35 + row * 0.15}
            />
          ))}
        </>
      );
    case 'sunset':
      return (
        <>
          <circle cx="160" cy="66" r="34" fill={light} opacity="0.85" />
          <rect x="0" y="66" width="320" height="54" fill={colors[0]} opacity="0.55" />
          <polygon points="0,100 60,64 130,96 200,58 260,92 320,72 320,120 0,120" fill={mid} opacity="0.85" />
        </>
      );
    case 'aurora':
      return (
        <>
          {[0, 1, 2].map((i) => (
            <path
              key={i}
              d={`M0 ${40 + i * 18} C 60 ${10 + i * 18}, 120 ${70 + i * 18}, 180 ${30 + i * 18} S 300 ${60 + i * 18}, 320 ${30 + i * 18}`}
              stroke={i === 1 ? light : mid}
              strokeWidth="10"
              fill="none"
              opacity={0.32 + i * 0.12}
              strokeLinecap="round"
            />
          ))}
          {[24, 60, 100, 150, 200, 250, 290].map((x, i) => (
            <circle key={x} cx={x} cy={14 + (i % 3) * 8} r="1.6" fill={light} opacity="0.8" />
          ))}
        </>
      );
    case 'studio':
      return (
        <>
          <circle cx="160" cy="60" r="38" fill="none" stroke={light} strokeWidth="3" opacity="0.5" />
          {Array.from({ length: 8 }).map((_, i) => {
            const angle = (i / 8) * Math.PI * 2;
            const x1 = 160 + Math.cos(angle) * 16;
            const y1 = 60 + Math.sin(angle) * 16;
            const x2 = 160 + Math.cos(angle) * 34;
            const y2 = 60 + Math.sin(angle) * 34;
            return <line key={i} x1={x1} y1={y1} x2={x2} y2={y2} stroke={mid} strokeWidth="6" strokeLinecap="round" opacity="0.75" />;
          })}
          <circle cx="160" cy="60" r="12" fill={light} opacity="0.9" />
        </>
      );
    case 'night':
    default:
      return (
        <>
          <path d="M232 20 a20 20 0 1 0 18 28 a15 15 0 1 1 -18 -28 Z" fill={light} opacity="0.8" />
          {[20, 50, 90, 130, 170, 200, 250, 280, 300].map((x, i) => (
            <circle key={x} cx={x} cy={16 + (i % 4) * 16} r={i % 3 === 0 ? 1.8 : 1.1} fill={light} opacity="0.75" />
          ))}
        </>
      );
  }
}

export default function AlbumCover({ seed, className }) {
  const theme = getAlbumTheme(seed);
  const [base, mid] = theme.colors;
  const gradientId = `album-grad-${theme.id}`;

  return (
    <svg
      className={className}
      viewBox="0 0 320 120"
      preserveAspectRatio="xMidYMid slice"
      role="img"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={gradientId} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor={base} />
          <stop offset="100%" stopColor={mid} stopOpacity="0.55" />
        </linearGradient>
      </defs>
      <rect width="320" height="120" fill={`url(#${gradientId})`} />
      <Scene icon={theme.icon} colors={theme.colors} />
    </svg>
  );
}
