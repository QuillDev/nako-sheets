#!/usr/bin/env bash
# Builds the Windows app as one file with its fonts inside: windows/build.sh OUTPUT.exe
# Needs llvm-rc, and Microsoft's SDK as cargo-xwin unpacks it, in XWIN or its usual cache.
set -euo pipefail
out=$(realpath -m "$1")
cd "$(dirname "$0")"
x=${XWIN:-$HOME/.cache/cargo-xwin/xwin}
[[ -d $x/sdk/include && -d $x/crt/include ]] || { echo "No Windows SDK in $x. Run cargo xwin cache xwin first" >&2; exit 1; }
llvm-rc /fo sheets_resources.lib sheets.rc
cd ..
rm -f "$out"
LIB="$x/crt/lib/x86_64;$x/sdk/lib/um/x86_64;$x/sdk/lib/ucrt/x86_64" \
  INCLUDE="$x/crt/include;$x/sdk/include/ucrt;$x/sdk/include/um;$x/sdk/include/shared" \
  CPATH="$x/crt/include:$x/sdk/include/ucrt:$x/sdk/include/um:$x/sdk/include/shared" \
  "${BLOOD:-blood}" build sheets.desktop.main --opt 1 --target x86_64-pc-windows-msvc -o "$out"
python3 -I windows/no_console.py "$out"
