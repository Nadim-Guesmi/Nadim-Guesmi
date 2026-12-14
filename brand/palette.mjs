// Canonical E-Doctour palette (exact values from the brand design). Single source for logos and tokens.
export const palette = {
  teal900: '#0B3B3A', teal700: '#0E5E5A', teal500: '#1F8A82', teal100: '#D7EEEB',
  offWhite: '#FBF7F2', coral500: '#FF6B57', coral700: '#D9442F',
  neutral600: '#5B6B6A', error: '#C62828', success: '#2E7D32',
};
export const paletteHexes = new Set(Object.values(palette).map((h) => h.toUpperCase()));
