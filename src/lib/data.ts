/** Loading and searching the generated database. */
import type { Aniimo, ChartData, Meta } from '../types';

export interface Database {
  chart: ChartData;
  roster: Aniimo[];
  meta: Meta;
}

/**
 * Prerendered pages live at their own paths (`/element/fire/`), so `data/` has
 * to be resolved against the site root rather than the current directory. The
 * prerenderer sets `__SITE_ROOT__` to the right number of `../`; the dev server
 * and the plain index page have none and stay where they are.
 */
const fromRoot = (rel: string) =>
  new URL(`${window.__SITE_ROOT__ ?? './'}${rel}`, document.baseURI).href;

const url = (file: string) => fromRoot(`data/${file}`);

/**
 * Art copied from aniidex ships with the site and is stored relative to its
 * root (`images/aniidex/heads/1051202.webp`); official art is absolute.
 */
export const imageUrl = (src: string | null): string | null =>
  src && !/^https?:\/\//.test(src) ? fromRoot(src) : src;

export async function loadDatabase(): Promise<Database> {
  const [chart, roster, meta] = await Promise.all([
    fetchJson<ChartData>('elements.json'),
    fetchJson<Aniimo[]>('aniimo.json'),
    fetchJson<Meta>('meta.json'),
  ]);
  return {
    chart,
    roster: roster.map((a) => ({ ...a, image: imageUrl(a.image), head: imageUrl(a.head) })),
    meta,
  };
}

async function fetchJson<T>(file: string): Promise<T> {
  const res = await fetch(url(file));
  if (!res.ok) throw new Error(`Could not load data/${file} (HTTP ${res.status}). Run \`npm run sync\`.`);
  return (await res.json()) as T;
}

/**
 * "Water, Earth and Light" - for the sentences that have to read as prose.
 * Mirrors list() in scripts/lib/html.mjs, which writes the same sentences onto
 * the static pages.
 */
export const list = (items: readonly string[], conjunction = 'and'): string => {
  const a = items.filter(Boolean);
  if (!a.length) return 'nothing';
  if (a.length === 1) return a[0]!;
  return `${a.slice(0, -1).join(', ')} ${conjunction} ${a[a.length - 1]}`;
};

export const displayName = (a: Aniimo): string =>
  a.isBasic ? a.name : `${a.name} (${a.morphology.replace(/ Form$/, '')})`;

/**
 * Split a roster into its regions, keeping the order it arrives in: sync
 * already sorts by region and then dex number, and numbers restart in each
 * region. Forms no source places come last, as "Other". Mirrors byRegion() in
 * scripts/lib/matchups.mjs.
 */
export function byRegion(roster: readonly Aniimo[]): Array<{ region: string; forms: Aniimo[] }> {
  const groups = new Map<string | null, Aniimo[]>();
  for (const a of roster) {
    const r = a.region ?? null;
    if (!groups.has(r)) groups.set(r, []);
    groups.get(r)!.push(a);
  }
  const placed = [...groups].filter(([r]) => r !== null);
  const other = groups.get(null);
  return [...placed, ...(other ? [[null, other] as const] : [])].map(([r, forms]) => ({
    region: r ?? 'Other',
    forms,
  }));
}

/**
 * Rank matches so that what you typed lands where you expect: exact name, then
 * name prefix, then word-start inside the name, then anything containing it.
 * Base forms outrank their regional variants at equal score.
 */
export function searchRoster(roster: Aniimo[], query: string, limit = 40): Aniimo[] {
  const q = query.trim().toLowerCase();
  if (!q) return [];

  const scored: Array<{ a: Aniimo; score: number }> = [];

  for (const a of roster) {
    const name = a.name.toLowerCase();
    const full = displayName(a).toLowerCase();

    let score = -1;
    if (name === q) score = 0;
    else if (name.startsWith(q)) score = 1;
    else if (new RegExp(`\\b${escapeRegExp(q)}`).test(name)) score = 2;
    else if (name.includes(q)) score = 3;
    else if (full.includes(q)) score = 4;
    else if (a.morphology.toLowerCase().includes(q)) score = 5;
    else if (a.elements.some((e) => e.toLowerCase().startsWith(q))) score = 6;
    if (score < 0) continue;

    scored.push({ a, score: score * 10 + (a.isBasic ? 0 : 1) });
  }

  return scored
    .sort((x, y) => x.score - y.score || x.a.name.localeCompare(y.a.name))
    .slice(0, limit)
    .map((s) => s.a);
}

const escapeRegExp = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** The distinct elements an Aniimo actually has attacking moves for. */
export const moveElements = (a: Aniimo) => [
  ...new Set(a.skills.filter((s) => s.offensive && s.element).map((s) => s.element!)),
];
