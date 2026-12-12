// Source: wiki.aniimo.com (official). Nuxt app; every route serves a
// `_payload.json` next to it, so we read structured data instead of parsing HTML.
import { payloadData } from './devalue.mjs';
import { mapWithProgress } from './http.mjs';

export const WIKI_ORIGIN = 'https://wiki.aniimo.com';

// The wiki labels elements with internal codenames; map them to in-game names.
export const WIKI_ELEMENT = {
  'attributes-fire': 'Fire',
  'attributes-water': 'Water',
  'attributes-grass': 'Grass',
  'attributes-electric': 'Lightning',
  'attributes-rock': 'Earth',
  'attributes-wind': 'Wind',
  'attributes-dark': 'Dark',
  'attributes-ice': 'Ice',
  'attributes-holy': 'Light',
};

// Numeric element ids used by `skill.source.attributes`. Derived from the skill
// icon ids (1005300_Skill_10500080 -> 105 -> Fire); aniidex.com's `elementType`
// uses the same ids for the same skills.
export const SKILL_ELEMENT_ID = {
  2: 'Ice', 3: 'Water', 4: 'Lightning', 5: 'Fire', 6: 'Grass',
  8: 'Earth', 9: 'Wind', 12: 'Dark', 13: 'Light',
};

const payloadUrl = (p) => `${WIKI_ORIGIN}${p}/_payload.json`;
// Entry ids are only unique within a region (`searchKey.countryId`): 001 is
// Emberpup in the home region and Reefish in another. Pages outside the home
// region live under a trailing `/<countryId>`; asking for that suffix on a
// home-region page serves the HTML shell instead of a payload.
const formPath = (entryId, morphology, region = '') =>
  `/item/${entryId}/${morphology.toLowerCase().replace(/\s+/g, '-')}${region}`;

function mapElements(keys) {
  return (keys ?? []).map((k) => WIKI_ELEMENT[k]).filter(Boolean);
}

// The wiki's section headings change wording now and then ("Combat" became
// "Combat Skills", "Trait" became "Aniimo Traits"); the rest of the code keys on
// four fixed names, and a move outside Combat/Innate never counts as offensive.
export function sectionOf(title) {
  const t = String(title ?? '').toLowerCase();
  if (t.includes('combat')) return 'Combat';
  if (t.includes('innate')) return 'Innate';
  if (t.includes('trait')) return 'Trait';
  if (t.includes('mobility')) return 'Mobility';
  return title ?? null;
}

const isVideo = (url) => typeof url === 'string' && /\.(mp4|webm|mov)(\?|$)/i.test(url);

/** First candidate that is a real still image. */
const pickImage = (...urls) => urls.find((u) => typeof u === 'string' && u && !isVideo(u)) ?? null;

// Walk the nested component tree, collecting every skill-ish node while
// remembering which section (and tab) it was found under. Sections come from
// `crumbTitle` components; tab objects live under `props.tabs`.
function collectSkills(node, section, out) {
  if (!node || typeof node !== 'object') return;
  if (Array.isArray(node)) { for (const n of node) collectSkills(n, section, out); return; }

  const props = node.props ?? {};
  let here = section;
  if (node.type === 'crumbTitle' && props.title) here = props.title;
  else if (!node.type && node.title && node.children) here = node.title; // a tab

  if (props.descTitle) {
    const src = props.source ?? {};
    const ids = (src.attributes ?? []).map(Number).filter((n) => Number.isFinite(n));
    out.push({
      name: String(props.descTitle).trim(),
      description: String(props.descContent ?? '').trim(),
      section: sectionOf(here),
      icon: props.icon ?? null,
      power: src.power === '' || src.power == null ? null : Number(src.power),
      cost: src.consume === '' || src.consume == null ? null : Number(src.consume),
      elementIds: ids,
      elements: ids.map((id) => SKILL_ELEMENT_ID[id]).filter(Boolean),
      unmappedElementIds: ids.filter((id) => !SKILL_ELEMENT_ID[id]),
    });
  }

  collectSkills(node.children, here, out);
  collectSkills(node.components, here, out);
  collectSkills(props.tabs, here, out);
  collectSkills(props.children, here, out);
}

// The `aniimoInfo` component carries the profile fields (official art, weight,
// gender) that are not in `searchKey`.
function findInfo(node) {
  if (!node || typeof node !== 'object') return null;
  if (Array.isArray(node)) {
    for (const n of node) { const hit = findInfo(n); if (hit) return hit; }
    return null;
  }
  if (node.type === 'aniimoInfo' && node.props?.formData) return node.props.formData;
  for (const key of ['children', 'components']) {
    const hit = findInfo(node[key]);
    if (hit) return hit;
  }
  return null;
}

function parseForm(detail) {
  const key = Object.keys(detail).find((k) => k.startsWith('aniimo-detail'));
  const d = key ? detail[key] : null;
  if (!d?.searchKey) return null;
  const sk = d.searchKey;
  const info = findInfo(d.directories) ?? {};

  const skills = [];
  collectSkills(d.directories, null, skills);

  // The wiki repeats a node id when a component is reused; de-dupe on name+icon.
  const seen = new Set();
  const unique = skills.filter((s) => {
    const k = `${s.name}::${s.icon}`;
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });

  return {
    wikiId: d.id,
    entryId: sk.entryId,
    name: sk.name,
    morphology: sk.currentMorphology,
    stage: sk.currentStage,
    sortOrder: sk.sortOrder,
    elements: mapElements(sk.attributes),
    roles: (sk.position ?? []).map((p) => p.replace('position-', '')),
    description: sk.description ?? '',
    // `illustrationImage` is a VFX clip (.mp4), not a still - keep it apart
    // from the stage render so nothing tries to put a video in an <img>.
    image: pickImage(info.noGenderImage, info.maleImage, sk.imageUrl),
    animation: isVideo(info.illustrationImage) ? info.illustrationImage : null,
    portrait: sk.imageUrl ?? null,
    head: null, // filled in by images.mjs once the derived URL is verified
    gender: info.gender ?? [],
    weight: [info.weightMin, info.weightMax].filter((n) => typeof n === 'number' && n > 0),
    // Each form carries its own region: since Season 2 a Breezy Plains Aniimo
    // can list a Valley Form that only exists under the Whisperwake Isles path.
    forms: (d.morphologyList ?? []).filter((m) => m.visible).map((m) => ({
      morphology: m.currentMorphology,
      entryId: m.entryId ?? sk.entryId,
      countryId: m.countryId ?? null,
    })),
    skills: unique,
  };
}

// Fetch one form, accepting it only if it is the Aniimo we asked for: the bare
// path of an out-of-region entry can 404 or resolve to a different Aniimo.
async function fetchForm(client, path, name) {
  try {
    const form = parseForm(payloadData(await client.get(payloadUrl(path), { json: true })));
    return form?.name === name ? form : null;
  } catch {
    return null;
  }
}

// Try each region suffix in turn ('' = the bare, home-region path) and report
// the one that worked, so a form's siblings can try it first.
async function fetchFormIn(client, entryId, morphology, name, regionPaths) {
  for (const regionPath of [...new Set(regionPaths)]) {
    const form = await fetchForm(client, formPath(entryId, morphology, regionPath), name);
    if (form) return { form, regionPath };
  }
  return null;
}

export async function scrapeWiki(client) {
  const index = payloadData(await client.get(payloadUrl(''), { json: true }));
  const roster = (index['aniimo-wiki-list-en'] ?? []).filter((e) => e.visible !== false);
  if (!roster.length) throw new Error('wiki: index payload had no aniimo list');
  console.log(`  index: ${roster.length} base entries`);

  // Region names, in the wiki's own order. Dex numbers restart in each region.
  const tags = (index['aniimo-country-tags-en'] ?? [])
    .filter((t) => t.tagType === 'countryNames')
    .sort((a, b) => a.sort - b.sort);
  const regionName = new Map(tags.map((t) => [String(t.tagKey), t.name]));

  const missing = [];

  // Pass 1: each index entry's own form also tells us which other forms exist.
  // That is the Basic Form for most, but not all: Season 2 Keepsakes are
  // indexed by their Prismana Form and have no Basic Form page at all.
  // Try the bare path first (it serves the home region), then the regional one.
  const bases = await mapWithProgress(roster, 'base forms', async (entry) => {
    const { entryId: id, name, countryId } = entry.searchKey;
    const morphology = entry.searchKey.currentMorphology || 'Basic Form';
    const hit = await fetchFormIn(client, id, morphology, name, ['', countryId ? `/${countryId}` : '']);
    // Not fatal: aniidex still covers it, and validate() catches a real drop.
    if (!hit) { missing.push(`${name} ${morphology} (entry ${id}, region ${countryId})`); return null; }
    return {
      ...hit.form, regionPath: hit.regionPath, countryId,
      region: regionName.get(String(countryId)) ?? null,
    };
  });

  // Pass 2: fetch every other form discovered above. One form can be listed
  // by several entries (an Aniimo indexed in two regions); fetch it once, from
  // the entry in the form's own region if there is one. It keeps that entry's
  // region either way, so it is listed (and numbered) next to its siblings.
  const formId = (name, morphology) => `${name}::${morphology}`;
  const have = new Set(bases.filter(Boolean).map((b) => formId(b.name, b.morphology)));
  const extra = new Map();
  for (const base of bases) {
    if (!base) continue;
    for (const f of base.forms) {
      const key = formId(base.name, f.morphology);
      if (have.has(key)) continue;
      const prev = extra.get(key);
      if (!prev || (prev.base.countryId !== f.countryId && base.countryId === f.countryId)) extra.set(key, { base, f });
    }
  }
  const variants = await mapWithProgress([...extra.values()], 'variant forms', async ({ base, f }) => {
    // The form's page lives under its own region, which since Season 2 need
    // not be the base form's. Try the base's working path first, as most do.
    const own = f.countryId ? `/${f.countryId}` : '';
    const paths = f.countryId === base.countryId ? [base.regionPath, own, ''] : ['', own];
    const hit = await fetchFormIn(client, f.entryId, f.morphology, base.name, paths);
    // null: a listed form without its own page; not fatal
    return hit && { ...hit.form, regionPath: hit.regionPath, region: base.region };
  });

  return {
    forms: [...bases, ...variants].filter(Boolean),
    missing,
    regions: tags.map((t) => t.name),
    // Region id -> name. The game's ids, so aniidex's `book.id` reads against it too.
    regionName,
  };
}
