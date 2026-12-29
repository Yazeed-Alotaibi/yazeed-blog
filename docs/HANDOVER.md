# Handover

Where yazeed.blog stands, for whoever picks it up next: a person or an agent.
Last updated 29 December 2026. What changed and when is in [LOG.md](LOG.md).

This repository is public. Keep passwords, private contact details, server
addresses and real project files out of it.

## Start here

1. Read [AGENTS.md](../AGENTS.md). It holds the rules, and it wins if this file
   disagrees.
2. Run `npm ci --prefix src/game` once, then `node tools/check.js`. The second
   rebuilds the pages and runs every test in about ten seconds. On 29 December:
   5,411 of 5,411.
3. Work on a `claude/` or `codex/` branch. A push to `main` publishes the site,
   so ask the owner first.

A page is built from `src/` and `content/`. Edit those, not the `.html` files at
the root.

## What is live

| Address | What it is | Guide |
|---|---|---|
| `yazeed.blog` | Calculation Desk: 34 calculators in 14 domains | [AGENTS.md](../AGENTS.md) |
| `yazeed.blog/game` | Hold the Line, a project simulation | [AGENTS.md](../AGENTS.md) |
| `yazeed.blog/checker` | Schedule health checker, English and Arabic | [schedule-health-checker.md](schedule-health-checker.md) |
| `yazeed.blog/cv` | Opens the owner's LinkedIn profile | Set in `.htaccess` |

Eleven calculators also have their own page. The short links are 302 redirects,
so each can point somewhere else later.

## Publish and undo

- **Publish:** merge into `main`. Hostinger updates the site within a minute or
  two. Then compare the live page with the commit; AGENTS.md has the command.
- **Undo:** `git revert <commit>` on a branch, run the checks, merge. The checker
  and the short links went out as one commit, `43a948f`. Reverting it removes
  the checker and all three short links.

## Open work

| Item | State |
|---|---|
| Checker against real software | Partly done. Compared with one public P6 export and with test schedules. Still needed: a permitted schedule with real progress, and Microsoft Project. This matters most |
| Arabic wording | Not reviewed by a professional |
| Checker on a physical phone, in Safari, with a screen reader, in desktop Excel | Not tried. Save image works in Firefox, and in WebKit, the engine Safari uses |
| DCMA limits | Taken from secondary sources that agree. The original was not read |
| Links to the checker | Only the homepage card. The float and earned schedule pages could link to it |
| [Pull request 7](https://github.com/Yazeed-Alotaibi/yazeed-blog/pull/7) | Search results under the search box. Open since September and behind `main`; update and retest before merging |
| `docs/INDEX.md` | Several counts and paths are out of date |

The full lists for the checker are under **Not verified**, **Not built** and
**Next steps** in its guide.

## Easy to get wrong

- Say "a first check" about the checker, never "DCMA compliant".
- Analytics may count a visit. It must never receive a file name, an activity or
  a result.
- The numbers 34, 14 and 103 appear in page text. A test compares them with the
  real data.
- A new file at the root goes live. Add it to the 404 list in `.htaccess` if it
  is not a page.

## Keep this current

After each release, add an entry to the log and correct the tables here in the
same commit.
