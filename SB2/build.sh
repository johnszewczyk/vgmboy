#!/bin/bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "$0")" && pwd)"
cd "$ROOT_DIR"
BUILD_DIR="${SB2_BUILD_DIR:-$ROOT_DIR/.build}"
APP_DIR="${SB2_APP_DIR:-$BUILD_DIR/SPCBoy SB2.app}"
BUNDLE_IDENTIFIER="com.john.spcboy.sb2"
DEVELOPMENT_SIGNING_IDENTITY="${SPCBOY_SIGNING_IDENTITY:-${COCOASPICE_SIGNING_IDENTITY:-1D46142A0CE920B12207A97C60E9DD3C389E4144}}"

mkdir -p "$BUILD_DIR"

if [[ -d /Applications/Xcode.app/Contents/Developer ]]; then
  export DEVELOPER_DIR=/Applications/Xcode.app/Contents/Developer
  export SDKROOT="$(xcrun --sdk macosx --show-sdk-path)"
fi

export CLANG_MODULE_CACHE_PATH="$BUILD_DIR/module-cache"
export SWIFTPM_MODULECACHE_OVERRIDE="$BUILD_DIR/module-cache"
export XDG_CACHE_HOME="$BUILD_DIR/cache"
SWIFT_BUILD_ARGS=(
  --build-path "$BUILD_DIR"
  --configuration release
  --disable-sandbox
  --manifest-cache local
  --cache-path "$BUILD_DIR/swift-cache"
)

VGMBoy_DIR="$ROOT_DIR/../VGMBoy"
"$VGMBoy_DIR/scripts/build-dependencies.sh"

swift build "${SWIFT_BUILD_ARGS[@]}" --product SB2

BIN_DIR="$(swift build "${SWIFT_BUILD_ARGS[@]}" --show-bin-path)"
EXECUTABLE="$BIN_DIR/SB2"
RESOURCE_BUNDLE="$BIN_DIR/SB2_SB2.bundle"
[[ -x "$EXECUTABLE" ]] || { echo "Missing built executable: $EXECUTABLE" >&2; exit 1; }
[[ -d "$RESOURCE_BUNDLE" ]] || { echo "Missing WebKit resources: $RESOURCE_BUNDLE" >&2; exit 1; }

rm -rf "$APP_DIR"
mkdir -p "$APP_DIR/Contents/MacOS" "$APP_DIR/Contents/Resources"
cp "$EXECUTABLE" "$APP_DIR/Contents/MacOS/SB2"
cp "$ROOT_DIR/app-info.plist" "$APP_DIR/Contents/Info.plist"
cp "$ROOT_DIR/app-icon.png" "$APP_DIR/Contents/Resources/app-icon.png"
ditto "$RESOURCE_BUNDLE" "$APP_DIR/Contents/Resources/SB2_SB2.bundle"
chmod +x "$APP_DIR/Contents/MacOS/SB2"

FRAMEWORKS_DIR="$APP_DIR/Contents/Frameworks"
mkdir -p "$FRAMEWORKS_DIR"
bundled_names=()
bundled_sources=()

has_bundled_name() {
    local candidate="$1"
    local existing
    for existing in "${bundled_names[@]:-}"; do
        [[ "$existing" == "$candidate" ]] && return 0
    done
    return 1
}

bundle_homebrew_dependency() {
    local source="$1"
    local name
    name="$(otool -D "$source" | tail -n 1 | xargs basename)"
    has_bundled_name "$name" && return 0

    bundled_names+=("$name")
    bundled_sources+=("$source")
    cp -X "$source" "$FRAMEWORKS_DIR/$name"

    local dependency
    while IFS= read -r dependency; do
        if [[ "$dependency" == /opt/homebrew/* && -f "$dependency" ]]; then
            bundle_homebrew_dependency "$dependency"
        fi
    done < <(otool -L "$source" | tail -n +2 | awk '{print $1}')
}

while IFS= read -r dependency; do
    if [[ "$dependency" == /opt/homebrew/* && -f "$dependency" ]]; then
        bundle_homebrew_dependency "$dependency"
    fi
done < <(otool -L "$APP_DIR/Contents/MacOS/SB2" | tail -n +2 | awk '{print $1}')

UADE_LIBRARY_ROOT="${SB2_UADE_LIB_DIR:-/opt/homebrew/opt/uade/lib}"
if [[ -f "$UADE_LIBRARY_ROOT/libzakalwe.so" ]]; then
    bundle_homebrew_dependency "$UADE_LIBRARY_ROOT/libzakalwe.so"
fi

for index in "${!bundled_names[@]}"; do
    name="${bundled_names[$index]}"
    source="${bundled_sources[$index]}"
    destination="$FRAMEWORKS_DIR/$name"
    chmod 755 "$destination"
    install_name_tool -id "@loader_path/$name" "$destination"
    while IFS= read -r dependency; do
        dependency_name="$(basename "$dependency")"
        if has_bundled_name "$dependency_name"; then
            install_name_tool -change "$dependency" "@loader_path/$dependency_name" "$destination"
        fi
    done < <(otool -L "$source" | tail -n +2 | awk '{print $1}')
done

while IFS= read -r dependency; do
    dependency_name="$(basename "$dependency")"
    if has_bundled_name "$dependency_name"; then
        install_name_tool -change "$dependency" "@loader_path/../Frameworks/$dependency_name" "$APP_DIR/Contents/MacOS/SB2"
    fi
done < <(otool -L "$APP_DIR/Contents/MacOS/SB2" | tail -n +2 | awk '{print $1}')

xattr -cr "$APP_DIR" 2>/dev/null || true
SIGNING_IDENTITY="-"
if security find-identity -v -p codesigning 2>/dev/null | grep -Fq "$DEVELOPMENT_SIGNING_IDENTITY"; then
  SIGNING_IDENTITY="$DEVELOPMENT_SIGNING_IDENTITY"
else
  echo "Warning: stable signing identity unavailable; using ad-hoc signing." >&2
fi
codesign --force --deep --sign "$SIGNING_IDENTITY" --identifier "$BUNDLE_IDENTIFIER" "$APP_DIR"

echo "Built $APP_DIR"
