import * as Notifications from 'expo-notifications';
import type { Prefs } from './store';

// One opt-in morning nudge. Scheduled one day at a time for the next week, so a day you've
// already opened the app is skipped and you never get a duplicate. Wording is factual and
// carries no story content, so nothing private shows on the lock screen.
const TAG = 'airadar-morning';

Notifications.setNotificationHandler({
  handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: false, shouldSetBadge: false }),
});

export async function permission(ask: boolean): Promise<'granted' | 'denied' | 'undetermined'> {
  const cur = await Notifications.getPermissionsAsync();
  if (cur.granted || !ask || !cur.canAskAgain) return cur.granted ? 'granted' : cur.status as any;
  const r = await Notifications.requestPermissionsAsync({ ios: { allowAlert: true, allowSound: false, allowBadge: false } });
  return r.granted ? 'granted' : (r.status as any);
}

export async function cancelNudges() {
  const all = await Notifications.getAllScheduledNotificationsAsync();
  await Promise.all(all.filter(n => (n.content.data as any)?.tag === TAG).map(n => Notifications.cancelScheduledNotificationAsync(n.identifier)));
}

const LINES = [
  "This morning's AI Radar is in. Ready when you are.",
  "Today's AI Radar is ready. Ping saved you a seat.",
  "Your AI Radar for today has landed.",
];

export async function scheduleNudges(p: Prefs, openedToday: boolean) {
  await cancelNudges();
  if (!p.nudge) return;
  if ((await permission(false)) !== 'granted') return;
  const now = new Date();
  for (let i = 0; i < 7; i++) {
    const at = new Date(now.getFullYear(), now.getMonth(), now.getDate() + i, p.hour, p.minute, 0);
    if (at <= now) continue;
    if (i === 0 && openedToday) continue;
    await Notifications.scheduleNotificationAsync({
      content: { title: 'AI Radar', body: LINES[at.getDate() % LINES.length], data: { tag: TAG, url: 'airadar://today' } },
      trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: at },
    });
  }
}
