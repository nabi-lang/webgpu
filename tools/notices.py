#!/usr/bin/env python3
# Write THIRD-PARTY-NOTICES for the wgpu-native library built from the
# checkout <src> for <target>: every crate it links (normal dependencies
# only), its license, and the license files the crate ships.
#
#   tools/notices.py <wgpu-native checkout> <rust target triple> <out>
import json
import os
import subprocess
import sys

src, target, out = sys.argv[1:4]
meta = json.loads(subprocess.check_output(
    ["cargo", "metadata", "--format-version", "1", "--locked", "--filter-platform", target],
    cwd=src))
pkgs = {p["id"]: p for p in meta["packages"]}
nodes = {n["id"]: n for n in meta["resolve"]["nodes"]}
root = meta["resolve"]["root"]

seen = set()
todo = [root]
while todo:
    i = todo.pop()
    if i in seen:
        continue
    seen.add(i)
    for d in nodes[i]["deps"]:
        if any(k["kind"] is None for k in d["dep_kinds"]):
            todo.append(d["pkg"])

crates = sorted((pkgs[i] for i in seen), key=lambda p: (p["name"], p["version"]))
lines = [
    "Third-party software in libwgpu_native",
    "",
    f"The wgpu-native library in this package is built from wgpu-native for {target}.",
    "It links the Rust crates below; each is used under the license shown.",
    "The license texts the crates ship follow the list.",
    "",
]
for p in crates:
    lines.append(f"- {p['name']} {p['version']}: {p.get('license') or 'see license file'}"
                 + (f" ({p['repository']})" if p.get("repository") else ""))
lines.append("")
for p in crates:
    d = os.path.dirname(p["manifest_path"])
    files = sorted(f for f in os.listdir(d)
                   if f.upper().startswith(("LICENSE", "LICENCE", "COPYING", "NOTICE", "UNLICENSE")))
    for f in files:
        path = os.path.join(d, f)
        if not os.path.isfile(path):
            continue
        lines.append("=" * 72)
        lines.append(f"{p['name']} {p['version']}: {f}")
        lines.append("=" * 72)
        with open(path, encoding="utf-8", errors="replace") as h:
            lines.append(h.read().rstrip())
        lines.append("")
with open(out, "w", newline="\n") as h:
    h.write("\n".join(lines) + "\n")
print(f"{out}: {len(crates)} crates")
