// Fold the two sources into one roster.
//
// wiki.aniimo.com is official and wins on anything it knows: elements, moves,
// art, region. aniidex.com is a community site that reads the game's own data,
// tracks new forms sooner and carries what the wiki does not publish (base
// stats, stage names), so it fills the gaps.

// If a source ever names a form differently from the wiki (it has happened:
// Mountain Woods became Timberline), map the other name to the wiki's here, in
// lower case, so the two records pair up instead of showing the form twice.
const FORM_ALIASES = {};

export const formKey = (name, morphology) => {
  const m = String(morphology || 'Basic Form').toLowerCase().trim();
  return `${String(name).toLowerCase().trim()}::${FORM_ALIASES[m] ?? m}`;
};

const slugify = (s) => String(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

// Skills that exist to move, buff or heal carry no element and can never score
// an elemental hit; keep them out of the offensive maths.
const OFFENSIVE_SECTIONS = new Set(['Combat', 'Innate']);

function cleanSkill(s, source) {
  return {
    name: s.name,
    description: s.description ?? '',
    section: s.section ?? null,
    element: s.elements?.[0] ?? null,
    power: Number.isFinite(s.power) ? s.power : null,
    cost: Number.isFinite(s.cost) ? s.cost : null,
    offensive: OFFENSIVE_SECTIONS.has(s.section) && !!s.elements?.[0],
    source,
  };
}

// Learning a Combat skill in one form unlocks it for every form of that Aniimo
// (not for the rest of its evolution line), so each form lists the Combat
// skills of its siblings too, marked with the form they come from. Innate
// skills - the basic attack and the ultimate - stay with their own form.
function shareCombatSkills(roster) {
  const byName = new Map();
  for (const a of roster) {
    if (!byName.has(a.name)) byName.set(a.name, []);
    byName.get(a.name).push(a);
  }
  for (const forms of byName.values()) {
    if (forms.length < 2) continue;
    // Base form first, then by name, so the same move always credits the same form.
    const ordered = [...forms].sort((x, y) => (y.isBasic - x.isBasic) || x.morphology.localeCompare(y.morphology));
    const pool = new Map();
    for (const f of ordered) {
      for (const s of f.skills) {
        if (s.section === 'Combat' && !pool.has(s.name)) pool.set(s.name, { ...s, sharedFrom: f.morphology });
      }
    }
    for (const f of forms) {
      const own = new Set(f.skills.map((s) => s.name));
      const extra = [...pool.values()].filter((s) => !own.has(s.name) && s.sharedFrom !== f.morphology);
      if (!extra.length) continue;
      // Right after the form's own Combat skills, so the list stays grouped.
      const at = f.skills.findLastIndex((s) => s.section === 'Combat') + 1 || f.skills.length;
      f.skills = [...f.skills.slice(0, at), ...extra, ...f.skills.slice(at)];
    }
  }
}

// `regionOrder` is the wiki's own region order, used to break ties.
export function mergeRosters(wikiForms, aniidexForms, regionOrder = []) {
  const wikiByKey = new Map(wikiForms.map((w) => [formKey(w.name, w.morphology), w]));
  const dexByKey = new Map(aniidexForms.map((x) => [formKey(x.name, x.morphology), x]));
  const keys = [...new Set([...wikiByKey.keys(), ...dexByKey.keys()])];

  const roster = keys.map((key) => {
    const w = wikiByKey.get(key) ?? null;
    const x = dexByKey.get(key) ?? null;

    const skills = w?.skills?.length
      ? w.skills.map((s) => cleanSkill(s, 'wiki'))
      : (x?.skills ?? []).map((s) => cleanSkill(s, 'aniidex'));

    const name = w?.name ?? x.name;
    const morphology = w?.morphology ?? x.morphology ?? 'Basic Form';
    const image = w?.image ?? x?.image ?? null;

    return {
      // Derived from the name, never from a source's own slug, so page URLs
      // survive a change of sources.
      id: slugify(`${name}-${morphology === 'Basic Form' ? '' : morphology}`).replace(/-form$/, ''),
      name,
      morphology,
      number: w?.entryId ?? x?.number ?? null,
      region: w?.region ?? x?.region ?? null,
      isBasic: morphology === 'Basic Form',
      // aniidex has the stage names (Lumin, Gamma, Nova); the wiki only numbers them.
      stage: x?.stage ?? w?.stage ?? null,
      elements: (w?.elements?.length ? w.elements : x?.elements) ?? [],
      roles: (w?.roles?.length ? w.roles : x?.roles) ?? [],
      description: w?.description || x?.description || '',
      stats: x?.stats ?? null,
      // Official art first, aniidex as the backstop: most Prismana and weather
      // forms have no wiki head icon, and aniidex-only forms have no wiki art.
      image,
      head: w?.head ?? x?.head ?? image,
      animation: w?.animation ?? null,
      skills,
      sources: [w && 'wiki', x && 'aniidex'].filter(Boolean),
    };
  });

  shareCombatSkills(roster);

  // A form neither source places belongs wherever its other forms do.
  const regionOf = new Map();
  for (const a of roster) if (a.region && !regionOf.has(a.name)) regionOf.set(a.name, a.region);
  for (const a of roster) a.region ??= regionOf.get(a.name) ?? null;

  // Dex numbers restart in each region, so regions come first: the one with
  // the lowest numbers leads (season Keepsakes number from 10000 and so trail),
  // the wiki's order breaks ties, and unplaced forms go last.
  const lowest = new Map();
  for (const a of roster) {
    const n = Number(a.number);
    if (a.region && Number.isFinite(n)) lowest.set(a.region, Math.min(lowest.get(a.region) ?? n, n));
  }
  const tieBreak = (r) => (regionOrder.includes(r) ? regionOrder.indexOf(r) : regionOrder.length);
  const regions = [...new Set(roster.map((a) => a.region).filter(Boolean))].sort(
    (x, y) => (lowest.get(x) ?? Infinity) - (lowest.get(y) ?? Infinity) || tieBreak(x) - tieBreak(y) || x.localeCompare(y),
  );
  const rank = (r) => (r ? regions.indexOf(r) : regions.length);

  // Stable, dex-like ordering: by region, numbered entries first, base form
  // before variants.
  roster.sort((a, b) => {
    if (a.region !== b.region) return rank(a.region) - rank(b.region);
    const na = Number(a.number), nb = Number(b.number);
    const aNum = Number.isFinite(na), bNum = Number.isFinite(nb);
    if (aNum && bNum && na !== nb) return na - nb;
    if (aNum !== bNum) return aNum ? -1 : 1;
    if (a.name !== b.name) return a.name.localeCompare(b.name);
    if (a.isBasic !== b.isBasic) return a.isBasic ? -1 : 1;
    return a.morphology.localeCompare(b.morphology);
  });

  return roster;
}

// The inverse of mergeRosters for aniidex's share: turn the committed roster
// back into aniidex-shaped forms, so a run where aniidex is down or has changed
// its layout can reuse the last good aniidex data instead of dropping it.
// Shared skills are left out; mergeRosters derives them again.
export function aniidexFormsFromRoster(roster) {
  return roster
    .filter((a) => a.sources.includes('aniidex'))
    .map((a) => ({
      number: a.number,
      region: a.region ?? null,
      name: a.name,
      morphology: a.morphology,
      stage: a.stage,
      elements: a.elements,
      roles: a.roles,
      description: a.description,
      stats: a.stats,
      image: a.image,
      head: a.head,
      skills: a.skills
        .filter((s) => !s.sharedFrom)
        .map((s) => ({ ...s, elements: s.element ? [s.element] : [] })),
    }));
}

// Errors block the refresh; warnings ship. Only what would make the weakness
// lookup wrong or empty is an error: the roster itself, and each form's
// elements. Moves and artwork are extras, so a problem there is a warning and
// the rest of the roster still goes out.
//
// `previous` is the roster currently committed, to catch a source that comes
// back half empty.
export function validate(roster, chart, previous = []) {
  const known = new Set(chart.order);
  const errors = [];
  const warnings = [];

  // A partial scrape would ship as a shorter list with nothing visibly wrong.
  if (previous.length && roster.length < previous.length * 0.9) {
    errors.push(`roster shrank from ${previous.length} to ${roster.length} forms`);
  }
  const current = new Set(roster.map((a) => a.id));
  for (const a of previous) {
    if (!current.has(a.id)) warnings.push(`${a.name} (${a.morphology}): no longer in the sources`);
  }

  const ids = new Set();
  for (const a of roster) {
    if (ids.has(a.id)) errors.push(`duplicate id: ${a.id}`);
    ids.add(a.id);

    if (!a.elements.length) errors.push(`${a.name} (${a.morphology}): no elements`);
    for (const el of a.elements) {
      if (!known.has(el)) errors.push(`${a.name} (${a.morphology}): unknown element "${el}"`);
    }
    if (a.elements.length > 2) warnings.push(`${a.name} (${a.morphology}): ${a.elements.length} elements`);

    for (const s of a.skills) {
      // Untyped rather than refused: the move still lists, it just is not scored.
      if (s.element && !known.has(s.element)) {
        warnings.push(`${a.name}: skill "${s.name}" has unknown element "${s.element}", dropped it`);
        s.element = null;
        s.offensive = false;
      }
      if (s.section === 'Combat' && !s.element) {
        warnings.push(`${a.name}: combat skill "${s.name}" has no element`);
      }
    }
    if (!a.skills.some((s) => s.offensive)) {
      warnings.push(`${a.name} (${a.morphology}): no element-tagged offensive skill`);
    }
    if (!a.image || !a.head) warnings.push(`${a.name} (${a.morphology}): missing artwork`);
  }

  // The chart must stay internally consistent: if A is strong against B then B
  // must take 1.6x from A, and nothing may be both strong and resisted.
  for (const [el, def] of Object.entries(chart.elements)) {
    for (const t of def.strongAgainst) {
      if (!known.has(t)) errors.push(`chart: ${el} strong against unknown "${t}"`);
      if (def.resistedBy.includes(t)) errors.push(`chart: ${el} both strong against and resisted by ${t}`);
    }
    for (const t of def.resistedBy) {
      if (!known.has(t)) errors.push(`chart: ${el} resisted by unknown "${t}"`);
    }
  }

  return { errors, warnings };
}
