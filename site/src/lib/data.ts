import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { join } from 'node:path';
import { marked } from 'marked';
import sanitizeHtml from 'sanitize-html';

export type Version = {
  version: string; tag: string; sdk: string; url: string; sha256: string;
  size: number; publishedAt: string; checkedAgainst: string | null; fork?: string; attested?: boolean;
};
export type Extension = {
  id: string; name: string; description: string; category: string;
  author: { login: string; url: string }; repo: string; path: string;
  license?: string; requires?: string[]; permissions?: string[];
  // folder: the folder in the archive when it differs from id (a later id clash lists as <owner>-<id>).
  // inferred: the repo has no ultimate.json, so the permissions are detected from the code.
  folder?: string; inferred?: boolean;
  screenshots?: string[]; readme: string; createdAt: string; updatedAt: string;
  latest: string; versions: Version[];
  // fork: "owner/repo" of the Ultimate fork it was built for. The registry did not type-check it.
  fork?: string;
};
export type Compat = { levels: { level: number; from: string }[]; pinned: string };
type Catalogue = { schema: number; generatedAt: string; compat: Compat; extensions: Extension[] };
type Stats = { generatedAt: string; extensions: Record<string, { downloads: number; versions: Record<string, number>; installs?: number; installs30d?: number }> };

// Scripts run from site/, so the fixtures sit in ./data.
const dir = resolve(process.env.CATALOGUE_DIR ?? 'data');
// CATALOGUE_DIR holds catalogue/v1.json and stats.json, like the crawler output.
const read = (name: string) => {
  const flat = join(dir, name);
  const nested = join(dir, 'catalogue', name);
  for (const p of [nested, flat]) {
    try { return JSON.parse(readFileSync(p, 'utf8')); } catch { /* try next */ }
  }
  throw new Error(`Cannot read ${name} in ${dir}`);
};
export const catalogue: Catalogue = read('v1.json');
export const stats: Stats = read('stats.json');

export type CompatState = 'works' | 'broken-release';
export type CompatEntry = {
  version: string; state: CompatState; checkedAt: string; redSince: string | null; hidden: boolean;
  release: { ok: boolean; output?: string };
  issue: { repo: string; number: number; url: string } | null;
};
type CompatFile = { generatedAt: string; release: { tag: string; level: number }; extensions: Record<string, CompatEntry> };
// The compatibility check writes compat.json. Until its first run the file is missing: no entries.
// An older file can say `broken-main`: that version worked on the release, so it reads as `works`.
const readCompat = (): CompatFile | null => {
  let file: CompatFile;
  try { file = read('compat.json'); } catch { return null; }
  for (const e of Object.values(file.extensions ?? {})) if ((e.state as string) === 'broken-main') e.state = 'works';
  return file;
};
export const compatFile = readCompat();
export const compatOf = (id: string): CompatEntry | undefined => compatFile?.extensions?.[id];

export const categories: { id: string; label: string; blurb: string }[] = [
  { id: 'agents', label: 'Agents', blurb: 'Run, plan and steer agents.' },
  { id: 'code-and-reviews', label: 'Code & reviews', blurb: 'Pull requests, diffs and code review.' },
  { id: 'docs-and-notes', label: 'Docs & notes', blurb: 'Read, write and search documents.' },
  { id: 'integrations', label: 'Integrations', blurb: 'Connect Ultimate to other services.' },
  { id: 'phone', label: 'Phone', blurb: 'Make Ultimate better on a small screen.' },
  { id: 'usage-and-costs', label: 'Usage & costs', blurb: 'See what your agents use and cost.' },
  { id: 'appearance', label: 'Appearance', blurb: 'Themes, fonts and layout.' },
  { id: 'workflow', label: 'Workflow', blurb: 'Automate and speed up daily work.' },
];
export const categoryLabel = (id: string) => categories.find((c) => c.id === id)?.label ?? id;

export const downloads = (id: string) => stats.extensions[id]?.downloads ?? 0;
/** Install counts exist only when the counter answered and the id has an install. */
export const installs = (id: string): number | undefined => stats.extensions[id]?.installs;
export const installs30d = (id: string): number | undefined => stats.extensions[id]?.installs30d;

// ---- Block list and removals (optional files: missing means none) ----
export type Block = { type: 'id' | 'repo' | 'owner'; value: string; reason: string; note: string; issue?: string; blockedAt: string };
export type Removal = { id: string; repo: string; version: string; reason: string; redSince: string; removedAt: string };
const readList = <T,>(name: string, key: string): T[] => {
  try { return read(name)[key] ?? []; } catch { return []; }
};
export const blocked = readList<Block>('blocked.json', 'blocked');
export const removed = readList<Removal>('removed.json', 'removed');
/** Every extension with a page, hidden ones included. */
export const everything = catalogue.extensions;
export const isHidden = (id: string) => compatOf(id)?.hidden === true;
/** Extensions shown in lists, counts and search. Hidden ones keep only their page. */
export const all = everything.filter((e) => !isHidden(e.id));
// Installs first, then downloads.
const byUse = (a: Extension, b: Extension) =>
  (installs(b.id) ?? -1) - (installs(a.id) ?? -1) || downloads(b.id) - downloads(a.id) || a.id.localeCompare(b.id);
const by = (key: (e: Extension) => number) => [...all].sort((a, b) => key(b) - key(a) || a.id.localeCompare(b.id));
export const popular = [...all].sort(byUse);
export const newest = by((e) => Date.parse(e.createdAt));
export const updated = by((e) => Date.parse(e.updatedAt));
export const inCategory = (id: string) => popular.filter((e) => e.category === id);
export const authors = new Set(all.map((e) => e.author.login));

export const fmtCount = (n: number) =>
  n >= 10000 ? `${Math.round(n / 1000)}k` : n >= 1000 ? `${(n / 1000).toFixed(1).replace(/\.0$/, '')}k` : String(n);
// "1 install", "2 installs": the count, formatted, with the right noun.
export const plural = (n: number, noun: string) => `${fmtCount(n)} ${noun}${n === 1 ? '' : 's'}`;
export const fmtDate = (iso: string) => iso.slice(0, 10);
export const fmtSize = (n: number) => (n >= 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);

// ---- Compatibility: sdk range -> Ultimate tags ----
const parts = (tag: string) => tag.replace(/^v/, '').split('.').map(Number);
const cmpTag = (a: string, b: string) => {
  const x = parts(a), y = parts(b);
  for (let i = 0; i < Math.max(x.length, y.length); i++) {
    const d = (x[i] ?? 0) - (y[i] ?? 0);
    if (d) return d;
  }
  return 0;
};
const levels = [...catalogue.compat.levels].sort((a, b) => a.level - b.level);
export const levelOf = (tag: string) => {
  let found = levels[0]?.level ?? 1;
  for (const l of levels) if (cmpTag(l.from, tag) <= 0) found = l.level;
  return found;
};
export const sdkHolds = (range: string, level: number) =>
  range.trim() === '*' ||
  range.trim().split(/\s+/).every((c) => {
    const m = /^(>=|<=|>|<|=)(\d+)$/.exec(c);
    if (!m) return false;
    const n = Number(m[2]);
    return { '>=': level >= n, '<=': level <= n, '>': level > n, '<': level < n, '=': level === n }[m[1] as '>='];
  });
export const pinnedLevel = levelOf(catalogue.compat.pinned);
export const shortTag = (tag: string) => tag.replace(/^v/, '').split('.').slice(0, 2).join('.');
export const pinnedShort = shortTag(catalogue.compat.pinned);
export const worksWithPinned = (e: Extension) => sdkHolds(e.versions[0]?.sdk ?? '*', pinnedLevel);

/** Plain words for an sdk range: which Ultimate versions it covers. */
export function worksWith(range: string): string {
  const ok = levels.filter((l) => sdkHolds(range, l.level));
  const newest = levels[levels.length - 1];
  if (!ok.length) return 'No known Ultimate version';
  const first = ok[0], last = ok[ok.length - 1];
  const from = first.level === levels[0].level && range.trim() === '*' ? null : first.from.replace(/^v/, '');
  const next = last === newest ? null : levels[levels.indexOf(last) + 1].from.replace(/^v/, '');
  if (!next) return from ? `Ultimate ${from} and newer` : 'Every Ultimate version';
  return `Ultimate ${from ?? levels[0].from.replace(/^v/, '')} up to, not including, ${next}`;
}

// ---- Permissions ----
export function explainPermission(p: string): { label: string; text: string } {
  if (p.startsWith('secrets:')) return { label: p, text: `Reads the secret ${p.slice(8)} from your Ultimate settings.` };
  const map: Record<string, string> = {
    network: 'Connects to the internet.',
    shell: 'Runs commands on your computer.',
    files: 'Reads and writes files on your computer.',
    models: 'Calls AI models. This can cost money.',
  };
  return { label: p, text: map[p] ?? 'Unknown permission.' };
}

// ---- README ----
const cache = new Map<string, string>();
export async function renderReadme(e: Extension): Promise<string | null> {
  let md = cache.get(e.readme);
  if (md === undefined) {
    try {
      const res = await fetch(e.readme);
      if (!res.ok) throw new Error(String(res.status));
      md = await res.text();
    } catch (err) {
      console.warn(`README for ${e.id} not loaded: ${(err as Error).message}`);
      md = '';
    }
    cache.set(e.readme, md);
  }
  if (!md) return null;
  const base = new URL('.', e.readme).href;
  const m = /^https:\/\/raw\.githubusercontent\.com\/([^/]+\/[^/]+)\/(.+?)\/README\.md$/.exec(e.readme);
  const blob = m ? `https://github.com/${m[1]}/blob/${m[2]}/` : base;
  const abs = (u: string, root: string) => {
    try { return new URL(u, root).href; } catch { return ''; }
  };
  const html = await marked.parse(md, { gfm: true });
  const shots = new Set(e.screenshots ?? []);
  return sanitizeHtml(html as string, {
    allowedTags: sanitizeHtml.defaults.allowedTags.concat(['img', 'h1', 'h2', 'del', 'details', 'summary']),
    allowedAttributes: { a: ['href', 'title'], img: ['src', 'alt', 'title'], code: ['class'], th: ['align'], td: ['align'] },
    allowedSchemes: ['https', 'http', 'mailto'],
    allowProtocolRelative: false,
    // The page shows the screenshots above the README: drop a README image that repeats one of them.
    exclusiveFilter: (frame) => frame.tag === 'img' && shots.has(frame.attribs.src ?? ''),
    transformTags: {
      img: (tag, attribs) => ({ tagName: 'img', attribs: { ...attribs, src: abs(attribs.src ?? '', base), loading: 'lazy' } }),
      a: (tag, attribs) => {
        const h = attribs.href ?? '';
        const href = h.startsWith('#') ? h : abs(h, blob);
        return { tagName: 'a', attribs: { ...attribs, href, rel: 'nofollow noopener ugc' } };
      },
    },
  });
}

export const REPO_URL = 'https://github.com/ultimate-extensions/marketplace';
export const reportUrl = (id: string) => `${REPO_URL}/issues/new?template=report.yml&title=${encodeURIComponent(`Report: ${id}`)}`;

// ---- Badge: one state per extension ----
export type Badge = { tone: 'ok' | 'warn' | 'bad' | 'muted'; label: string };
export const forkLabel = (fork: string) => `Built for ${fork} · not checked`;
export const badgeOf = (e: Extension): Badge => {
  if (e.fork) return { tone: 'muted', label: forkLabel(e.fork) };
  const c = compatOf(e.id);
  const tag = shortTag(compatFile?.release.tag ?? catalogue.compat.pinned);
  if (c?.state === 'works') return { tone: 'ok', label: `Works with ${tag}` };
  if (c?.state === 'broken-release') return { tone: 'bad', label: 'Broken on latest' };
  return worksWithPinned(e) ? { tone: 'ok', label: `Works with ${pinnedShort}` } : { tone: 'warn', label: `Not checked for ${pinnedShort}` };
};
export const attestUrl = (repo: string) => `https://github.com/${repo}/attestations`;
export const TAKEDOWN_URL = `${REPO_URL}/issues/new?template=takedown.yml`;
export const migrationUrl = (level: number) => `${REPO_URL}/blob/main/docs/changes/${level}.md`;
