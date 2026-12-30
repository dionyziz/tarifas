#!/bin/bash
# The app on the web's newest version, in steps, as fetching and building may happen on two machines:
#   newest.sh fetch                brings main and puts the app's commits on top of it; the branch as it was stays as <branch>-before
#   newest.sh check <out>          cuts the map, packs the web's code, and lists what it calls that the app lacks (lacks.mjs)
#   newest.sh pack <out> <to>      builds the program, packs the app and lays its pages beside the web's; needs SERVER, a web server without https
set -e
cd "$(dirname "$0")/../.."; from=git@github.com:christosporios/tarifas.git step=${1:?fetch, check or pack} out=$2 to=$3
{ case $step in # read whole before it runs, as the first step changes this very file
fetch)
  [ -z "$(git status --porcelain native)" ] || { echo "native/ has changes that are not committed"; exit 1; }
  branch=$(git branch --show-current); git fetch "${WEB:-$from}" main:refs/remotes/web/main
  # the app lives in native/ alone, so only its own commits move, whatever the branch once grew from
  first=$(git log --reverse --format=%H -- native | head -1)
  git branch -f "$branch-before"; git rebase --onto web/main "$first^" "$branch"
  echo "$branch is on $(git log -1 --format='%h of %ad' --date=short web/main); before: $branch-before" ;;
check)
  node tools/pieces.mjs all # the streets are cut anew from each version's map, and git does not have them
  node native/web/bundle.mjs "$out"; node native/tools/lacks.mjs "$out" ;;
pack)
  (cd native && cargo build --release); mkdir -p "$to"
  COMMIT=${COMMIT:-$(git describe --always --dirty --abbrev=9 --exclude '*')} native/tools/app.sh "${CARGO_TARGET_DIR:-native/target}/release/tarifas-trial" "$out" "$to"
  node native/tools/same/same.mjs "$to/Tarifas.app" "$out" "$to/same" ;;
esac; exit; }
