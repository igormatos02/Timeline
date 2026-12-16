#!/usr/bin/env bash
# Undoes the merge of feat/board-ledger in main: one new commit that takes its code out and keeps everything that
# came later. No stored data was changed by that branch, so there is no data to restore.
#
#   bash scripts/rollback-board-ledger.sh          shows what would be undone (changes nothing)
#   bash scripts/rollback-board-ledger.sh --apply  creates the commit and the release, without pushing
set -euo pipefail

BRANCH="feat/board-ledger"
DOWN_SQL="server/infrastructure/database/supabase/rollback/0021_board_ledger_rows.down.sql"
cd "$(git rev-parse --show-toplevel)"

MERGE="$(git log main --merges --format=%H --grep="$BRANCH" -n 1)"
if [ -z "$MERGE" ]; then
  echo "$BRANCH was not merged into main: nothing to undo there. To go back to the published code: git switch main"
  exit 0
fi

echo "Merge to undo: $(git log -1 --format='%h %ad %s' --date=short "$MERGE")"
git diff --stat "$MERGE^1" "$MERGE" | tail -n 1

if [ "${1:-}" != "--apply" ]; then
  echo "Nothing was changed. Run it again with --apply to undo it."
  exit 0
fi

[ "$(git branch --show-current)" = "main" ] || { echo "Switch to main first: git switch main"; exit 1; }
[ -z "$(git status --porcelain)" ] || { echo "There are uncommitted changes: commit or stash them first."; exit 1; }

# package.json, the lock file and the changelog keep their current version: a release never goes back
if ! git revert --no-commit -m 1 "$MERGE"; then
  OTHER="$(git diff --name-only --diff-filter=U | grep -vxE 'package\.json|package-lock\.json|CHANGELOG\.md' || true)"
  if [ -n "$OTHER" ]; then
    git revert --abort
    echo "Later changes touch the same code, so nothing was undone. Files to solve by hand:"
    echo "$OTHER"
    exit 1
  fi
fi
# The script and the SQL that undoes the database part are kept
git checkout HEAD -- package.json package-lock.json CHANGELOG.md scripts/rollback-board-ledger.sh "$DOWN_SQL"
git commit -m "fix: roll back the single read of a timeboard"
npm run release

echo
echo "Done, not published yet:"
echo "  1. git push origin main --follow-tags"
echo "  2. after the deploy, run $DOWN_SQL in the Supabase SQL editor (optional: the old code ignores the function)"
