#!/usr/bin/env bash
# Publish (or republish) the game to neonpowder.mattkelly.io.
# Content only: it never touches nginx, Caddy, cloudflared, Campo or DNS.
# Runs from this machine and reaches the host through hopper (ssh hopper -> ssh <host>).
#
# The site lives on marge since 2026-12-21 (nginx, /srv/neonpowder/dist; homelab doc
# 2026-12-21-neonpowder-marge.md). NEONPOWDER_HOST=web targets the old homelab host
# (web VM 100, Campo, /opt/neonpowder/dist; homelab doc 2026-12-21-neonpowder-site.md).
#
#   bash deploy.sh stage      upload dist/ to $ROOT/dist.new-<stamp> and verify every SHA-256
#   bash deploy.sh activate   swap the staged tree in (previous tree kept as dist.rollback-<stamp>)
#   bash deploy.sh verify     compare the public HTTPS bodies with the local hashes
#   bash deploy.sh rollback   swap the most recent dist.rollback-* back in
#
# Build first: node publish/build.mjs. Safe to rerun stage/activate/verify for new versions.
set -euo pipefail
cd "$(dirname "$0")"
HOST=neonpowder.mattkelly.io
TARGET=${NEONPOWDER_HOST:-marge}
case "$TARGET" in
  marge) ROOT=/srv/neonpowder; OWN=: ;;  # mathisto owns the tree; nginx reads it world-readable
  web)   ROOT=/opt/neonpowder; OWN="chown -R www-data:www-data" ;;
  *) echo "NEONPOWDER_HOST must be marge or web" >&2; exit 2 ;;
esac
# Two hops: quote the command for hopper's shell so every && and | runs on the target, not on hopper.
web() { ssh -o BatchMode=yes hopper "ssh -o BatchMode=yes $TARGET $(printf '%q' "$1")"; }

manifest() { (cd dist && find . -type f | LC_ALL=C sort | xargs sha256sum); }

case "${1:-}" in
  stage)
    stamp=$(date -u +%Y%m%dT%H%M%SZ)
    manifest > .manifest.sha256
    echo "staging $(wc -l < .manifest.sha256) files as $ROOT/dist.new-$stamp"
    tar -C dist -czf - . | web "mkdir -p $ROOT/dist.new-$stamp && tar -C $ROOT/dist.new-$stamp -xzf - && $OWN $ROOT/dist.new-$stamp"
    web "cd $ROOT/dist.new-$stamp && sha256sum -c --quiet -" < .manifest.sha256
    echo "$stamp" > .staged
    echo "staged and verified: $ROOT/dist.new-$stamp"
    ;;
  activate)
    stamp=$(cat .staged)
    web "set -e; cd $ROOT; [ -d dist.new-$stamp ]; if [ -e dist ]; then mv dist dist.rollback-$stamp; fi; mv dist.new-$stamp dist; ls -ld dist"
    echo "active: $ROOT/dist (previous tree, if any: dist.rollback-$stamp)"
    ;;
  verify)
    manifest > .manifest.sha256
    fail=0
    while read -r sum path; do
      path=${path#[*]}; path=${path#./}  # sha256sum on Windows marks binary mode with *
      url="https://$HOST/$path"; [ "$path" = index.html ] && url="https://$HOST/"
      got=$(curl -fsS "$url" | sha256sum | cut -d' ' -f1) || got=ERR
      if [ "$got" = "$sum" ]; then echo "ok   $url"; else echo "FAIL $url"; fail=1; fi
    done < .manifest.sha256
    exit $fail
    ;;
  rollback)
    web "set -e; cd $ROOT; last=\$(ls -d dist.rollback-* | tail -1); mv dist dist.failed-\$(date -u +%Y%m%dT%H%M%SZ); mv \$last dist; ls -ld dist"
    ;;
  *) sed -n 2,15p "$0"; exit 2 ;;
esac
