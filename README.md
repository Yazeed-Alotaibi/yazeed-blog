# yazeed.blog

Project management tools by **Yazeed Alotaibi** (PMI-RMP · PRINCE2), published
at **[yazeed.blog](https://yazeed.blog)**.

A calculation desk of **14 domains, 34 calculators and 103 metrics** — earned
value, risk, estimation, schedule and quality — each with its formula, a live
chart, and a one-click export to a real Excel workbook with a native editable
chart in it. Everything computes in the visitor's browser.

The browser-local Project Register keeps named projects and their readings
separate. CSV or JSON data can be checked in a preview before an explicit merge
or replacement, and each project can move between browsers as a JSON sync file.
On browsers with the Web Locks API, one open tab owns project saving at a time;
other tabs remain usable for temporary calculations until that writer closes.
Project saving is disabled when that safety primitive is unavailable.

## How the site is built

The current site serves committed HTML from the repository root. The
commit-time assembler inlines modular source from `src/`. Frameworks,
dependencies, and third-party services are allowed when they improve the
result. See `AGENTS.md` for the quality and performance criteria.

The generators assemble the homepage, produce standalone calculators and a
static text mirror, and bundle the Hold the Line simulation with React and
esbuild. The game uses the same local fonts as the desk. All pages run from
static files.

## The loop

Use Node.js 22 or later and npm. Install the game packages once per checkout
and again whenever `src/game/package-lock.json` changes.

```bash
npm ci --prefix src/game
node tools/check.js
```

Run that after any change. It regenerates the pages, rewrites the static
mirror, and runs the full test suite, in that order because each step reads the
one before it. One command instead of three in a particular sequence.

```bash
node tools/check.js --verify    # change nothing; fail if committed output is stale
```

Then look at the site, because the tests never do:

```bash
python3 -m http.server 4173 --bind 127.0.0.1
```

The project targets high-end phones. Use the Galaxy S24 Ultra as the
reference device when measuring Hold the Line performance.

Open [Hold the Line](http://127.0.0.1:4173/project-management-simulation.html)
from the homepage or the earned value, expected monetary value and float
calculators. The URL fragment selects the scenario. Reloading returns to the
charter. When local storage is available, the game keeps the best grade for
each scenario and game version.

The 3D site opens enlarged. Swipe sideways to orbit and vertically to scroll.
Use the camera controls to tilt or zoom.
The corner button changes the view size for the rest of the run.
With a camera button focused, use the arrows, plus, minus and Home.
Blueprint shows the full design. Watch build replays the earned
milestones at close-out. Pausing motion or enabling reduced motion keeps
manual camera controls available.

The site targets 60 draws per second on the reference phone. WebGL 2 draws
the scene locally. A 2D illustration keeps the game playable if WebGL is
unavailable or its context is lost.

Try [the crane scenario](http://127.0.0.1:4173/project-management-simulation.html#CRACK)
with `ACACCD` for the first six months to hire a mobile crane. On a replay,
use `ACACCC` to see the crane fail. Each seed keeps its answer order.
The simulation loads the site analytics tag only on the canonical origin.

The [schedule health checker](http://127.0.0.1:4173/schedule-health-checker.html)
reads Primavera P6, Microsoft Project, Excel and CSV schedules in the browser.
Its design, method and limits are in `docs/schedule-health-checker.md`.

## A green test run does not mean it works

The current suite has two gaps that need a rendered or application-level check.

- **No chart is ever drawn.** The chart builders are pure functions returning
  spec objects, and coverage stops there. A CSS rule once zeroed a plot's width
  and stranded all thirty charts on their empty state permanently, with the
  suite green throughout.
- **No workbook is ever opened.** The export tests check the ZIP, its parts and
  its CRCs, but nothing opens the file. Excel rejects out-of-order XML that
  every one of those assertions accepts.

So open the page and look at it — **in a foreground tab**. Charts build from an
`IntersectionObserver`, and Chrome defers those callbacks in a hidden or
backgrounded window. Checked headlessly, every chart appears dead. That false
alarm has been raised here once already.

## Adding a calculator page

```bash
node tools/newpage.js <slug> --card <calculator-id>
```

That handles the mechanical edits — prose stub, manifest entry, and the link
from the desk. You then write the prose (1,000 words minimum, enforced) and
replace the placeholder title and description, then run `node tools/check.js`,
which generates the page itself and the sitemap row that goes with it.

To start a new feature type, including a guide, checklist, or matrix, use
`node tools/newfeature.js`; it creates a scoped feature directory and draft
registry entry without changing shipped output.

## What lives where

| Path | What it is |
|---|---|
| `index.html` | Generated, committed artifact: the desk, calculators, and Excel writer |
| `src/` | Canonical modular authoring source and feature registry |
| `*.html` (root) | Generated standalone calculator and simulation pages, committed and served as-is |
| `404.html`, `og.png`, `hold-the-line-og.png`, `robots.txt`, `sitemap.xml`, `fonts/`, `.htaccess` | The rest of the deployed surface |
| `content/` | Long-form prose and the page manifest |
| `tools/` | The commit-time generators, plus `check.js` and `newpage.js` |
| `tests/` | Node test suites including generated page checks |
| `docs/`, `design/` | Reference material and design sources |
| `AGENTS.md` | **The source of truth** for how this project works |

Everything below the root HTML files is repository furniture. `.htaccess`
answers 404 for those paths, so none of it is reachable on the live site.

## Deploying

`main` is the published site — **merging is deploying**. Hostinger redeploys on
a push to `main`, and takes a couple of minutes, so checking the live URL
immediately shows you the *previous* commit and looks exactly like a broken
deploy.

## Working with Claude Code or Codex

Both read `AGENTS.md`; `CLAUDE.md` just imports it, so there is one copy of the
rules and never two that disagree.

A shared `site-workflow` skill describes this loop to both agents, and Claude
Code additionally has `/check`, `/new-page` and `/publish` as slash commands.
`.claude/settings.json` pre-approves the project's own scripts and read-only
git, so routine work stops asking permission, and denies `git add -A` and
pushing to `main` — the two mistakes that are expensive here rather than merely
annoying.

## Licence

Fonts under `fonts/` ship under the SIL Open Font License; see
`fonts/OFL.txt`. The site content and code have no licence declared yet.
