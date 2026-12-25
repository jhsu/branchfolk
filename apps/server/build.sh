#!/bin/sh
set -eu
cd "$(dirname "$0")/../.."
mkdir -p dist
BLOOD_TOOLCHAIN=0.0.22 blood build server.main --dev -o dist/family-server
