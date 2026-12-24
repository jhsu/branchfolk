#!/bin/sh
set -eu
cd "$(dirname "$0")/../.."
probe=$(mktemp -d)
trap 'rm -rf "$probe"' EXIT
probe=$(cd "$probe" && pwd)
(cd apps/web && zip -q "$probe/demo.gedzip" example.ged media/clara.jpg media/james.jpg media/piano.wav media/reunion.txt)
mkdir -p "$probe/Family/Media"
cp apps/web/media/clara.jpg "$probe/Family/Media/Family portrait.jpg"
cp apps/web/media/piano.wav "$probe/Family/Media/piano.wav"
cat > "$probe/Family/Family.ged" <<'GED'
0 HEAD
1 GEDC
2 VERS 7.0
0 @I1@ INDI
1 NAME Ava
1 OBJE @M1@
0 @M1@ OBJE
1 FILE Media/Family%20portrait.jpg
2 FORM image/jpeg
1 FILE Media/piano.wav
2 FORM audio/wav
0 TRLR
GED
(cd "$probe" && zip -qr nested.gdz Family)
# Redirect only this temporary build to Miniflare's S3 API.
mkdir -p "$probe/apps" "$probe/.blood"
cp -R apps/desktop apps/server "$probe/apps/"
cp -R database shared workspace.blood package.lock "$probe/"
cp -R .blood/pkgs "$probe/.blood/"
sed -i.bak 's@https://%s.r2.cloudflarestorage.com/%s@http://127.0.0.1:42810/cdn-cgi/local/r2/s3/%s@; s@,account,bucket,key@,bucket,key@' "$probe/apps/server/r2.c"
out="$probe/server-r2"
(cd "$probe" && blood build server.main --dev -o "$out")
node infrastructure/cloudflare/test-media.mjs "$probe"
