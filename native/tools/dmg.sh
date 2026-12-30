#!/bin/bash
# Makes of Tarifas.app what players download: native/tools/dmg.sh <Tarifas.app> <where to>
# IDENTITY: the name of a "Developer ID Application" in the keychain; without one it is signed only for this Mac. PROFILE: what `xcrun notarytool store-credentials` has kept the way to Apple under (KEYCHAIN: in which one, if not in the usual); without it nothing is sent there.
# The program should be built with `--features players`, and with RUSTFLAGS that take the folders of whoever builds it out of it.
set -e
app=$1 to=$2 own=$(cd "$(dirname "$0")" && pwd) who=${IDENTITY:--}; say() { echo "dmg: $*"; }
version=$(/usr/libexec/PlistBuddy -c 'Print CFBundleShortVersionString' "$app/Contents/Info.plist"); dmg="$to/Tarifas-$version.dmg"
[ -n "$PROFILE" ] && [ "$who" = - ] && { say "Apple takes nothing without an IDENTITY"; exit 1; }
if strings -a "$app/Contents/MacOS/tarifas" | grep -qE '/(Users|Volumes|home)/[A-Za-z0-9]'; then say "careful, there are folders of this computer in the program"; fi

work=$(mktemp -d); trap 'rm -rf "$work"' EXIT
ditto "$app" "$work/dmg/Tarifas.app"; xattr -cr "$work/dmg/Tarifas.app"
how=(--force --sign "$who" --options runtime); [ "$who" = - ] || how+=(--timestamp)
# whatever else is a program is signed before what holds it. The rights are only for our own
while read -r f; do file -b "$f" | grep -q Mach-O && codesign "${how[@]}" "$f"; done < <(find "$work/dmg/Tarifas.app/Contents" -type f \( -perm +111 -o -name '*.dylib' \) ! -path '*/MacOS/tarifas')
codesign "${how[@]}" --entitlements "$own/mac.entitlements" "$work/dmg/Tarifas.app"
codesign --verify --deep --strict "$work/dmg/Tarifas.app"

ln -s /Applications "$work/dmg/Applications"
# ULMO is smaller, and with it the player waits minutes for the copy into Applications
mkdir -p "$to"; rm -f "$dmg"
hdiutil create -quiet -volname "Ταρίφας" -srcfolder "$work/dmg" -fs HFS+ -format "${FORMAT:-ULFO}" "$dmg"
[ "$who" = - ] || codesign --force --timestamp --sign "$who" "$dmg"
if [ -n "$PROFILE" ]; then
  # it says "Invalid" and still ends well
  xcrun notarytool submit "$dmg" --keychain-profile "$PROFILE" ${KEYCHAIN:+--keychain "$KEYCHAIN"} --wait --output-format json > "$work/said.json"
  is=$(plutil -extract status raw "$work/said.json"); say "Apple: $is"
  [ "$is" = Accepted ] || { xcrun notarytool log "$(plutil -extract id raw "$work/said.json")" --keychain-profile "$PROFILE" ${KEYCHAIN:+--keychain "$KEYCHAIN"}; exit 1; }
  xcrun stapler staple -q "$dmg"; spctl --assess --type open --context context:primary-signature "$dmg"
fi
say "$dmg $(($(stat -f %z "$dmg") / 1000000)) MB, unpacked $(du -sm "$app" | cut -f1) MB, sha256 $(shasum -a 256 "$dmg" | cut -d' ' -f1)"
