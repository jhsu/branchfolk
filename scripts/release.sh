#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
export BLOOD_TOOLCHAIN=0.0.22
fail() { echo "$*" >&2; exit 1; }
[[ $(uname -sm) == "Darwin arm64" ]] || fail "Requires an Apple silicon Mac."
mode=$1; shift
case "$mode" in
  keys|package|release) [[ $# == 0 ]] || fail "Unexpected arguments" ;;
  publish) [[ $# == 1 && $1 == --confirm-publish ]] || fail "Pass --confirm-publish to publish a public GitHub release." ;;
  *) fail "Unknown release command" ;;
esac
version=$(node -p 'require("./package.json").version')
[[ $version =~ ^(0|[1-9][0-9]{0,2})\.(0|[1-9][0-9]?)\.(0|[1-9][0-9]?)$ ]] || fail "Expected a stable major.minor.patch version (minor/patch <=99)."
build="$((${BASH_REMATCH[1]}+1)).${BASH_REMATCH[2]}.${BASH_REMATCH[3]}"
tag="v$version"
repo=${BRANCHFOLK_RELEASE_REPO:-}
account=branchfolk
if [[ $mode == release || $mode == publish ]]; then
  [[ $repo =~ ^[[:alnum:]-]+/[[:alnum:]_.-]+$ ]] || fail "Set BRANCHFOLK_RELEASE_REPO to the public owner/repo for desktop downloads."
  : "${APPLE_SIGN_IDENTITY:?Set APPLE_SIGN_IDENTITY to a Developer ID Application certificate}"
  : "${APPLE_NOTARY_PROFILE:?Set APPLE_NOTARY_PROFILE to a notarytool Keychain profile}"
  [[ $APPLE_SIGN_IDENTITY == "Developer ID Application: "* ]] || fail "Expected Developer ID Application identity"
  security find-identity -v -p codesigning | grep -F "\"$APPLE_SIGN_IDENTITY\"" >/dev/null || fail "Signing identity unavailable"
  xcrun notarytool history --keychain-profile "$APPLE_NOTARY_PROFILE" >/dev/null
  if [[ $mode == publish ]]; then
    [[ $(gh repo view "$repo" --json visibility --jq .visibility) == PUBLIC ]] || fail "Sparkle requires a public download repository."
    latest=$(gh release list -R "$repo" --exclude-drafts --exclude-pre-releases --limit 1 --json tagName --jq '.[0].tagName // ""')
    if [[ -n $latest ]]; then
      node -e 'const [prev,next]=process.argv.slice(1); if(!/^v\d+\.\d+\.\d+$/.test(prev)||next.localeCompare(prev,"en",{numeric:true})<=0) process.exit(1)' "$latest" "$tag" || fail "Bump package.json above $latest."
    fi
  fi
fi

mkdir -p dist
work=$(mktemp -d "$PWD/dist/release.XXXXXX")
trap 'rm -rf "$work"' EXIT
if [[ $mode == publish ]]; then
  node scripts/release-notes.mjs > "$work/notes.md"
fi
sparkle=2.11.1
archive="$PWD/dist/Sparkle-$sparkle.tar.xz"
if [[ ! -f $archive ]]; then
  curl -fLsS --retry 3 "https://github.com/sparkle-project/Sparkle/releases/download/$sparkle/Sparkle-$sparkle.tar.xz" -o "$work/archive"
  mv "$work/archive" "$archive"
fi
echo "d1ab0b72bb04127d1bc3c530a65521a69399149c772d18937e4b5a18a73ade98  $archive" | shasum -a 256 -c -
tar -xf "$archive" -C "$work"
if [[ $mode == keys ]]; then
  "$work/bin/generate_keys" --account "$account"
  exit
fi
out="$PWD/dist/releases/$version"
if [[ $mode == package ]]; then
  out="$PWD/dist/local/$version"
else
  key=$("$work/bin/generate_keys" --account "$account" -p) || fail "Run bun run keys:desktop once on the signing Mac."
  [[ $key =~ ^[A-Za-z0-9+/]{43}=$ ]] || fail "Invalid Sparkle public key"
  bun run verify
fi

mkdir -p "$out" "$work/image"
app="$work/image/Branchfolk.app"
file="Branchfolk-$version-arm64.dmg"
dmg="$work/$file"
plist="$app/Contents/Info.plist"
blood build desktop.main --release -o "$work/branchfolk"
bash apps/desktop/package.sh "$app" "$work/branchfolk"
plutil -replace CFBundleShortVersionString -string "$version" "$plist"
plutil -replace CFBundleVersion -string "$build" "$plist"
framework="$app/Contents/Frameworks/Sparkle.framework"
mkdir -p "$app/Contents/Frameworks"
ditto "$work/Sparkle.framework" "$framework"
cp "$work/LICENSE" "$app/Contents/Resources/Sparkle-LICENSE.txt"
sign() { codesign --force --timestamp --options runtime --sign "$APPLE_SIGN_IDENTITY" "$1"; }
notarize() {
  xcrun notarytool submit "$1" --keychain-profile "$APPLE_NOTARY_PROFILE" --wait
  xcrun stapler staple "$2"
  xcrun stapler validate "$2"
}
if [[ $mode == package ]]; then
  codesign --force --sign - "$app"
else
  base="https://github.com/$repo/releases"
  plutil -insert SUFeedURL -string "$base/latest/download/appcast.xml" "$plist"
  plutil -insert SUPublicEDKey -string "$key" "$plist"
  plutil -insert SURequireSignedFeed -bool YES "$plist"
  plutil -insert SUVerifyUpdateBeforeExtraction -bool YES "$plist"
  for helper in Autoupdate Updater.app XPCServices/{Installer,Downloader}.xpc; do
    sign "$framework/Versions/B/$helper"
  done
  sign "$framework"
  sign "$app/Contents/MacOS/branchfolk-mcp"
  sign "$app"
  ditto -c -k --keepParent "$app" "$work/app.zip"
  notarize "$work/app.zip" "$app"
  spctl --assess --type execute "$app"
fi
codesign --verify --deep --strict "$app"
# Exercise the installed data path outside the checkout with a disposable home.
(cd / && unset FAMILY_DESKTOP_DATA && HOME="$work" "$app/Contents/MacOS/Branchfolk" --list)
test -s "$work/Library/Application Support/Branchfolk/family.sqlite3"
ln -s /Applications "$work/image/Applications"
hdiutil create -quiet -volname Branchfolk -srcfolder "$work/image" -format UDZO -fs HFS+ "$dmg"
if [[ $mode != package ]]; then
  sign "$dmg"
  notarize "$dmg" "$dmg"
  signer="$work/bin/sign_update"
  signature=$("$signer" --account "$account" -p "$dmg")
  "$signer" --account "$account" --verify "$dmg" "$signature"
  feed="$work/appcast.xml"
  cat > "$feed" <<XML
<?xml version="1.0" encoding="utf-8"?>
<rss version="2.0" xmlns:sparkle="http://www.andymatuschak.org/xml-namespaces/sparkle">
  <channel><title>Branchfolk</title>
    <item><title>Branchfolk $version</title>
      <sparkle:version>$build</sparkle:version>
      <sparkle:shortVersionString>$version</sparkle:shortVersionString>
      <sparkle:minimumSystemVersion>15.0</sparkle:minimumSystemVersion>
      <enclosure url="$base/download/$tag/$file" length="$(stat -f%z "$dmg")" type="application/octet-stream" sparkle:edSignature="$signature"/>
    </item>
  </channel>
</rss>
XML
  "$signer" --account "$account" "$feed"
  "$signer" --account "$account" --verify "$feed"
  mv "$feed" "$out/"
fi
hdiutil verify -quiet "$dmg"
mv "$dmg" "$out/"
(cd "$out" && shasum -a 256 "$file" > SHA256SUMS)
echo "$out/$file"
if [[ $mode == publish ]]; then
  gh release create "$tag" -R "$repo" --latest --title "Branchfolk $version" \
    --notes-file "$work/notes.md" \
    "$out/$file" "$out/SHA256SUMS" "$out/appcast.xml"
fi
