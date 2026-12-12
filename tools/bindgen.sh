#!/bin/sh
# Regenerate src/sys.nabi (webgpu.h) and src/wgpu.nabi (what wgpu.h adds)
# from include/webgpu. The output is the same on every 64-bit target, so
# one file serves them all: CHECK=1 regenerates for the Linux targets too
# and fails when they differ.
#
#   NABI     the nabi to run (default: nabi)
#   SYSROOT  a directory holding <target>/sysroot for cross targets
#            (default: the toolchain's lib/nabi/targets)
set -eu

cd "$(dirname "$0")/.."
NABI=${NABI:-nabi}
if [ -z "${SYSROOT:-}" ]; then
	SYSROOT=$(dirname "$(dirname "$(command -v "$NABI")")")/lib/nabi/targets
fi

gen() {
	t=$1
	dir=$2
	shift 2
	"$NABI" bindgen include/webgpu/webgpu.h --target "$t" -o "$dir/sys.nabi" \
		--const-type 'WGPU_STRLEN=usize' --const-type 'WGPU_WHOLE_SIZE=u64' \
		--const-type 'WGPU_WHOLE_MAP_SIZE=usize' -- "$@"
	"$NABI" bindgen include/webgpu/wgpu.h --target "$t" -o "$dir/wgpu.nabi" \
		--use pkg::sys=webgpu.h -- "$@"
	# The first line is the module's doc.
	for f in "$dir/sys.nabi" "$dir/wgpu.nabi"; do
		sed -e '1s,^// ,//! ,' -e "1s, for $t ([^)]*)\.\$, (the same for every 64-bit target).," "$f" >"$f.tmp"
		mv "$f.tmp" "$f"
	done
}

gen aarch64-apple-darwin src
if [ "${CHECK:-}" = 1 ]; then
	tmp=$(mktemp -d)
	for t in x86_64-unknown-linux-gnu aarch64-unknown-linux-gnu; do
		gen "$t" "$tmp" --sysroot "$SYSROOT/$t/sysroot"
		cmp "$tmp/sys.nabi" src/sys.nabi && cmp "$tmp/wgpu.nabi" src/wgpu.nabi
	done
	rm -rf "$tmp"
fi
