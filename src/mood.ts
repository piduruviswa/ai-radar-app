import { dayLabel, ymd } from './feed';

// One honest line about where you are with the day's reading. No streaks, no guilt.
export function readingLine(o: { total: number; read: number; latest: boolean; dayId: string | null; loading: boolean; failed: boolean; empty: boolean }): string {
  const { total: n, read: r, latest, dayId, loading, failed, empty } = o;
  if (loading) return "Getting today's briefing…";
  if (failed) return "Couldn't load the briefing. Check your connection and try again.";
  if (empty || !dayId) return 'Your first briefing is on its way.';
  if (n && r >= n) return latest ? "That's today covered. Nice work." : 'All caught up on this day.';
  // `latest` means the newest briefing, and it's today's.
  if (!latest) return r ? 'Welcome back. Start where you left off.' : `Looking back at ${dayLabel(dayId, { month: 'short', day: 'numeric' })}.`;
  if (r === 0) return `Ready when you are. ${n} stories today.`;
  return `Your next story is ready. ${n - r} to go.`;
}
export const isToday = (id?: string | null) => !!id && id === ymd(new Date());
