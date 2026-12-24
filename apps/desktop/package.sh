#!/bin/sh
set -eu
cd "$(dirname "$0")/../.."
contents="dist/Branchfolk.app/Contents"
mkdir -p "$contents/MacOS" "$contents/Resources"
install -m 644 branding/family-blood.icns "$contents/Resources/Branchfolk.icns"
install -m 644 apps/desktop/Info.plist "$contents/Info.plist"
install -m 755 apps/desktop/launcher.sh "$contents/MacOS/Branchfolk"
plutil -lint "$contents/Info.plist"
touch "dist/Branchfolk.app"
