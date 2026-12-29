#!/bin/sh
# Builds the browser version as a static site: web/build.sh [OUTPUT_DIR]
set -eu
cd "$(dirname "$0")/.."
out=${1:-build/web}
nako-native/scripts/build-wasm.sh web "$out"
"${BLOOD:-blood}" build worker --target wasm32-unknown-unknown --emit cdylib -o "$out/worker.wasm"
cp web/index.html web/load.js web/worker.js web/fonts/*.woff2 web/fonts/Inter-LICENSE.txt "$out/"
