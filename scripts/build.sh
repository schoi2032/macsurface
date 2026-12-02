#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."

app="$PWD/build/MacSurface.app"
mkdir -p "$app/Contents/MacOS" "$app/Contents/Resources" build site
export CLANG_MODULE_CACHE_PATH="$PWD/build/module-cache"
for arch in arm64 x86_64; do
    swiftc -O -target "$arch-apple-macosx13.0" Sources/*.swift -o "build/MacSurface-$arch"
done
lipo -create build/MacSurface-arm64 build/MacSurface-x86_64 -output "$app/Contents/MacOS/MacSurface"
cp Resources/Info.plist "$app/Contents/"
cp Resources/ink.html Resources/ink-gpu.js Resources/ink.js Resources/wallpaper.html \
    Resources/wallpaper.js Resources/wallpaper-variants.js Resources/wallpaper-surfaces.js \
    Resources/wallpaper-worlds.js Resources/wallpaper-ambient.js "$app/Contents/Resources/"
codesign --force --sign "${MACSURFACE_SIGNING_IDENTITY:--}" "$app"
codesign --verify --strict "$app"
archive="$PWD/site/MacSurface.zip"
staging="$(mktemp -d "$PWD/build/package.XXXXXX")"
trap 'rm -rf "$staging"' EXIT
ditto -c -k --keepParent "$app" "$staging/MacSurface.zip"
mv "$staging/MacSurface.zip" "$archive"
