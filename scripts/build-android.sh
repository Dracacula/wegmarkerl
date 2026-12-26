#!/usr/bin/env bash
# Builds the Android app into android/dist/.
#
#   scripts/build-android.sh            APK for phones, version from the newest tag
#   scripts/build-android.sh --release  also requires a signing key and a checked-out version tag,
#                                       and writes the file the installed apps read to find updates
#   scripts/build-android.sh --web      only the web app inside it (the pipeline builds that before it unpacks the key)
#
# Needs .NET 10 with the Android workload, a JDK 21 (JAVA_HOME) and the Android SDK (ANDROID_HOME).
# Signing: ANDROID_KEYSTORE_FILE, ANDROID_KEYSTORE_PASSWORD, ANDROID_KEY_ALIAS and ANDROID_KEY_PASSWORD.
# Without a key the APK gets a throwaway debug signature: fine for trying out, but it cannot be updated later.
# SKIP_WEB=1 reuses frontend/dist. PHONE_PROCESSORS=android-x64 builds for an emulator. Further arguments go to MSBuild.
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
PROJECT="$ROOT_DIR/android/Wegmarkerl.Android"
DIST="$ROOT_DIR/android/dist"
REPOSITORY_URL="https://github.com/Dracacula/wegmarkerl"
MAX_COMMITS_SINCE_TAG=999

RELEASE=false
WEB_ONLY=false
case "${1:-}" in
  --release) RELEASE=true; shift ;;
  --web)     WEB_ONLY=true; shift ;;
esac

described=$(git -C "$ROOT_DIR" describe --tags --long --match 'v[0-9]*.[0-9]*.[0-9]*')
if [[ ! "$described" =~ ^v([0-9]+)\.([0-9]+)\.([0-9]+)-([0-9]+)-g[0-9a-f]+$ ]]; then
  echo "Cannot read a version from '$described'." >&2
  exit 1
fi
major=${BASH_REMATCH[1]} minor=${BASH_REMATCH[2]} patch=${BASH_REMATCH[3]} since=${BASH_REMATCH[4]}
if [ "$minor" -gt 99 ] || [ "$patch" -gt 99 ]; then
  echo "Android version codes have room for minor and patch numbers up to 99." >&2
  exit 1
fi
version="$major.$minor.$patch"
[ "$since" -eq 0 ] || version="$version-dev.$since"
# Android installs an update only when this number grows. Builds between two releases sort between them.
version_code=$(((major * 10000 + minor * 100 + patch) * 1000 + (since > MAX_COMMITS_SINCE_TAG ? MAX_COMMITS_SINCE_TAG : since)))

build_web() {
  (cd "$ROOT_DIR/frontend" && APP_VERSION="$version" npm run build)
}

if $WEB_ONLY; then
  build_web
  exit 0
fi

signing=()
if [ -n "${ANDROID_KEYSTORE_FILE:-}" ]; then
  : "${ANDROID_KEYSTORE_PASSWORD:?}" "${ANDROID_KEY_ALIAS:?}" "${ANDROID_KEY_PASSWORD:?}"
  signing=(
    -p:AndroidKeyStore=true
    -p:AndroidSigningKeyStore="$ANDROID_KEYSTORE_FILE"
    -p:AndroidSigningKeyAlias="$ANDROID_KEY_ALIAS"
    -p:AndroidSigningStorePass=env:ANDROID_KEYSTORE_PASSWORD
    -p:AndroidSigningKeyPass=env:ANDROID_KEY_PASSWORD
  )
  name="wegmarkerl-$version"
else
  name="wegmarkerl-$version-debug-signed"
fi

if $RELEASE; then
  if [ ${#signing[@]} -eq 0 ]; then
    echo "A release needs the signing key: phones refuse updates that are signed differently." >&2
    exit 1
  fi
  if [ "$since" -ne 0 ]; then
    echo "A release is built from a version tag, but this is $described." >&2
    exit 1
  fi
fi

[ "${SKIP_WEB:-}" = 1 ] || build_web

echo "==> Android app $version ($version_code)"
rm -rf "$DIST" "$PROJECT/bin/Release"
dotnet build "$PROJECT" -c Release --nologo -v minimal \
  -p:PhoneProcessors="${PHONE_PROCESSORS:-android-arm64}" \
  -p:ApplicationDisplayVersion="$version" \
  -p:ApplicationVersion="$version_code" \
  "${signing[@]}" "$@"

mkdir -p "$DIST"
apk="$DIST/$name.apk"
cp "$PROJECT"/bin/Release/net10.0-android/*-Signed.apk "$apk"

if $RELEASE; then
  cat > "$DIST/wegmarkerl-android.json" <<JSON
{
  "versionCode": $version_code,
  "versionName": "$version",
  "url": "$REPOSITORY_URL/releases/download/v$version/$name.apk",
  "sha256": "$(sha256sum "$apk" | cut -d' ' -f1)",
  "size": $(stat -c %s "$apk")
}
JSON
fi
ls -l "$DIST"
