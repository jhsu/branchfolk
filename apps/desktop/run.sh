#!/bin/bash
# Use the logged-in macOS desktop session, even from an isolated terminal.
set -eu
cd "$(dirname "$0")/../.."
bash scripts/tasks.sh build:desktop
export FAMILY_DESKTOP_DATA=${FAMILY_DESKTOP_DATA:-.family-desktop}
for key in FAMILY_DESKTOP_DATA FAMILY_PERMISSIONS; do
  if [[ -n "${!key:-}" && "${!key}" != /* ]]; then export "$key=$PWD/${!key}"; fi
done
if [[ $# -gt 0 && "$1" != -* && "$1" != /* ]]; then set -- "$PWD/$1" "${@:2}"; fi
options=()
for key in FAMILY_SERVER FAMILY_DESKTOP_DATA FAMILY_USER FAMILY_PERMISSIONS; do
  if [[ -n "${!key-}" ]]; then options+=(--env "$key=${!key}"); fi
done
exec /usr/bin/open -n "${options[@]}" "dist/Branchfolk.app" --args "$@"
