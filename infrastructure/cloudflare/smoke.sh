#!/bin/sh
set -eu
cd "$(dirname "$0")/../.."
image=branchfolk:smoke
cid=
tmp=$(mktemp -d)
cleanup() {
    if [ -n "$cid" ]; then docker rm -f "$cid" >/dev/null; fi
    rm -rf "$tmp"
}
trap cleanup EXIT
set -- --platform linux/amd64 -t "$image" -f infrastructure/cloudflare/Dockerfile
case "$(docker info --format '{{.Architecture}}')" in
  arm64|aarch64)
    # Rosetta cannot load the Blood compiler. Use QEMU only for this local check.
    curl -fsSL --max-time 90 https://ports.ubuntu.com/ubuntu-ports/pool/universe/q/qemu/qemu-user-static_8.2.2+ds-0ubuntu1.20_arm64.deb -o "$tmp/q.deb"
    (cd "$tmp"; echo 'd48d16638d07e0224bd4649dcd61e24be646e835a7aa16e01b65529c9765be8c  q.deb' | shasum -a 256 -c -)
    set -- "$@" --build-arg MODE=emulated --build-context "localemu=$tmp"
    ;;
esac
docker build "$@" .
cid=$(docker run -d -e BRANCHFOLK_CONTAINER=0 -e FAMILY_SMOKE=1 -e FAMILY_DATA=/tmp/family-smoke --platform linux/amd64 -p 127.0.0.1::3070 "$image")
origin="http://$(docker port "$cid" 3070/tcp)"
health=$(curl -fsS --retry-all-errors --retry 4 --max-time 5 "$origin/health" 2>"$tmp/curl.log") || {
    cat "$tmp/curl.log"; docker logs "$cid"; exit 1
}
test "$health" = "Family Blood ready"
for path in / /api/trees /api/me /example.ged; do
    test "$(curl -sS -o /dev/null -w '%{http_code}' "$origin$path")" = 404
done
echo "Health OK; assets and API inaccessible."
