/**
 * Shape of the files in public/data, written by `npm run sync`.
 *
 * These mirror scripts/lib/merge.mjs. If a source site changes shape the
 * scraper's own validation fails first, but keeping the types here means the
 * app breaks at compile time rather than silently rendering blanks.
 */

export const ELEMENTS = [
  'Fire', 'Water', 'Grass', 'Lightning', 'Earth', 'Wind', 'Dark', 'Ice', 'Light',
] as const;

export type Element = (typeof ELEMENTS)[number];

export interface ElementDef {
  color: string;
  text: string;
  wikiKey: string;
  strongAgainst: Element[];
  resistedBy: Element[];
}

export interface ChartData {
  multipliers: { strong: number; neutral: number; resisted: number };
  dualRule: 'multiply';
  order: Element[];
  elements: Record<Element, ElementDef>;
}

export interface Skill {
  name: string;
  description: string;
  section: 'Combat' | 'Innate' | 'Mobility' | 'Trait' | null;
  /** null when the source does not tag the skill with an element. */
  element: Element | null;
  power: number | null;
  cost: number | null;
  /** True only for element-tagged Combat/Innate skills - the ones that can score a matchup. */
  offensive: boolean;
  source: 'wiki' | 'aniidex';
  /**
   * Set when the skill is learnt in another form of the same Aniimo (Combat
   * skills carry over between forms): that form's morphology, e.g. "Valley Form".
   */
  sharedFrom?: string;
}

/** Base stats, under the game's own names. */
export interface Stats {
  total: number;
  hp: number;
  atk: number;
  pdef: number;
  mdef: number;
  regen: number;
  break: number;
}

export interface Aniimo {
  id: string;
  name: string;
  morphology: string;
  /** Dex number. Numbering restarts in each region, so read it with `region`. */
  number: string | null;
  /** In-game region, e.g. "Breezy Plains". null when no source places the form. */
  region: string | null;
  isBasic: boolean;
  stage: string | null;
  elements: Element[];
  roles: string[];
  description: string;
  stats: Stats | null;
  /**
   * Stage render, official wiki CDN where available. Always a still image.
   * Either an absolute URL or, for art copied from aniidex, a path relative to
   * the site root (`images/aniidex/...`); loadDatabase() resolves those.
   */
  image: string | null;
  /** Round head icon, used in the search list. Same URL rules as `image`. */
  head: string | null;
  /** Official VFX loop (.mp4). Not currently rendered. */
  animation: string | null;
  skills: Skill[];
  sources: Array<'wiki' | 'aniidex'>;
}

export interface Meta {
  generatedAt: string;
  sources: string[];
  counts: {
    forms: number;
    base: number;
    skills: number;
    offensiveSkills: number;
    bySource: Record<string, number>;
  };
  warnings: number;
  /** Sources that failed on the last sync; their share of the roster was reused as-is. */
  staleSources?: string[];
}
