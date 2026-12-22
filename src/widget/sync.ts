// Keeps the home-screen widget in step with the app. Does nothing in Expo Go, which can't host widgets.
import { isRunningInExpoGo } from 'expo';
import { Platform } from 'react-native';
import { dayLabel, storyKey } from '../feed';
import { readingLine } from '../mood';
import type { Day } from '../types';

let last = '';
export async function syncWidget(d: Day | undefined, readKeys: string[]) {
  if (!d || Platform.OS !== 'ios' || isRunningInExpoGo()) return;
  try {
    const news = d.news || []; const rs = new Set(readKeys);
    const read = news.filter(n => rs.has(storyKey(n))).length;
    const props = {
      dateLabel: dayLabel(d.date, { weekday: 'short', month: 'short', day: 'numeric' }),
      lead: news[0]?.title || 'No lead story today.', read, total: news.length,
      line: readingLine({ total: news.length, read, latest: true, dayId: d.date, loading: false, failed: false, empty: false }),
    };
    const key = JSON.stringify(props);
    if (key === last) return;
    last = key;
    const W = (await import('./TodayWidget')).default;
    W.updateSnapshot(props);
  } catch (e) {
    console.warn('widget sync failed', e);
  }
}
