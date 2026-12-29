export const PLAYER_COLORS = [
  '#f43f5e', '#3b82f6', '#22c55e', '#eab308', '#a855f7', '#f97316',
  '#06b6d4', '#ec4899', '#84cc16', '#6366f1', '#14b8a6', '#f59e0b',
  '#ef4444', '#0ea5e9', '#d946ef', '#10b981',
];

export function playerColor(colorIdx: number): string {
  return PLAYER_COLORS[colorIdx % PLAYER_COLORS.length];
}
