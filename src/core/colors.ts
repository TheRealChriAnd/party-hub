/** Softer, slightly desaturated hues that read well as accents on a near-black background. */
export const PLAYER_COLORS = [
  '#fb7185', '#60a5fa', '#34d399', '#fbbf24', '#a78bfa', '#fb923c',
  '#22d3ee', '#f472b6', '#a3e635', '#818cf8', '#2dd4bf', '#facc15',
  '#f87171', '#38bdf8', '#e879f9', '#4ade80',
];

export function playerColor(colorIdx: number): string {
  return PLAYER_COLORS[colorIdx % PLAYER_COLORS.length];
}
