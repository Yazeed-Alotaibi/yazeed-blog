# Schedule health checker

`https://yazeed.blog/schedule-health-checker.html` reads a project schedule in
the browser, runs 24 checks, compares revisions, drafts review comments and
replays a project update by update. English and Arabic. `yazeed.blog/checker` is
a short link to it, set in `.htaccess`; add `?lang=ar` for Arabic.

This file covers the design, the method, its sources, how to use it, what was
tested and what was not. Read **Not verified** before you make a claim about
the tool.

## Use it

1. Choose a schedule or open a made-up project.
2. For a spreadsheet, check the columns and enter the data date.
3. **Overview** gives the score and the first things to look at. **Checks**
   explains each result and holds the limits. **Activities** is the full list,
   which can be grouped by WBS. **Views** names a set of columns, order, grouping
   and filters, and can save them to a file.
   **Timeline** draws the dates in the file. **Network** draws the critical
   activities and the links between them.
4. Add earlier revisions. **Compare** lists what changed. **Replay** steps
   through every revision and shows how far each one moved the finish or a
   milestone. It leaves out open files that look like another project.
   **Save image** on a chart downloads it as a PNG. The timeline saves the part
   on screen; the network saves whole.
5. **Review** drafts comments. Accept, edit or reject each one, then download
   the register or print a report as a PDF.

| Key | Does |
|---|---|
| `Alt` + `1` to `8` | Changes the screen |
| `Esc` | Closes the activity panel. Leaves presentation mode |
| Arrow keys | Move through the replay slider |

| File | Read |
|---|---|
| P6 `.xer` | Projects, activities, links, calendars, constraints, float, resources. An `.xer` carries no separate baseline project here, so use another revision as the baseline |
| P6 `.xml` | The same, plus baseline projects inside the file |
| Microsoft Project `.xml` | Tasks, links, calendars, constraints, baseline 0 |
| `.xlsx`, `.csv` | One row per activity. The columns are matched by name and can be changed. There is no calendar, so Monday to Friday is used for the page's own path |
| `.mpp` | Not read. In Microsoft Project, use Save As, XML Format |

Limits: 80 MB per file and 120,000 spreadsheet rows. See `LIMITS` in
`src/checker/model.js`.

## Architecture

```
file ─► reader ─► schedule (model.js) ─► checks ─► report ─► screens, exports
        in a worker                      compare, history, review
```

| File in `src/checker/` | Job |
|---|---|
| `model.js` | The schedule contract, dates, calendars, working-time clock |
| `import.js` | Finds the format from the content, not the file name |
| `primavera.js`, `msproject.js`, `table.js`, `xml.js` | Readers |
| `cpm.js` | The page's own critical path calculation |
| `network.js` | What the network diagram draws, and where |
| `tree.js` | Activities grouped by WBS, with the totals in each heading |
| `views.js` | Saved views of the activity table, and the file that holds them |
| `checks.js` | The rules, their limits and sources, and the score |
| `compare.js`, `history.js` | Two revisions, and a series of them |
| `review.js`, `review-text.js` | Comments, decisions, reports, wording in two languages |
| `group.js` | Which opened files are updates of one project, so they share one review: a matching project name or ID, or at least 3 shared activities covering half of the smaller file. Two projects built from one template can share a review |
| `demo.js` | Four invented projects, 12 revisions, with planted faults |
| `core.js` | Bundled once; runs in the page and as the worker's source |
| `ui/` | React screens. `words.js` holds the language switch, `ar.js` the Arabic |

`tools/checkerpage.js` builds the one self-contained HTML file with the React
and esbuild already installed for the simulation.

### Choices that differ from the brief

| Brief suggested | Built | Why |
|---|---|---|
| TypeScript | JavaScript and JSX | The site has no TypeScript. The engine runs in Node tests without a build |
| Papa Parse, SheetJS, an XER library | Own readers | Two needed formats are plain text and the third is zip plus XML, which browsers unpack. One less supply chain on a page that handles confidential files |
| TanStack, ECharts, D3, Radix, Motion | Small own table, SVG charts and native HTML controls | Fixed-height rows and simple charts did not justify the added size |
| React Flow, ELK (for the network diagram) | A small own layout, drawn as SVG lines and buttons | On 28 December 2026 ELK alone was 454 kB compressed and React Flow about 91 kB, against 208 kB for the whole page |
| pdf-lib | Browser print with a print stylesheet | It shapes Arabic correctly and keeps text selectable |
| IndexedDB | Nothing stored | A review is saved to a file when the user chooses |

## Method

**Unknown is not zero.** `null` means the file did not say. A check without its
data is marked "Not checked" and never passes.

**The file's own float and dates are shown.** The page also calculates a path
to test the network. The conventions are listed at the top of `cpm.js`:
retained logic, each activity on its own calendar, lags on the predecessor's
calendar. A P6 file is calculated the way P6 does it: by the clock with its
shifts, with its own choice of lag calendar, float measured from the
must-finish-by date, and logic that runs on through work finished out of
sequence. Other formats are calculated in parts of a day without these.

**Network diagram.** It draws unfinished activities whose float in the file is 0
or less, and marks the longest path the page calculated. The two can differ:
path activities with more float in the file are counted and marked by a dotted
line. A second view draws only that path. Columns follow the logic and are not a time
scale. At most 400 activities are drawn, the path first and then the earliest
starts, and the screen says when some are left out.

**Limits.** Every share limit can be changed. The 0.95 of CPLI and BEI, the 600
days of the path test and its 2% tolerance are fixed. Three checks have no limit
and are for information.

**Score.** A check inside its limit keeps its weight. Over the limit it loses
half at once and the rest over the next `SPAN` percentage points. Whole-schedule
tests are all or nothing. The score is points kept over points that could be
earned by the checks that ran. No score is shown below 50% coverage. The
weights are this site's own judgement and have no outside source. "DCMA points
only" sets the weight of every other check to zero.

**Matching revisions.** Two P6 files match by activity ID first, then by P6's
internal number. Two Microsoft Project files match by their unique ID.
Spreadsheets match by ID. A Microsoft Project file matches another format only
if the names agree too, because its ID is a row number. Anything uncertain is
listed for a person to decide, and counts as added and deleted until then.

**What the page will not say.** It reports variance. It does not say who or
what caused it, quote contract duties, choose a review code, or decide a right
to more time.

### Rules and sources

`checks.js` holds each rule with its limit and `source`; the page shows both.

| Source | Used for | Read by the author of this file |
|---|---|---|
| [DCMA-EA PAM 200.1](https://mosaicprojects.com.au/PDF-Gen/DCMA-PAM-200-1.pdf), October 2012, sections 3.1.2.3, 3.1.2.4 and 4 (a mirror; the dcma.mil link did not open) | Points 1 to 14: limits of 5% missing links, 0 leads, 5% lags, 90% finish-to-start, 5% fixed dates, 5% high float (44 days), 0 negative float, 5% long activities (44 days), 0 invalid dates, 5% missed, CPLI and BEI of 0.95 | Yes. The limits match. The counting rules differ as listed below |
| [GAO Schedule Assessment Guide, GAO-16-89G](https://www.gao.gov/products/gao-16-89g), December 2015 | Dangling logic, circular links, near-critical work, updating with progress | Yes |
| [P6 XER Import/Export Data Map Guide](https://docs.oracle.com/en/industries/construction-engineering/primavera-p6-project/26/p6-xer-proj/p6-eppm-xer-import-export-data-map-guide-project.pdf), G57491-01, October 2026 | Field names | Yes |
| [Microsoft Project XML schema](https://learn.microsoft.com/en-us/office-project/xml-data-interchange/xml-schema-for-the-tasks-element) | Field names and codes | Yes |
| MPXJ source | Checking code values only. No code was copied | Relevant parts |
| AACE 29R-03 (forensic analysis), 49R-06 (critical path), 78R-13 (baseline review) | **Nothing.** Listed as further reading | Titles only |

Known differences from the DCMA pamphlet:

- It leaves milestones out of every metric. The page keeps them in the
  unfinished activities and says so.
- Point 5 counts Start No Later Than and Finish No Later Than as hard. The page
  counts them only when the user ticks that setting, and "DCMA points only"
  does not tick it.
- Point 8 uses baseline duration, and only for work whose baseline start is in
  the detail planning window. The page uses original duration for all
  unfinished work.
- Point 1 has no exemption for a project start and finish. The page allows one
  of each.
- Point 11 leaves out activities with no baseline start or finish. The page
  needs only the baseline finish.
- Point 12 names no size of delay. The 600 days and 2% are the page's choice.
- Point 13 measures to the next milestone. The page measures to the latest
  unfinished finish.

This is why the page makes no claim of DCMA or GAO compliance.

## Privacy and safety

- Files are read in the tab. There is no upload, no storage and no AI.
  `tests/checkerpage.js` fails if the source gains a network, storage or HTML
  injection call.
- Google Analytics counts the visit, as on every page of the site. It receives
  no file name, activity name or result.
- XML with a DOCTYPE is refused. Zip contents, columns, rows and file size are
  capped.
- Text from a file is shown as text. Excel cells are typed as text; In CSV
  files, a sign that a spreadsheet could run as a formula gets an invisible mark
  in front. Numbers stay numbers.

## Tests

`node tools/check.js` regenerates the page and runs everything. On 28 December
2026: 5,197 of 5,197 checks in the suite, plus the 23 asynchronous `.xlsx`
checks.

| Suite | Covers |
|---|---|
| `checker-engine.js` | Path calculation against known answers and a second calculation; every rule |
| `checker-read.js` | Every reader, blank values, damaged and hostile files. Six deliberate breaks in the readers were all caught |
| `checker-compare.js` | Matching, changes, history |
| `checker-review.js` | Comments, decisions, carry-over, exports, saved reviews |
| `checker-demo.js` | Planted faults in the demos; each file reads back the same |
| `checker-network.js` | Which activities the diagram draws and where: nothing overlaps, links run forward, loops and the 400 limit |
| `checker-tree.js` | WBS groups: order, totals, closed groups |
| `checker-views.js` | Saved views: what is kept, and damaged or foreign files |
| `checker-arabic.js` | No text or engine sentence is left without Arabic. It cannot judge the wording |
| `checkerpage.js` | The page matches its source and cannot send or store a schedule |

Checked by hand-written browser scripts in Chromium, not kept in the repository:

- all seven screens, English and Arabic, light and dark, with no console error
- no sideways scroll from 360 to 2,560 px
- axe-core 4.14.1 with no violations at 1,440 and 412 px. It finds only part of
  what WCAG 2.2 AA asks, so this is not a conformance claim
- opening a demo, changing screens, the activity panel and replay by keyboard
- every import format, drag and drop, several projects, stopping a large file
- no request to another host and nothing stored, from opening to export.
  Analytics is off on localhost, so its traffic was read in the code instead
- every download opened in LibreOffice and openpyxl; the register printed to PDF

### Speed

Chromium 159 on a 4-core cloud machine, median of three runs. A phone or an
older laptop will be slower.

| Activities | File | Open to Overview | Slowest screen change | Memory |
|---|---|---|---|---|
| 1,000 | 0.2 MB | 0.14 s | 0.05 s | 5 MB |
| 10,000 | 2.0 MB | 0.84 s | 0.05 s | 13 MB |
| 50,000 | 10.6 MB | 1.9 s | 0.07 s | 50 MB |
| 100,000 | 21.3 MB | 3.1 s | 0.13 s | 95 MB |

Scrolling the activity list stayed near 60 frames a second at every size.
`node tests/checker-bench.js` times the engine alone.

## Compared with MPXJ

`node tools/mpxj-check.js` compares the page's own path with the schedulers in
[MPXJ](https://www.mpxj.org/) 16.12.2. It takes your own files as arguments, or
runs the 12 made-up revisions. It needs Java and the MPXJ jars; see the top of
the script. Result on 28 December 2026, 1,251 unfinished activities:

| Demo files | Early finish differs | Total float differs |
|---|---|---|
| As built (calendars of 8 and 10 hours) | 11 | 786 |
| Every calendar set to 8 hours | 9 | 9 |

- **Different daily hours.** MPXJ works by clock time, the page by parts of a
  day. A successor can start in the last hour a longer shift has left that day,
  so dates move by up to a few days and float by a fraction of a day.
- **Work finished out of sequence.** All 9 differences at equal hours are in
  `water-update-3`. An activity is finished while its predecessor has not
  started. MPXJ still carries that logic to the successors, 40 days later. The
  page did not. P6 does too, so for P6 files the page now carries it as well.
  The figures above are from before that change.

The demo files' stored dates and float come from the page's own generator, so
their agreement with the page proves nothing.

## Compared with P6

Run on 28 December 2026 against public files. They are not in this repository,
and neither is the script, so this is a record and not a repeatable test.

**One P6 6.0 export of 4,217 activities**, nothing started, compared by day with
the dates and float stored in it:

| Measure | Exact | Within one day |
|---|---|---|
| Early finish | 96.4% | 98.4% |
| Early start | 80.3% | 97.8% |
| Late finish | 86.7% | 90.4% |
| Total float | 73.9% | 91.4% |

Two rules in the page's path come from this file. Before them, no early finish
matched and late finish matched 48%.

- Until work starts, nothing begins before the project's planned start. Oracle's
  guides say scheduling starts at the data date and do not mention this, so it
  rests on this one file.
- A finish milestone's late finish is the close of a day its own calendar works.

**Made-up schedules scheduled in P6 23.12** by the author of
[cpp-cpm-engine](https://github.com/danafitkowski/cpp-cpm-engine), built to
stress P6 features. `node tools/p6-check.js <folder>` repeats this comparison;
the top of the script says where the files come from. Result on 28 December 2026:

| Schedules | Files | Activities | Early finish, same day | Total float, exact | Total float, within a day |
|---|---|---|---|---|---|
| Only what the page reads | 43 | 782 | 95.4% | 86.3% | 94.6% |
| All | 359 | 9,321 | 42.2% | 27.1% | 46.1% |

The page used to match float far less often. On the 528 activities it could be
compared on before, exact float went from 16.7% to 83.3% and early finish from
50.9% to 94.1%. The causes, in order of what they explained:

- The page counted in parts of a day and P6 counts in hours.
- It ignored the must-finish-by date, which P6 measures float from.
- It ignored the lag calendar chosen in P6.
- It stopped the logic at finished work and at start-to-start links from work in
  progress. P6 carries both on.

The float type set in P6 made no difference. What is left is mostly lags that
cross calendars with different hours. The table above for the 4,217 activity
export was made before this change and has not been run again.

The page does not read suspend dates, As Late As Possible, resource calendars,
expected finish dates or progress override. The report names each of these when
a P6 file uses it. The lag calendar is read from `.xer` only; a P6 `.xml` is
calculated with the predecessor's calendar.

## Not verified

- **No comparison with a P6 schedule that has real progress, or with Microsoft
  Project.** See the P6 comparison above for what was compared. The path
  calculation is also tested against known answers and a second reference
  calculation in the tests. The demo files open in MPXJ, not in P6.
- **The Arabic was not reviewed by a professional translator.**
- Not tested on a physical phone, in Safari or Firefox, with a screen reader,
  or in desktop Excel. Workbooks were opened with LibreOffice and openpyxl.
- Not reviewed by a lawyer or a claims specialist.

## Not built

`.mpp` files, right-to-left layout inside
Arabic Excel files, comment trends between
reviews, two replays side by side, stored projects.

## Next steps

1. Export one schedule with real progress that you are allowed to use from P6,
   with its schedule log. Compare float and dates with the page, and record the
   differences here.
2. Have an Arabic-speaking planner read every screen and one full report.
3. Decide on the DCMA differences above, starting with No Later Than.
4. Try the page on a phone, in Safari and with a screen reader.
5. Then decide which item under **Not built** people ask for.

## Handover

Published on 28 December 2026; see [LOG.md](LOG.md). For the whole site, see
[HANDOVER.md](HANDOVER.md). Run `node tools/check.js` before a commit. To add a check: add the rule to
`RULES`, its Arabic to `review-text.js` and `ui/ar.js`, a known-answer test to
`tests/checker-engine.js`, and update the count in both guides. The tests fail
if one of these is missing.
