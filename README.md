# Aniimo Weakness Calculator

Element matchup calculator for [Aniimo](https://aniimo.com). Pick an element pairing — or search any
Aniimo by name — and see what hits it hardest, plus what its own moves can hit back.

Static site: React + Vite, deployed to GitHub Pages. The Aniimo database is scraped ahead of time by
an `npm` script and committed, so the app has no backend. The build also writes a static, readable
page for every element, pairing and Aniimo, so the tool is legible to a crawler that never runs the
JavaScript.

## Quick start

```bash
npm install
npm run dev        # http://localhost:5173
```

Requires Node 20.19+ (Vite's floor).

## What it does

**Defence — "what hits this hard?"**
Choose one or two elements and every attacking element is grouped by what it deals: 2.56×, 1.6×,
1×, 0.625×, 0.39×. The search box beside the picker is the way to one Aniimo in particular.

**One Aniimo — its own page**
Clicking a tile opens that form on its own: the art with the same element plates and role badges the
tile carried, its number, stage, elements, roles, description and six stats, and the same five-band
spread bar enlarged underneath.

Below that, every attacking move it has, ranked by **effective power**:

```
effective = base power × STAB × effectiveness
```

STAB is the same-element bonus — ×1.1 (+10%) when a move shares one of the Aniimo's own elements.
Effectiveness comes from the target you pick, one or two elements, and a dual multiplies both sides.
Moves are scored from the elements an Aniimo's *moves* actually have, not from its own element: Fire
Emberpup carries an Earth move (Pebble Kick) and Water/Ice Glacy a Light one (Glimmer Shot), so both
cover more than their typing suggests.

The three together are what make it useful — the best multiplier is often not the best move. Hexxin
(Dark/Grass) into a Water/Ice defender:

| Move | Element | Base | STAB | Multiplier | Effective |
| --- | --- | --- | --- | --- | --- |
| Annihilation Bomb | Dark | 197 | ×1.1 | 0.625× | **135** |
| Shard Impact | Earth | 65 | — | 1× | 65 |
| Euphoric Sonic Blast | Grass | 36 | ×1.1 | 1.6× | 63 |
| Malicious Outburst | Dark | 82 | ×1.1 | 0.625× | 56 |

The resisted move wins by a wide margin, and the super-effective one only comes third, behind a
neutral off-element move — which a multiplier on its own will not tell you. Multipliers are tinted from the attacker's side on this
page: above 1× is the good outcome. Everywhere else on the site the same number is read from the
defender's side, the spread bar on this page included.

**Aniimo — the whole roster as tiles**
Every form as a tile: official art with its element and role pinned to it as badges, the dex number
and name, and underneath a five-column bar — one column per damage band, 2.56× down to 0.39× — whose
icons say which elements land in each. Nothing is behind a hover, so a form's whole defensive spread
is readable while scanning, and the columns line up down the grid because all five are always drawn
whether or not anything falls in them.

The grid is split into one section per in-game region (Breezy Plains, Whisperwake Isles, Season 1
Keepsakes, then "Other"), because dex numbers restart in each region: Emberpup and Reefish are both
No. 001. See [Regions](#regions).

Filter by name, by role, or by up to two elements at once — two elements means *both*, which is how
you find an exact dual pairing. Clicking a tile opens that form's own page.

**Element graph** (on the Types page, under the picker) — every 1.6× matchup drawn as arrows from
attacker to defender. Hovering, focusing or tapping an element in the graph lights
up its own arrows, draws in the resists (dashed) for that element only, and lists what it beats, what
beats it and what it resists beside the graph; a tap pins it, Escape or a click on the background lets
go. The layout follows the community chart by
[u/88IllusionllI88](https://www.reddit.com/user/88IllusionllI88/); see [GRAPH.md](GRAPH.md) for why it is
placed by hand. "See what hits X hardest" reads that element in the picker above.

**Team builder** — up to four Aniimo, scored as a team. The maths is
[`src/lib/team.ts`](src/lib/team.ts) (pure, like `chart.ts`); the UI is
[`TeamBuilder.tsx`](src/components/TeamBuilder.tsx). The team lives in the hash
(`#/team/glacy+_+hexxin`, `_` = empty slot); only saved teams go to `localStorage`.

- *Defence* scores each attacking element against the whole team: +1 per member it hits for 1.6×,
  +2 for a 2.56× hit, and the same subtracted per resist. A score of 2 or more is a threat.
- *Offence* is the best multiplier the team's attackers land on each defending element. By default
  only **DPS and Break** forms count, and only for the elements they are **built around**:
  - their **core element** — the element of their Innate skills (basic ATK and the Ultimate),
    `coreElements()`. The data has no "core skill" flag; Innate is the proxy. It is always one of
    the form's own types, and on a dual type usually only one (Thunderstorm Scorchhowl, Fire/Lightning,
    counts as Fire only). A form with no Innate moves on record falls back to its typing;
  - plus any other element they have an **outstanding** move of: `OUTSTANDING_POWER` (65) might or
    more and not a dash, glide or dodge (`isMobilityMove()`), so Thornblade's 75-might Water move
    counts but Stellarys' 74-might Chill Glide does not. The threshold sits at 65 so that
    Inferlupa's Crossfire (Fire, 65) and Budclaw/Shrubclaw's Verdant Beam (Grass, 67) count. It is
    mirrored in `scripts/lib/pages.mjs` for the static team page, so change both together.

  Two switches widen this: *Include Support, Heal & Regen* counts every role, and *Include all
  attacking moves* counts every move with might, however weak or mobile. Moves without might
  (heals, buffs, shields — even element-tagged ones) never count. Near misses worth knowing if the
  threshold is ever tuned: the 60-might Forest Whirl (Grass; Ignitis, Wisptis), Blazing Wolf
  Assault (Fire; Inferlupa) and Dark Wheel Slash (Dark; Waleetle) fall just under it.
- *Recommendations*, below the two panels, apply exactly the same rules and switches.
  **Counters** (`threatPicks()`): for the elements the team is weakest to, attackers that hit that
  element with a counted move — forms of that element first, then by the move's might.
  **Fill the gaps** (`coveragePicks()`): attackers whose counted elements land super effectively on
  what the team cannot, ranked by gaps closed (resisted ones first); tapping one fills the next free
  slot. Both list one form per species and skip species already on the team.

This is deliberately stricter than an Aniimo's own page, which scores *every* move it has: there the
question is "what is its best hit", here it is "what is this team built to cover". The static
`/team/` page restates the rule in plain JS (`damagingSkills()` in
[`scripts/lib/pages.mjs`](scripts/lib/pages.mjs)) for its counters table and FAQ — change both
together.

State lives in the URL hash (`#/aniimo`, `#/aniimo/glacy`, `#/defense/water+ice`), so any
result can be linked. A hash is used rather than paths because GitHub Pages serves no SPA fallback.
The same lookups also exist as real pages (`/aniimo/`, `/aniimo/glacy/`, `/element/water-ice/`)
written at build time — see [Static pages](#static-pages).

## The element chart

Nine elements, three bands, read **attacker → defender**:

| Result | Multiplier |
| --- | --- |
| Super effective | 1.6× |
| Neutral | 1× |
| Resisted | 0.625× |

The chart is directional — Lightning deals 1.6× to Water, but Water deals 1× back. Dark and Light are
the only pair that hit each other for 1.6×. Every element resists itself except Dark.

### Dual elements

The game does not document how two-element Aniimo take damage. Both sides are read at once and the
multipliers multiply: Wind into Dark/Grass Hexxin is `1.6 × 1.6 = 2.56×`, Earth into it
`0.625 × 0.625 = 0.39×`. That is also what [aniidex.com](https://aniidex.com/aniimo/hexxin/) shows
on every dual-element Aniimo's page (checked 2026-12-12 against Hexxin and Inferlupa, which are
pinned in the test suite). This app follows that rule, which yields five possible results: 2.56,
1.6, 1, 0.625 and 0.390625.

If the game turns out to cap or average instead, `dualRule` in
[`public/data/elements.json`](public/data/elements.json) records the assumption in one place.

## Refreshing the data

```bash
npm run sync           # official wiki + aniidex  (default)
npm run sync:wiki      # official wiki only
npm run sync:check     # dry run, no cache, writes nothing
```

`sync` re-derives everything and **refuses to overwrite the database** if validation fails, so a
broken scrape cannot silently ship.

**Local runs read a response cache** (`.cache/`), and plain `npm run sync` uses it. After a source
changes, that cache still holds the old responses, and the sync will quietly rebuild the old
roster: it finishes in about a second instead of ~15. Use `sync:check` or `node scripts/sync.mjs
--no-cache`, or delete `.cache/`. CI starts without a cache, so it is not affected.

Only the official wiki is a hard dependency. If aniidex is down, or its data stops parsing (an
exception, or a roster more than 10% shorter than the aniidex-backed forms already committed), the
run reuses aniidex's share of the committed `aniimo.json` instead: the same forms, stats, stages and
images, rebuilt by `aniidexFormsFromRoster` in [`scripts/lib/merge.mjs`](scripts/lib/merge.mjs).
That data is stale but not lost. The run warns (also as a GitHub annotation) and writes
`"staleSources": ["aniidex.com"]` into `meta.json`. Don't use `sync:wiki` as an outage workaround:
it drops the aniidex-only forms, every stat block and the downloaded fallback art.

Output lands in `public/` and is committed:

| File | |
| --- | --- |
| `data/elements.json` | The element chart. Hand-maintained; checked for internal consistency on every sync and in the tests. |
| `data/aniimo.json` | The roster: elements, roles, stats, skills. Generated. |
| `data/meta.json` | Sync timestamp, counts and per-source breakdown. Generated. |
| `images/aniidex/` | Fallback art copied from aniidex (see [Artwork](#artwork)). Generated. |

[`sync-data.yml`](.github/workflows/sync-data.yml) runs this every Monday, commits anything that
changed, and then **calls the deploy workflow directly**. It has to call it: a push made with the
default `GITHUB_TOKEN` does not trigger other workflows, so the commit cannot set off the deploy by
itself.

Two things to know about the schedule:

- GitHub disables `schedule` triggers on a repository after **60 days without activity**. A refresh
  that finds changes commits, which counts — but a long quiet spell can switch it off. Re-enable it
  from the Actions tab.
- Cron is best-effort and often runs late under load. It is a refresh, not a deadline.

You can always run it by hand from the Actions tab (**Refresh Aniimo data → Run workflow**), which
also exposes the wiki-only option.

### Sources

**[wiki.aniimo.com](https://wiki.aniimo.com/)** — official. A Nuxt app that serves a `_payload.json`
next to every route, so the scraper reads structured data rather than parsing HTML. Critically, it
tags every combat skill with its element, which is what makes the offence panel possible.

Its entry ids are only unique **within a region** (`searchKey.countryId` in the index payload):
`001` is Emberpup in Breezy Plains and Reefish in Whisperwake Isles. That decides the URL:

- Home-region pages live at `/item/<id>/<form>`, e.g. `/item/001/basic-form`.
- Other regions add the region id: `/item/001/basic-form/300301`. The bare path either 404s or, for
  a shared id, serves the *home-region* Aniimo with the same number.
- Adding the region id to a home-region page does not work either: it returns the HTML page, not JSON.

So [`scripts/lib/wiki.mjs`](scripts/lib/wiki.mjs) tries the bare path first and falls back to the
regional one, and only accepts a payload whose name matches the entry it asked for. An entry with no
working page is a warning, not a fatal error, because aniidex still covers it. (The sync broke on
2026-10-30 when the wiki introduced this; before that every page used the bare path.)

Since Season 2 (fixed 2026-12-12) two more things hold:

- **Every form carries its own region.** Squashel's Basic Form is in Breezy Plains, but its Valley
  and Prismana Forms only answer under `/item/048/valley-form/300301`. Each form's own `countryId`
  from the base page's `morphologyList` decides its URL, not the base form's.
- **An index entry is not always a Basic Form.** Season 2 Keepsakes are indexed by their Prismana
  Form and have no Basic Form page at all, so the scraper fetches whichever form the index names.

The wiki also **rewords its section headings** from time to time ("Combat" became "Combat Skills").
`sectionOf()` in `wiki.mjs` maps them back to the four names the code uses (Combat, Innate, Trait,
Mobility). Without it no move counts as offensive and the offence panel goes blank, which happened
between 2026-11 and 2026-12-12.

**[aniidex.com](https://aniidex.com/)** — community. Tracks new forms sooner than the wiki and carries
what the wiki does not publish: base stats and stage names. It is another Nuxt site, but its
`_payload.json` only holds text. The game data itself is bundled into its JavaScript as
`JSON.parse(`…`)` blocks: `pets` (every species with its forms, elements, stage, role, region and
moves) and `cpSpecies` (stats per form). The bundle names are content hashes that change with every
aniidex deploy, so [`scripts/lib/aniidex.mjs`](scripts/lib/aniidex.mjs) reads which bundles the
`/aniimo/forms/` page and one detail page load, downloads them, and recognises the data by its key.
Only the JSON is read; none of the bundled code is run.

aniidex names its role codes differently: its `TANK`, `BUFF` and `DEBUFF` are the wiki's `break`,
`sup` and `energy` (checked form by form). Its element ids are the wiki's skill element ids.

The wiki wins on anything it knows; aniidex fills the gaps. On 2026-12-12 that was 315 forms from
both and 15 from aniidex alone (e.g. Squashel's Coastal Form, Helgon's Mountain Form, and the Basic
Forms of Flameruff and Glynsera, which the wiki does not list). The two agreed on the elements of
every form they share.

Ids are built from the name and form (`squashel-coastal`), never from a source's own slug, so page
URLs survive a change of sources. If a source ever names a form differently from the wiki (the
previous community source still said "Mountain Woods" for Timberline), the same form shows up
twice, once per source: add the other name to `FORM_ALIASES` in
[`scripts/lib/merge.mjs`](scripts/lib/merge.mjs). aniidex uses the wiki's names, so it is empty today.

**Moves are shared between forms.** In the game, learning a Combat skill in one form unlocks it for
every form of that Aniimo (not for its pre-evolution). The wiki mostly lists the full pool on each
form's page already; `shareCombatSkills()` in `merge.mjs` fills in the rest, so every form of an
Aniimo has the same Combat skills. A move added that way carries `sharedFrom` (the form it is learnt
in), which the move lists show. Innate skills (basic attack and ultimate) stay with their own form,
as the wiki lists them.

**The element chart is not scraped.** It is public, small and stable, so it is hand-kept in
`elements.json`. An earlier version re-checked it against a community site's element page on every
sync, by regex over that page's English prose. That broke whenever the wording changed and
protected the data least likely to change, so it was removed. On 2026-12-12 all 81 cells matched
[aniidex's table](https://aniidex.com/aniimo/elements/). If the game rebalances elements, edit
`elements.json` by hand; `validate()` and `src/lib/chart.test.ts` catch an inconsistent edit.

Skills that carry no element at all (movement, buffs, heals, and a few utility moves) are kept but
marked non-offensive, so they never count toward coverage.

### Regions

Each form has a `region` (e.g. `"Breezy Plains"`, or `null`), and `number` is that region's dex
number, so the two are always read together. Sources, in priority order:

1. The wiki: `countryId` mapped to a name through `aniimo-country-tags-en` in the index payload.
   A form takes the region of the index entry that lists it, so Squashel's Valley Form sorts with
   Squashel even though its page lives under Whisperwake Isles.
2. aniidex's `book.id`, the same region ids, named through the wiki's table.
3. Another form of the same Aniimo that has a region.

`mergeRosters` writes the roster already sorted: by region, then dex number, base form before
variants. Regions are ordered by their lowest dex number, with the wiki's own order breaking ties.
That puts Breezy Plains (001…) before Whisperwake Isles (001…), and Season 1 Keepsakes (10002…)
after both. Forms with no region go last.

The app and the static pages **do not re-sort by number**, since numbers repeat across regions. They
group the roster as written with `byRegion()` in [`src/lib/data.ts`](src/lib/data.ts), mirrored in
[`scripts/lib/matchups.mjs`](scripts/lib/matchups.mjs). Unplaced forms show as "Other". On
2026-12-12 that was 4: Lunara/Helion and their Fennelun/Soleon transforms, which neither source
places. They move into their region as soon as a source labels them. Detail pages show the region
next to the number.

### Artwork

Official art from the wiki's CDN is preferred, with aniidex as the fallback. Three things to know,
all handled in [`scripts/lib/images.mjs`](scripts/lib/images.mjs):

- The wiki's `illustrationImage` is an **`.mp4`** VFX loop, not a still. It is kept in its own
  `animation` field so it can never end up in an `<img>`. (Nothing renders it yet — it is there if
  you want an animated detail view.)
- Round head icons for the search list are **not** in the payload. They sit next to the stage render
  under the same id (`Wiki_Aniimo_1005101.png` → `Wiki_PetHead_1005101.png`), so the URL is derived —
  and therefore verified with a `HEAD` request before it is written, because 50 forms (mostly
  Prismana and weather variants) have no head of their own. Those fall back to aniidex.
  Results are cached, so repeat syncs cost nothing.
- aniidex art is **copied, not hotlinked**. `localiseImages()` downloads each fallback image once
  into `public/images/aniidex/{heads,renders}/` and the data points at that local path
  (`images/aniidex/heads/1051202.webp`). That costs aniidex no bandwidth per visit, and its render
  URLs carry content hashes, so a redeploy there cannot break images here. Renders are fetched at
  512 px through aniidex's own resizer (the originals are 2048 px, ~0.5 MB). Files no form uses
  any more are deleted on the next sync. The app resolves the relative paths in `loadDatabase()`,
  the prerender with `abs()`.

On 2026-12-12, 315/330 stage images and 265/330 head icons came from the official CDN; 78 images
(2.1 MB) were copied from aniidex. Every entry has both, and the test suite asserts they are still
images and never hotlinks.

## Tests

```bash
npm test
```

Nine suites. The hand-kept element chart is read live; the scraped roster is read from a frozen copy
in `test/fixtures/`, so a weekly data refresh never breaks a test (refresh it on purpose with
`npm run fixtures`):

- `src/lib/chart.test.ts` — matchup maths, including a 729-case check that dual-element order never
  changes the result, and the dual-element numbers aniidex shows for Hexxin and Inferlupa.
- `src/lib/data.test.ts` — database integrity. Every Aniimo has 1–2 known elements, every offensive
  skill has a valid element, and off-element moves survive the merge. This is what catches a bad scrape.
- `src/lib/team.test.ts` — team scoring on synthetic forms worked out by hand: defence scores, the
  core-element / outstanding-move rule and both switches, benched supports and minor moves, the
  recommendations, and share-link round trips.
- `scripts/lib/merge.test.ts` — the aniidex fallback rebuilds the committed roster exactly, and
  Combat skills are shared across an Aniimo's forms (but not Innate ones, nor across evolutions).
- `src/App.test.tsx` — renders the app against the real data: search, routing to a form's own page,
  deep links, the roster grid, the chart, and the handover from a prerendered page.
- `src/components/AniimoDetail.test.tsx` — the move scoring behind that page: STAB, dual targets,
  ranking by effective power, and moves with no power sinking to the bottom.
- `scripts/lib/matchups.test.ts` — the prerenderer restates the matchup maths in plain JS; this
  checks it against `src/lib/chart.ts` for every attacker against all 45 defender combinations.
- `scripts/lib/tile.test.tsx` — the Aniimo tile is written twice, as a component and as a template.
  This renders the same form through both and compares the tag structure and every class and `data-`
  hook the stylesheet reads. Both cross-boundary suites live under `scripts/` because they reach into
  the plain-JS half of the build, which `tsconfig.json` deliberately leaves out.
- `scripts/lib/graph.test.tsx` — the element graph is also written twice. This holds both halves to
  the same geometry for every element and the same markup at rest and with an element selected, and
  checks the hand-placed layout: every strong matchup drawn, no arrow through a node it does not
  touch, no more than the two crossings the layout has, and the pin / unpin / Escape behaviour.

## Static pages

The app renders in the browser, which means a crawler that does not execute JavaScript is served an
empty `<div id="root">`. Google runs JavaScript; most of the AI crawlers that now answer questions
like *"what is Glacy weak to"* do not. So `npm run build` runs
[`scripts/prerender.mjs`](scripts/prerender.mjs) after `vite build`, which writes a real page for
every lookup the tool supports:

```
/                          types: calculator, the relation graph, every element at a glance
/chart/                    retired; a noindex redirect stub to / so old links keep working
/element/fire/             ×9   weak to / resists / strong against, the graph with Fire selected,
                                and every Fire Aniimo
/element/fire-earth/       ×36  dual pairings (the 9 no Aniimo has are noindex)
/aniimo/                   every form as a tile, and every form's weakness in one table
/aniimo/glacy/             ×330 matchup table, move coverage, stats
/team/                     team builder; statically, the best counters per element and how teams are scored
404.html, robots.txt, sitemap.xml, llms.txt
```

`/aniimo/` is the landing page for *"what is every Aniimo weak to"*. It carries the same tile grid
the app shows, written statically, then a plain table of all forms with their elements, what
deals each the most damage and what it resists, and a count of how many forms each attacking element
is super effective against. The tiles say it in icons, so each one also states its spread in a
sentence for a screen reader, and the table states it again in plain view — an icon grid is not
something a crawler can read. The same per-form list is appended to `llms.txt`, one line each.

Each page leads with the answer as a plain sentence — *"Fire is weak to Water and Earth"* — before
any table, because that sentence is what gets quoted. All of it is generated from
`public/data/*.json`, so a data refresh updates all 274 pages with no page-specific code.

**None of it is committed.** It lands in `dist/`, which is gitignored and rebuilt by CI on every
deploy. The only new source file is the generator.

The app does not replace these pages, it mounts above them. Only the parts it genuinely duplicates
are marked `data-app-owns` in the generated HTML and removed once the database has loaded; the
heading, summary, questions and cross-links stay, so a crawler that renders JavaScript reads the
same page as one that does not. Each page also declares its own route in `window.__ROUTE__`, which
is how `/aniimo/glacy/` opens on Glacy with no hash in the URL.

The generator fails the build on a broken internal link, and warns about titles and descriptions
that a search result would truncate.

### Changing the domain

[`scripts/lib/site.mjs`](scripts/lib/site.mjs) holds `ORIGIN` and `BASE_PATH`, and nothing else in
the build reads the URL. Pointing a custom domain at the deployment means editing those two lines
and adding a `CNAME` file to `public/`.

Two things only work from a domain root, so on `github.io/<repo>/` they are written but ignored:
`robots.txt` and `llms.txt`. Submit `sitemap.xml` through Google Search Console and Bing Webmaster
Tools directly until then — an absent `robots.txt` means *crawl everything*, so nothing is blocked
in the meantime.

### Verifying ownership

Search Console and Bing hand you a `<meta>` tag for the home page. Paste it into
[`index.html`](index.html) and rebuild: the generator replaces that head wholesale, but it copies
any ownership tag (`google-site-verification`, `msvalidate.01`, `*-site-verification`) onto every
page it writes. It says so in the build output, which is the quickest way to tell the tag was
picked up:

```
  carrying over 1 site-verification tag(s) from index.html
```

Nothing else edited in `index.html` reaches the deployed pages.

### Share images

Aniimo pages use the official stage render as their `og:image`, so they make a real card when
linked. The other pages have no image unless `public/og.png` exists (1200×630); drop one in and the
generator picks it up on the next build.

## Deploying

[`deploy.yml`](.github/workflows/deploy.yml) builds and publishes `dist/` to Pages on every push to
`main`, after running the tests. Enable it once under **Settings → Pages → Source → GitHub Actions**.

`vite.config.ts` uses a relative `base`, and the prerenderer rewrites each page's asset URLs to its
own depth, so the build works from a Pages project sub-path without naming the repository anywhere.

## Layout

```
src/
  aniimo-dark.css     the design system as delivered - tokens, then components
  aniimo-site.css     extensions to it for the parts the design did not cover
  aniimo-icons.svg    element and role glyphs, inlined into every page
  lib/chart.ts        matchup maths (no React, no DOM)
  lib/data.ts         loading, search ranking
  lib/graph.ts        the element graph's layout and geometry (no React, no DOM)
  lib/team.ts         team defence / offence scoring and recommendations (no React, no DOM)
  lib/useHashRoute.ts URL state
  components/         combobox, roster grid, one Aniimo's page, defence, chart, element graph,
                      team builder
scripts/
  sync.mjs            orchestrates a refresh, validates, writes
  lib/wiki.mjs        official wiki  (Nuxt payloads)
  lib/aniidex.mjs     aniidex.com    (JSON blocks in its script bundles)
  lib/devalue.mjs     rehydrates Nuxt's flattened payload format
  lib/merge.mjs       merge, shared Combat skills, validation, and the aniidex fallback
  lib/images.mjs      verifies official head icons, copies aniidex fallback art
  prerender.mjs       writes the static pages, sitemap, robots and llms.txt
  lib/site.mjs        where the site lives (the only place a URL is written)
  lib/matchups.mjs    matchup maths in plain JS, mirrored from src/lib/chart.ts
  lib/tile.test.tsx   holds the two Aniimo tile renderers to the same markup
  lib/graph.mjs       the element graph for the static pages, mirrored from src/lib/graph.ts
  lib/graph.test.tsx  holds the two graph renderers to the same geometry and markup
  lib/html.mjs        page shell: head tags, structured data, chrome, icon sprite
  lib/pages.mjs       the body of each kind of page
public/data/          the generated database
```

Both scripts are plain Node with no dependencies and do not import anything from `src/`. That is
why the matchup maths is restated in `lib/matchups.mjs` rather than imported, and why
`scripts/lib/matchups.test.ts` exists to keep the two honest. The one exception is
`src/aniimo-icons.svg`, which `lib/html.mjs` reads as a file rather than imports.

## Styling

Plain CSS with custom properties, no framework and no build step of its own. Two files, loaded in
this order:

- `src/aniimo-dark.css` - the delivered design system, kept byte-for-byte as handed over so it can
  be diffed against a redelivery. Tokens in section 1, components after.
- `src/aniimo-site.css` - everything the design canvas did not cover: the prerendered article
  pages, the combobox, the roster tiles, one Aniimo's page, the move list, the band groupings. No
  new colours or fonts.

`src/main.tsx` imports both, Vite bundles them into one hashed stylesheet, and `prerender.mjs`
lifts that `<link>` out of `dist/index.html` onto all 274 generated pages. So the static page and
the app that mounts on top of it are painted by the same file and cannot drift apart.

Two mechanisms carry all the colour, and neither writes a hex into markup:

- an element is tinted by a `data-el="fire"` ancestor, which sets `--el-rgb`
- a multiplier is coloured by `data-verdict`, set from the number server-side: `bad` above 1x,
  `good` below, `flat` at exactly 1x. `verdict()` exists twice - `src/lib/chart.ts` for the app and
  `scripts/lib/html.mjs` for the prerenderer - and both must agree.

The element palette lives in `aniimo-dark.css` section 2. `public/data/elements.json` carries the
same nine values for the few places CSS cannot reach; change one, change the other.

The Aniimo tile is one of two pieces of markup written twice — `<Tile>` in
[`src/components/AniimoGrid.tsx`](src/components/AniimoGrid.tsx) and `aniimoTile()` in
[`scripts/lib/pages.mjs`](scripts/lib/pages.mjs) — because the app's version replaces the static one
in place on `/aniimo/`. Same classes, same nesting, same order, one `.tile` block styling both. The
matchup maths behind it is not duplicated by hand: `spreadByBand()` and `extremes()` are mirrored
like the rest, and [`scripts/lib/matchups.test.ts`](scripts/lib/matchups.test.ts) compares their
output — `BANDS` included, since a tile prints a band's `label` as a column heading from whichever
side rendered it. The markup itself is held together by
[`scripts/lib/tile.test.tsx`](scripts/lib/tile.test.tsx), which renders both and diffs the
structure.

The element graph is the other: `<ElementGraph>` in
[`src/components/ElementGraph.tsx`](src/components/ElementGraph.tsx) and `graphCard()` in
[`scripts/lib/graph.mjs`](scripts/lib/graph.mjs), with the layout and path geometry mirrored between
`src/lib/graph.ts` and that same file. The app's copy replaces the static one on the home page; on an
element page the static copy stays, drawn with that element selected, and its nodes link to the
other element pages. [`scripts/lib/graph.test.tsx`](scripts/lib/graph.test.tsx) holds the two to the
same geometry for every element and diffs the markup the same way the tile test does.

## Caveats

- Dual-element handling is an inference, not documented game behaviour. See above.
- A combat skill with no element on either source is excluded from coverage, and `npm run sync`
  lists it as a warning. On 2026-12-12 there were none.
- Dex numbers are per region, not global; see [Regions](#regions).
- Artwork is hotlinked from the source CDNs rather than vendored, and falls back to a monogram if a
  request fails.
- `robots.txt` and `llms.txt` are only read from a domain root, so they do nothing on the current
  `github.io/<repo>/` URL. See [Changing the domain](#changing-the-domain).
- Not affiliated with Aniimo or Pawprint Studio.
