#!/bin/sh
# Regenerate src/sys.nabi (webgpu.h) and src/wgpu.nabi (what wgpu.h adds)
# from include/webgpu. The output is the same on every 64-bit target, so
# one file serves them all: CHECK=1 regenerates for the Linux targets too
# (and Windows, given UCRT) and fails when they differ. MSVC's enums are
# int where the others' are unsigned int: every value fits both, the
# layout and calls are the same, so Windows only differs in that sign.
# wasm32 takes the same files: the size_t sentinels are written
# `usize::MAX`, and there the functions import from js/webgpu.mjs.
#
#   NABI     the nabi to run (default: nabi)
#   SYSROOT  a directory holding <target>/sysroot for cross targets
#            (default: the toolchain's lib/nabi/targets)
#   UCRT     the Windows SDK's Include/<version>/ucrt, for CHECK=1
set -eu

cd "$(dirname "$0")/.."
NABI=${NABI:-nabi}
if [ -z "${SYSROOT:-}" ]; then
	# The toolchain's binary, not the ~/.nabi/bin proxy.
	bin=$("$NABI" --version --verbose | sed -n 's/^binary: *//p')
	SYSROOT=$(dirname "$(dirname "$bin")")/lib/nabi/targets
fi

# wgpu.h adds values to these webgpu.h enums (its WGPUNative* ones), so
# both sides bind as integers.
ints="--int-enum WGPUSType --int-enum WGPUNativeSType
	--int-enum WGPUSurfaceGetCurrentTextureStatus --int-enum WGPUNativeSurfaceGetCurrentTextureStatus
	--int-enum WGPUFeatureName --int-enum WGPUNativeFeature
	--int-enum WGPUQueryType --int-enum WGPUNativeQueryType
	--int-enum WGPUTextureFormat --int-enum WGPUNativeTextureFormat
	--int-enum WGPUAddressMode --int-enum WGPUNativeAddressMode"

gen() {
	t=$1
	dir=$2
	shift 2
	"$NABI" bindgen include/webgpu/webgpu.h --target "$t" -o "$dir/sys.nabi" \
		--const-type 'WGPU_STRLEN=usize' --const-type 'WGPU_WHOLE_SIZE=u64' \
		--const-type 'WGPU_WHOLE_MAP_SIZE=usize' $ints -- "$@"
	"$NABI" bindgen include/webgpu/wgpu.h --target "$t" -o "$dir/wgpu.nabi" \
		--use pkg::sys=webgpu.h $ints -- "$@"
	# Every 64-bit target binds the same; formatted as nabi fmt --check wants.
	for f in "$dir/sys.nabi" "$dir/wgpu.nabi"; do
		sed -e "1s, for $t ([^)]*)\.\$, (every 64-bit target and wasm32).," \
			-e 's/: usize = 18446744073709551615;/: usize = usize::MAX;/' \
			-e 's/length: 18446744073709551615/length: usize::MAX/g' \
			-e '/^extern "C" {$/i\
#[link(wasm_import_module = "webgpu")]
' "$f" >"$f.tmp"
		mv "$f.tmp" "$f"
		"$NABI" fmt "$f"
	done
}

gen aarch64-apple-darwin src
if [ "${CHECK:-}" = 1 ]; then
	tmp=$(mktemp -d)
	for t in x86_64-unknown-linux-gnu aarch64-unknown-linux-gnu; do
		gen "$t" "$tmp" --sysroot "$SYSROOT/$t/sysroot"
		cmp "$tmp/sys.nabi" src/sys.nabi && cmp "$tmp/wgpu.nabi" src/wgpu.nabi
	done
	if [ -n "${UCRT:-}" ]; then
		t=x86_64-pc-windows-msvc
		gen "$t" "$tmp" -isystem "$UCRT"
		for f in sys wgpu; do
			sed -e 's/^#\[repr(i32)\]$/#[repr(u32)]/' -e 's/^\(pub type [A-Za-z0-9_]*\) = c_int;$/\1 = c_uint;/' \
				"$tmp/$f.nabi" | cmp - "src/$f.nabi"
		done
	fi
	rm -rf "$tmp"
fi
