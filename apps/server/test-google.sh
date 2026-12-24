#!/bin/sh
# Use a disposable binary; production builds always use Google's HTTPS endpoints.
set -eu
cd "$(dirname "$0")/../.."
probe=$(mktemp -d)
trap 'rm -rf "$probe"' EXIT
probe=$(cd "$probe" && pwd)
mkdir -p "$probe/apps" "$probe/.blood"
cp -R apps/desktop apps/server "$probe/apps/"
cp -R database shared workspace.blood package.lock "$probe/"
cp -R .blood/pkgs "$probe/.blood/"
sed -i.bak 's|https://oauth2.googleapis.com/token|http://127.0.0.1:42860/token|;s|https://openidconnect.googleapis.com/v1/userinfo|http://127.0.0.1:42860/userinfo|' "$probe/apps/server/google.c"
(cd "$probe" && blood build server.main --dev -o "$probe/server")
bun apps/server/test-google.ts "$probe"
