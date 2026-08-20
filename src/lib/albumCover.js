// Deterministic cover themes for albums. Every album gets a stable color +
// scene (forest / city / office / ...) derived from its id, so covers stay
// visually distinct between albums but always match the app's dark-premium
// palette. Rendered as inline SVG (see AlbumCover.jsx) — no network fetch,
// so it always works and never breaks with a dead image link.
export const ALBUM_THEMES = [
  { id: 'forest', icon: 'forest', colors: ['#0f2e22', '#3fae7a', '#a8f0c6'] },
  { id: 'city', icon: 'city', colors: ['#12172a', '#4c6ef5', '#8fe3ff'] },
  { id: 'office', icon: 'office', colors: ['#241a10', '#c98f4a', '#f4dca8'] },
  { id: 'ocean', icon: 'ocean', colors: ['#0b1f2e', '#2f8fd1', '#8fe6da'] },
  { id: 'sunset', icon: 'sunset', colors: ['#2b1030', '#e0637a', '#f5c98a'] },
  { id: 'aurora', icon: 'aurora', colors: ['#150f2a', '#7c6cf0', '#8fe6da'] },
  { id: 'studio', icon: 'studio', colors: ['#1c1424', '#e3c088', '#b6a4ff'] },
  { id: 'night', icon: 'night', colors: ['#0a0a18', '#4d4a9e', '#c7c2ff'] },
];

const hashString = (value) => {
  let hash = 0;
  for (let i = 0; i < value.length; i += 1) {
    hash = (Math.imul(31, hash) + value.charCodeAt(i)) >>> 0;
  }
  return hash;
};

export const getAlbumTheme = (seed) => {
  const key = String(seed || 'album');
  const index = hashString(key) % ALBUM_THEMES.length;
  return ALBUM_THEMES[index];
};
