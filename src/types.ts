export type News = { title: string; url?: string; source?: string; date?: string; cat?: string; summary?: string; why?: string };
export type Video = { tint?: string; id: string; title: string; url: string; channel?: string; ago?: string; views?: number; perHour?: number; outlier?: number };
export type Day = {
  date: string; updatedAt?: string; headline?: string;
  news?: News[];
  papers?: { title: string; summary?: string; url?: string }[];
  x?: { name?: string; handle?: string; date?: string; text: string; url?: string; views?: string; via?: string }[];
  competitors?: Video[]; takingOff?: Video[];
  hn?: { title: string; url?: string; points?: number; comments?: number; discuss?: string }[];
  launches?: { name: string; desc?: string; url?: string }[];
  openModels?: { name: string; org?: string; country?: string; cc?: string; date?: string; size?: string; license?: string; kind?: string; why?: string; url?: string }[];
  reads?: { title: string; source?: string; summary?: string; url?: string }[];
  terms?: string[];
  tips?: string[];
};
export type Word = { term: string; cat?: string; simple?: string; example?: string };
export type Tip = { tool: string; kind?: string; plan?: string; title: string; how?: string; try?: string; why?: string; source?: string; url?: string; added?: string; order?: number };
export type MavenEvent = { title: string; who?: string; start: string; mins?: number; about?: string; url: string };
export type Feed = { version: number; generatedAt?: string; days: Day[]; glossary: Record<string, Word>; tips?: Record<string, Tip>; events?: { updatedAt?: string; items?: MavenEvent[] } };
