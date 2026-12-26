#!/bin/bash
# Puts this checkout online, next to what is there, and nobody notices. The droplet runs it for every new commit (`follow`, in deploy/first-boot.sh).
#   deploy/up.sh        fetches it, or builds it, starts it, and sends everybody there once it is healthy. Until then, and if it never is, the old one goes on
#   deploy/up.sh back   goes back to what was online before. Once more, and it is forward again
#   deploy/up.sh tidy   stops what is not online. Comes by itself an hour after a change: until then open pages still get their files from it, and for a day those that `keep` puts aside
# A version whose tests fail does not go online. If it has to: UNTESTED=1 deploy/up.sh
# How it went: http://<address>/ until the game has port 80, and always `journalctl -u follow`.
set -Eeuo pipefail
cd "$(dirname "$0")/.."
export SRV=${SRV:-/srv} COMPOSE_IGNORE_ORPHANS=1
say() { echo "$*"; echo "$(date -u +%H:%M:%S) $*" >> "$SRV/hello/index.html"; }
trap 'say "failed at line $LINENO, called from ${BASH_LINENO[*]}"' ERR
{ : >&9; } 2> /dev/null || exec 9> "$SRV/.lock" # one at a time. `follow` has it already, and we have it from there
flock 9

# Written once. The keys for the conversations and ADMIN_PASSWORD are added by hand: see .env.example
if [ ! -f "$SRV/env" ]; then
  (umask 077; printf 'SITE_URL=https://new.tarifas.cab\nDB_PASSWORD=%s\nSESSION_SECRET=%s\n' "$(openssl rand -hex 24)" "$(openssl rand -hex 32)" > "$SRV/env")
fi
# The game moves from new. to www. by itself, with the first commit after www. points to this machine. Not on the way back: that version was built for the address it had
WWW=$(getent ahostsv4 www.tarifas.cab | awk 'NR == 1 { print $1 }' || true)
if [ $# = 0 ] && grep -qx 'SITE_URL=https://new.tarifas.cab' "$SRV/env" && [ -n "$WWW" ] && [[ " $(hostname -I) " == *" $WWW "* ]]; then
  sed -i 's#^SITE_URL=.*#SITE_URL=https://www.tarifas.cab#' "$SRV/env"
  say "the address is www.tarifas.cab now"
fi
SITE_URL=$(sed -n 's/^SITE_URL=//p' "$SRV/env")
export SITE_HOST="${SITE_URL#https://}"
[ "$SITE_HOST" != www.tarifas.cab ] || SITE_HOST=http://new.tarifas.cab # caddy/Caddyfile has www by name. The other one is out of use: no certificate for it

# Who is online stands in one line, which Caddy reads as well: «import online <web> <the web before> <city>». `web` and `city` are from before there were two of each.
NOW=deploy/caddy/now
online() { cat $NOW; }
write() { echo "$1" > $NOW.new; mv $NOW.new $NOW; }
other() { if [ "$1" = "$2-blue" ]; then echo "$2-green"; else echo "$2-blue"; fi; }
dc() { docker compose --env-file "$SRV/env" -f deploy/compose.yaml "$@"; }
box() { docker inspect -f "{{.$2}}" "tarifas-$1-1" 2> /dev/null || true; }
version() { box "$1" Config.Image | cut -d: -f2; } # what stands there, running or not
runs() { [ "$(box "$1" State.Running)" = true ]; }
if [ ! -f $NOW ] || { runs web && ! runs "$(cut -d' ' -f3 $NOW)"; }; then write "import online web web city"; fi # the first time, or once more after a while without all this. At once: Caddy could not start without
caddy() {
  dc up -d --wait caddy
  # It opens another door when it reads its configuration again. Whoever stands at the old one at that moment is let in at the new one, and not turned away
  nsenter -t "$(box caddy State.Pid)" -n sysctl -qw net.ipv4.tcp_migrate_req=1 || true
  for _ in 1 2 3 4 5; do dc exec -T caddy caddy reload --config /etc/caddy/Caddyfile && return; sleep 1; done
  return 1
}
# Tells a city that it is the one from now on. It takes over from the one before, and answers when it has. If it has long been the one nothing happens. With /alone: there is none before it any more
begin() { dc exec -T "$1" node -e "fetch('http://localhost:5181/city/begin${2:-}', { method: 'POST', signal: AbortSignal.timeout(20000) }).then((r) => process.exit(r.ok ? 0 : 1), () => process.exit(1))"; }

tidy() {
  local web city name
  read -r _ _ web _ city < <(online)
  for name in $(docker ps --format '{{.Names}}' | grep -E '^tarifas-(web|city)-((blue|green)-)?1$'); do
    [ "$name" = "tarifas-$web-1" ] || [ "$name" = "tarifas-$city-1" ] || docker stop -t 60 "$name" > /dev/null # whoever is still fetching something from it gets the rest
  done
  docker rm tarifas-web-1 tarifas-city-1 > /dev/null 2>&1 || true # from before there were two of each. What runs stays
}

# What an open page asks for late, for a day after its version went: the pieces of the map, the cars, and the code that comes only when somebody needs it. Their names say what is in them, so what did not change
# is there once, however many versions had it. Caddy looks here when neither web has something (caddy/Caddyfile), and may read this folder already. All of it is copied before any of it counts.
# The other cities have pieces of their own, and a web from before they had a map has none of them, nor one from before the real cars any of those.
KEPT=deploy/caddy/kept
keep() { # <web>
  local new=$KEPT.new app="tarifas-$1-1:/app" map id
  rm -rf "$new"
  if [ "$(df --output=avail -m . | tail -n 1)" -lt "${ROOM:-10000}" ]; then rm -rf "$KEPT"; return 1; fi # the disk is getting full
  if ! { mkdir -p "$new/_next" "$KEPT" && docker cp "$app/public/pieces" "$new/" && docker cp "$app/public/packed/pieces/." "$new/pieces/" && docker cp "$app/.next/static" "$new/_next/"; }; then rm -rf "$new"; return 1; fi
  if ! { docker cp "$app/public/cars" "$new/" && docker cp "$app/public/packed/cars/." "$new/cars/"; } 2> /dev/null; then rm -rf "$new/cars"; fi
  for map in public/*/map/graph.json; do
    id=${map#public/} id=${id%%/*}
    if [ -f "$map" ] && mkdir "$new/$id" && ! { docker cp "$app/public/$id/pieces" "$new/$id/" && docker cp "$app/public/packed/$id/pieces/." "$new/$id/pieces/"; } 2> /dev/null; then rm -rf "${new:?}/$id"; fi
  done
  if find "$new" -path '*/pieces/*' -type f -regextype posix-extended ! -regex '.*\.[0-9a-f]{6}\.[a-z]+(\.br)?' -delete && # these change under the same name
    find "$new" -type f -exec touch {} + && cp -alf "$new/." "$KEPT/"; then # the day begins anew for what it had in common with those before
    find "$KEPT" -type f -mmin +1440 -delete
    find "$KEPT" -mindepth 1 -type d -empty -delete
    rm -rf "$new"
  else rm -rf "$new"; return 1; fi
}

# Something went wrong, or somebody stopped us: as it was.
undo() {
  trap - ERR
  set +e
  if [ -n "$moved" ]; then docker stop "tarifas-$city1-1"; docker restart "tarifas-$city0-1"; fi > /dev/null # it may have handed over already: then people come back with their tickets
  if [ -n "$was" ]; then write "$was"; caddy; fi
  tidy
  say "not changed: still $(version "$web0"), city $(version "$city0")"
}

# Starts another web, and another city if that is not the same, and moves everybody over.
change() { # <version of the web> <version of the city>
  local web=$1 city=$2 new line is from=''
  read -r _ _ web0 _ city0 < <(online)
  was='' moved=''
  if [ "$web0" != web ]; then caddy; begin "$city0" || true; fi # the last run may have been cut short: first what it had decided
  web1=$(other "$web0" web) city1=$city0
  if [ "$(version "$city0")" != "$city" ] || ! runs "$city0"; then city1=$(other "$city0" city); fi
  tidy
  trap undo EXIT

  [ -d "$KEPT" ] || keep "$web1" || say "no files kept of the web before the last" # nobody has done it yet, and it makes room now
  new=("$web1")
  if [ "$city1" != "$city0" ]; then new+=("$city1"); fi
  if runs "$city0"; then from=http://$city0:5181; fi
  WEB=$web CITY=$city CITY_FROM=$from dc up -d --no-deps --force-recreate --wait --wait-timeout 300 "${new[@]}"
  # They start with little of the processors, so that whoever is playing notices nothing (compose.yaml). From here on it is they who are waited for. It stays with them when they are started again
  docker update --cpu-shares 4096 "tarifas-$web1-1" tarifas-caddy-1 tarifas-db-1 > /dev/null
  docker update --cpu-shares 10240 "tarifas-$city1-1" > /dev/null

  systemctl disable --now hello 2> /dev/null || true # it has port 80
  was=$(online)
  write "import online $web1 $web0 $city1"
  caddy
  if [ "$city1" != "$city0" ]; then
    moved=1
    # One from before all this cannot hand over. It has to stop first, and people come back with their tickets
    if [ "$city0" = city ] || ! begin "$city1"; then docker stop "tarifas-$city0-1" > /dev/null; begin "$city1" /alone; fi
  fi
  trap - EXIT

  # where `back` leads. A city from before all this could not take over from this one: there it stays
  if [ -n "$(version "$web0")" ] && [ "$(version "$web0")" != "$web" ]; then
    if [ "$city0" = city ]; then echo "$(version "$web0") $city"; else echo "$(version "$web0") $(version "$city0")"; fi > "$SRV/before"
    for line in "$MORE"/*; do # and the other cities, a line each: they change after this
      if [ -f "$line" ] && is=$(version "$(cut -d' ' -f4 "$line")") && [ -n "$is" ]; then echo "${line##*/} $is" >> "$SRV/before"; fi
    done
  fi
  if [ "$city1" != "$city0" ] && runs "$city0"; then docker stop "tarifas-$city0-1" > /dev/null; fi
  keep "$web0" || say "no files kept of the web before"
  systemctl stop tarifas-tidy.timer tarifas-tidy.service 2> /dev/null || true
  systemd-run --quiet --collect --unit=tarifas-tidy --on-active="${STAY:-1h}" --setenv=SRV="$SRV" "$PWD/deploy/up.sh" tidy || say "the web before stays until the next time"
  say "online: $web, city $city"
}

# GitHub tests every commit and builds its image (.github/workflows/tests.yml). What it says about one of the two: success, failure, or nothing yet. It answers 60 questions an hour, so there are pauses between them
github() { # <check> [commit, if not this one]
  local says
  says=$(curl -fsS -m 10 "https://api.github.com/repos/christosporios/tarifas/commits/${2:-$(git rev-parse HEAD)}/check-runs?check_name=$1" 2> /dev/null || true)
  sed -n 's/.*"conclusion":"\([a-z_]*\)".*/\1/p' <<< "${says//[[:space:]]/}"
}
# One whose tests fail does not go online. If GitHub has nothing to say for ten minutes it goes online without: better that than never
tested() {
  local n
  [ -z "${UNTESTED:-}" ] || return 0
  for n in {1..18}; do
    case $(github passed) in
      success) return 0 ;;
      failure)
        say "its tests failed, see https://github.com/christosporios/tarifas/actions"
        rm -f "$SRV/tried" # `follow` comes back to it, in case they are run again there
        sleep "${PAUSE:-120}"
        return 1 ;;
    esac
    sleep "${PAUSE:-$((n > 1 ? 30 : 90))}"
  done
  say "nobody knows how its tests went: online without"
}
IMAGE=ghcr.io/christosporios/tarifas
# Whether the newest commit has its image already, and has passed its tests, while this one still waits for its own. Never for somebody who puts a version online by hand: they want that one
overtaken() {
  local this new
  this=$(git rev-parse HEAD)
  if [ -n "${UNTESTED:-}" ] || [ "$this" != "$(cat "$SRV/tried" 2> /dev/null)" ]; then return 1; fi # `follow` writes down which one it has given us
  timeout 60 git fetch -q --depth 1 origin "$(cat "$SRV/branch")" 2> /dev/null || return 1
  new=$(git rev-parse FETCH_HEAD)
  [ "$new" != "$this" ] || return 1
  timeout 60 docker manifest inspect "$IMAGE:$new" > /dev/null 2>&1 || return 1 # asks where the image is, and not GitHub, which counts our questions
  [ "$(github passed "$new")" = success ]
}
# Building takes both processors for minutes, and whoever is loading the game then waits. So it is fetched, of which nobody notices anything, and only built here if it does not come
fetch() { # <version>
  local from
  from=$IMAGE:$(git rev-parse HEAD)
  [ "$SITE_URL" = https://www.tarifas.cab ] || return 1 # it is built for one address
  for _ in {1..12}; do
    if docker pull -q "$from" > /dev/null 2>&1; then
      docker build -q -t "tarifas:$1" - > /dev/null <<< "FROM $from
USER root
RUN node tools/keys.mjs
USER node" || return 1
      docker rmi "$from" > /dev/null # only the name
      return 0
    fi
    if overtaken; then
      say "$1 has no image yet, and a newer one has: that one instead"
      exit 1 # not online. `follow` is back in a minute, and takes the newest
    fi
    case $(github image) in failure | cancelled | timed_out) return 1 ;; esac
    sleep "${PAUSE:-30}"
  done
  return 1
}

# A city server has a version of its own: whatever it is made of, and what it is told
made() { # <city> <the files of its map>
  { git ls-tree -r HEAD server lib db/schema.ts package-lock.json deploy/Dockerfile deploy/compose.yaml \
    src/breathe.js src/files.js src/version.js src/game/{adpcm,agenda,asks,breath,check,clock,decks,doors,errands,fine,flow,lens,lines,nav,onair,out,sheets,shut,squares,tales,tram,walls,wire}.js src/world/halfup.js src/here/node.js src/cities/signs.js src/cities/"$1"/{city,closed,dark,doors,lifts,lines,narrow,port,roads}.js tools/{geo,grid}.mjs "${@:2}"; cat "$SRV/env"; } | sha256sum | cut -c1-12
}

# The other cities, each with a server of its own next to that of Athens. They change after it and by themselves: when one of them does not start, everything else is online already, and it stays as it was.
# Each takes about a gigabyte, so on a machine with less than seven there is only Athens. Whoever is taken out of the line below is stopped with the next release.
TOWNS='thessaloniki'
MORE=deploy/caddy/more
towns() { # <version of the web>
  local id line old
  for line in "$MORE"/*; do
    [ -f "$line" ] || break
    id=${line##*/} old=$(cut -d' ' -f4 "$line")
    if [[ " $TOWNS " == *" $id "* ]]; then continue; fi
    rm "$line"
    caddy
    if runs "$old"; then docker stop "tarifas-$old-1" > /dev/null; fi
    say "stopped: $id"
  done
  [ "$(awk '/^MemTotal/ { print int($2 / 1024) }' /proc/meminfo)" -ge "${ENOUGH:-7000}" ] || return 0
  for id in $TOWNS; do deploy/up.sh town "$id" "$1" || say "$id: not changed"; done # by itself, because Bash forgets about -e in front of a ||
}
town() { # <city> <version of the web> [version of the city, if not the one of this checkout]
  local id=$1 name=city-$1 new from=''
  tag=${3:-$(made "$id" public/"$id"/map/{graph,places,stops}.json)} line=$MORE/$id was=''
  if [ -f "$line" ]; then was=$(cat "$line"); fi
  old=${was##* }
  if [ -n "$old" ] && [ "$(version "$old")" = "$tag" ] && runs "$old"; then return; fi
  new=$(other "$old" "$name") next=$new
  [ -n "${3:-}" ] || docker image inspect "tarifas-town:$tag" > /dev/null 2>&1 || docker tag "tarifas:$2" "tarifas-town:$tag"
  if [ -n "$old" ] && runs "$old"; then from=http://$old:5181; fi
  trap untown EXIT
  TOWN=$tag CITY_FROM=$from dc up -d --no-deps --force-recreate --wait --wait-timeout 180 "$new"
  docker update --cpu-shares 5120 "tarifas-$new-1" > /dev/null # more than the web, less than Athens
  mkdir -p "$MORE"
  echo "import {args[0]} $id $new" > "$MORE.new" && mv "$MORE.new" "$line"
  caddy
  if ! begin "$new"; then
    if [ -n "$from" ]; then docker stop "tarifas-$old-1" > /dev/null; fi
    begin "$new" /alone
  fi
  trap - EXIT
  if [ -n "$from" ]; then docker stop "tarifas-$old-1" > /dev/null; fi
  say "online: $id, city $tag"
}
untown() {
  trap - ERR
  set +e
  docker stop "tarifas-$next-1" > /dev/null
  if [ -n "$was" ]; then docker start "tarifas-$old-1" > /dev/null; echo "$was" > "$line"; else rm -f "$line"; fi # it may have been stopped already
  caddy
}

# Every night a copy of the database goes elsewhere: deploy/backup.sh
nightly() {
  local unit fresh=''
  for unit in service timer; do
    cmp -s "deploy/backup.$unit" "/etc/systemd/system/tarifas-backup.$unit" || { cp "deploy/backup.$unit" "/etc/systemd/system/tarifas-backup.$unit" && fresh=1; } || return
  done
  [ -z "$fresh" ] || { systemctl daemon-reload && systemctl enable tarifas-backup.timer && systemctl restart tarifas-backup.timer; }
}

# What `follow` needs besides what it got when the droplet was new. It counts from its next time on
steady() {
  local at=/etc/systemd/system/follow.service.d
  cmp -s deploy/follow.conf "$at/steady.conf" || { mkdir -p "$at" && cp deploy/follow.conf "$at/steady.conf" && systemctl daemon-reload; }
}

deploy() {
  local web city stripe made hook
  web=$(git rev-parse --short=7 HEAD)
  say "waiting for the tests of $web"
  tested
  if ! fetch "$web"; then
    say "building $web here"
    docker ps -q | xargs -r docker update --cpu-shares 10240 > /dev/null || true # who plays comes first: building takes what the processors have left
    # GitHub's last image says which of its layers it would come to as well: only the others are built. Without it everything is
    docker build -q -f deploy/Dockerfile --cache-from "$IMAGE:latest" --build-arg SITE_URL="$SITE_URL" --build-arg BUILD_SHA="$web" -t "tarifas:$web" .
  fi
  # Payments: with a new key, or a new address, Stripe is told where to send word of them, and gives us the secret for it. If that fails the game goes online with what there was before.
  stripe=$(sed -n 's/^STRIPE_SECRET_KEY=//p' "$SRV/env")
  made=$(printf '%s %s' "$stripe" "$SITE_URL" | sha256sum | cut -c1-16)
  if [ -n "$stripe" ] && [ "$made" != "$(cat "$SRV/stripe" 2> /dev/null)" ]; then
    if hook=$(docker run --rm --env-file "$SRV/env" "tarifas:$web" node tools/stripe.mjs | grep "^whsec_"); then
      # shellcheck disable=SC1003
      sed -i -e '/^STRIPE_WEBHOOK_SECRET=/d' -e '$a\' "$SRV/env" # and a last line that ends
      printf 'STRIPE_WEBHOOK_SECRET=%s\n' "$hook" >> "$SRV/env"
      echo "$made" > "$SRV/stripe"
      say "payments are on"
    else say "Stripe did not accept the key: payments stay as they were"; fi
  fi
  city=$(made athens public/{map,south}/{graph,places,stops}.json)
  docker image inspect "tarifas-city:$city" > /dev/null 2>&1 || docker tag "tarifas:$web" "tarifas-city:$city"

  # The database first, while the old version is still online: see «Zero downtime» in docs/multiplayer.md. If this fails nothing has changed.
  say "starting $web, city $city"
  dc up -d --wait db
  WEB=$web dc run --rm --no-deps -T web-green node tools/db.mjs
  change "$web" "$city"
  towns "$web"
  nightly || say "no copy of the database at night: its timer could not be set"
  steady || say "follow stays as it was"

  # Old versions. What still has a container stays, and that is always the one online and the one before; and what `back` leads to
  docker images --format '{{.Repository}}:{{.Tag}}' | grep -E '^tarifas(-city|-town)?:' | grep -vxF "$(docker ps -aq | xargs docker inspect -f '{{.Config.Image}}'
    if [ -f "$SRV/before" ]; then sed '1 { s/^/tarifas:/; s/ /\ntarifas-city:/; b }; s/.* /tarifas-town:/' "$SRV/before"; fi)" | xargs -r docker rmi > /dev/null || true
  docker image prune -f > /dev/null
  docker builder prune -af > /dev/null # all of it: what `fetch` builds holds on to every layer of the image it began with, packed and unpacked, long after that image is gone
}

case ${1:-} in
  '') deploy ;;
  tidy) tidy ;;
  town) town "$2" "$3" "${4:-}" ;; # only from up here
  back)
    { read -r web city; mapfile -t rest; } < "$SRV/before" # `change` writes it anew
    say "back to $web, city $city"
    change "$web" "$city"
    for line in "${rest[@]}"; do deploy/up.sh town "${line% *}" "$web" "${line#* }" || say "${line% *}: not changed"; done ;;
  *) echo "deploy/up.sh [back | tidy]"; exit 1 ;;
esac
