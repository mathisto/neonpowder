#!/usr/bin/env bash
# Push the public mirror of master to github.com/mathisto/neonpowder (branch main).
#
# Set MIRROR_BRANCH to publish an approved branch without merging master.
# Exclude raw vendor font exports as well as video from history.
# The default mirror is master with the third-party video material (docs/research/video/
# and site/) removed from every commit. git-filter-repo is deterministic, so each
# run rebuilds the same commits and the push is a fast-forward. The checks below
# refuse to push if that material, an attribution line, or a font file other than
# a licensed .woff2 in game/public/fonts/<family>/ (beside its OFL.txt or
# LICENSE.txt at HEAD) is left. Black Crush is refused by name.
#
#   bash publish/mirror.sh          build and check the mirror
#   bash publish/mirror.sh push     also push it
set -euo pipefail
cd "$(dirname "$0")/.."
mkdir -p .scratch
M=$(mktemp -d .scratch/public-mirror.XXXXXXXX)
echo "mirror directory: $M"
git clone -q --no-local --single-branch --branch "${MIRROR_BRANCH:-master}" . "$M"
cd "$M"
python -c "import sys; from git_filter_repo import main; sys.argv=['git-filter-repo','--force','--quiet','--invert-paths','--path','docs/research/video/','--path','site/','--path','game/public/vendor/deliverator/assets/fonts/']; main()"
all=$(git log --all --name-only --format= | sort -u)
bad=$(echo "$all" | grep -E '^(docs/research/video/|site/|game/public/vendor/deliverator/assets/fonts/)|black-crush|.*\.(ttf|otf|woff|eot)$' || true)
for f in $(echo "$all" | grep -E '\.woff2$' || true); do
  d=$(dirname "$f")
  if ! echo "$f" | grep -qE '^game/public/fonts/[a-z0-9-]+/[a-z0-9-]+\.woff2$' \
     || ! { git cat-file -e "HEAD:$d/OFL.txt" 2>/dev/null || git cat-file -e "HEAD:$d/LICENSE.txt" 2>/dev/null; }; then
    bad="$bad
$f"
  fi
done
bad=$(echo "$bad" | sed '/^$/d')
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
