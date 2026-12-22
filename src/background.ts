// Best-effort background refresh: iOS decides when it runs (often a few times a day).
// Keeps the widget current even on days you don't open the app.
import * as BackgroundTask from 'expo-background-task';
import * as TaskManager from 'expo-task-manager';
import { fetchFeed } from './feed';
import { getRead } from './store';
import { syncWidget } from './widget/sync';

export const TASK = 'airadar-refresh';

TaskManager.defineTask(TASK, async () => {
  try {
    const s = await fetchFeed();
    const d = s.feed?.days?.[0];
    if (d) await syncWidget(d, (await getRead())[d.date] || []);
    return BackgroundTask.BackgroundTaskResult.Success;
  } catch {
    return BackgroundTask.BackgroundTaskResult.Failed;
  }
});

export async function registerBackground() {
  try {
    if (await TaskManager.isTaskRegisteredAsync(TASK)) return;
    await BackgroundTask.registerTaskAsync(TASK, { minimumInterval: 60 * 3 });
  } catch {}
}
