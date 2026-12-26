import * as Notifications from 'expo-notifications';
import type { Prefs } from './store';

// One opt-in morning nudge. Scheduled one day at a time, so a day you've already opened the app
// is skipped. Every return to the app, and iOS's background refresh, plans the coming month again. Wording is factual and
// carries no story content, so nothing private shows on the lock screen.
const TAG = 'airadar-morning';
const DAYS = 30; // iOS keeps at most 64 waiting notifications

Notifications.setNotificationHandler({
  handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: false, shouldSetBadge: false }),
});

export async function permission(ask: boolean): Promise<'granted' | 'denied' | 'undetermined'> {
  const cur = await Notifications.getPermissionsAsync();
  if (cur.granted || !ask || !cur.canAskAgain) return cur.granted ? 'granted' : cur.status as any;
  const r = await Notifications.requestPermissionsAsync({ ios: { allowAlert: true, allowSound: false, allowBadge: false } });
  return r.granted ? 'granted' : (r.status as any);
}

async function clear() {
  const all = await Notifications.getAllScheduledNotificationsAsync();
  await Promise.all(all.filter(n => (n.content.data as any)?.tag === TAG).map(n => Notifications.cancelScheduledNotificationAsync(n.identifier)));
}

// True whether or not the day's briefing has arrived yet, in any time zone.
const LINES = [
  'Your AI Radar briefing is waiting. Ready when you are.',
  'A few minutes of AI news, whenever suits you.',
  'Your AI Radar is ready to read.',
];

// Changes run one after another and only the newest counts, so quick changes can't leave two sets behind.
let newest = 0;
let chain: Promise<void> = Promise.resolve();
function queue(work: (current: () => boolean) => Promise<void>): Promise<void> {
  const mine = ++newest; const current = () => mine === newest;
  return (chain = chain.catch(() => {}).then(() => (current() ? work(current) : undefined)));
}

export const cancelNudges = () => queue(clear);

export const scheduleNudges = (p: Prefs, openedToday: boolean) => queue(async current => {
  await clear();
  if (!p.nudge) return;
  if ((await permission(false)) !== 'granted') return;
  const now = new Date();
  for (let i = 0; i < DAYS && current(); i++) {
    const at = new Date(now.getFullYear(), now.getMonth(), now.getDate() + i, p.hour, p.minute, 0);
    if (at <= now) continue;
    if (i === 0 && openedToday) continue;
    await Notifications.scheduleNotificationAsync({
      content: { title: 'AI Radar', body: LINES[at.getDate() % LINES.length], data: { tag: TAG, url: 'airadar://today' } },
      trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: at },
    });
  }
});
