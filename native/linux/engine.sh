#!/bin/bash
# The engine for the game's code (crate v8) without its own malloc: native/linux/engine.sh <where to> prints what cargo needs as RUSTY_V8_ARCHIVE.
# As it is published it takes the place of the system's malloc for the whole program, and the page's engine, which comes with one of the same kind, falls over that at its first step.
set -e
to=$1 name=librusty_v8_ptrcomp_release_x86_64-unknown-linux-gnu.a version=158.1.0 sum=9e33787aba63df9abe2e25ab879b110861abb58dfd063228b2abe8a621897375
lock=$(dirname "$0")/../Cargo.lock; [ ! -f "$lock" ] || grep -A1 '^name = "v8"' "$lock" | grep -q "\"$version\"" || { echo "Cargo.lock has another v8 than $version" >&2; exit 1; }
if [ ! -f "$to/$version.a" ]; then
  mkdir -p "$to"
  curl -sSLf -o "$to/$name.gz" "https://github.com/denoland/rusty_v8/releases/download/v$version/$name.gz"
  echo "$sum  $to/$name.gz" | sha256sum -c --quiet >&2
  gunzip -c "$to/$name.gz" > "$to/new.a"; ar d "$to/new.a" allocator_shim.o; mv "$to/new.a" "$to/$version.a"; rm "$to/$name.gz"
fi
echo "$to/$version.a"
