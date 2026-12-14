#!/bin/sh
# Build examples/web for the browser and put what a page serves in
# examples/web/dist: index.html, the program and its JS glue, and the
# toolchain's nabi.mjs. Serve that directory over http (a page cannot
# load modules from file://), e.g. `python3 -m http.server -d examples/web/dist`.
#
#   NABI     the nabi to run (default: nabi)
#   PROFILE  debug (default) or release
set -eu

cd "$(dirname "$0")/../examples/web"
NABI=${NABI:-nabi}
PROFILE=${PROFILE:-debug}
flag=
[ "$PROFILE" = release ] && flag=--release
"$NABI" build -q --target wasm32-unknown-unknown $flag
# The toolchain's binary, not the ~/.nabi/bin proxy.
bin=$("$NABI" --version --verbose | sed -n 's/^binary: *//p')
host=$(dirname "$(dirname "$bin")")/lib/nabi/targets/wasm32-unknown-unknown
out=target/wasm32-unknown-unknown/$PROFILE
rm -rf dist
mkdir -p dist
cp index.html "$host/nabi.mjs" "$out/web.wasm" "$out/web.glue.mjs" dist/
cp -R "$out/js" dist/js
echo "examples/web/dist: serve it, e.g. python3 -m http.server -d examples/web/dist"
