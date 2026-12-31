#!/bin/sh
# The beginning of the AppImage. What the system has goes before what we bring, as its card's libraries are made for its own: from spare/ only what is missing.
here=$(dirname "$(readlink -f "$0")")
lacks() { ldd "$here/app/tarifas" "$here/app/libcef.so" "$1"/* 2>/dev/null | awk '/not found/ { print $1 }' | sort -u; }
rooms="${XDG_RUNTIME_DIR:-/tmp}/tarifas-$(id -u)"
keys() { ldconfig -p 2>/dev/null | grep -q 'libxkbcommon-x11\.so\.0'; }
if [ -n "$(lacks "$rooms")" ] || ! keys; then
  rm -rf "$rooms"; mkdir -m 700 "$rooms" || exit 1
  # what is only for us must not reach the browser that a link opens
  export OWN_LIBRARIES="${LD_LIBRARY_PATH-}" LD_LIBRARY_PATH="$rooms${LD_LIBRARY_PATH:+:$LD_LIBRARY_PATH}"
  # Those of one family know each other's insides: half of them from the system and half from here, and the program falls over. So all of it from here, if one is missing.
  bring() { for l in "$@"; do ln -sf "$here"/spare/lib"$l".so* "$rooms/"; done; }
  keys || bring xkbcommon xkbcommon-x11 xcb-xkb
  # one that is missing may miss others itself
  for turn in 1 2 3 4; do
    for l in $(lacks "$rooms"); do
      case $l in
        libnss*|libsmime3*|libssl3*|libnspr4*|libplc4*|libplds4*) bring nss3 nssutil3 smime3 ssl3 softokn3 freebl3 freeblpriv3 nspr4 plc4 plds4;;
        libatk*|libatspi*) bring atk-1.0 atk-bridge-2.0 atspi;;
        libavahi*) bring avahi-client avahi-common;;
        *) [ -e "$here/spare/$l" ] && ln -sf "$here/spare/$l" "$rooms/$l";;
      esac
    done
  done
fi
exec "$here/app/tarifas" "$@"
