#!/bin/bash
# Build Chord Namer (native SwiftUI + CoreMIDI) for macOS arm64 using only CommandLineTools.
set -euo pipefail

cd "$(dirname "$0")"
NATIVE_DIR="$(pwd)"
BUILD="$NATIVE_DIR/build"
APP="$BUILD/Chord Namer.app"

echo "==> Preparing build directory"
rm -rf "$APP"
mkdir -p "$BUILD" "$APP/Contents/MacOS" "$APP/Contents/Resources"

echo "==> Compiling core self-test CLI"
swiftc -O -swift-version 5 \
    Sources/ChordCore.swift Sources/CoreSelfTest.swift CLI/main.swift \
    -o "$BUILD/chord-core-selftest"

echo "==> Compiling app bundle"
swiftc -O -swift-version 5 \
    -framework SwiftUI -framework AppKit -framework CoreMIDI -framework Combine -framework WebKit \
    Sources/ChordCore.swift Sources/CoreSelfTest.swift Sources/Theme.swift \
    Sources/StaffView.swift Sources/AppModel.swift Sources/ContentView.swift \
    Sources/SynthIcon.swift Sources/AppDelegate.swift AppMain/main.swift \
    -o "$APP/Contents/MacOS/Chord Namer"

cp Info.plist "$APP/Contents/Info.plist"
printf 'APPL????' > "$APP/Contents/PkgInfo"
# Bundled staff page + local VexFlow build (MIT) for the WKWebView grand staff
cp -R "$NATIVE_DIR/Resources/." "$APP/Contents/Resources/"

# App icon: rendered from the vector synth design (SynthIconView) by the app binary itself.
ICON_PNG="$BUILD/icon-1024.png"
echo "==> Rendering app icon (vector synth)"
if ! "$APP/Contents/MacOS/Chord Namer" --render-icon="$ICON_PNG"; then
    echo "    icon render failed, falling back to existing source PNG"
    ICON_PNG="$NATIVE_DIR/../desktop/build/icon-1024.png"
fi
if [ -f "$ICON_PNG" ]; then
    ICONSET="$BUILD/AppIcon.iconset"
    rm -rf "$ICONSET"
    mkdir -p "$ICONSET"
    for spec in \
        "16 icon_16x16.png" "32 icon_16x16@2x.png" \
        "32 icon_32x32.png" "64 icon_32x32@2x.png" \
        "128 icon_128x128.png" "256 icon_128x128@2x.png" \
        "256 icon_256x256.png" "512 icon_256x256@2x.png" \
        "512 icon_512x512.png" "1024 icon_512x512@2x.png"; do
        set -- $spec
        sips -z "$1" "$1" "$ICON_PNG" --out "$ICONSET/$2" >/dev/null
    done
    iconutil -c icns "$ICONSET" -o "$BUILD/AppIcon.icns"
    cp "$BUILD/AppIcon.icns" "$APP/Contents/Resources/AppIcon.icns"
fi

echo "==> Ad-hoc code signing"
codesign --force --deep --sign - "$APP" >/dev/null
codesign --verify --deep --strict "$APP"

echo "==> Running core self tests"
"$BUILD/chord-core-selftest"

echo "==> Built: $APP"
