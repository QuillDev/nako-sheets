#!/bin/sh
# Builds the browser version as a static site: web/build.sh [OUTPUT_DIR]
set -eu
cd "$(dirname "$0")/.."
out=${1:-build/web}
nako-native/scripts/build-wasm.sh web "$out"
cp web/index.html "$out/"
