# Log

What shipped, newest first. Dates are UTC. Entries before 28 December 2026 were
written afterwards from the Git history. For where things stand now, see
[HANDOVER.md](HANDOVER.md).

## 29 December 2026: saved pictures in Safari's engine

- Save image no longer prints an Arabic month over its year, and ends a cut
  activity name in three dots, in WebKit.

**Checked:** 5,411 of 5,411 tests, and the timeline picture in WebKit, Firefox and
Chrome in English and Arabic. WebKit on Windows stands in for Safari, which was
not tried itself.

## 29 December 2026: schedule health checker, version 2

Commits `473fba1..775a32f`. Published with the owner's approval.

- P6 files are calculated by the clock and with P6's own rules, so float matches
  P6 far more often.
- New: a network diagram of the critical activities, activities grouped by WBS,
  saved table views, a chart of how far each revision moved a date, and Save
  image on the charts.
- Replay follows a Microsoft Project milestone by its unique number, and leaves
  out open files that look like another project.

**Checked before release:** 5,411 of 5,411 tests, and the new features in Chrome
in English and Arabic. On the 528 activities of one public P6 export, total float
matches P6 exactly on 83% (before: 17%) and within a day on 92% (before: 47%).

**Known limits:** Save image was not tried in Firefox or Safari. The float change
was not rerun on the 4,217-activity export. No accessibility scan was run.

## 28 December 2026: checker path compared with P6

Commits `9f512c3..19135ec`. Published by the owner.

- The page's own path starts at the planned start when nothing has started and
  the data date is earlier. A finish milestone's late finish stays on a day its
  calendar works.
- The report names P6 features the path does not read: suspend dates, As Late As
  Possible, resource-dependent work, expected finish dates and uneven calendars.
- The same push carried a development script that compares the path with MPXJ,
  notes on the DCMA pamphlet, and shared interface packages for later work.

**Checked:** 5,259 of 5,259 tests. The live checker page and homepage match
`19135ec`, and the new warnings showed there in English and Arabic.

**Known limit:** compared with one P6 export that had no progress. See
[schedule-health-checker.md](schedule-health-checker.md).

## 28 December 2026: checker fixes

Commits `a08cc69..70a0af8`. Published with the owner's approval.

- Reviews follow a project across updates, including Excel and CSV files, stay
  apart between projects, and survive closing a file.
- Checks no longer pass on data they could not read, and say why they could not
  run.
- Hardened the file readers and the date calculation against damaged or unusual
  files.
- Filled gaps in the Arabic wording.

**Checked before release:** 5,238 of 5,238 tests, and all seven screens opened
in a browser at desktop and phone widths.

**Known limit:** two projects built from one template, with the same activity IDs
and names, share a review.

## 28 December 2026: schedule health checker

Commit `43a948f`, [pull request 9](https://github.com/Yazeed-Alotaibi/yazeed-blog/pull/9).
Published with the owner's approval.

- Added `schedule-health-checker.html`: P6, Microsoft Project XML, Excel and CSV
  files, 24 checks, comparison, review comments and replay, in English and Arabic.
- Added a homepage card and the short links `/checker`, `/game` and `/cv`.
- Added this log and the handover.

**Checked before release:** 5,202 of 5,202 tests, every screen in both languages,
every import and export, and the redirects on a local Apache.

**Checked on the live site:** the pages matched the commit, the short links
worked, and all seven screens opened without errors. Opening a made-up file and
downloading eight reports sent Analytics a page view and a scroll event, with no
schedule data.

**Fixed on the way:** the printed Arabic register was cut off at one side, P6
calendars ignored holidays inherited from a base calendar, and the brand link had
no name for screen readers on phones.

**Decisions**

- No AI and no upload. Files stay in the browser.
- The score is the site's own, with no claim of DCMA or GAO compliance.
- A page on the main site, not a subdomain: one site to maintain.
- Short links are 302s, so a printed address can change target.

## 20 December 2026: Hold the Line 1.0

[Pull request 8](https://github.com/Yazeed-Alotaibi/yazeed-blog/pull/8), then
follow-up commits to `5f2a92a`.

- Released the simulation, linked with the desk and calculators, with a 3D
  building and a share card.
- Fixed scrolling and focus on phones.

## 18 December 2026: simulation engine and security header

- Built the simulation engine, its event deck and automated play tests.
- Raised HSTS to one year. Improved contrast and keyboard focus on phones.

## 1 to 4 September 2026: calculator pages and redesign

- Added eleven calculator pages, Google Analytics and a branded 404 page.
- Added project workspaces with import and sync, and chart inspection.
- Shipped the Command Deck redesign.

## 25 July 2026: first redesign

- Redesigned both pages in a drafting-sheet style
  ([pull request 3](https://github.com/Yazeed-Alotaibi/yazeed-blog/pull/3)).

## Add an entry

Put it at the top: the date and a name, the commit or pull request, what changed,
what was checked, and any decision a later reader would question.
