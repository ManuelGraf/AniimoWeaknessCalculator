// The wiki serves a round head icon next to every stage render, under the same
// numeric id: Wiki_Aniimo_1005101.png -> Wiki_PetHead_1005101.png. That is a
// derived URL rather than one the payload hands us, so each candidate is
// checked before it reaches the database - most Prismana and weather forms
// have no head of their own and would otherwise ship as a broken image.
import { readFile, writeFile, mkdir, readdir, rm, access } from 'node:fs/promises';
import path from 'node:path';
import { mapWithProgress } from './http.mjs';

export const headCandidate = (stageImage) =>
  stageImage && stageImage.includes('Wiki_Aniimo_')
    ? stageImage.replace('Wiki_Aniimo_', 'Wiki_PetHead_')
    : null;

/**
 * Resolves `form.head` for every wiki form, mutating in place.
 * Results are cached by URL so repeat syncs cost nothing.
 */
export async function resolveHeads(forms, { cacheDir = null } = {}) {
  const cacheFile = cacheDir && path.join(cacheDir, 'images.json');
  const cache = new Map(Object.entries(await readCache(cacheFile)));

  const candidates = [...new Set(
    forms.map((f) => headCandidate(f.portrait)).filter((u) => u && !cache.has(u)),
  )];

  if (candidates.length) {
    const results = await mapWithProgress(candidates, 'head icons', async (url) => {
      try {
        const res = await fetch(url, { method: 'HEAD' });
        return res.ok && (res.headers.get('content-type') ?? '').startsWith('image/');
      } catch {
        return false;
      }
    }, { concurrency: 8 });
    candidates.forEach((url, i) => cache.set(url, results[i]));
  }

  let found = 0;
  for (const form of forms) {
    const url = headCandidate(form.portrait);
    form.head = url && cache.get(url) ? url : null;
    if (form.head) found++;
  }

  if (cacheFile) {
    await mkdir(cacheDir, { recursive: true });
    await writeFile(cacheFile, JSON.stringify(Object.fromEntries(cache), null, 0));
  }

  return { found, total: forms.length, checked: candidates.length };
}

// --------------------------------------------------------------------------
// aniidex fallback art is downloaded once and served from this site rather
// than hotlinked: it costs aniidex no bandwidth per visit, and a redeploy there
// (its render URLs carry content hashes) cannot break images here.

export const LOCAL_IMAGE_DIR = 'images/aniidex';
const UA = 'AniimoWeaknessCalculator/1.0 (+https://github.com/ManuelGraf/AniimoWeaknessCalculator)';
const isRemote = (url, origin) => typeof url === 'string' && url.startsWith(`${origin}/`);

/** Where a remote aniidex image is kept, relative to public/. */
export function localPathFor(url) {
  const { pathname } = new URL(url);
  // Renders: /images/aniimo/full-body-shadow/1051203/common.<hash>.webp
  const render = pathname.match(/\/full-body[^/]*\/(\d+)\//);
  if (render) return `${LOCAL_IMAGE_DIR}/renders/${render[1]}.webp`;
  // Heads: /images/aniimo/UI_PetHead_1051202.webp
  const head = pathname.match(/UI_PetHead_(\w+)\.webp$/);
  if (head) return `${LOCAL_IMAGE_DIR}/heads/${head[1]}.webp`;
  return null;
}

async function download(urls, file) {
  for (const url of urls) {
    try {
      const res = await fetch(url, { headers: { 'user-agent': UA }, signal: AbortSignal.timeout(30000) });
      if (!res.ok || !(res.headers.get('content-type') ?? '').startsWith('image/')) continue;
      const body = Buffer.from(await res.arrayBuffer());
      if (!body.length) continue;
      await mkdir(path.dirname(file), { recursive: true });
      await writeFile(file, body);
      return true;
    } catch { /* try the next candidate */ }
  }
  return false;
}

const exists = (file) => access(file).then(() => true, () => false);

/**
 * Replace every aniidex image URL in the roster with a local copy under
 * public/images/aniidex/, downloading only what is not there yet, and delete
 * copies nothing points at any more. Mutates `roster`. With `dryRun` nothing
 * is downloaded or deleted; the counts say what would happen.
 */
export async function localiseImages(roster, { publicDir, origin, dryRun = false }) {
  const jobs = new Map(); // local path -> remote url
  for (const a of roster) {
    for (const field of ['image', 'head']) {
      if (!isRemote(a[field], origin)) continue;
      const local = localPathFor(a[field]);
      if (local) jobs.set(local, a[field]);
    }
  }

  const missing = [];
  for (const [local] of jobs) if (!(await exists(path.join(publicDir, local)))) missing.push(local);

  const failed = new Set();
  if (!dryRun && missing.length) {
    const ok = await mapWithProgress(missing, 'aniidex images', (local) => {
      const url = jobs.get(local);
      // Renders are 2048px originals; ask aniidex's own resizer for a 512px
      // copy first (the site never shows them larger), the original second.
      const candidates = local.includes('/renders/')
        ? [`${origin}/_ipx/q_90&fit_inside&s_512x512${new URL(url).pathname}`, url]
        : [url];
      return download(candidates, path.join(publicDir, local));
    }, { concurrency: 4 });
    missing.forEach((local, i) => { if (!ok[i]) failed.add(local); });
  }

  for (const a of roster) {
    for (const field of ['image', 'head']) {
      if (!isRemote(a[field], origin)) continue;
      const local = localPathFor(a[field]);
      a[field] = local && !failed.has(local) ? local : null;
    }
    // The detail page uses the head when there is no render, and the lists
    // use the render when there is no head; keep that pairing in the data.
    a.image ??= a.head;
    a.head ??= a.image;
  }

  // Prune copies of forms that left the roster.
  let pruned = 0;
  const used = new Set(roster.flatMap((a) => [a.image, a.head]).filter((p) => p?.startsWith(`${LOCAL_IMAGE_DIR}/`)));
  for (const sub of ['heads', 'renders']) {
    const dir = path.join(publicDir, LOCAL_IMAGE_DIR, sub);
    for (const name of await readdir(dir).catch(() => [])) {
      if (used.has(`${LOCAL_IMAGE_DIR}/${sub}/${name}`)) continue;
      pruned++;
      if (!dryRun) await rm(path.join(dir, name));
    }
  }

  return { total: jobs.size, downloaded: dryRun ? 0 : missing.length - failed.size, toDownload: missing.length, failed: [...failed], pruned };
}

async function readCache(file) {
  if (!file) return {};
  try {
    return JSON.parse(await readFile(file, 'utf8'));
  } catch {
    return {};
  }
}
