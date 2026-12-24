#!/bin/sh
# LaunchServices starts applications in /. Use the same workspace as the CLI.
set -eu
cd -P "$(dirname "$0")/../../../.."
exec ./dist/branchfolk "$@"
