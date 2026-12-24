#!/bin/bash
# Use the logged-in macOS desktop session, even from an isolated terminal.
set -eu
cd "$(dirname "$0")/../.."
if [[ ! -x dist/branchfolk ]]; then
  mkdir -p dist
  blood build desktop.main --dev -o dist/branchfolk
fi
sh apps/desktop/package.sh
options=()
for key in FAMILY_SERVER FAMILY_DESKTOP_DATA FAMILY_USER FAMILY_PERMISSIONS; do
  if [[ -n "${!key-}" ]]; then options+=(--env "$key=${!key}"); fi
done
exec /usr/bin/open -n "${options[@]}" "dist/Branchfolk.app" --args "$@"
