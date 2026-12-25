#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
export BLOOD_TOOLCHAIN=0.0.22
cf() { (cd infrastructure/cloudflare && bun run "$@"); }
server() { sh apps/server/build.sh; }
desktop() {
  mkdir -p dist
  blood build desktop.main --dev -o dist/branchfolk
  bash apps/desktop/package.sh
}
tests() {
  blood test
  server
  bun test apps/web
}
verify() {
  tests
  blood check
  blood lint
  desktop
  codesign --verify --deep --strict dist/Branchfolk.app
  FAMILY_DESKTOP_DATA="$PWD/dist/check-data" dist/Branchfolk.app/Contents/MacOS/Branchfolk --list
  cf check
}

task=$1; shift
case "$task" in
  setup)
    for tool in blood bun node python3 clang; do
      command -v "$tool" >/dev/null || { echo "Missing: $tool" >&2; exit 1; }
    done
    command -v docker >/dev/null || echo "Docker is required for Cloudflare stack tests and deploys." >&2
    node -e 'if(parseInt(process.versions.node)<24) throw Error("Node 24+ required")'
    blood pkg fetch
    (cd infrastructure/cloudflare && bun install --frozen-lockfile)
    ;;
  dev:web) server; exec dist/family-server ;;
  dev:desktop) exec apps/desktop/run.sh "$@" ;;
  dev)
    server
    dist/family-server &
    pid=$!
    trap 'kill "$pid" 2>/dev/null || true' EXIT
    origin="http://127.0.0.1:${PORT:-3070}"
    curl -fsS --retry 6 --retry-connrefused --retry-delay 1 "$origin/" -o /dev/null
    kill -0 "$pid"
    FAMILY_SERVER="$origin" apps/desktop/run.sh "$@"
    wait "$pid"
    ;;
  build:desktop) desktop ;;
  build:web) server; cf build ;;
  build:all) desktop; server; cf build ;;
  test:all) tests ;;
  verify) verify ;;
  deploy:staging|deploy:production)
    mode=${task#*:}
    script=deploy:staging
    host=staging.branchfolk.com
    if [[ $mode == production ]]; then script=deploy; host=branchfolk.com; fi
    if [[ $# == 1 && $1 == --dry-run ]]; then cf "$script" --dry-run; exit; fi
    if [[ $mode == production ]]; then
      [[ $# == 1 && $1 == --confirm-production ]] || { echo 'Pass --confirm-production after checking staging.' >&2; exit 2; }
    elif [[ $# != 0 ]]; then echo 'Expected no arguments or --dry-run' >&2; exit 2; fi
    # The Cloudflare stack runs on Linux CI as well as developer Macs.
    if [[ -z ${GITHUB_ACTIONS:-} ]]; then verify; else cf check; fi
    cf test:stack
    cf "$script" --dry-run
    cf "$script"
    health=$(curl -fsS --retry 6 --retry-all-errors --max-time 30 "https://$host/health")
    [[ $health == 'Branchfolk ready' ]] || { echo "Unexpected health response at $host" >&2; exit 1; }
    echo "Healthy: https://$host"
    ;;
  *) exit 2 ;;
esac
