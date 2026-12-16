---
name: timeline-rules
description: Working rules for the Timeline / CondoFlow repository. Use ALWAYS, at the start of every task in this repo (planning, editing, reviewing, committing or releasing), before the first file change.
---

# Timeline working rules

Single place for how we work in this repo. The user's message in the
conversation wins over this file.

## Code

Follow the "Mandatory Rules" (1-4: enums, translations, colors, new code) and
"Code Conventions" in `AGENTS.md`. They are not repeated here, so that there is
only one version of them.

## Commits and releases

- Use Conventional Commits (checked by commitlint).
- **Every commit raises the system version, whatever its type.** Never end a
  task with commits that have no release.
- **After every commit, show the user the version on screen**: read the new
  number in `package.json` and put it on its own line in the reply, in bold
  (for example **Versão: 0.16.1**).
- After a `feat:` commit: `npm run release:minor`. Plain `npm run release` only
  bumps the patch while the version is 0.x.
- After any other commit (`fix:`, `chore:`, `refactor:`, `docs:`...):
  `npm run release` (patch).
- Several commits in one task can share one release at the end; the highest
  bump wins.
- Push releases with their tags: `git push origin main --follow-tags`.

## Project rules

<!-- Rules agreed with the user go here, one bullet each, with the reason when it is not obvious. -->

- **Never analyze Supabase data without the user's permission.** Ask first,
  saying which data and what for, and wait for a yes. This covers any route to
  the data: direct queries, the API, scripts that use the `server/.env`
  credentials, and local exports of it (such as the
  `pocket-conversion-rollback-*.json` files). A yes covers only that request.
  Reading the code, the schema and the migration files is fine.
- **Spend as few tokens as possible, and never a lot without the user knowing.**
  - Do only what was asked. Suggest extras in one line; do not start them.
  - Before large work (many files, broad searches, long reviews, subagents),
    say what it involves and wait for a yes. Small, clear requests go ahead.
  - Read only the parts of files that are needed, limit command output, and do
    not re-read or re-check what is already known.
  - Keep replies short.
- **New code must not break what works: guardrail tests (Vitest).**
  - Always test logic that cannot fail: fees, balances, loans, receipts,
    dates/recurrences and permissions.
  - Every bug fix gets a test that fails before the fix and passes after it.
  - Do not test looks, texts or simple components; lint and build cover those.
  - **Always test with mock data**; tests never touch Supabase or the network.
    Services are tested with in-memory repositories (see
    `FinancialEventService.series.test.js`). The local app (`npm run dev`) uses
    the real Supabase: never create or change data there to test something.
  - Old code gets tests only when we change it.
  - Put `<file>.test.js` next to the file. While working, run only the related
    tests (`npx vitest run <path>`). The pre-push hook runs them all
    (`npm test`); never skip it with `--no-verify`.

## Maintaining this file

When the user sets a new lasting rule for this project, add it here in the same
turn. If it contradicts an existing rule, replace the old one.
