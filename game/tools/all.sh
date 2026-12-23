#!/bin/bash
# Every check, two at a time. From game/: bash tools/all.sh <folder for the logs>
# <folder>/summary has a line and an exit code for each; anything but 0 failed.
out=${1:?a folder for the logs}; mkdir -p "$out"
probe(){ n=$1; shift; node tools/probe.mjs "$@" > "$out/$n.log" 2>&1; echo "$n exit $?" >> "$out/summary"; }
export -f probe; export out; : > "$out/summary"
( npx eslint src tools > "$out/lint.log" 2>&1; echo "lint exit $?" >> "$out/summary"; npm test > "$out/unit.log" 2>&1; echo "unit exit $?" >> "$out/summary"; node --test tools/*.test.mjs > "$out/tool-unit.log" 2>&1; echo "tool-unit exit $?" >> "$out/summary"; for n in lodges seeds; do node tools/checks/$n.mjs > "$out/$n.log" 2>&1; echo "$n exit $?" >> "$out/summary"; done ) &
{ echo "smoke tools/smoke.mjs"
for f in tools/checks/*.mjs; do n=$(basename $f .mjs); case $n in seeds|music|lodges) ;; basin) echo "$n $f --url ?track=basin --timeout 600";; daily) echo "$n $f --url ?go=daily --size 640x360";; modes) echo "$n $f --url ?go=daily";; *) echo "$n $f";; esac; done; } | xargs -P 2 -L 1 bash -c 'probe "$@"' _
for n in music; do [ -f tools/checks/$n.mjs ] && { node tools/checks/$n.mjs > "$out/$n.log" 2>&1; echo "$n exit $?" >> "$out/summary"; }; done
wait; sort "$out/summary"
