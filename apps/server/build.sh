#!/bin/sh
set -eu
cd "$(dirname "$0")/../.."
mkdir -p dist
blood build server.main --dev -o dist/family-server
