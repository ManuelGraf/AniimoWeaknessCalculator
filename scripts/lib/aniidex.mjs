// Source: aniidex.com (community). A Nuxt site that bundles the game's own Aniimo
// data into its JavaScript. The bundles are content-hashed, so their names
// change on every aniidex deploy: we read which ones a page loads, download them
// and recognise the data by what it contains. Only `JSON.parse(`...`)` blocks
// are read, as JSON - none of their code is ever run.
import { SKILL_ELEMENT_ID } from './wiki.mjs';

export const ANIIDEX_ORIGIN = 'https://aniidex.com';

// The species data (forms, elements, moves, stats) and the per-form stat
// blocks live in different bundles; each is told apart by the key it parses.
const PETS = 'pets';
const FORM_STATS = 'cpSpecies';
// Full-body renders are a plain object literal, `1051203:{common:`/images/...`}`.
const RENDER = /(\d{5,}):\{common:`(\/images\/aniimo\/full-body[^`]+)`/g;

// In-game role codes, in the wiki's names for the same roles (checked form by
// form against the wiki: TANK is its "break", BUFF its "sup", DEBUFF its "energy").
const ROLE = { DPS: 'dps', TANK: 'break', HEAL: 'heal', BUFF: 'sup', DEBUFF: 'energy' };

// Move types, in the wiki's section names: the basic attack and the ultimate
// are a form's own ("Innate"), everything else is learnable ("Combat").
const SECTION = { 'Normal Attack': 'Innate', Ultimate: 'Innate', 'Active Skill': 'Combat' };

/** `/_nuxt/<hash>.js` bundles a page loads or preloads, in page order. */
export function bundlesOf(html) {
  return [...new Set(html.match(/\/_nuxt\/[\w.-]+\.js/g) ?? [])];
}

/**
 * The value of `<key>:JSON.parse(`...`)` in a bundle, or undefined. The JSON
 * sits in a template literal, so its escapes are undone first (a template
 * literal with `${` in it is code, not data, and is refused).
 */
export function jsonBlock(src, key) {
  const m = new RegExp(`(?:^|[^\\w$])${key}:JSON\\.parse\\(\``).exec(src);
  if (!m) return undefined;
  let out = '';
  for (let i = m.index + m[0].length; i < src.length; i++) {
    const c = src[i];
    if (c === '`') return JSON.parse(out);
    if (c === '$' && src[i + 1] === '{') throw new Error(`aniidex: ${key} is not plain JSON`);
    if (c !== '\\') { out += c; continue; }
    const n = src[++i];
    if (n === 'n') out += '\n';
    else if (n === 't') out += '\t';
    else if (n === 'r') out += '\r';
    else if (n === 'u') { out += String.fromCharCode(parseInt(src.slice(i + 1, i + 5), 16)); i += 4; }
    else if (n === '\n') { /* line continuation */ }
    else out += n; // \\ \` \$ and anything else stand for themselves
  }
  throw new Error(`aniidex: ${key} block never closes`);
}

const cleanText = (s) =>
  String(s ?? '')
    .replace(/<\/?(?:style|link|color|u|b|i|size)[^>]*>/g, '')
    .replace(/<sprite[^>]*>/g, '')
    .replace(/⁠/g, '')
    .trim();

const elementsOf = (ids) => (ids ?? []).map((id) => SKILL_ELEMENT_ID[id]).filter(Boolean);

function mapStats(s) {
  if (!s) return null;
  const stats = {
    hp: s.species_hp_max_v,
    atk: s.species_atk_v,
    pdef: s.species_def_v,
    mdef: s.species_def_mag_v,
    regen: s.species_ep_regen_force_v,
    break: s.species_bp_atk_v,
  };
  if (!Object.values(stats).every(Number.isFinite)) return null;
  return { total: Object.values(stats).reduce((a, b) => a + b, 0), ...stats };
}

function mapSkill(s, section) {
  const power = Number(s.power);
  const cost = Number(s.epCost);
  return {
    name: String(s.name).trim(),
    description: cleanText(s.description),
    section,
    power: section === 'Combat' || section === 'Innate' ? (Number.isFinite(power) ? power : null) : null,
    cost: section === 'Combat' || section === 'Innate' ? (Number.isFinite(cost) ? cost : null) : null,
    elements: elementsOf(s.elementType == null ? [] : [s.elementType]),
  };
}

/**
 * One record per form. `regionName` maps the game's region ids (aniidex's
 * `book.id`, the wiki's `countryId`) to names; ids it does not know stay null
 * and merge places the form with its siblings.
 */
export function normalise(pets, { formStats = {}, renders = {}, regionName = new Map() } = {}) {
  const out = [];
  for (const p of Object.values(pets)) {
    if (!p?.name || !Array.isArray(p.forms)) continue;
    const skills = [
      ...(p.skills ?? []).map((s) => mapSkill(s, SECTION[s.skillType] ?? 'Combat')),
      ...(p.mobilitySkills ?? []).map((s) => mapSkill(s, 'Mobility')),
      ...(p.traits ?? []).map((s) => mapSkill(s, 'Trait')),
    ];
    for (const f of p.forms) {
      const render = renders[f.variantId];
      out.push({
        aniidexId: f.variantId,
        name: p.name,
        morphology: f.formName === 'basic' ? 'Basic Form' : String(f.name).trim(),
        number: p.book?.label ?? null,
        region: regionName.get(String(p.book?.id)) ?? null,
        stage: p.stageLabel ?? null,
        elements: elementsOf(f.elementType),
        roles: [ROLE[String(p.function).toUpperCase()] ?? String(p.function ?? '').toLowerCase()].filter(Boolean),
        description: cleanText(p.description),
        stats: mapStats(formStats[f.variantId] ?? p.baseStats),
        image: render ? `${ANIIDEX_ORIGIN}${render}` : null,
        head: f.iconName ? `${ANIIDEX_ORIGIN}/images/aniimo/UI_PetHead_${f.iconName}.webp` : null,
        skills: skills.map((s) => ({ ...s })),
      });
    }
  }
  return out;
}

/**
 * Every Aniimo form aniidex knows. Throws if the data bundles cannot be found
 * or read; sync.mjs then falls back to the committed copy.
 */
export async function fetchRoster(client, { regionName } = {}) {
  const listHtml = await client.get(`${ANIIDEX_ORIGIN}/aniimo/forms/`);
  // The per-form stats only load on a detail page, so read one of those too.
  const firstDetail = listHtml.match(/href="(\/aniimo\/[a-z0-9-]+\/)"/g)
    ?.map((h) => h.slice(6, -1))
    .find((h) => !/^\/aniimo\/(forms|sparkling|prismana|stats|elements|upcoming)\/$/.test(h));
  const detailHtml = firstDetail ? await client.get(`${ANIIDEX_ORIGIN}${firstDetail}`) : '';
  const bundles = [...new Set([...bundlesOf(listHtml), ...bundlesOf(detailHtml)])];
  if (!bundles.length) throw new Error('aniidex: no script bundles on the forms page');

  let pets, formStats = {}, renders = {};
  await Promise.all(bundles.map(async (b) => {
    let src;
    try { src = await client.get(`${ANIIDEX_ORIGIN}${b}`); } catch { return; }
    if (!pets && src.includes(`${PETS}:JSON.parse(`)) {
      const v = jsonBlock(src, PETS);
      if (v && Object.values(v).some((p) => Array.isArray(p?.forms) && p.baseStats)) pets = v;
    }
    if (src.includes(`${FORM_STATS}:JSON.parse(`)) formStats = jsonBlock(src, FORM_STATS) ?? formStats;
    if (src.includes('/images/aniimo/full-body')) {
      for (const m of src.matchAll(RENDER)) renders[m[1]] ??= m[2];
    }
  }));
  if (!pets) throw new Error(`aniidex: species data not found in ${bundles.length} bundles`);

  const forms = normalise(pets, { formStats, renders, regionName });
  if (!forms.length) throw new Error('aniidex: species data yielded no forms');
  return forms;
}
