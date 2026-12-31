#!/bin/bash
# Two packages of what app.sh has put together: native/linux/pack.sh <folder with tarifas/ in it>.
# An AppImage, one file that any distribution opens as it is, and a .deb, which a double click installs on Ubuntu, Mint and Debian, with an entry in the menu and a way to take it off again.
# To be run on the oldest system that the app is for: it goes with the libc of this one or a newer one, and the libraries that lie in spare/ are from here.
set -e
to=$(cd "$1" && pwd) here=$(cd "$(dirname "$0")" && pwd) repo=$(cd "$(dirname "$0")/../.." && pwd); app="$to/tarifas" id=cab.tarifas.desktop
is=$(node "$repo/tools/version.mjs" linux new) || exit 1; version=${is/ /-}

grep -qE '^[A-Za-z0-9+/]{43}=$' "$repo/native/keys.txt" || { echo "native/keys.txt has no key: the app would never follow the site" >&2; exit 1; }

# ---- the AppImage
all="$to/all"; rm -rf "$all"; mkdir -p "$all/spare"
cp -al "$app" "$all/app"
for l in nss3 nssutil3 smime3 ssl3 softokn3 freebl3 freeblpriv3 nspr4 plc4 plds4 atk-1.0 atk-bridge-2.0 atspi cups avahi-client avahi-common xkbcommon xkbcommon-x11 xcb-xkb Xcomposite Xdamage Xcursor asound; do
  f=$(find /usr/lib/x86_64-linux-gnu -maxdepth 2 \( -name "lib$l.so" -o -name "lib$l.so.[0-9]" \) | sort | tail -1); [ -n "$f" ] || { echo "no lib$l here" >&2; exit 1; }
  cp -L "$f" "$all/spare/"
done
cp "$here/start.sh" "$all/AppRun"; chmod +x "$all/AppRun"
sed "s|^Exec=.*|Exec=AppRun|; /^Exec/a X-AppImage-Version=$version" "$here/$id.desktop" > "$all/$id.desktop"
cp "$repo/public/icons/icon-512.png" "$all/$id.png"; cp "$all/$id.png" "$all/.DirIcon"
# small programs that mount the rest of the file they stand in; this one brings what it needs for that along
sum=2fca8b443c92510f1483a883f60061ad09b46b978b2631c807cd873a47ec260d keep="$to/runtime"
[ -f "$keep" ] || curl -sSLf -o "$keep" https://github.com/AppImage/type2-runtime/releases/download/20251108/runtime-x86_64
echo "$sum  $keep" | sha256sum -c --quiet
rm -f "$to/all.sq"; mksquashfs "$all" "$to/all.sq" -root-owned -noappend -comp zstd -Xcompression-level 19 -quiet -no-progress
cat "$keep" "$to/all.sq" > "$to/Tarifas-x86_64.AppImage"; chmod +x "$to/Tarifas-x86_64.AppImage"; rm "$to/all.sq"

# ---- the .deb
deb="$to/deb"; rm -rf "$deb"; mkdir -p "$deb"/{DEBIAN,opt,usr/bin,usr/share/applications}
cp -al "$app" "$deb/opt/tarifas"; ln -s /opt/tarifas/tarifas "$deb/usr/bin/tarifas"; cp "$here/$id.desktop" "$deb/usr/share/applications/"
for n in 192 512; do mkdir -p "$deb/usr/share/icons/hicolor/${n}x$n/apps"; cp "$repo/public/icons/icon-$n.png" "$deb/usr/share/icons/hicolor/${n}x$n/apps/$id.png"; done
for f in postinst postrm; do cp "$here/$f" "$deb/DEBIAN/$f"; chmod 755 "$deb/DEBIAN/$f"; done
cat > "$deb/DEBIAN/control" <<C
Package: tarifas
Version: $version
Architecture: amd64
Maintainer: Ταρίφας <hello@tarifas.cab>
Installed-Size: $(du -sk "$deb/opt" | cut -f1)
Section: games
Priority: optional
Homepage: https://tarifas.cab
Depends: libc6 (>= $(getconf GNU_LIBC_VERSION | cut -d' ' -f2)), libstdc++6, libgcc-s1, libegl1, libgbm1, libnss3, libnspr4, libasound2t64 | libasound2, libatk1.0-0t64 | libatk1.0-0, libatk-bridge2.0-0t64 | libatk-bridge2.0-0, libatspi2.0-0t64 | libatspi2.0-0, libcups2t64 | libcups2, libglib2.0-0t64 | libglib2.0-0, libdbus-1-3, libexpat1, libudev1, libcairo2, libpango-1.0-0, libfontconfig1, libfreetype6, libx11-6, libx11-xcb1, libxcb1, libxcomposite1, libxcursor1, libxdamage1, libxext6, libxfixes3, libxi6, libxrandr2, libxkbcommon0, libxkbcommon-x11-0
Recommends: xdg-utils
Description: Ταρίφας
 Οδηγείτε ταξί στην αληθινή Αθήνα, χωρίς GPS. Τα άλλα ταξί τα οδηγούν παίκτες.
C
dpkg-deb --root-owner-group -Zzstd -z9 -b "$deb" "$to/tarifas_amd64.deb" >/dev/null; rm -rf "$deb" "$all"
node "$repo/tools/version.mjs" linux made >/dev/null # the file has changed now, and belongs into git
echo "$version"; ls -la "$to"/Tarifas-x86_64.AppImage "$to"/tarifas_amd64.deb
