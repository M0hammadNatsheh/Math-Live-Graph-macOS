#!/bin/sh
# Run with "sh build.command" if the download did not keep the executable bit.
set -eu
cd "$(dirname "$0")"

if ! xcrun --sdk macosx --find swiftc >/dev/null 2>&1; then
    echo "Install Apple's Command Line Tools with xcode-select --install, or select Xcode." >&2
    exit 1
fi

plutil -lint Info.plist
test -s discord.js || { echo "Missing Discord overlay (discord.js)." >&2; exit 1; }
minimum=$(plutil -extract LSMinimumSystemVersion raw Info.plist)
identifier=$(plutil -extract CFBundleIdentifier raw Info.plist)
name="Math Live Graph.app"
output="$PWD/build/$name"
mkdir -p build
if [ -e "$output" ] || [ -L "$output" ]; then
    if [ -L "$output" ] || [ "$(plutil -extract CFBundleIdentifier raw "$output/Contents/Info.plist")" != "$identifier" ]; then
        echo "Refusing to replace an unrelated app at $output" >&2
        exit 1
    fi
fi

# Sign outside the source tree so Finder and cloud metadata stay out of the bundle.
stage=$(mktemp -d "${TMPDIR:-/tmp}/MathLiveGraph.XXXXXXXX")
trap 'rm -rf "$stage"' EXIT
app="$stage/$name"
resources="$app/Contents/Resources"
mkdir -p "$app/Contents/MacOS" "$resources/Wallpaper"
cp -X Info.plist "$app/Contents/"
cp -X settings.html AppIcon.icns LICENSE "$resources/"
cp -X index.html project.json ./*.js "$resources/Wallpaper/"

xcrun --sdk macosx swiftc -parse-as-library -swift-version 5 -O \
    -target "$(uname -m)-apple-macosx$minimum" \
    -module-cache-path "$PWD/build/ModuleCache" \
    Main.swift Discord.swift -o "$app/Contents/MacOS/MathLiveGraph"

codesign --force --sign - --timestamp=none "$app"
codesign --verify --deep --strict "$app"

# Only replace the old community build after the new bundle has passed verification.
if [ -d "$output" ]; then
    mv "$output" "$stage/previous.app"
fi
if ! mv "$app" "$output"; then
    if [ -d "$stage/previous.app" ]; then mv "$stage/previous.app" "$output"; fi
    exit 1
fi
printf 'Built %s\n' "$output"
