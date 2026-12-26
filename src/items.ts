import { storyKey } from './feed';
import type { Day, MavenEvent, News, Tip, Video, Word } from './types';

export type Kind = 'story' | 'video' | 'post' | 'read' | 'model' | 'paper' | 'launch' | 'hn' | 'tip' | 'word' | 'webinar';
// Anything in a briefing that can be opened or saved.
export type Item = { key: string; kind: Kind; title: string; url?: string; source?: string; day?: string };
export type Bookmark = Item & { at: string };

export const KIND_LABEL: Record<Kind, string> = {
  story: 'News', video: 'Video', post: 'Post on X, summarized', read: 'Worth reading', model: 'Open model', paper: 'Paper',
  launch: 'Launch', hn: 'Hacker News', tip: 'Tip', word: 'AI word', webinar: 'Webinar',
};

type E<K extends 'x' | 'reads' | 'openModels' | 'papers' | 'launches' | 'hn'> = NonNullable<Day[K]>[number];
// The link is the key, so the same page is the same item everywhere. Without one, the kind and title stand in.
const keyed = (i: Omit<Item, 'key'>): Item => ({ key: i.url || `${i.kind}:${i.title}`, ...i });
export const storyItem = (n: News, day?: string): Item => ({ key: storyKey(n), kind: 'story', title: n.title, url: n.url, source: n.source, day });
export const videoItem = (v: Video, day?: string): Item => ({ key: v.url, kind: 'video', title: v.title, url: v.url, source: v.channel, day });
export const postItem = (x: E<'x'>, day?: string): Item => keyed({ kind: 'post', title: x.text, url: x.url, source: x.name || x.handle, day });
export const readItem = (r: E<'reads'>, day?: string): Item => keyed({ kind: 'read', title: r.title, url: r.url, source: r.source, day });
export const modelItem = (m: E<'openModels'>, day?: string): Item => keyed({ kind: 'model', title: m.name, url: m.url, source: m.org, day });
export const paperItem = (p: E<'papers'>, day?: string): Item => keyed({ kind: 'paper', title: p.title, url: p.url, day });
export const launchItem = (l: E<'launches'>, day?: string): Item => keyed({ kind: 'launch', title: l.name, url: l.url, day });
export const hnItem = (h: E<'hn'>, day?: string): Item => keyed({ kind: 'hn', title: h.title, url: h.url, day });
export const webinarItem = (e: MavenEvent, day?: string): Item => ({ key: e.url, kind: 'webinar', title: e.title, url: e.url, source: e.who, day });
// Two tips can cite the same page, so tips and words are keyed by their own id.
export const tipItem = (k: string, t: Tip, day?: string): Item => ({ key: `tip:${k}`, kind: 'tip', title: t.title, url: t.url, source: t.tool, day });
export const wordItem = (k: string, w: Word, day?: string): Item => ({ key: `word:${k}`, kind: 'word', title: w.term, source: w.cat, day });
