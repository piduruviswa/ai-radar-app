import { readFileSync } from 'node:fs';

// The policy lives in PRIVACY.md at the repo root. Hosts that deploy only this folder can't read that far up,
// so server/PRIVACY.md is a copy, and a test fails if the two differ.
const policy = readFileSync(new URL('../PRIVACY.md', import.meta.url), 'utf8');
const esc = (s: string) => s.replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const inline = (s: string) => esc(s).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/\[(.+?)\]\((https:.+?)\)/g, '<a href="$2">$1</a>');

// Just the Markdown the policy uses: headings, bullets, bold and links.
const html = policy.trim().split(/\n{2,}/).map(b => {
  const h = /^(#{1,2}) (.+)$/.exec(b);
  if (h) return `<h${h[1].length}>${inline(h[2])}</h${h[1].length}>`;
  if (b.startsWith('- ')) return `<ul>${b.split('\n').map(l => `<li>${inline(l.slice(2))}</li>`).join('')}</ul>`;
  return `<p>${inline(b)}</p>`;
}).join('\n');

export const privacyPage = (support: string) => `<!doctype html><html lang="en"><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>AI Radar privacy policy</title>
<style>:root{color-scheme:light dark}body{font:17px/1.55 system-ui,sans-serif;max-width:640px;margin:0 auto;padding:32px 20px}h1{font-size:28px}h2{font-size:19px;margin-top:28px}li{margin:6px 0}</style>
${html}${support ? `\n<p>You can also email <a href="mailto:${esc(support)}">${esc(support)}</a>.</p>` : ''}</html>`;
