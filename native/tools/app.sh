#!/bin/bash
# Puts Tarifas.app together from what cargo and web/bundle.mjs have left, and packs it: native/tools/app.sh <program> <out> <where to>. COMMIT: which one this is. SYMBOLS: a folder where the names of its code are kept, to read a crash with; they are needed for as long as somebody has this build.
set -e
program=$1 out=$2 to=$3 repo=$(cd "$(dirname "$0")/../.." && pwd); app="$to/Tarifas.app"; all="$app/Contents/Resources"
read -r version build <<< "$(node "$repo/tools/version.mjs" mac)"
rm -rf "$app" "$to/Tarifas.zip"; mkdir -p "$app/Contents/MacOS" "$all/game"
strip -o "$app/Contents/MacOS/tarifas" "$program"
[ -z "$SYMBOLS" ] || { mkdir -p "$SYMBOLS"; dsymutil "$program" -o "$SYMBOLS/$build-${COMMIT:-unknown}.dSYM" 2>/dev/null; }
cp -Rc "$out" "$all/out"; rm -f "$all/out/measure.js" "$all/out/chrome.html"
cp -Rc "$repo/public" "$all/game/public"
# of the code only what it asks for beside itself while it runs
(cd "$repo" && find src -type f ! -name '*.js' ! -name '*.mjs' ! -name '*.md' -print0 | tar cf - --null -T -) | tar xf - -C "$all/game"
# what it has come with, for src/follow.rs. By the time of the web's code: a site that was made before this package may still have a newer one
(cd "$repo" && MADE=${MADE:-$(git show -s --format=%ct000 "${WEB_COMMIT:-HEAD}" 2>/dev/null)} node native/tools/list.mjs "$all/out" "$all/out/list")
set=$(mktemp -d)/i.iconset; mkdir "$set"
for n in 16 32 128 256 512; do sips -z $n $n "$repo/public/icons/icon-512.png" --out "$set/icon_${n}x$n.png" >/dev/null; done
iconutil -c icns "$set" -o "$all/icon.icns"; rm -rf "$(dirname "$set")"
# without the switch the system keeps the large blocks that the game has let go, up to 0.7 GB of them after ten minutes in new streets
cat > "$app/Contents/Info.plist" <<P
<?xml version="1.0" encoding="UTF-8"?><!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict><key>LSEnvironment</key><dict><key>MallocLargeCache</key><string>0</string></dict><key>CFBundleIdentifier</key><string>cab.tarifas.desktop</string><key>CFBundleName</key><string>Ταρίφας</string><key>CFBundleExecutable</key><string>tarifas</string><key>CFBundleIconFile</key><string>icon</string><key>CFBundlePackageType</key><string>APPL</string><key>CFBundleShortVersionString</key><string>$version</string><key>CFBundleVersion</key><string>$build</string><key>LSMinimumSystemVersion</key><string>14.0</string><key>NSMicrophoneUsageDescription</key><string>Για να μιλάτε με τους επιβάτες σας και, στον ασύρματο, με τους άλλους οδηγούς.</string><key>NSHighResolutionCapable</key><true/><key>LSApplicationCategoryType</key><string>public.app-category.games</string></dict></plist>
P
codesign -s - --force --deep "$app"; codesign --verify --deep --strict "$app"
[ -n "$UNPACKED" ] && exit # only to be tried
(cd "$to" && ditto -c -k --keepParent Tarifas.app Tarifas.zip)
echo "$to/Tarifas.zip $(du -h "$to/Tarifas.zip" | cut -f1), unpacked $(du -sh "$app" | cut -f1), commit ${COMMIT:-unknown}"
