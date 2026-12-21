#!/usr/bin/env bash
# Push the public mirror of master to github.com/mathisto/neonpowder (branch main).
#
# The mirror is master with the third-party video material (docs/research/video/
# and site/) removed from every commit. git-filter-repo is deterministic, so each
# run rebuilds the same commits and the push is a fast-forward. The checks below
# refuse to push if that material, a font file or an attribution line is left.
#
#   bash publish/mirror.sh          build and check the mirror
#   bash publish/mirror.sh push     also push it
set -euo pipefail
cd "$(dirname "$0")/.."
M=.scratch/public-mirror
rm -rf "$M"
git clone -q --no-local --single-branch --branch master . "$M"
cd "$M"
python -c "import sys; from git_filter_repo import main; sys.argv=['git-filter-repo','--force','--quiet','--invert-paths','--path','docs/research/video/','--path','site/']; main()"
bad=$(git log --all --name-only --format= | grep -E '^(docs/research/video/|site/)|\.(ttf|otf|woff2?)$' | sort -u || true)
if [ -n "$bad" ]; then echo "refusing: left in history:"; echo "$bad"; exit 1; fi
attr=$(git log --all -i --grep='co-authored-by\|claude\|anthropic' --format=%h)
if [ -n "$attr" ]; then echo "refusing: attribution in $attr"; exit 1; fi
echo "mirror ok: $(git rev-list --count HEAD) commits, head $(git rev-parse --short HEAD)"
git log --all --format='%an <%ae> | %cn <%ce>' | sort | uniq -c
if [ "${1:-}" = push ]; then
  git remote add origin https://github.com/mathisto/neonpowder.git
  git push -q origin HEAD:main
  echo "pushed to github.com/mathisto/neonpowder main"
fi
