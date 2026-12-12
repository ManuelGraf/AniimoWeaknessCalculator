#!/usr/bin/env node
// Rebuild public/data/aniimo.json from the live sources. Deterministic, no AI in the
// loop: it reads structured payloads, merges them, validates, and only then
// overwrites the committed database.
//
// Only the official wiki is a hard dependency. If aniidex is down or its data
// stops parsing, aniidex's share of the committed roster is reused (stale,
// with a warning) rather than failing the run or dropping its forms.
//
//   npm run sync                 official wiki + aniidex (default)
//   npm run sync -- --wiki-only  official wiki only
//   npm run sync -- --no-cache   ignore the on-disk HTTP cache
//   npm run sync -- --dry-run    report, but do not write anything
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { makeClient } from './lib/http.mjs';
import { scrapeWiki } from './lib/wiki.mjs';
import { fetchRoster, ANIIDEX_ORIGIN } from './lib/aniidex.mjs';
import { mergeRosters, validate, aniidexFormsFromRoster } from './lib/merge.mjs';
import { resolveHeads, localiseImages } from './lib/images.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PUBLIC = path.join(ROOT, 'public');
const DATA = path.join(PUBLIC, 'data');
const CACHE = path.join(ROOT, '.cache');

const argv = new Set(process.argv.slice(2));
const wikiOnly = argv.has('--wiki-only');
const dryRun = argv.has('--dry-run');
const useCache = !argv.has('--no-cache');

const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

async function main() {
  const startedAt = Date.now();
  const client = makeClient({ cacheDir: useCache ? CACHE : null, concurrency: 6 });
  const chart = JSON.parse(await readFile(path.join(DATA, 'elements.json'), 'utf8'));
  const previous = await readFile(path.join(DATA, 'aniimo.json'), 'utf8').then(JSON.parse, () => []);
  const staleSources = [];

  console.log(`\nAniimo data sync  (${wikiOnly ? 'official wiki only' : 'official wiki + aniidex'})\n`);

  console.log('wiki.aniimo.com');
  const { forms: wikiForms, missing: wikiMissing, regions, regionName } = await scrapeWiki(client);
  if (wikiMissing.length) console.log(`  no payload for ${plural(wikiMissing.length, 'entry', 'entries')}: ${wikiMissing.join(', ')}`);
  console.log(`  -> ${plural(wikiForms.length, 'form')}, ` +
              `${plural(wikiForms.reduce((n, f) => n + f.skills.length, 0), 'skill')}`);

  // Head icons come from a derived URL, so confirm each resolves before it
  // reaches the database rather than shipping a broken image.
  const heads = await resolveHeads(wikiForms, { cacheDir: useCache ? CACHE : null });
  console.log(`  -> ${heads.found}/${heads.total} head icons on the official CDN\n`);

  let dexForms = [];
  let dexProblem = null;
  if (!wikiOnly) {
    console.log('aniidex.com');
    try {
      dexForms = await fetchRoster(client, { regionName });
      console.log(`  ${plural(dexForms.length, 'form')}`);
      // A layout change tends to parse to a short list rather than throw.
      const before = previous.filter((a) => a.sources.includes('aniidex')).length;
      if (dexForms.length < before * 0.9) {
        dexProblem = `shrank from ${before} to ${dexForms.length} forms`;
      }
    } catch (err) {
      dexProblem = err.message;
    }

    if (dexProblem) {
      dexForms = aniidexFormsFromRoster(previous);
      staleSources.push('aniidex.com');
      console.log(`  UNAVAILABLE (${dexProblem})`);
      console.log(`  -> reusing ${plural(dexForms.length, 'form')} from the committed roster`);
    }
    console.log('');
  }

  const roster = mergeRosters(wikiForms, dexForms, regions);

  // aniidex art is served from this site, not hotlinked (see images.mjs).
  const art = await localiseImages(roster, { publicDir: PUBLIC, origin: ANIIDEX_ORIGIN, dryRun });
  if (art.total) {
    console.log(`aniidex images: ${art.total} in use, ` +
                (dryRun ? `${art.toDownload} to download, ` : `${art.downloaded} downloaded, `) +
                `${art.pruned} unused ${dryRun ? 'to remove' : 'removed'}` +
                (art.failed.length ? `, ${art.failed.length} FAILED` : ''));
  }

  const { errors, warnings } = validate(roster, chart, previous);
  for (const f of art.failed) warnings.unshift(`aniidex: could not download ${f}`);
  for (const m of wikiMissing) warnings.unshift(`wiki: no payload for ${m}`);
  if (dexProblem) warnings.unshift(`aniidex unavailable, reused committed data (${dexProblem})`);

  const bySource = roster.reduce((acc, a) => {
    const k = a.sources.join('+');
    acc[k] = (acc[k] ?? 0) + 1;
    return acc;
  }, {});

  const offensive = roster.reduce((n, a) => n + a.skills.filter((s) => s.offensive).length, 0);
  const shared = roster.reduce((n, a) => n + a.skills.filter((s) => s.sharedFrom).length, 0);
  console.log(`\nroster: ${plural(roster.length, 'form')}  (${Object.entries(bySource).map(([k, v]) => `${k}: ${v}`).join(', ')})`);
  const totalSkills = roster.reduce((n, a) => n + a.skills.length, 0);
  console.log(`skills: ${totalSkills} total, ${offensive} element-tagged offensive, ${shared} shared from sibling forms`);

  if (warnings.length) {
    console.log(`\n${plural(warnings.length, 'warning')}:`);
    for (const w of warnings.slice(0, 12)) console.log(`  - ${w}`);
    if (warnings.length > 12) console.log(`  ... and ${warnings.length - 12} more`);
    // One annotation on the run page, so a refresh that shipped with gaps is
    // noticed without reading the log.
    if (process.env.GITHUB_ACTIONS) {
      console.log(`::warning title=Data sync::${plural(warnings.length, 'warning')}, e.g. ${warnings[0]}`);
    }
  }

  if (errors.length) {
    console.error(`\n${plural(errors.length, 'ERROR')} - refusing to overwrite the database:`);
    for (const e of errors.slice(0, 20)) console.error(`  - ${e}`);
    process.exitCode = 1;
    return;
  }

  if (dryRun) {
    console.log('\n--dry-run: nothing written.');
    return;
  }

  const meta = {
    generatedAt: new Date().toISOString(),
    sources: wikiOnly ? ['wiki.aniimo.com'] : ['wiki.aniimo.com', 'aniidex.com'],
    counts: {
      forms: roster.length,
      base: roster.filter((a) => a.isBasic).length,
      skills: totalSkills,
      offensiveSkills: offensive,
      bySource,
    },
    warnings: warnings.length,
    ...(staleSources.length && { staleSources }),
  };

  await mkdir(DATA, { recursive: true });
  await writeFile(path.join(DATA, 'aniimo.json'), `${JSON.stringify(roster, null, 1)}\n`);
  await writeFile(path.join(DATA, 'meta.json'), `${JSON.stringify(meta, null, 2)}\n`);

  console.log(`\nwrote public/data/aniimo.json and public/data/meta.json ` +
              `in ${((Date.now() - startedAt) / 1000).toFixed(1)}s`);
}

main().catch((err) => {
  console.error('\nsync failed:', err.message);
  process.exitCode = 1;
});
