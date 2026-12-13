#!/bin/sh
# Build wgpu-native from source for this host and pack it as a native
# archive: native/wgpu-native-<version>-<target>.tgz, and
# native/wgpu-native.nabion naming every archive found there.
# Usage: tools/native.sh [work dir]
#
# tools/native.sh --index <url> only writes native/wgpu-native.nabion,
# from the native/*.sum files of every target, its archives under <url>/:
# the Native file the registry takes.
#
# The archive holds lib/ (the shared library; its install name or soname
# is the file the executable loads), LICENSE.MIT, LICENSE.APACHE,
# LICENSE.webgpu-headers and THIRD-PARTY-NOTICES. On Windows lib/ holds
# the DLL's import library, wgpu_native.lib, which is what nabi links,
# and bin/ the DLL copied beside the executable. NATIVE_TARGET names the
# target when the host does not tell it (Git Bash on Windows on ARM is
# an x86_64 program).
set -eu

cd "$(dirname "$0")/.."
root=$PWD
tag=v29.0.1.1
version=29.0.1

# Git Bash has sha256sum, macOS shasum.
sha256() {
	if command -v sha256sum >/dev/null 2>&1; then sha256sum "$1"; else shasum -a 256 "$1"; fi | cut -d' ' -f1
}

# The Native file lists every target packed so far.
index() {
	{
		printf 'Native {\n    name: "wgpu-native",\n    version: "%s",\n    deps: {},\n    targets: {\n' "$version"
		for f in native/*.sum; do
			read -r t s r <"$f"
			printf '        "%s": Artifact { url: "%swgpu-native-%s-%s.tgz", sha256: "%s", links: { "wgpu_native": "dylib" }, runtime: ["%s"] },\n' \
				"$t" "$1" "$version" "$t" "$s" "$r"
		done
		printf '    },\n    yanked: false,\n}\n'
	} >native/wgpu-native.nabion
	echo "native/wgpu-native.nabion sha256 $(sha256 native/wgpu-native.nabion)"
}

if [ "${1-}" = --index ]; then
	index "${2:?usage: tools/native.sh --index <url>}/"
	exit
fi
work=${1:-$root/target/native}
mkdir -p "$work" native

target=${NATIVE_TARGET-}
if [ -z "$target" ]; then
	case $(uname -s)-$(uname -m) in
	Darwin-arm64) target=aarch64-apple-darwin ;;
	Linux-x86_64) target=x86_64-unknown-linux-gnu ;;
	Linux-aarch64) target=aarch64-unknown-linux-gnu ;;
	MINGW64_NT*-x86_64 | MSYS_NT*-x86_64) target=x86_64-pc-windows-msvc ;;
	MINGW*-aarch64 | MSYS*-aarch64) target=aarch64-pc-windows-msvc ;;
	*) echo "native.sh: unsupported host $(uname -s)-$(uname -m)" >&2; exit 1 ;;
	esac
fi
case $target in
*-apple-darwin)
	lib=libwgpu_native.dylib
	# the oldest release Nabi's aarch64-apple-darwin programs run on
	export MACOSX_DEPLOYMENT_TARGET=${MACOSX_DEPLOYMENT_TARGET:-11.0}
	;;
*-linux-gnu) lib=libwgpu_native.so ;;
*-windows-msvc) lib=wgpu_native.dll ;;
*) echo "native.sh: unsupported target $target" >&2; exit 1 ;;
esac

# cargo and python are Windows programs: give them Windows paths.
case $target in
*-windows-*) work=$(cygpath -m "$work") ;;
esac
src=$work/wgpu-native-$tag
if [ ! -d "$src" ]; then
	git clone -q --depth 1 --recurse-submodules --shallow-submodules -b "$tag" \
		https://github.com/gfx-rs/wgpu-native "$src"
fi
# A Linux executable finds the library beside it by its soname.
case $target in
*-linux-*) export RUSTFLAGS="${RUSTFLAGS:-} -C link-arg=-Wl,-soname,$lib" ;;
esac
if command -v rustup >/dev/null 2>&1; then rustup target add "$target"; fi
CARGO_TARGET_DIR=$work/target-$target cargo build --release --locked --target "$target" \
	--manifest-path "$src/Cargo.toml"

stage=$work/stage-$target
rm -rf "$stage"
mkdir -p "$stage/lib"
out=$work/target-$target/$target/release
case $target in
*-windows-*)
	# cargo names the import library wgpu_native.dll.lib (wgpu_native.lib
	# is the static library); nabi links lib/<name>.lib.
	mkdir -p "$stage/bin"
	cp "$out/$lib" "$stage/bin/"
	cp "$out/wgpu_native.dll.lib" "$stage/lib/wgpu_native.lib"
	runtime=bin/$lib
	;;
*)
	cp "$out/$lib" "$stage/lib/"
	runtime=lib/$lib
	;;
esac
case $target in
*-apple-darwin) install_name_tool -id "@rpath/$lib" "$stage/lib/$lib" ;;
esac
cp "$src/LICENSE.MIT" "$src/LICENSE.APACHE" "$stage/"
cp "$src/ffi/webgpu-headers/LICENSE" "$stage/LICENSE.webgpu-headers"
python=python3
python3 -c '' 2>/dev/null || python=python
$python tools/notices.py "$src" "$target" "$stage/THIRD-PARTY-NOTICES"

tgz=wgpu-native-$version-$target.tgz
(cd "$stage" && tar czf "$root/native/$tgz" LICENSE.MIT LICENSE.APACHE LICENSE.webgpu-headers THIRD-PARTY-NOTICES $(ls -d bin 2>/dev/null) lib)
sum=$(sha256 "native/$tgz")
[ -n "$sum" ]
printf '%s %s %s\n' "$target" "$sum" "$runtime" >"native/$target.sum"

index ""
