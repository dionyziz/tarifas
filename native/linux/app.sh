#!/bin/bash
# Puts the app for Linux together from what cargo and web/bundle.mjs have left: native/linux/app.sh <program> <out> <where to>. COMMIT: which one this is. SYMBOLS: a folder where the names of its code are kept, to read a crash with; they are needed for as long as somebody has this build. CEF_PATH: where cargo has put the page's engine.
set -e
program=$1 out=$2 to=$3 repo=$(cd "$(dirname "$0")/../.." && pwd); app="$to/tarifas"
cef=$(dirname "$(find "${CEF_PATH:?}" -name libcef.so -printf '%T@ %p\n' | sort -n | tail -1 | cut -d' ' -f2-)")
rm -rf "$app"; mkdir -p "$app/game/src" "$app/locales"
strip -o "$app/tarifas" "$program"
[ -z "$SYMBOLS" ] || { mkdir -p "$SYMBOLS"; is=$(node "$repo/tools/version.mjs" linux); gzip -c "$program" > "$SYMBOLS/linux-${is#* }-${COMMIT:-unknown}.gz"; }
for f in libcef.so libvulkan.so.1 libvk_swiftshader.so; do strip --strip-unneeded -o "$app/$f" "$cef/$f"; done
# Chrome and its relatives have ANGLE inside their one big library since this year; the last Electron that brings it as files of its own
from=electron-v43.10.1-linux-x64.zip sum=37e0737659a90feef9e005fd19a04a2745871e2e0ce019a949acc43f9e41cfbf keep="$to/angle"; mkdir -p "$keep"
if [ ! -f "$keep/libEGL.so" ]; then
  curl -sSLf -o "$keep/$from" "https://github.com/electron/electron/releases/download/v43.10.1/$from"
  echo "$sum  $keep/$from" | sha256sum -c --quiet
  unzip -qjo "$keep/$from" libEGL.so libGLESv2.so -d "$keep"; rm "$keep/$from"
fi
for f in libEGL.so libGLESv2.so; do strip --strip-unneeded -o "$app/$f" "$keep/$f"; done
for f in vk_swiftshader_icd.json v8_context_snapshot.bin icudtl.dat resources.pak chrome_100_percent.pak chrome_200_percent.pak; do cp "$cef/$f" "$app/"; done
cp "$cef"/locales/{el,en-US}.pak "$app/locales/"
cp -r "$out" "$app/out"; rm -f "$app/out/measure.js" "$app/out/chrome.html"
cp -r "$repo/public" "$app/game/public"
# of the code only what it asks for beside itself while it runs
(cd "$repo" && find src -type f ! -name '*.js' ! -name '*.mjs' ! -name '*.md' -print0 | tar cf - --null -T -) | tar xf - -C "$app/game"
# what it has come with, for src/follow.rs. By the time of the web's code: a site that was made before this package may still have a newer one
(cd "$repo" && MADE=${MADE:-$(git show -s --format=%ct000 "${WEB_COMMIT:-HEAD}" 2>/dev/null)} node native/tools/list.mjs "$app/out" "$app/out/list")
echo "$app $(du -sh "$app" | cut -f1), commit ${COMMIT:-unknown}"
