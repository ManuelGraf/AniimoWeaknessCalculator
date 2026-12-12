/**
 * When aniidex is unavailable, sync rebuilds its share from the committed
 * roster with aniidexFormsFromRoster. That only works if feeding those forms
 * back through mergeRosters reproduces the entries exactly.
 */
import { describe, expect, test } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { mergeRosters, aniidexFormsFromRoster } from './merge.mjs';

type Entry = { name: string; id: string; sources: string[]; stats: unknown; skills: Array<{ name: string; sharedFrom?: string }> };

const roster: Entry[] = JSON.parse(
  readFileSync(fileURLToPath(new URL('../../test/fixtures/aniimo.json', import.meta.url)), 'utf8'),
);

describe('aniidex fallback', () => {
  test('Aniimo known only to aniidex survive a round trip unchanged', () => {
    // Whole Aniimo, not single forms: shared skills are derived across all of
    // an Aniimo's forms, so a subset would legitimately come out different.
    const wikiNames = new Set(roster.filter((a) => a.sources.includes('wiki')).map((a) => a.name));
    const dexOnly = roster.filter((a) => !wikiNames.has(a.name));
    expect(dexOnly.length).toBeGreaterThan(0);
    expect(mergeRosters([], aniidexFormsFromRoster(dexOnly))).toEqual(dexOnly);
  });

  test('every aniidex-backed form is carried over, keeping stats and ids', () => {
    const forms = aniidexFormsFromRoster(roster);
    const backed = roster.filter((a) => a.sources.includes('aniidex'));
    expect(forms).toHaveLength(backed.length);
    expect(mergeRosters([], forms).map((a: Entry) => a.id).sort()).toEqual(backed.map((a) => a.id).sort());
    expect(forms.map((f) => f.stats)).toEqual(backed.map((a) => a.stats));
  });

  test('shared skills are not stored as the form\'s own', () => {
    for (const f of aniidexFormsFromRoster(roster)) {
      expect(f.skills.some((s: { sharedFrom?: string }) => s.sharedFrom)).toBe(false);
    }
  });
});

describe('shared Combat skills', () => {
  const skill = (name: string, section: string, element = 'Fire') => ({ name, section, elements: [element], power: 40, cost: 10 });
  const form = (morphology: string, skills: unknown[], name = 'Squashel') =>
    ({ name, morphology, entryId: '048', region: 'Breezy Plains', elements: ['Fire'], skills });

  const merged = mergeRosters(
    [
      form('Basic Form', [skill('Fruit Shot', 'Combat'), skill('ATK', 'Innate'), skill('Blazing Rush', 'Innate')]),
      form('Valley Form', [skill('Shadow Fruit Shot', 'Combat', 'Dark'), skill('ATK', 'Innate')]),
      form('Basic Form', [skill('Acorn Toss', 'Combat', 'Grass')], 'Squarrel'),
    ],
    [],
  );
  const get = (name: string, morphology: string) =>
    merged.find((a: { name: string; morphology: string }) => a.name === name && a.morphology === morphology)!;
  const names = (a: Entry) => a.skills.map((s) => s.name);

  test('every form of an Aniimo lists the Combat skills of the others', () => {
    expect(names(get('Squashel', 'Basic Form'))).toEqual(['Fruit Shot', 'Shadow Fruit Shot', 'ATK', 'Blazing Rush']);
    expect(names(get('Squashel', 'Valley Form'))).toEqual(['Shadow Fruit Shot', 'Fruit Shot', 'ATK']);
  });

  test('a shared skill says which form it is learnt in, and still scores', () => {
    const shared = get('Squashel', 'Basic Form').skills.find((s: { name: string }) => s.name === 'Shadow Fruit Shot');
    expect(shared).toMatchObject({ sharedFrom: 'Valley Form', element: 'Dark', offensive: true });
  });

  test('Innate skills stay with their form', () => {
    expect(names(get('Squashel', 'Valley Form'))).not.toContain('Blazing Rush');
  });

  test('nothing crosses into another Aniimo of the evolution line', () => {
    expect(names(get('Squarrel', 'Basic Form'))).toEqual(['Acorn Toss']);
    expect(names(get('Squashel', 'Basic Form'))).not.toContain('Acorn Toss');
  });
});

describe('pairing', () => {
  test('the wiki and aniidex records of one form merge into one entry', () => {
    const wiki = { name: 'Emberpup', morphology: 'Timberline Form', entryId: '001', elements: ['Fire'], skills: [] };
    const dex = { name: 'Emberpup', morphology: 'Timberline Form', number: '001', stage: 'Lumin', elements: ['Fire'], skills: [] };
    const [merged, ...rest] = mergeRosters([wiki], [dex]);
    expect(rest).toEqual([]);
    expect(merged).toMatchObject({ id: 'emberpup-timberline', stage: 'Lumin', sources: ['wiki', 'aniidex'] });
  });
});

describe('regions', () => {
  const wiki = (name: string, entryId: string, region: string | null, morphology = 'Basic Form') =>
    ({ name, morphology, entryId, region, elements: ['Fire'], skills: [] });

  test('regions lead the order, lowest dex number first, wiki order breaking ties', () => {
    const roster = mergeRosters(
      [
        wiki('Dazmand', '10002', 'Season 1 Keepsakes'),
        wiki('Reefish', '001', 'Whisperwake Isles'),
        wiki('Flameruff', '002', 'Breezy Plains'),
        wiki('Emberpup', '001', 'Breezy Plains'),
        wiki('Lunara', '99997', null),
      ],
      [],
      ['Season 1 Keepsakes', 'Breezy Plains', 'Whisperwake Isles'],
    );
    expect(roster.map((a: { name: string }) => a.name)).toEqual(['Emberpup', 'Flameruff', 'Reefish', 'Dazmand', 'Lunara']);
  });

  test('a form no source places takes the region of its other forms', () => {
    const dex = { name: 'Reefish', morphology: 'Prismana Form', elements: ['Water'], skills: [] };
    const roster = mergeRosters([wiki('Reefish', '001', 'Whisperwake Isles')], [dex]);
    expect(roster.map((a: { region: string }) => a.region)).toEqual(['Whisperwake Isles', 'Whisperwake Isles']);
  });
});
