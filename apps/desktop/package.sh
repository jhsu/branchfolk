#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/../.."
app=${1:-dist/Branchfolk.app}
binary=${2:-dist/branchfolk}
contents="$app/Contents"
resources="$contents/Resources"
mkdir -p "$contents/MacOS" "$resources/branding" "$resources/apps/web/media"
install -m 644 branding/branchfolk.icns "$resources/Branchfolk.icns"
install -m 644 branding/branchfolk-192.png "$resources/branding/"
install -m 644 apps/web/world.tsv apps/web/example.ged "$resources/apps/web/"
install -m 644 apps/web/media/{clara.jpg,james.jpg,piano.wav,reunion.txt} "$resources/apps/web/media/"
install -m 644 apps/desktop/Info.plist "$contents/Info.plist"
install -m 755 "$binary" "$contents/MacOS/Branchfolk"
bun build apps/mcp/desktop.ts --compile --no-compile-autoload-dotenv --no-compile-autoload-bunfig \
  --outfile "$contents/MacOS/branchfolk-mcp"
codesign --force --options runtime --sign - "$contents/MacOS/branchfolk-mcp"
plutil -lint "$contents/Info.plist"
codesign --force --sign - "$app"
